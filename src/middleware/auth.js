/**
 * 輕量 JWT (HS256) 簽發、驗證與角色權限中介層
 * 使用 Node.js 內建 crypto，避免額外依賴問題。
 */
const crypto = require('crypto');
const db = require('../config/db');

const JWT_SECRET = process.env.JWT_SECRET || 'studyspace-os-dev-secret-change-in-production';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 天

function base64UrlEncode(input) {
    return Buffer.from(input)
        .toString('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
}

function base64UrlDecode(str) {
    let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) base64 += '=';
    return Buffer.from(base64, 'base64').toString('utf8');
}

function signToken(payload) {
    const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const now = Math.floor(Date.now() / 1000);
    const body = base64UrlEncode(
        JSON.stringify({
            ...payload,
            iat: now,
            exp: now + TOKEN_TTL_SECONDS
        })
    );
    const signature = crypto
        .createHmac('sha256', JWT_SECRET)
        .update(`${header}.${body}`)
        .digest('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
    return `${header}.${body}.${signature}`;
}

function verifyToken(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;

    const expectedSig = crypto
        .createHmac('sha256', JWT_SECRET)
        .update(`${header}.${body}`)
        .digest('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return null;
    }

    try {
        const decoded = JSON.parse(base64UrlDecode(body));
        if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
            return null;
        }
        return decoded;
    } catch {
        return null;
    }
}

function extractToken(req) {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
        return authHeader.slice(7).trim();
    }
    return null;
}

async function requireAuth(req, res, next) {
    try {
        const token = extractToken(req);
        const decoded = verifyToken(token);
        if (!decoded || !decoded.userId) {
            return res.status(401).json({ error: '尚未登入或登入憑證已過期，請重新登入。' });
        }

        const result = await db.query(
            `SELECT id, name, email, phone, role, remaining_hours,
                    to_char(monthly_pass_until, 'YYYY-MM-DD') AS monthly_pass_until,
                    is_active
             FROM users WHERE id = $1`,
            [decoded.userId]
        );
        if (result.rowCount === 0 || !result.rows[0].is_active) {
            return res.status(401).json({ error: '帳號不存在或已被停用。' });
        }

        req.user = {
            ...result.rows[0],
            remaining_hours: Number(result.rows[0].remaining_hours)
        };
        return next();
    } catch (err) {
        return next(err);
    }
}

function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') {
        return res.status(403).json({ error: '權限不足，此操作僅限管理員執行。' });
    }
    return next();
}

module.exports = {
    signToken,
    verifyToken,
    requireAuth,
    requireAdmin
};
