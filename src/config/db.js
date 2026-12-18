const { Pool } = require('pg');
const env = require('./env');

const useSsl =
  process.env.DATABASE_SSL === 'true' ||
  (process.env.DATABASE_SSL !== 'false' &&
    env.nodeEnv === 'production' &&
    Boolean(env.databaseUrl) &&
    !env.databaseUrl.includes('localhost') &&
    !env.databaseUrl.includes('127.0.0.1') &&
    !env.databaseUrl.includes('@postgres:'));

const pool = new Pool({
  connectionString: env.databaseUrl,
  ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err);
});

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
};
