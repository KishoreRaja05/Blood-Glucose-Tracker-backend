const db = require('../config/db');
const readingsService = require('./readings.service');
const { getReportRanges } = require('../utils/dates');
const { VALID_SLOTS } = require('../utils/validation');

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
 * Builds the Daily report (stats + ordered readings) for a given date.
 */
async function getDailyReport(userId, rawDate) {
  const ranges = getReportRanges(rawDate);
  const [stats, readings] = await Promise.all([
    getRangeStats(userId, ranges.daily.from, ranges.daily.to),
    readingsService.listReadings(userId, { date: ranges.selectedDate }),
  ]);

  return {
    selectedDate: ranges.selectedDate,
    range: ranges.daily,
    stats,
    readings,
  };
}

/**
 * Builds the Month-to-date summary report for a given date.
 */
async function getMonthToDateReport(userId, rawDate) {
  const ranges = getReportRanges(rawDate);
  const stats = await getRangeStats(
    userId,
    ranges.monthToDate.from,
    ranges.monthToDate.to
  );

  return {
    selectedDate: ranges.selectedDate,
    range: ranges.monthToDate,
    stats,
  };
}

/**
 * Builds the previous calendar Monthly summary report for a given date.
 */
async function getMonthlyReport(userId, rawDate) {
  const ranges = getReportRanges(rawDate);
  const stats = await getRangeStats(
    userId,
    ranges.monthly.from,
    ranges.monthly.to
  );

  return {
    selectedDate: ranges.selectedDate,
    range: ranges.monthly,
    stats,
  };
}

/**
 * Computes per-slot averages and glucose range distribution from readings.
 */
function buildAnalyticsBreakdown(readings) {
  const slotMap = new Map(VALID_SLOTS.map((slot) => [slot, []]));
  const bandDistribution = {
    low: 0,
    normal: 0,
    elevated: 0,
    high: 0,
    total: readings.length,
  };

  for (const reading of readings) {
    if (slotMap.has(reading.slot)) {
      slotMap.get(reading.slot).push(reading.value);
    }

    if (reading.value < 70) {
      bandDistribution.low += 1;
    } else if (reading.value <= 140) {
      bandDistribution.normal += 1;
    } else if (reading.value <= 180) {
      bandDistribution.elevated += 1;
    } else {
      bandDistribution.high += 1;
    }
  }

  const slotAverages = VALID_SLOTS.map((slot) => {
    const values = slotMap.get(slot);
    if (!values.length) {
      return {
        slot,
        count: 0,
        average: null,
        highest: null,
        lowest: null,
      };
    }
    const sum = values.reduce((acc, v) => acc + v, 0);
    return {
      slot,
      count: values.length,
      average: Number((sum / values.length).toFixed(1)),
      highest: Math.max(...values),
      lowest: Math.min(...values),
    };
  });

  return { slotAverages, bandDistribution };
}

/**
 * Builds analytics payload (MTD vs previous month stats, trend readings, slot & band breakdowns).
 */
async function getAnalytics(userId, rawDate) {
  const ranges = getReportRanges(rawDate);

  const [monthToDateStats, monthlyStats, mtdReadings] = await Promise.all([
    getRangeStats(userId, ranges.monthToDate.from, ranges.monthToDate.to),
    getRangeStats(userId, ranges.monthly.from, ranges.monthly.to),
    readingsService.listReadings(userId, {
      from: ranges.monthToDate.from,
      to: ranges.monthToDate.to,
    }),
  ]);

  const { slotAverages, bandDistribution } = buildAnalyticsBreakdown(mtdReadings);

  return {
    selectedDate: ranges.selectedDate,
    monthToDate: {
      range: ranges.monthToDate,
      stats: monthToDateStats,
    },
    monthly: {
      range: ranges.monthly,
      stats: monthlyStats,
    },
    readings: mtdReadings,
    slotAverages,
    bandDistribution,
  };
}

/**
 * Builds combined Daily, Month-to-date, and Monthly reports.
 */
async function getReports(userId, rawDate) {
  const [daily, monthToDate, monthly] = await Promise.all([
    getDailyReport(userId, rawDate),
    getMonthToDateReport(userId, rawDate),
    getMonthlyReport(userId, rawDate),
  ]);

  return {
    selectedDate: daily.selectedDate,
    daily: {
      range: daily.range,
      stats: daily.stats,
      readings: daily.readings,
    },
    monthToDate: {
      range: monthToDate.range,
      stats: monthToDate.stats,
    },
    monthly: {
      range: monthly.range,
      stats: monthly.stats,
    },
  };
}

module.exports = {
  getRangeStats,
  getDailyReport,
  getMonthToDateReport,
  getMonthlyReport,
  getAnalytics,
  getReports,
};
