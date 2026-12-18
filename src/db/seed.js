const bcrypt = require('bcrypt');
const { pool } = require('../config/db');
const cache = require('../services/cache.service');

const DEMO_USER = {
  name: 'Demo Patient',
  email: 'demo@sweety.app',
  password: 'Password123!',
};

const DEMO_DOCTOR = {
  name: 'Dr. Meera Iyer',
  email: 'doctor@sweety.app',
  password: 'Password123!',
};

function formatDate(date) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function buildSampleReadings() {
  const today = new Date();
  const samples = [];

  // Current month readings (up to today)
  const slots = [
    'Morning (fasting)',
    'After breakfast',
    'After lunch',
    'After dinner',
  ];
  const baseValues = [98, 138, 146, 132];

  for (let offset = 0; offset < 5; offset += 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    if (d.getMonth() === today.getMonth()) {
      const count = offset === 0 ? 3 : 4;
      for (let i = 0; i < count; i += 1) {
        samples.push({
          date: formatDate(d),
          slot: slots[i],
          value: baseValues[i] + ((offset * 7 + i * 5) % 19) - 6,
        });
      }
    }
  }

  // Previous month readings
  const prevMonthDays = [3, 8, 14, 21, 27];
  for (const day of prevMonthDays) {
    const d = new Date(today.getFullYear(), today.getMonth() - 1, day);
    for (let i = 0; i < slots.length; i += 1) {
      samples.push({
        date: formatDate(d),
        slot: slots[i],
        value: baseValues[i] + ((day + i * 3) % 21) - 8,
      });
    }
  }

  return samples;
}

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const [passwordHash, doctorPasswordHash] = await Promise.all([
      bcrypt.hash(DEMO_USER.password, 10),
      bcrypt.hash(DEMO_DOCTOR.password, 10),
    ]);
    const userRes = await client.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
       RETURNING id, email`,
      [DEMO_USER.name, DEMO_USER.email, passwordHash]
    );
    const userId = userRes.rows[0].id;

    const readings = buildSampleReadings();
    for (const r of readings) {
      await client.query(
        `INSERT INTO readings (user_id, reading_date, slot, value)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, reading_date, slot)
         DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [userId, r.date, r.slot, r.value]
      );
    }

    const doctorRes = await client.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'doctor')
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = 'doctor'
       RETURNING id`,
      [DEMO_DOCTOR.name, DEMO_DOCTOR.email, doctorPasswordHash]
    );
    const doctorId = doctorRes.rows[0].id;

    await client.query(
      `INSERT INTO doctor_patients (doctor_id, patient_id)
       VALUES ($1, $2)
       ON CONFLICT (doctor_id, patient_id) DO NOTHING`,
      [doctorId, userId]
    );

    await client.query('COMMIT');
    await cache.invalidateUser(userId);
    console.log(
      `Seeded demo user (${DEMO_USER.email} / ${DEMO_USER.password}) with ${readings.length} readings.`
    );
    console.log(
      `Seeded demo doctor (${DEMO_DOCTOR.email} / ${DEMO_DOCTOR.password}) assigned to the demo patient.`
    );
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  seed()
    .then(async () => {
      await cache.shutdown();
      await pool.end();
    })
    .catch(async (err) => {
      console.error('Database seed failed:', err);
      await cache.shutdown().catch(() => {});
      await pool.end().catch(() => {});
      process.exit(1);
    });
}

module.exports = seed;
