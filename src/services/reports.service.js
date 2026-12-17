const db = require('../config/db');
const readingsService = require('./readings.service');
const { getReportRanges } = require('../utils/dates');

/**
 * Queries aggregate glucose statistics for a user over [from, to] inclusive.
 */
async function getRangeStats(userId, from, to) {
  const result = await db.query(
    `SELECT
       COUNT(*)::int AS count,
       MAX(value)::int AS highest,
       MIN(value)::int AS lowest,
       ROUND(AVG(value)::numeric, 1)::float AS average
     FROM readings
     WHERE user_id = $1
       AND reading_date >= $2
       AND reading_date <= $3`,
    [userId, from, to]
  );

  const row = result.rows[0];
  if (!row || Number(row.count) === 0) {
    return {
      count: 0,
      highest: null,
      lowest: null,
      average: null,
    };
  }

  return {
    count: Number(row.count),
    highest: Number(row.highest),
    lowest: Number(row.lowest),
    average: Number(Number(row.average).toFixed(1)),
  };
}

/**
 * Builds Daily (with readings list), Month-to-date, and Monthly reports.
 */
async function getReports(userId, rawDate) {
  const ranges = getReportRanges(rawDate);

  const [dailyStats, dailyReadings, monthToDateStats, monthlyStats] =
    await Promise.all([
      getRangeStats(userId, ranges.daily.from, ranges.daily.to),
      readingsService.listReadings(userId, { date: ranges.selectedDate }),
      getRangeStats(userId, ranges.monthToDate.from, ranges.monthToDate.to),
      getRangeStats(userId, ranges.monthly.from, ranges.monthly.to),
    ]);

  return {
    selectedDate: ranges.selectedDate,
    daily: {
      range: ranges.daily,
      stats: dailyStats,
      readings: dailyReadings,
    },
    monthToDate: {
      range: ranges.monthToDate,
      stats: monthToDateStats,
    },
    monthly: {
      range: ranges.monthly,
      stats: monthlyStats,
    },
  };
}

module.exports = {
  getRangeStats,
  getReports,
};
