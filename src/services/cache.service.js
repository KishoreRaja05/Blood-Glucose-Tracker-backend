const env = require('../config/env');
const redis = require('../config/redis');

const VERSION_PREFIX = 'sweety:ver:';
const REPORT_PREFIX = 'sweety:rpt:';

let errorLogged = false;

function logCacheError(err) {
  if (errorLogged) return;
  errorLogged = true;
  console.warn(`[cache] Bypassing cache on Redis error: ${err.message}`);
}

function buildVersionKey(userId) {
  return `${VERSION_PREFIX}${userId}`;
}

/**
 * Report keys embed the user's version. Any reading mutation increments the
 * version, so old report entries are never read again and simply expire via TTL.
 */
function buildReportKey(userId, version, reportType, selectedDate) {
  return `${REPORT_PREFIX}${userId}:v${version}:${reportType}:${selectedDate}`;
}

/**
 * Returns cached JSON for a key, or computes, stores, and returns a fresh value.
 * Any Redis failure falls through to the loader so the API stays available.
 */
async function getOrSet(key, ttlSeconds, loader) {
  const client = await redis.waitForReady();
  if (!client) {
    return loader();
  }

  try {
    const cached = await client.get(key);
    if (cached !== null && cached !== undefined) {
      return JSON.parse(cached);
    }
  } catch (err) {
    logCacheError(err);
  }

  const value = await loader();

  try {
    await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch (err) {
    logCacheError(err);
  }

  return value;
}

/**
 * Version-aware cache accessor for report/aggregate payloads.
 */
async function getReport(userId, reportType, selectedDate, loader) {
  const client = await redis.waitForReady();
  if (!client) {
    return loader();
  }

  let version = 0;
  try {
    const rawVersion = await client.get(buildVersionKey(userId));
    version = Number(rawVersion) || 0;
  } catch (err) {
    logCacheError(err);
    return loader();
  }

  const key = buildReportKey(userId, version, reportType, selectedDate);
  return getOrSet(key, env.cacheTtlSeconds, loader);
}

/**
 * Invalidates every cached report for a user by bumping their version key.
 */
async function invalidateUser(userId) {
  const client = await redis.waitForReady();
  if (!client) {
    return;
  }

  try {
    await client.incr(buildVersionKey(userId));
  } catch (err) {
    logCacheError(err);
  }
}

async function shutdown() {
  await redis.quit();
}

module.exports = {
  buildVersionKey,
  buildReportKey,
  getOrSet,
  getReport,
  invalidateUser,
  shutdown,
};
