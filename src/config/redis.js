const Redis = require('ioredis');
const env = require('./env');

let client = null;
let connectionWaiter = null;
let unavailableLogged = false;

function logUnavailable(message) {
  if (unavailableLogged) return;
  unavailableLogged = true;
  console.warn(
    `[cache] Redis unavailable (${message}). Report results will be computed without caching.`
  );
}

/**
 * Returns a shared lazy Redis client, or null when caching is disabled.
 * Commands fail fast while Redis is offline (no offline queue) so every
 * cache operation can gracefully fall back to uncached computation.
 */
function getClient() {
  if (!env.cacheEnabled) {
    return null;
  }

  if (!client) {
    client = new Redis(env.redisUrl, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: null,
      retryStrategy: (times) => Math.min(times * 200, 2000),
    });

    client.on('error', (err) => logUnavailable(err.message));
    client.on('ready', () => {
      unavailableLogged = false;
    });
  }

  return client;
}

/**
 * Waits briefly for the initial connection so the first request can also use
 * the cache. Returns null (uncached path) on timeout or connection failure.
 */
async function waitForReady(timeoutMs = 500) {
  const current = getClient();
  if (!current) return null;
  if (current.status === 'ready') return current;

  if (!connectionWaiter) {
    connectionWaiter = new Promise((resolve) => {
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        current.off('ready', onReady);
        current.off('error', onError);
        resolve(value);
      };
      const onReady = () => finish(current);
      const onError = () => finish(null);
      const timer = setTimeout(() => finish(null), timeoutMs);
      current.once('ready', onReady);
      current.once('error', onError);
    });
  }

  const result = await connectionWaiter;
  connectionWaiter = null;
  return result;
}

/**
 * Dedicated BullMQ connection. BullMQ requires maxRetriesPerRequest: null,
 * which is why it does not reuse the cache client.
 */
function createWorkerConnection() {
  return new Redis(env.redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });
}

function isEnabled() {
  return env.cacheEnabled;
}

async function quit() {
  if (!client) return;
  const current = client;
  client = null;
  try {
    await current.quit();
  } catch (_err) {
    current.disconnect();
  }
}

module.exports = {
  getClient,
  waitForReady,
  createWorkerConnection,
  isEnabled,
  quit,
};
