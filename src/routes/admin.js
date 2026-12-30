/**
 * 後台營運管理儀表板統計路由 (/api/admin)
 */
const express = require('express');
const db = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { OPEN_HOUR, CLOSE_HOUR } = require('../utils/pricing');

const router = express.Router();

// GET /api/admin/dashboard — 今日營運總覽 KPI 與近 7 日營收趨勢
router.get('/dashboard', requireAuth, requireAdmin, async (req, res, next) => {
    try {
        const [
            todayBookingRes,
            occupancyRes,
            todayRevenueRes,
            maintenanceRes,
            weeklyRes,
            categoryRes
        ] = await Promise.all([
            // 1. 今日總預約人次與各狀態統計
            db.query(`
                SELECT
                    COUNT(*) FILTER (WHERE status <> 'cancelled')::int AS total_active,
                    COUNT(*) FILTER (WHERE status = 'checked_in')::int AS checked_in_count,
                    COUNT(*) FILTER (WHERE status = 'confirmed')::int AS confirmed_count,
                    COUNT(*) FILTER (WHERE status = 'no_show')::int AS no_show_count,
                    COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_count,
                    COALESCE(SUM(duration_hours) FILTER (WHERE status IN ('confirmed', 'checked_in', 'completed')), 0)::float AS today_booked_hours
                FROM bookings
                WHERE (start_time AT TIME ZONE 'Asia/Taipei')::date = (NOW() AT TIME ZONE 'Asia/Taipei')::date
            `),
            // 2. 目前座位狀態與即時佔用數
            db.query(`
                SELECT
                    COUNT(*)::int AS total_seats,
                    COUNT(*) FILTER (WHERE status = 'available')::int AS open_seats,
                    COUNT(*) FILTER (WHERE status = 'maintenance')::int AS maintenance_seats,
                    (
                        SELECT COUNT(DISTINCT seat_id)::int
                        FROM bookings
                        WHERE status IN ('checked_in', 'confirmed')
                          AND start_time <= NOW()
                          AND end_time > NOW()
                    ) AS occupied_now
                FROM seats
            `),
            // 3. 今日預估營收（單次預約 + 今日時數包／月票購買）
            db.query(`
                SELECT
                    COALESCE((
                        SELECT SUM(total_amount)::int FROM bookings
                        WHERE (start_time AT TIME ZONE 'Asia/Taipei')::date = (NOW() AT TIME ZONE 'Asia/Taipei')::date
                          AND status IN ('confirmed', 'checked_in', 'completed')
                    ), 0) AS booking_revenue,
                    COALESCE((
                        SELECT SUM(price_paid)::int FROM package_purchases
                        WHERE (purchased_at AT TIME ZONE 'Asia/Taipei')::date = (NOW() AT TIME ZONE 'Asia/Taipei')::date
                    ), 0) AS package_revenue
            `),
            // 4. 待處理報修數
            db.query(`
                SELECT
                    COUNT(*) FILTER (WHERE status IN ('pending', 'in_progress'))::int AS pending_count,
                    COUNT(*) FILTER (WHERE status = 'pending')::int AS new_count,
                    COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress_count
                FROM maintenance_logs
            `),
            // 5. 近 7 日營收與預約人次趨勢
            db.query(`
                WITH days AS (
                    SELECT generate_series(
                        (NOW() AT TIME ZONE 'Asia/Taipei')::date - 6,
                        (NOW() AT TIME ZONE 'Asia/Taipei')::date,
                        interval '1 day'
                    )::date AS d
                )
                SELECT
                    to_char(days.d, 'MM/DD') AS label,
                    to_char(days.d, 'YYYY-MM-DD') AS date_str,
                    COUNT(b.id) FILTER (WHERE b.status IN ('confirmed', 'checked_in', 'completed'))::int AS bookings,
                    COALESCE(SUM(b.total_amount) FILTER (WHERE b.status IN ('confirmed', 'checked_in', 'completed')), 0)::int AS revenue
                FROM days
                LEFT JOIN bookings b
                    ON (b.start_time AT TIME ZONE 'Asia/Taipei')::date = days.d
                GROUP BY days.d
                ORDER BY days.d ASC
            `),
            // 6. 近 7 日各座位類型熱度統計
            db.query(`
                SELECT s.category,
                       COUNT(b.id) FILTER (WHERE b.status IN ('confirmed', 'checked_in', 'completed'))::int AS bookings,
                       COALESCE(SUM(b.duration_hours) FILTER (WHERE b.status IN ('confirmed', 'checked_in', 'completed')), 0)::float AS hours
                FROM seats s
                LEFT JOIN bookings b
                    ON b.seat_id = s.id
                   AND (b.start_time AT TIME ZONE 'Asia/Taipei')::date >= (NOW() AT TIME ZONE 'Asia/Taipei')::date - 6
                GROUP BY s.category
                ORDER BY hours DESC
            `)
        ]);

        const tb = todayBookingRes.rows[0];
        const occ = occupancyRes.rows[0];
        const rev = todayRevenueRes.rows[0];
        const maint = maintenanceRes.rows[0];

        const dailyCapacityHours = occ.open_seats * (CLOSE_HOUR - OPEN_HOUR);
        const currentOccupancyRate = occ.open_seats > 0
            ? Math.min(100, Math.round((occ.occupied_now / occ.open_seats) * 100))
            : 0;
        const todaySlotUtilization = dailyCapacityHours > 0
            ? Math.min(100, Math.round((tb.today_booked_hours / dailyCapacityHours) * 100))
            : 0;

        return res.json({
            kpis: {
                todayTotalBookings: tb.total_active,
                checkedInCount: tb.checked_in_count,
                confirmedCount: tb.confirmed_count,
                noShowCount: tb.no_show_count,
                cancelledCount: tb.cancelled_count,
                currentOccupancyRate,
                todaySlotUtilization,
                occupiedNow: occ.occupied_now,
                openSeats: occ.open_seats,
                maintenanceSeats: occ.maintenance_seats,
                totalSeats: occ.total_seats,
                todayBookingRevenue: rev.booking_revenue,
                todayPackageRevenue: rev.package_revenue,
                todayEstimatedRevenue: rev.booking_revenue + rev.package_revenue,
                pendingMaintenanceCount: maint.pending_count,
                newMaintenanceCount: maint.new_count,
                inProgressMaintenanceCount: maint.in_progress_count
            },
            weeklyTrend: weeklyRes.rows,
            categoryStats: categoryRes.rows
        });
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
