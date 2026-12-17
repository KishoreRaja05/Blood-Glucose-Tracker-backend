const env = require('../config/env');

/**
 * Logs concise HTTP request summaries outside of the automated test environment.
 */
function requestLogger(req, res, next) {
  if (env.nodeEnv === 'test') {
    return next();
  }

  const start = Date.now();
  res.on('finish', () => {
    const elapsedMs = Date.now() - start;
    console.log(
      `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ${
        res.statusCode
      } (${elapsedMs}ms)`
    );
  });
  return next();
}

module.exports = requestLogger;
