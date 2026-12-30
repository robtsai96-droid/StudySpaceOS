/**
 * 座位與即時時段可用性路由 (/api/seats)
 */
const express = require('express');
const db = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
    OPEN_HOUR,
    CLOSE_HOUR,
    CATEGORY_LABELS,
    isValidDateString,
    getTodayTaipei,
    addDays,
    toTaipeiTimestamptz
} = require('../utils/pricing');

const router = express.Router();

// GET /api/seats — 取得所有座位清單（可依 category / status 篩選）
router.get('/', async (req, res, next) => {
    try {
        const { category, status } = req.query;
        const conditions = [];
        const params = [];

        if (category && category !== 'all') {
            params.push(category);
            conditions.push(`category = $${params.length}`);
        }
        if (status && status !== 'all') {
            params.push(status);
            conditions.push(`status = $${params.length}`);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const result = await db.query(
            `SELECT s.*,
                    (SELECT COUNT(*)::int FROM maintenance_logs m
                     WHERE m.seat_id = s.id AND m.status IN ('pending', 'in_progress')) AS open_issue_count
             FROM seats s
             ${whereClause}
             ORDER BY s.sort_order ASC, s.id ASC`,
            params
        );

        const seats = result.rows.map((s) => ({
            ...s,
            category_label: CATEGORY_LABELS[s.category] || s.category
        }));

        return res.json({ seats });
    } catch (err) {
        return next(err);
    }
});

// GET /api/seats/availability?date=YYYY-MM-DD&category=all
// 取得指定日期的「座位 × 時段（08:00-22:00）」即時狀態網格
router.get('/availability', async (req, res, next) => {
    try {
        const date = req.query.date && isValidDateString(req.query.date)
            ? req.query.date
            : getTodayTaipei();
        const category = req.query.category || 'all';

        const seatParams = [];
        let seatWhere = '';
        if (category !== 'all' && CATEGORY_LABELS[category]) {
            seatParams.push(category);
            seatWhere = 'WHERE category = $1';
        }

        const seatsResult = await db.query(
            `SELECT id, seat_code, name, category, capacity, zone_label,
                    equipment_tags, status, description, sort_order
             FROM seats
             ${seatWhere}
             ORDER BY sort_order ASC, id ASC`,
            seatParams
        );

        const dayStart = toTaipeiTimestamptz(date, OPEN_HOUR);
        const dayEnd = toTaipeiTimestamptz(date, CLOSE_HOUR);

        const bookingsResult = await db.query(
            `SELECT b.id, b.booking_code, b.seat_id, b.status,
                    EXTRACT(HOUR FROM b.start_time AT TIME ZONE 'Asia/Taipei')::int AS start_hour,
                    EXTRACT(HOUR FROM b.end_time AT TIME ZONE 'Asia/Taipei')::int AS end_hour,
                    u.name AS member_name
             FROM bookings b
             JOIN users u ON u.id = b.user_id
             WHERE b.status IN ('confirmed', 'checked_in')
               AND b.start_time < $2::timestamptz
               AND b.end_time > $1::timestamptz`,
            [dayStart, dayEnd]
        );

        const bookingsBySeat = new Map();
        for (const b of bookingsResult.rows) {
            if (!bookingsBySeat.has(b.seat_id)) {
                bookingsBySeat.set(b.seat_id, []);
            }
            bookingsBySeat.get(b.seat_id).push(b);
        }

        const hours = [];
        for (let h = OPEN_HOUR; h < CLOSE_HOUR; h += 1) {
            hours.push(h);
        }

        const seats = seatsResult.rows.map((seat) => {
            const seatBookings = bookingsBySeat.get(seat.id) || [];
            const slots = hours.map((h) => {
                if (seat.status === 'maintenance') {
                    return { hour: h, status: 'maintenance' };
                }
                const hit = seatBookings.find((b) => h >= b.start_hour && h < b.end_hour);
                if (hit) {
                    return {
                        hour: h,
                        status: 'booked',
                        booking_code: hit.booking_code,
                        booking_status: hit.status
                    };
                }
                return { hour: h, status: 'available' };
            });

            return {
                ...seat,
                category_label: CATEGORY_LABELS[seat.category] || seat.category,
                slots
            };
        });

        return res.json({
            date,
            openHour: OPEN_HOUR,
            closeHour: CLOSE_HOUR,
            hours,
            seats
        });
    } catch (err) {
        return next(err);
    }
});

// GET /api/seats/week-summary?startDate=YYYY-MM-DD&category=all
// 取得連續 7 日的週曆網格摘要（每日各時段可預約座位數）
router.get('/week-summary', async (req, res, next) => {
    try {
        const startDate = req.query.startDate && isValidDateString(req.query.startDate)
            ? req.query.startDate
            : getTodayTaipei();
        const category = req.query.category || 'all';

        const seatParams = [];
        let seatWhere = "WHERE status = 'available'";
        if (category !== 'all' && CATEGORY_LABELS[category]) {
            seatParams.push(category);
            seatWhere += ` AND category = $${seatParams.length}`;
        }

        const seatCountRes = await db.query(
            `SELECT COUNT(*)::int AS total_open FROM seats ${seatWhere}`,
            seatParams
        );
        const totalOpenSeats = seatCountRes.rows[0].total_open;

        const rangeStart = toTaipeiTimestamptz(startDate, 0);
        const endDate = addDays(startDate, 7);
        const rangeEnd = toTaipeiTimestamptz(endDate, 0);

        const bookingParams = [rangeStart, rangeEnd];
        let catFilter = '';
        if (category !== 'all' && CATEGORY_LABELS[category]) {
            bookingParams.push(category);
            catFilter = `AND s.category = $${bookingParams.length}`;
        }

        const bookingRes = await db.query(
            `SELECT to_char(b.start_time AT TIME ZONE 'Asia/Taipei', 'YYYY-MM-DD') AS date_str,
                    COUNT(*)::int AS booking_count,
                    COALESCE(SUM(b.duration_hours), 0)::float AS booked_hours
             FROM bookings b
             JOIN seats s ON s.id = b.seat_id
             WHERE b.status IN ('confirmed', 'checked_in', 'completed')
               AND b.start_time >= $1::timestamptz
               AND b.start_time < $2::timestamptz
               AND s.status = 'available'
               ${catFilter}
             GROUP BY date_str`,
            bookingParams
        );

        const map = new Map(bookingRes.rows.map((r) => [r.date_str, r]));
        const totalCapacityHours = totalOpenSeats * (CLOSE_HOUR - OPEN_HOUR);

        const days = [];
        for (let i = 0; i < 7; i += 1) {
            const d = addDays(startDate, i);
            const stat = map.get(d);
            const bookedHours = stat ? stat.booked_hours : 0;
            const utilization = totalCapacityHours > 0
                ? Math.min(100, Math.round((bookedHours / totalCapacityHours) * 100))
                : 0;
            days.push({
                date: d,
                bookingCount: stat ? stat.booking_count : 0,
                bookedHours,
                totalCapacityHours,
                utilization,
                totalOpenSeats
            });
        }

        return res.json({ startDate, days });
    } catch (err) {
        return next(err);
    }
});

// PATCH /api/seats/:id/status — 管理員切換座位狀態（available / maintenance）
router.patch('/:id/status', requireAuth, requireAdmin, async (req, res, next) => {
    try {
        const seatId = parseInt(req.params.id, 10);
        const { status } = req.body;
        if (!Number.isInteger(seatId) || !['available', 'maintenance'].includes(status)) {
            return res.status(400).json({ error: '參數錯誤，狀態僅支援 available 或 maintenance。' });
        }

        const result = await db.query(
            `UPDATE seats SET status = $1 WHERE id = $2 RETURNING *`,
            [status, seatId]
        );
        if (result.rowCount === 0) {
            return res.status(404).json({ error: '找不到指定的座位。' });
        }

        return res.json({
            message: status === 'maintenance' ? '已將座位設為維護中，前台將自動鎖定。' : '座位已恢復開放預約。',
            seat: result.rows[0]
        });
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
