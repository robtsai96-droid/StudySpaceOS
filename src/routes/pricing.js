/**
 * 費率規則與時數包方案路由 (/api/pricing)
 */
const express = require('express');
const db = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { CATEGORY_LABELS, getTodayTaipei, addDays } = require('../utils/pricing');

const router = express.Router();

// GET /api/pricing — 取得費率規則與所有啟用方案
router.get('/', async (req, res, next) => {
    try {
        const [rulesRes, packagesRes] = await Promise.all([
            db.query(`
                SELECT id, category, period_type, start_hour, end_hour, hourly_rate, label, updated_at
                FROM pricing_rules
                ORDER BY
                    CASE category
                        WHEN 'quiet' THEN 1
                        WHEN 'window' THEN 2
                        WHEN 'duo' THEN 3
                        WHEN 'pod' THEN 4
                    END,
                    CASE period_type WHEN 'off_peak' THEN 1 ELSE 2 END
            `),
            db.query(`
                SELECT id, name, package_type, hours_included, duration_days, price, description, is_active, sort_order
                FROM packages
                ORDER BY sort_order ASC, id ASC
            `)
        ]);

        const rules = rulesRes.rows.map((r) => ({
            ...r,
            category_label: CATEGORY_LABELS[r.category] || r.category
        }));

        const packages = packagesRes.rows.map((p) => ({
            ...p,
            hours_included: Number(p.hours_included)
        }));

        return res.json({ rules, packages });
    } catch (err) {
        return next(err);
    }
});

// PUT /api/pricing/rules/:id — 管理員調整尖峰／離峰費率
router.put('/rules/:id', requireAuth, requireAdmin, async (req, res, next) => {
    try {
        const id = parseInt(req.params.id, 10);
        const hourlyRate = parseInt(req.body.hourly_rate, 10);
        const startHour = req.body.start_hour !== undefined ? parseInt(req.body.start_hour, 10) : null;
        const endHour = req.body.end_hour !== undefined ? parseInt(req.body.end_hour, 10) : null;

        if (!Number.isInteger(id) || !Number.isInteger(hourlyRate) || hourlyRate < 0 || hourlyRate > 10000) {
            return res.status(400).json({ error: '請輸入合法的每小時單價（0–10000 整數）。' });
        }

        if (startHour !== null && endHour !== null) {
            if (startHour < 0 || endHour > 24 || endHour <= startHour) {
                return res.status(400).json({ error: '時段起訖時間不合法。' });
            }
        }

        const result = startHour !== null && endHour !== null
            ? await db.query(
                  `UPDATE pricing_rules
                   SET hourly_rate = $1, start_hour = $2, end_hour = $3
                   WHERE id = $4
                   RETURNING *`,
                  [hourlyRate, startHour, endHour, id]
              )
            : await db.query(
                  `UPDATE pricing_rules
                   SET hourly_rate = $1
                   WHERE id = $2
                   RETURNING *`,
                  [hourlyRate, id]
              );

        if (result.rowCount === 0) {
            return res.status(404).json({ error: '找不到指定的費率規則。' });
        }

        return res.json({
            message: '費率規則已更新，即時套用於前台試算。',
            rule: {
                ...result.rows[0],
                category_label: CATEGORY_LABELS[result.rows[0].category] || result.rows[0].category
            }
        });
    } catch (err) {
        return next(err);
    }
});

// PUT /api/pricing/packages/:id — 管理員調整時數包／月票方案
router.put('/packages/:id', requireAuth, requireAdmin, async (req, res, next) => {
    try {
        const id = parseInt(req.params.id, 10);
        const name = String(req.body.name || '').trim();
        const price = parseInt(req.body.price, 10);
        const hoursIncluded = Number(req.body.hours_included ?? 0);
        const durationDays = req.body.duration_days !== null && req.body.duration_days !== '' && req.body.duration_days !== undefined
            ? parseInt(req.body.duration_days, 10)
            : null;
        const description = String(req.body.description || '').trim();
        const isActive = req.body.is_active !== undefined ? Boolean(req.body.is_active) : true;

        if (!Number.isInteger(id) || !name || !Number.isInteger(price) || price < 0) {
            return res.status(400).json({ error: '方案名稱與價格必填，且價格需為非負整數。' });
        }

        const result = await db.query(
            `UPDATE packages
             SET name = $1, price = $2, hours_included = $3, duration_days = $4,
                 description = $5, is_active = $6
             WHERE id = $7
             RETURNING *`,
            [name, price, hoursIncluded, durationDays, description, isActive, id]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({ error: '找不到指定的方案。' });
        }

        return res.json({
            message: '方案內容已更新。',
            package: {
                ...result.rows[0],
                hours_included: Number(result.rows[0].hours_included)
            }
        });
    } catch (err) {
        return next(err);
    }
});

// POST /api/pricing/packages/:id/purchase — 會員模擬購買時數包／月票
router.post('/packages/:id/purchase', requireAuth, async (req, res, next) => {
    try {
        const packageId = parseInt(req.params.id, 10);
        if (!Number.isInteger(packageId)) {
            return res.status(400).json({ error: '方案 ID 不合法。' });
        }

        const payload = await db.withTransaction(async (client) => {
            const pkgRes = await client.query(
                `SELECT * FROM packages WHERE id = $1 AND is_active = TRUE`,
                [packageId]
            );
            if (pkgRes.rowCount === 0) {
                const err = new Error('找不到此方案或已下架。');
                err.status = 404;
                throw err;
            }
            const pkg = pkgRes.rows[0];

            const userRes = await client.query(
                `SELECT id, remaining_hours, to_char(monthly_pass_until, 'YYYY-MM-DD') AS monthly_pass_until
                 FROM users WHERE id = $1 FOR UPDATE`,
                [req.user.id]
            );
            const user = userRes.rows[0];

            let newHours = Number(user.remaining_hours);
            let newPassUntil = user.monthly_pass_until;
            let hoursAdded = 0;
            let daysAdded = 0;

            if (pkg.package_type === 'hours') {
                hoursAdded = Number(pkg.hours_included);
                newHours += hoursAdded;
            } else {
                daysAdded = Number(pkg.duration_days || 30);
                const today = getTodayTaipei();
                const baseDate = user.monthly_pass_until && user.monthly_pass_until >= today
                    ? user.monthly_pass_until
                    : today;
                newPassUntil = addDays(baseDate, daysAdded);
            }

            await client.query(
                `UPDATE users SET remaining_hours = $1, monthly_pass_until = $2 WHERE id = $3`,
                [newHours, newPassUntil, req.user.id]
            );

            await client.query(
                `INSERT INTO package_purchases (user_id, package_id, package_name, price_paid, hours_added, days_added)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [req.user.id, pkg.id, pkg.name, pkg.price, hoursAdded, daysAdded]
            );

            return {
                packageName: pkg.name,
                pricePaid: pkg.price,
                remaining_hours: newHours,
                monthly_pass_until: newPassUntil
            };
        });

        return res.status(201).json({
            message: `已成功開通「${payload.packageName}」！`,
            ...payload
        });
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
