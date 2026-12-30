/**
 * 認證路由 (/api/auth)
 */
const express = require('express');
const db = require('../config/db');
const { hashPassword, verifyPassword } = require('../utils/password');
const { signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

function sanitizeUser(row) {
    return {
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone || '',
        role: row.role,
        remaining_hours: Number(row.remaining_hours || 0),
        monthly_pass_until: row.monthly_pass_until || null
    };
}

// POST /api/auth/register — 會員註冊
router.post('/register', async (req, res, next) => {
    try {
        const name = String(req.body.name || '').trim();
        const email = String(req.body.email || '').trim().toLowerCase();
        const phone = String(req.body.phone || '').trim();
        const password = String(req.body.password || '');

        if (!name || name.length > 80) {
            return res.status(400).json({ error: '請輸入有效的姓名（80 字以內）。' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ error: '請輸入正確的 Email 格式。' });
        }
        if (password.length < 6) {
            return res.status(400).json({ error: '密碼長度至少需要 6 個字元。' });
        }

        const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
        if (existing.rowCount > 0) {
            return res.status(409).json({ error: '此 Email 已經註冊過，請直接登入。' });
        }

        const passwordHash = hashPassword(password);
        const inserted = await db.query(
            `INSERT INTO users (name, email, password_hash, phone, role, remaining_hours)
             VALUES ($1, $2, $3, $4, 'member', 0.00)
             RETURNING id, name, email, phone, role, remaining_hours,
                       to_char(monthly_pass_until, 'YYYY-MM-DD') AS monthly_pass_until`,
            [name, email, passwordHash, phone]
        );

        const user = sanitizeUser(inserted.rows[0]);
        const token = signToken({ userId: user.id, role: user.role });

        return res.status(201).json({
            message: '註冊成功！歡迎使用 StudySpace OS。',
            token,
            user
        });
    } catch (err) {
        return next(err);
    }
});

// POST /api/auth/login — 會員／管理員登入
router.post('/login', async (req, res, next) => {
    try {
        const email = String(req.body.email || '').trim().toLowerCase();
        const password = String(req.body.password || '');

        if (!email || !password) {
            return res.status(400).json({ error: '請輸入 Email 與密碼。' });
        }

        const result = await db.query(
            `SELECT id, name, email, phone, role, password_hash, remaining_hours,
                    to_char(monthly_pass_until, 'YYYY-MM-DD') AS monthly_pass_until,
                    is_active
             FROM users
             WHERE email = $1`,
            [email]
        );

        if (result.rowCount === 0) {
            return res.status(401).json({ error: '帳號或密碼錯誤。' });
        }

        const row = result.rows[0];
        if (!row.is_active) {
            return res.status(403).json({ error: '此帳號目前已被停用，請洽管理員。' });
        }

        if (!verifyPassword(password, row.password_hash)) {
            return res.status(401).json({ error: '帳號或密碼錯誤。' });
        }

        const user = sanitizeUser(row);
        const token = signToken({ userId: user.id, role: user.role });

        return res.json({
            message: '登入成功。',
            token,
            user
        });
    } catch (err) {
        return next(err);
    }
});

// GET /api/auth/me — 取得當前登入者資訊與最新時數餘額
router.get('/me', requireAuth, async (req, res) => {
    return res.json({ user: sanitizeUser(req.user) });
});

module.exports = router;
