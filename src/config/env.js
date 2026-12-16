require('dotenv').config();

const env = {
  port: Number(process.env.PORT) || 8003,
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgres://postgres:postgres@localhost:5432/sweety',
  jwtSecret: process.env.JWT_SECRET || 'dev_insecure_secret_change_me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:3003',
  nodeEnv: process.env.NODE_ENV || 'development',
};

module.exports = env;
