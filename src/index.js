const app = require('./app');
const env = require('./config/env');
const { pool } = require('./config/db');
const cache = require('./services/cache.service');

const server = app.listen(env.port, () => {
  console.log(
    `Sweety API server listening on http://localhost:${env.port} (${env.nodeEnv})`
  );
});

function shutdown(signal) {
  console.log(`Received ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    try {
      await cache.shutdown();
      await pool.end();
      console.log('Database pool closed.');
      process.exit(0);
    } catch (err) {
      console.error('Error closing database pool:', err);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
