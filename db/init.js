/**
 * StudySpace OS — 自動建表與測試資料匯入腳本
 * 使用方式：
 *   npm run db:init          -> 建立資料表並匯入測試資料（重複執行安全）
 *   npm run db:reset         -> 清空所有資料表並重新建表與匯入測試資料
 * 優點：透過 Node.js pg 套件直接執行 SQL，Windows 不必額外設定 psql 環境變數。
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const shouldReset = process.argv.includes('--reset');

function isLocalUrl(url = '') {
    return /localhost|127\.0\.0\.1/i.test(url);
}

function buildAdminConfig(databaseOverride) {
    if (process.env.DATABASE_URL) {
        const sslOpt = isLocalUrl(process.env.DATABASE_URL) ? {} : { ssl: { rejectUnauthorized: false } };
        if (!databaseOverride) {
            return { connectionString: process.env.DATABASE_URL, ...sslOpt };
        }
        const url = new URL(process.env.DATABASE_URL);
        url.pathname = `/${databaseOverride}`;
        return { connectionString: url.toString(), ...sslOpt };
    }
    return {
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || 5432),
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || '',
        database: databaseOverride || process.env.DB_NAME || 'studyspace_os'
    };
}

async function ensureDatabaseExists(targetDb) {
    if (!/^[a-zA-Z0-9_]+$/.test(targetDb)) {
        throw new Error(`資料庫名稱不合法：${targetDb}`);
    }
    const adminClient = new Client(buildAdminConfig('postgres'));
    try {
        await adminClient.connect();
        const check = await adminClient.query(
            'SELECT 1 FROM pg_database WHERE datname = $1',
            [targetDb]
        );
        if (check.rowCount === 0) {
            console.log(`[DB] 找不到資料庫「${targetDb}」，正在自動建立...`);
            await adminClient.query(`CREATE DATABASE "${targetDb}" WITH ENCODING 'UTF8'`);
            console.log(`[DB] 已建立資料庫「${targetDb}」。`);
        }
    } catch (err) {
        // 若連線帳號沒有建立資料庫權限，則留待後續直接連線目標 DB 顯示真實錯誤
        console.warn(`[DB] 略過自動建立資料庫檢查（${err.message}）`);
    } finally {
        await adminClient.end().catch(() => {});
    }
}

async function main() {
    const targetDb = process.env.DATABASE_URL
        ? new URL(process.env.DATABASE_URL).pathname.replace(/^\//, '') || 'studyspace_os'
        : (process.env.DB_NAME || 'studyspace_os');

    await ensureDatabaseExists(targetDb);

    const client = new Client(buildAdminConfig());
    await client.connect();
    console.log(`[DB] 已連線至 PostgreSQL 資料庫：${targetDb}`);

    try {
        if (shouldReset) {
            console.log('[DB] 偵測到 --reset，正在清空舊有資料表...');
            await client.query(`
                DROP TABLE IF EXISTS maintenance_logs CASCADE;
                DROP TABLE IF EXISTS bookings CASCADE;
                DROP TABLE IF EXISTS package_purchases CASCADE;
                DROP TABLE IF EXISTS packages CASCADE;
                DROP TABLE IF EXISTS pricing_rules CASCADE;
                DROP TABLE IF EXISTS seats CASCADE;
                DROP TABLE IF EXISTS users CASCADE;
            `);
        }

        const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
        console.log('[DB] 正在執行 schema.sql ...');
        await client.query(schemaSql);
        console.log('[DB] schema.sql 建立完成！');

        const seedSql = fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8');
        console.log('[DB] 正在執行 seed.sql ...');
        await client.query(seedSql);
        console.log('[DB] seed.sql 匯入完成！');

        const summary = await client.query(`
            SELECT
                (SELECT COUNT(*) FROM users) AS users_count,
                (SELECT COUNT(*) FROM seats) AS seats_count,
                (SELECT COUNT(*) FROM pricing_rules) AS rules_count,
                (SELECT COUNT(*) FROM packages) AS packages_count,
                (SELECT COUNT(*) FROM bookings) AS bookings_count,
                (SELECT COUNT(*) FROM maintenance_logs) AS maintenance_count
        `);
        const row = summary.rows[0];
        console.log('\n=========================================');
        console.log('StudySpace OS 資料庫初始化完成摘要：');
        console.log(`  會員／管理員：${row.users_count} 筆`);
        console.log(`  空間座位數　：${row.seats_count} 筆`);
        console.log(`  費率規則數　：${row.rules_count} 筆`);
        console.log(`  方案數量　　：${row.packages_count} 筆`);
        console.log(`  預約紀錄　　：${row.bookings_count} 筆`);
        console.log(`  報修排程　　：${row.maintenance_count} 筆`);
        console.log('=========================================');
        console.log('展示測試帳號：');
        console.log('  管理員：admin@studyspace.tw / Admin1234');
        console.log('  會員　：chen@studyspace.tw  / Demo1234');
        console.log('  月票　：wang@studyspace.tw  / Demo1234');
        console.log('  單次　：lin@studyspace.tw   / Demo1234\n');
    } finally {
        await client.end();
    }
}

main().catch((err) => {
    console.error('[DB ERROR] 初始化失敗：', err.message);
    if (err.code === 'ECONNREFUSED') {
        console.error('請確認 PostgreSQL 服務已啟動，且 .env 中的 DB_HOST / DB_PORT 正確。');
    } else if (err.code === '28P01') {
        console.error('請確認 .env 中的 DB_USER 與 DB_PASSWORD 是否正確。');
    }
    process.exit(1);
});
