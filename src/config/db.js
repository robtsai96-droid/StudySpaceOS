/**
 * PostgreSQL 連線池設定與交易輔助函式
 */
const { Pool } = require('pg');

const isLocalUrl = (url = '') => /localhost|127\.0\.0\.1/i.test(url);

const poolConfig = process.env.DATABASE_URL
    ? {
          connectionString: process.env.DATABASE_URL,
          ...(isLocalUrl(process.env.DATABASE_URL) ? {} : { ssl: { rejectUnauthorized: false } })
      }
    : {
          host: process.env.DB_HOST || 'localhost',
          port: Number(process.env.DB_PORT || 5432),
          user: process.env.DB_USER || 'postgres',
          password: process.env.DB_PASSWORD || '',
          database: process.env.DB_NAME || 'studyspace_os'
      };

const pool = new Pool({
    ...poolConfig,
    max: 15,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000
});

pool.on('error', (err) => {
    console.error('[PostgreSQL Pool Error]', err.message);
});

/**
 * 執行單一查詢
 */
async function query(text, params) {
    return pool.query(text, params);
}

/**
 * 執行交易（自動 BEGIN / COMMIT / ROLLBACK / release）
 */
async function withTransaction(callback) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await callback(client);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

module.exports = {
    pool,
    query,
    withTransaction
};
