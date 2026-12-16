const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const env = require('../config/env');
const { pool } = require('../config/db');

/**
 * Ensures the target PostgreSQL database exists by connecting to the
 * maintenance `postgres` database if the target database is missing.
 */
async function ensureDatabaseExists() {
  const parsed = new URL(env.databaseUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName || !/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error(`Invalid database name: "${dbName}"`);
  }

  parsed.pathname = '/postgres';
  const adminClient = new Client({ connectionString: parsed.toString() });
  await adminClient.connect();
  try {
    const existing = await adminClient.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [dbName]
    );
    if (existing.rowCount === 0) {
      await adminClient.query(`CREATE DATABASE "${dbName}"`);
      console.log(`Created database "${dbName}".`);
    }
  } finally {
    await adminClient.end();
  }
}

async function migrate() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');

  try {
    await pool.query(sql);
  } catch (err) {
    if (err.code !== '3D000') {
      throw err;
    }
    await ensureDatabaseExists();
    await pool.query(sql);
  }

  console.log('Database migration completed successfully.');
}

if (require.main === module) {
  migrate()
    .then(() => pool.end())
    .catch((err) => {
      console.error('Database migration failed:', err);
      process.exit(1);
    });
}

module.exports = migrate;
