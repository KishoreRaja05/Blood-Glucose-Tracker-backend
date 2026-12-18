const db = require('../config/db');
const { createHttpError } = require('../utils/errors');
const {
  MAX_READINGS_PER_DAY,
  getTodayDateString,
  isValidDateString,
} = require('../utils/validation');

function buildMessage(readingCount) {
  if (readingCount === 0) {
    return 'You have not logged any glucose readings today. Please add your readings.';
  }
  return `You have logged ${readingCount} of ${MAX_READINGS_PER_DAY} glucose readings today. Please complete your daily log.`;
}

/**
 * Finds every user with fewer than MAX_READINGS_PER_DAY readings on a date,
 * including users who have no readings at all.
 */
async function findUsersNeedingReminder(date) {
  const result = await db.query(
    `SELECT u.id, u.name, u.email, COUNT(r.id)::int AS reading_count
     FROM users u
     LEFT JOIN readings r
       ON r.user_id = u.id AND r.reading_date = $1
     GROUP BY u.id, u.name, u.email
     HAVING COUNT(r.id) < $2
     ORDER BY u.id`,
    [date, MAX_READINGS_PER_DAY]
  );

  return result.rows.map((row) => ({
    id: Number(row.id),
    name: row.name,
    email: row.email,
    readingCount: Number(row.reading_count),
  }));
}

/**
 * Idempotently stores one reminder per user per date.
 */
async function logReminder(userId, date, readingCount, message) {
  const result = await db.query(
    `INSERT INTO reminder_logs (user_id, reminder_date, reading_count, message)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, reminder_date)
     DO UPDATE SET reading_count = EXCLUDED.reading_count,
                   message = EXCLUDED.message,
                   updated_at = NOW()
     RETURNING id, user_id, TO_CHAR(reminder_date, 'YYYY-MM-DD') AS date, reading_count, message`,
    [userId, date, readingCount, message]
  );
  return result.rows[0];
}

/**
 * Executes the daily reminder pass and returns a summary for logging/tests.
 */
async function runDailyReminders(rawDate = getTodayDateString()) {
  const date = rawDate === undefined || rawDate === null || rawDate === ''
    ? getTodayDateString()
    : String(rawDate).trim();

  if (!isValidDateString(date)) {
    throw createHttpError(400, 'Please enter a valid date.');
  }

  const users = await findUsersNeedingReminder(date);
  const reminders = [];

  for (const user of users) {
    const message = buildMessage(user.readingCount);
    const row = await logReminder(user.id, date, user.readingCount, message);
    reminders.push({
      id: row.id,
      userId: user.id,
      email: user.email,
      date: row.date,
      readingCount: user.readingCount,
      message,
    });
  }

  return { date, userCount: reminders.length, reminders };
}

module.exports = {
  buildMessage,
  findUsersNeedingReminder,
  logReminder,
  runDailyReminders,
};
