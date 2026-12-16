const db = require('../config/db');
const { createHttpError } = require('../utils/errors');
const {
  MAX_READINGS_PER_DAY,
  isValidDateString,
  validateReadingInput,
  parsePositiveIntId,
} = require('../utils/validation');

const READING_COLUMNS = `
  id,
  user_id,
  TO_CHAR(reading_date, 'YYYY-MM-DD') AS date,
  slot,
  value,
  created_at,
  updated_at
`;

const SLOT_ORDER_SQL = `
  CASE slot
    WHEN 'Morning (fasting)' THEN 1
    WHEN 'After breakfast' THEN 2
    WHEN 'After lunch' THEN 3
    WHEN 'After dinner' THEN 4
    ELSE 5
  END
`;

function formatReading(row) {
  return {
    id: row.id,
    userId: row.user_id,
    date: row.date,
    slot: row.slot,
    value: row.value,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Enforces the max-4-per-day and one-per-slot-per-day rules for a user and date.
 */
async function assertSlotAndDailyLimit(
  userId,
  date,
  slot,
  excludeReadingId = null
) {
  const params = [userId, date];
  let sql = `
    SELECT id, slot
    FROM readings
    WHERE user_id = $1 AND reading_date = $2
  `;

  if (excludeReadingId !== null) {
    params.push(excludeReadingId);
    sql += ' AND id <> $3';
  }

  const existing = await db.query(sql, params);

  if (existing.rows.length >= MAX_READINGS_PER_DAY) {
    throw createHttpError(400, 'You can add only 4 readings per day.');
  }

  if (existing.rows.some((row) => row.slot === slot)) {
    throw createHttpError(
      409,
      `You already have an ${slot} reading for this date.`
    );
  }
}

/**
 * Lists readings belonging to the authenticated user with optional date filters.
 */
async function listReadings(userId, filters = {}) {
  const conditions = ['user_id = $1'];
  const params = [userId];

  if (filters.date !== undefined && filters.date !== '') {
    if (!isValidDateString(filters.date)) {
      throw createHttpError(400, 'Please enter a valid date.');
    }
    params.push(filters.date);
    conditions.push(`reading_date = $${params.length}`);
  }

  if (filters.from !== undefined && filters.from !== '') {
    if (!isValidDateString(filters.from)) {
      throw createHttpError(400, 'Please enter a valid date.');
    }
    params.push(filters.from);
    conditions.push(`reading_date >= $${params.length}`);
  }

  if (filters.to !== undefined && filters.to !== '') {
    if (!isValidDateString(filters.to)) {
      throw createHttpError(400, 'Please enter a valid date.');
    }
    params.push(filters.to);
    conditions.push(`reading_date <= $${params.length}`);
  }

  const result = await db.query(
    `SELECT ${READING_COLUMNS}
     FROM readings
     WHERE ${conditions.join(' AND ')}
     ORDER BY reading_date DESC, ${SLOT_ORDER_SQL} ASC`,
    params
  );

  return result.rows.map(formatReading);
}

/**
 * Creates a new reading for the authenticated user.
 */
async function createReading(userId, payload, options = {}) {
  const { date, slot, value } = validateReadingInput(payload, options);

  await assertSlotAndDailyLimit(userId, date, slot);

  try {
    const result = await db.query(
      `INSERT INTO readings (user_id, reading_date, slot, value)
       VALUES ($1, $2, $3, $4)
       RETURNING ${READING_COLUMNS}`,
      [userId, date, slot, value]
    );
    return formatReading(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      throw createHttpError(
        409,
        `You already have an ${slot} reading for this date.`
      );
    }
    throw err;
  }
}

/**
 * Updates an existing reading owned by the authenticated user.
 */
async function updateReading(userId, rawId, payload, options = {}) {
  const id = parsePositiveIntId(rawId, 'reading ID');

  const ownership = await db.query(
    'SELECT id FROM readings WHERE id = $1 AND user_id = $2',
    [id, userId]
  );
  if (ownership.rowCount === 0) {
    throw createHttpError(404, 'Reading not found.');
  }

  const { date, slot, value } = validateReadingInput(payload, options);

  await assertSlotAndDailyLimit(userId, date, slot, id);

  try {
    const result = await db.query(
      `UPDATE readings
       SET reading_date = $1,
           slot = $2,
           value = $3,
           updated_at = NOW()
       WHERE id = $4 AND user_id = $5
       RETURNING ${READING_COLUMNS}`,
      [date, slot, value, id, userId]
    );
    return formatReading(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      throw createHttpError(
        409,
        `You already have an ${slot} reading for this date.`
      );
    }
    throw err;
  }
}

/**
 * Deletes an existing reading owned by the authenticated user.
 */
async function deleteReading(userId, rawId) {
  const id = parsePositiveIntId(rawId, 'reading ID');

  const result = await db.query(
    'DELETE FROM readings WHERE id = $1 AND user_id = $2 RETURNING id',
    [id, userId]
  );
  if (result.rowCount === 0) {
    throw createHttpError(404, 'Reading not found.');
  }

  return { message: 'Reading deleted.', id: result.rows[0].id };
}

module.exports = {
  listReadings,
  createReading,
  updateReading,
  deleteReading,
};
