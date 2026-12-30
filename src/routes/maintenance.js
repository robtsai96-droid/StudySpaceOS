/**
 * 設施報修與清潔排程路由 (/api/maintenance)
 * 特色：新增報修並勾選「鎖定座位」時，自動將座位切換為 maintenance；
 *       結案後若無其他未結案鎖定單，自動恢復座位為 available。
 */
const express = require('express');
const db = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { isValidDateString } = require('../utils/pricing');

const router = express.Router();

const EQUIPMENT_LABELS = {
    ac: '冷氣空調',
    outlet: '電源插座',
    lamp: '照明檯燈',
    whiteboard: '白板／耗材',
    cleaning: '清潔排程',
    other: '其他設施'
};

// GET /api/maintenance — 取得報修與清潔清單
router.get('/', requireAuth, requireAdmin, async (req, res, next) => {
    try {
        const { status } = req.query;
        const params = [];
        let whereClause = '';
        if (status && status !== 'all') {
            params.push(status);
            whereClause = 'WHERE m.status = $1';
        }

        const result = await db.query(
            `SELECT m.*,
                    to_char(m.scheduled_date, 'YYYY-MM-DD') AS scheduled_date_str,
                    s.seat_code, s.name AS seat_name, s.status AS seat_status,
                    u.name AS reporter_name
             FROM maintenance_logs m
             LEFT JOIN seats s ON s.id = m.seat_id
             JOIN users u ON u.id = m.reported_by
             ${whereClause}
             ORDER BY
                CASE m.status WHEN 'in_progress' THEN 1 WHEN 'pending' THEN 2 ELSE 3 END,
                m.reported_at DESC`,
            params
        );

        return res.json({
            logs: result.rows.map((r) => ({
                ...r,
                equipment_label: EQUIPMENT_LABELS[r.equipment_type] || r.equipment_type
            }))
        });
    } catch (err) {
        return next(err);
    }
});

// POST /api/maintenance — 新增報修或清潔排程
router.post('/', requireAuth, requireAdmin, async (req, res, next) => {
    try {
        const seatId = req.body.seat_id ? parseInt(req.body.seat_id, 10) : null;
        const equipmentType = String(req.body.equipment_type || 'other');
        const title = String(req.body.title || '').trim();
        const description = String(req.body.description || '').trim();
        const severity = ['low', 'medium', 'high'].includes(req.body.severity) ? req.body.severity : 'medium';
        const lockSeat = Boolean(req.body.lock_seat) && seatId !== null;
        const scheduledDate = req.body.scheduled_date && isValidDateString(req.body.scheduled_date)
            ? req.body.scheduled_date
            : null;

        if (!EQUIPMENT_LABELS[equipmentType]) {
            return res.status(400).json({ error: '設備類型不正確。' });
        }
        if (!title) {
            return res.status(400).json({ error: '請填寫報修或清潔項目標題。' });
        }

        const log = await db.withTransaction(async (client) => {
            if (seatId !== null) {
                const seatCheck = await client.query('SELECT id FROM seats WHERE id = $1', [seatId]);
                if (seatCheck.rowCount === 0) {
                    const err = new Error('找不到指定的座位。');
                    err.status = 404;
                    throw err;
                }
            }

            const insertRes = await client.query(
                `INSERT INTO maintenance_logs (
                    seat_id, reported_by, equipment_type, title, description,
                    severity, status, lock_seat, scheduled_date
                 )
                 VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $8)
                 RETURNING *`,
                [seatId, req.user.id, equipmentType, title, description, severity, lockSeat, scheduledDate]
            );

            if (lockSeat && seatId !== null) {
                await client.query(`UPDATE seats SET status = 'maintenance' WHERE id = $1`, [seatId]);
            }

            return insertRes.rows[0];
        });

        return res.status(201).json({
            message: lockSeat
                ? '已新增報修單並同步將該座位鎖定為「維護中」。'
                : '已新增報修／清潔排程紀錄。',
            log: {
                ...log,
                equipment_label: EQUIPMENT_LABELS[log.equipment_type] || log.equipment_type
            }
        });
    } catch (err) {
        return next(err);
    }
});

// PATCH /api/maintenance/:id — 更新報修狀態並連動座位狀態
router.patch('/:id', requireAuth, requireAdmin, async (req, res, next) => {
    try {
        const logId = parseInt(req.params.id, 10);
        const { status, lock_seat } = req.body;
        if (!Number.isInteger(logId) || !['pending', 'in_progress', 'resolved'].includes(status)) {
            return res.status(400).json({ error: '參數錯誤，狀態僅支援 pending / in_progress / resolved。' });
        }

        const updated = await db.withTransaction(async (client) => {
            const existRes = await client.query('SELECT * FROM maintenance_logs WHERE id = $1 FOR UPDATE', [logId]);
            if (existRes.rowCount === 0) {
                const err = new Error('找不到此報修紀錄。');
                err.status = 404;
                throw err;
            }
            const current = existRes.rows[0];
            const nextLockSeat = lock_seat !== undefined ? Boolean(lock_seat) : current.lock_seat;

            const updateRes = await client.query(
                `UPDATE maintenance_logs
                 SET status = $1,
                     lock_seat = $2,
                     resolved_at = CASE WHEN $1 = 'resolved' THEN NOW() ELSE NULL END
                 WHERE id = $3
                 RETURNING *`,
                [status, nextLockSeat, logId]
            );
            const row = updateRes.rows[0];

            // 同步座位鎖定狀態
            if (row.seat_id !== null) {
                if (status !== 'resolved' && nextLockSeat) {
                    await client.query(`UPDATE seats SET status = 'maintenance' WHERE id = $1`, [row.seat_id]);
                } else {
                    const otherLocks = await client.query(
                        `SELECT COUNT(*)::int AS cnt FROM maintenance_logs
                         WHERE seat_id = $1 AND status IN ('pending', 'in_progress') AND lock_seat = TRUE AND id <> $2`,
                        [row.seat_id, logId]
                    );
                    if (otherLocks.rows[0].cnt === 0 && (current.lock_seat || nextLockSeat)) {
                        await client.query(`UPDATE seats SET status = 'available' WHERE id = $1`, [row.seat_id]);
                    }
                }
            }

            return row;
        });

        return res.json({
            message: status === 'resolved'
                ? '報修單已結案，若無其他鎖定工單已自動恢復座位開放。'
                : '已更新報修單處理狀態。',
            log: {
                ...updated,
                equipment_label: EQUIPMENT_LABELS[updated.equipment_type] || updated.equipment_type
            }
        });
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
