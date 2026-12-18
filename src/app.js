const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const db = require('./config/db');
const authRoutes = require('./routes/auth.routes');
const readingsRoutes = require('./routes/readings.routes');
const reportsRoutes = require('./routes/reports.routes');
const redis = require('./config/redis');
const dashboardRoutes = require('./routes/dashboard.routes');
const analyticsRoutes = require('./routes/analytics.routes');
const doctorRoutes = require('./routes/doctor.routes');
const requestLogger = require('./middleware/requestLogger');
const errorHandler = require('./middleware/errorHandler');
const { createHttpError } = require('./utils/errors');

const app = express();
const allowedOrigin = env.clientUrl.replace(/\/+$/, '');

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet());
app.use(
  cors({
    origin: allowedOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: '16kb' }));
app.use(requestLogger);

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'sweety-api',
    port: env.port,
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

app.get('/api/health/ready', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    const cacheStatus = redis.isEnabled()
      ? redis.getClient().status === 'ready'
        ? 'connected'
        : 'disconnected'
      : 'disabled';
    res.json({ status: 'ready', database: 'connected', cache: cacheStatus });
  } catch (_err) {
    res.status(503).json({ status: 'unavailable', database: 'disconnected' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/readings', readingsRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/doctor', doctorRoutes);

app.use((_req, _res, next) => {
  next(createHttpError(404, 'Route not found.'));
});

app.use(errorHandler);

module.exports = app;
