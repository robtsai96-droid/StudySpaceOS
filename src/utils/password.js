/**
 * 密碼雜湊工具（使用 Node.js 內建 crypto PBKDF2-SHA256，免編譯原生套件）
 * 格式：pbkdf2_sha256$<iterations>$<saltHex>$<hashHex>
 */
const crypto = require('crypto');

const ITERATIONS = 100000;
const KEY_LENGTH = 32;
const DIGEST = 'sha256';

function hashPassword(password) {
    const salt = crypto.randomBytes(16);
    const derived = crypto.pbkdf2Sync(String(password), salt, ITERATIONS, KEY_LENGTH, DIGEST);
    return `pbkdf2_sha256$${ITERATIONS}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

function verifyPassword(password, storedHash) {
    if (!storedHash || typeof storedHash !== 'string') return false;
    const parts = storedHash.split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;

    const iterations = parseInt(parts[1], 10);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    if (!Number.isInteger(iterations) || iterations <= 0 || !saltHex || !expectedHex) {
        return false;
    }

    const salt = Buffer.from(saltHex, 'hex');
    const derived = crypto.pbkdf2Sync(String(password), salt, iterations, KEY_LENGTH, DIGEST);
    const expected = Buffer.from(expectedHex, 'hex');

    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
}

module.exports = {
    hashPassword,
    verifyPassword
};
