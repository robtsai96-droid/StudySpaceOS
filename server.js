/**
 * StudySpace OS — 社區共享空間／預約制自習室管理系統
 * Express 主伺服器進入點 (server.js)
 */
require('dotenv').config();
const path = require('path');
const express = require('express');
const db = require('./src/config/db');

const authRoutes = require('./src/routes/auth');
const seatRoutes = require('./src/routes/seats');
const pricingRoutes = require('./src/routes/pricing');
const bookingRoutes = require('./src/routes/bookings');
const maintenanceRoutes = require('./src/routes/maintenance');
const adminRoutes = require('./src/routes/admin');

const app = express();
const PORT = Number(process.env.PORT || 3000);

// 基礎中介層
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// 靜態資源服務（純 HTML5 + CSS3 + Vanilla JS 前端）
app.use(express.static(path.join(__dirname, 'public')));

// 健康檢查端點（含資料庫連線測試）
app.get('/api/health', async (req, res) => {
    try {
        await db.query('SELECT 1');
        return res.json({ status: 'ok', database: 'connected', service: 'StudySpace OS' });
    } catch (err) {
        return res.status(503).json({ status: 'error', database: 'disconnected', message: err.message });
    }
});

// RESTful API 路由掛載
app.use('/api/auth', authRoutes);
app.use('/api/seats', seatRoutes);
app.use('/api/pricing', pricingRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/maintenance', maintenanceRoutes);
app.use('/api/admin', adminRoutes);

// 未知 API 404 處理
app.use('/api/*', (req, res) => {
    return res.status(404).json({ error: `找不到 API 端點：${req.method} ${req.originalUrl}` });
});

// 全域統一錯誤處理中介層
app.use((err, req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) {
        console.error('[SERVER ERROR]', err);
    }
    return res.status(status).json({
        error: err.message || '伺服器發生未預期的錯誤，請稍後再試。'
    });
});

// 啟動伺服器
const server = app.listen(PORT, () => {
    console.log('\n=================================================');
    console.log('  StudySpace OS 社區共享空間／預約制自習室管理系統');
    console.log(`  伺服器已啟動：http://localhost:${PORT}`);
    console.log('  預設頁面：');
    console.log(`    首頁／預約：http://localhost:${PORT}/booking.html`);
    console.log(`    會員登入　：http://localhost:${PORT}/login.html`);
    console.log(`    管理後台　：http://localhost:${PORT}/admin.html`);
    console.log('=================================================\n');
});

// 優雅關閉連線池
process.on('SIGINT', () => {
    console.log('\n正在關閉 StudySpace OS 伺服器...');
    server.close(async () => {
        await db.pool.end().catch(() => {});
        process.exit(0);
    });
});
