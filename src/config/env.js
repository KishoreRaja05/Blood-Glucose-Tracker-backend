const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isTestEnv = nodeEnv === 'test';

function requireEnv(name) {
  const value = process.env[name];
  if (!value || !String(value).trim()) {
    throw new Error(
      `Missing required environment variable: ${name}. Set it in .env or the host environment.`
    );
  }
  return value.trim();
}

const databaseUrl = isTestEnv
  ? process.env.DATABASE_URL || ''
  : requireEnv('DATABASE_URL');

const jwtSecret = isTestEnv
  ? process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex')
  : requireEnv('JWT_SECRET');

// Redis/cache settings. Caching is disabled in tests unless explicitly enabled
// so the existing deterministic test suite never depends on a live Redis server.
const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const cacheEnabled =
  process.env.CACHE_ENABLED !== undefined
    ? ['true', '1', 'yes'].includes(
        String(process.env.CACHE_ENABLED).toLowerCase()
      )
    : !isTestEnv;
const cacheTtlSeconds = Math.max(1, Number(process.env.CACHE_TTL_SECONDS) || 300);

// Shared with the Phase 8 BullMQ reminder worker.
const reminderCron = process.env.REMINDER_CRON || '0 9 * * *';
const reminderTimezone = process.env.REMINDER_TIMEZONE || 'Asia/Kolkata';

const env = {
  port: Number(process.env.PORT) || 8003,
  databaseUrl,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:3003',
  nodeEnv,
  redisUrl,
  cacheEnabled,
  cacheTtlSeconds,
  reminderCron,
  reminderTimezone,
};

module.exports = env;
