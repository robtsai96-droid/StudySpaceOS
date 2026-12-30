/**
 * 預約、試算、取消與報到管理路由 (/api/bookings)
 * 核心亮點：PostgreSQL Transaction + SELECT FOR UPDATE + EXCLUDE USING gist 防重複預約
 */
const express = require('express');
const db = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
    CATEGORY_LABELS,
    isValidDateString,
    toTaipeiTimestamptz,
    calculateBookingPrice,
    generateBookingCode
} = require('../utils/pricing');

const router = express.Router();

const BOOKING_SELECT = `
    SELECT b.id, b.booking_code, b.user_id, b.seat_id,
           b.start_time, b.end_time,
           to_char(b.start_time AT TIME ZONE 'Asia/Taipei', 'YYYY-MM-DD') AS date_str,
           EXTRACT(HOUR FROM b.start_time AT TIME ZONE 'Asia/Taipei')::int AS start_hour,
           EXTRACT(HOUR FROM b.end_time AT TIME ZONE 'Asia/Taipei')::int AS end_hour,
           b.duration_hours::float AS duration_hours,
           b.billing_type,
           b.peak_hours::float AS peak_hours,
           b.off_peak_hours::float AS off_peak_hours,
           b.unit_summary, b.total_amount,
           b.hours_deducted::float AS hours_deducted,
           b.status, b.note, b.checked_in_at, b.created_at,
           s.seat_code, s.name AS seat_name, s.category, s.zone_label,
           u.name AS member_name, u.email AS member_email, u.phone AS member_phone
    FROM bookings b
    JOIN seats s ON s.id = b.seat_id
    JOIN users u ON u.id = b.user_id
`;

// POST /api/bookings/estimate — 即時動態費率試算
router.post('/estimate', async (req, res, next) => {
    try {
        const seatId = parseInt(req.body.seatId, 10);
        const { startHour, endHour, billingType = 'single' } = req.body;
        if (!Number.isInteger(seatId)) {
            return res.status(400).json({ error: '請先選擇座位。' });
        }

        const seatRes = await db.query('SELECT id, seat_code, name, category, status FROM seats WHERE id = $1', [seatId]);
        if (seatRes.rowCount === 0) {
            return res.status(404).json({ error: '找不到指定的座位。' });
        }
        const seat = seatRes.rows[0];

        const rulesRes = await db.query('SELECT * FROM pricing_rules WHERE category = $1', [seat.category]);
        const estimate = calculateBookingPrice({
            category: seat.category,
            startHour,
            endHour,
            rules: rulesRes.rows,
            billingType
        });

        return res.json({
            seat: {
                id: seat.id,
                seat_code: seat.seat_code,
                name: seat.name,
                category: seat.category,
                category_label: CATEGORY_LABELS[seat.category] || seat.category,
                status: seat.status
            },
            estimate
        });
    } catch (err) {
        return next(err);
    }
});

// POST /api/bookings — 建立預約（嚴格 Transaction + 鎖定座位 + 重疊檢查 + 原子扣抵）
router.post('/', requireAuth, async (req, res, next) => {
    try {
        const seatId = parseInt(req.body.seatId, 10);
        const date = String(req.body.date || '').trim();
        const startHour = parseInt(req.body.startHour, 10);
        const endHour = parseInt(req.body.endHour, 10);
        const billingType = String(req.body.billingType || 'single');
        const note = String(req.body.note || '').trim().slice(0, 200);

        if (!Number.isInteger(seatId)) {
            return res.status(400).json({ error: '請選擇有效座位。' });
        }
        if (!isValidDateString(date)) {
            return res.status(400).json({ error: '請選擇有效的預約日期（YYYY-MM-DD）。' });
        }
        if (!['single', 'hours_pack', 'monthly_pass'].includes(billingType)) {
            return res.status(400).json({ error: '不支援的計費方式。' });
        }

        const startTs = toTaipeiTimestamptz(date, startHour);
        const endTs = toTaipeiTimestamptz(date, endHour);

        const created = await db.withTransaction(async (client) => {
            // 1. 鎖定該座位資料列，避免兩個請求同時通過檢查
            const seatRes = await client.query(
                `SELECT id, seat_code, name, category, status FROM seats WHERE id = $1 FOR UPDATE`,
                [seatId]
            );
            if (seatRes.rowCount === 0) {
                const err = new Error('找不到指定的座位。');
                err.status = 404;
                throw err;
            }
            const seat = seatRes.rows[0];

            if (seat.status === 'maintenance') {
                const err = new Error(`座位「${seat.seat_code} ${seat.name}」目前維護中，暫停開放預約。`);
                err.status = 409;
                throw err;
            }

            // 2. 明確檢查是否有重疊的有效預約（搭配資料庫層 EXCLUDE USING gist 雙重防護）
            const conflictRes = await client.query(
                `SELECT booking_code,
                        to_char(start_time AT TIME ZONE 'Asia/Taipei', 'HH24:MI') AS st,
                        to_char(end_time AT TIME ZONE 'Asia/Taipei', 'HH24:MI') AS et
                 FROM bookings
                 WHERE seat_id = $1
                   AND status IN ('confirmed', 'checked_in')
                   AND start_time < $3::timestamptz
                   AND end_time > $2::timestamptz
                 LIMIT 1`,
                [seatId, startTs, endTs]
            );
            if (conflictRes.rowCount > 0) {
                const c = conflictRes.rows[0];
                const err = new Error(`預約時段衝突！該座位在 ${c.st}–${c.et} 已被預約（單號 ${c.booking_code}），請重新選擇時段。`);
                err.status = 409;
                throw err;
            }

            // 3. 讀取費率規則並於交易內重新試算，不信任前端傳來的金額
            const rulesRes = await client.query(
                `SELECT * FROM pricing_rules WHERE category = $1`,
                [seat.category]
            );
            const pricing = calculateBookingPrice({
                category: seat.category,
                startHour,
                endHour,
                rules: rulesRes.rows,
                billingType
            });

            // 4. 鎖定會員資料列並進行時數包／月票資格檢查與扣抵
            const userRes = await client.query(
                `SELECT id, remaining_hours, to_char(monthly_pass_until, 'YYYY-MM-DD') AS monthly_pass_until
                 FROM users WHERE id = $1 FOR UPDATE`,
                [req.user.id]
            );
            const userRow = userRes.rows[0];
            let updatedRemainingHours = Number(userRow.remaining_hours);

            if (billingType === 'hours_pack') {
                if (updatedRemainingHours < pricing.durationHours) {
                    const err = new Error(
                        `時數包餘額不足（剩餘 ${updatedRemainingHours.toFixed(1)}h，需要 ${pricing.durationHours.toFixed(1)}h）。請改用單次計費或先儲值時數包。`
                    );
                    err.status = 400;
                    throw err;
                }
                updatedRemainingHours -= pricing.durationHours;
                await client.query(
                    `UPDATE users SET remaining_hours = $1 WHERE id = $2`,
                    [updatedRemainingHours, req.user.id]
                );
            } else if (billingType === 'monthly_pass') {
                if (seat.category === 'pod') {
                    const err = new Error('月票方案適用於安靜個人席、靠窗插座席與雙人討論桌；獨立包廂請改用單次計費或時數包扣抵。');
                    err.status = 400;
                    throw err;
                }
                if (!userRow.monthly_pass_until || userRow.monthly_pass_until < date) {
                    const err = new Error('您的月票尚未開通或於該預約日期已逾期，請改用其他計費方式。');
                    err.status = 400;
                    throw err;
                }
                const dailyPassCheck = await client.query(
                    `SELECT COUNT(*)::int AS cnt FROM bookings
                     WHERE user_id = $1
                       AND billing_type = 'monthly_pass'
                       AND status IN ('confirmed', 'checked_in', 'completed')
                       AND (start_time AT TIME ZONE 'Asia/Taipei')::date = $2::date`,
                    [req.user.id, date]
                );
                if (dailyPassCheck.rows[0].cnt >= 1) {
                    const err = new Error('月票方案每日限預約 1 筆時段，該日已使用完畢。');
                    err.status = 400;
                    throw err;
                }
            }

            // 5. 寫入預約紀錄
            const bookingCode = generateBookingCode();
            const insertRes = await client.query(
                `INSERT INTO bookings (
                    booking_code, user_id, seat_id, start_time, end_time,
                    duration_hours, billing_type, peak_hours, off_peak_hours,
                    unit_summary, total_amount, hours_deducted, status, note
                 )
                 VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz,
                         $6, $7, $8, $9, $10, $11, $12, 'confirmed', $13)
                 RETURNING id`,
                [
                    bookingCode,
                    req.user.id,
                    seatId,
                    startTs,
                    endTs,
                    pricing.durationHours,
                    billingType,
                    pricing.peakHours,
                    pricing.offPeakHours,
                    pricing.unitSummary,
                    pricing.totalAmount,
                    pricing.hoursDeducted,
                    note
                ]
            );

            const fullRes = await client.query(`${BOOKING_SELECT} WHERE b.id = $1`, [insertRes.rows[0].id]);
            return {
                booking: fullRes.rows[0],
                remaining_hours: updatedRemainingHours,
                monthly_pass_until: userRow.monthly_pass_until
            };
        });

        return res.status(201).json({
            message: `預約成功！單號 ${created.booking.booking_code}`,
            ...created
        });
    } catch (err) {
        // PostgreSQL exclusion_violation (23P01) = EXCLUDE USING gist 偵測到時間範圍重疊
        if (err.code === '23P01') {
            return res.status(409).json({
                error: '此座位在您選擇的時段剛剛被其他會員預約完成（資料庫防重疊鎖定），請重新選擇其他時段。'
            });
        }
        return next(err);
    }
});

// GET /api/bookings/my — 查詢當前登入會員的預約紀錄
router.get('/my', requireAuth, async (req, res, next) => {
    try {
        const result = await db.query(
            `${BOOKING_SELECT}
             WHERE b.user_id = $1
             ORDER BY b.start_time DESC, b.id DESC`,
            [req.user.id]
        );
        return res.json({
            bookings: result.rows.map((r) => ({
                ...r,
                category_label: CATEGORY_LABELS[r.category] || r.category
            }))
        });
    } catch (err) {
        return next(err);
    }
});

// GET /api/bookings — 管理員查詢所有預約紀錄（支援日期、狀態、關鍵字篩選）
router.get('/', requireAuth, requireAdmin, async (req, res, next) => {
    try {
        const { date, status, search } = req.query;
        const conditions = [];
        const params = [];

        if (date && isValidDateString(date)) {
            params.push(date);
            conditions.push(`(b.start_time AT TIME ZONE 'Asia/Taipei')::date = $${params.length}::date`);
        }
        if (status && status !== 'all') {
            params.push(status);
            conditions.push(`b.status = $${params.length}`);
        }
        if (search && String(search).trim()) {
            params.push(`%${String(search).trim()}%`);
            const idx = params.length;
            conditions.push(`(b.booking_code ILIKE $${idx} OR u.name ILIKE $${idx} OR u.email ILIKE $${idx} OR s.seat_code ILIKE $${idx} OR s.name ILIKE $${idx})`);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const result = await db.query(
            `${BOOKING_SELECT}
             ${whereClause}
             ORDER BY b.start_time DESC, b.id DESC
             LIMIT 200`,
            params
        );

        return res.json({
            bookings: result.rows.map((r) => ({
                ...r,
                category_label: CATEGORY_LABELS[r.category] || r.category
            }))
        });
    } catch (err) {
        return next(err);
    }
});

// PATCH /api/bookings/:id/cancel — 取消預約（本人或管理員；若為時數包自動退還時數）
router.patch('/:id/cancel', requireAuth, async (req, res, next) => {
    try {
        const bookingId = parseInt(req.params.id, 10);
        if (!Number.isInteger(bookingId)) {
            return res.status(400).json({ error: '預約 ID 不合法。' });
        }

        const result = await db.withTransaction(async (client) => {
            const existingRes = await client.query(
                `SELECT * FROM bookings WHERE id = $1 FOR UPDATE`,
                [bookingId]
            );
            if (existingRes.rowCount === 0) {
                const err = new Error('找不到此預約紀錄。');
                err.status = 404;
                throw err;
            }
            const booking = existingRes.rows[0];

            if (req.user.role !== 'admin' && booking.user_id !== req.user.id) {
                const err = new Error('您沒有權限取消他人的預約。');
                err.status = 403;
                throw err;
            }
            if (!['confirmed', 'checked_in'].includes(booking.status)) {
                const err = new Error('此筆預約目前的狀態無法取消。');
                err.status = 400;
                throw err;
            }

            await client.query(
                `UPDATE bookings SET status = 'cancelled' WHERE id = $1`,
                [bookingId]
            );

            let refundedHours = 0;
            if (booking.billing_type === 'hours_pack' && Number(booking.hours_deducted) > 0) {
                refundedHours = Number(booking.hours_deducted);
                await client.query(
                    `UPDATE users SET remaining_hours = remaining_hours + $1 WHERE id = $2`,
                    [refundedHours, booking.user_id]
                );
            }

            const updatedRes = await client.query(`${BOOKING_SELECT} WHERE b.id = $1`, [bookingId]);
            return { booking: updatedRes.rows[0], refundedHours };
        });

        const refundText = result.refundedHours > 0 ? `，已退還 ${result.refundedHours.toFixed(1)} 小時至時數包` : '';
        return res.json({
            message: `已取消預約 ${result.booking.booking_code}${refundText}。`,
            ...result
        });
    } catch (err) {
        return next(err);
    }
});

// PATCH /api/bookings/:id/status — 管理員操作報到、完成、逾期未到
router.patch('/:id/status', requireAuth, requireAdmin, async (req, res, next) => {
    try {
        const bookingId = parseInt(req.params.id, 10);
        const { status } = req.body;
        if (!Number.isInteger(bookingId) || !['checked_in', 'completed', 'no_show', 'cancelled'].includes(status)) {
            return res.status(400).json({ error: '參數錯誤，狀態僅支援 checked_in / completed / no_show / cancelled。' });
        }

        const result = await db.withTransaction(async (client) => {
            const existingRes = await client.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [bookingId]);
            if (existingRes.rowCount === 0) {
                const err = new Error('找不到此預約紀錄。');
                err.status = 404;
                throw err;
            }
            const booking = existingRes.rows[0];

            if (status === 'checked_in') {
                await client.query(
                    `UPDATE bookings SET status = 'checked_in', checked_in_at = NOW() WHERE id = $1`,
                    [bookingId]
                );
            } else if (status === 'cancelled' && booking.status !== 'cancelled') {
                await client.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [bookingId]);
                if (booking.billing_type === 'hours_pack' && Number(booking.hours_deducted) > 0) {
                    await client.query(
                        `UPDATE users SET remaining_hours = remaining_hours + $1 WHERE id = $2`,
                        [Number(booking.hours_deducted), booking.user_id]
                    );
                }
            } else {
                await client.query(`UPDATE bookings SET status = $1 WHERE id = $2`, [status, bookingId]);
            }

            const updatedRes = await client.query(`${BOOKING_SELECT} WHERE b.id = $1`, [bookingId]);
            return updatedRes.rows[0];
        });

        const labelMap = {
            checked_in: '已完成報到（Check-in）',
            completed: '已標記為完成離座',
            no_show: '已標記為逾期未到',
            cancelled: '已取消預約'
        };
        return res.json({
            message: `單號 ${result.booking_code} ${labelMap[status]}。`,
            booking: result
        });
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
