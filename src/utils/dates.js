const { createHttpError } = require('./errors');
const { getTodayDateString, isValidDateString } = require('./validation');

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatDateParts(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function formatShortDate(dateStr, includeYear = true) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const base = `${day} ${SHORT_MONTHS[month - 1]}`;
  return includeYear ? `${base} ${year}` : base;
}

/**
 * Computes Daily, Month-to-date, and Previous Monthly date ranges for a YYYY-MM-DD date.
 */
function getReportRanges(rawDate) {
  const selectedDate =
    rawDate !== undefined && rawDate !== ''
      ? String(rawDate).trim()
      : getTodayDateString();

  if (!isValidDateString(selectedDate)) {
    throw createHttpError(400, 'Please enter a valid date.');
  }

  const [year, month] = selectedDate.split('-').map(Number);

  // Daily: selected date only
  const daily = {
    from: selectedDate,
    to: selectedDate,
    label: formatShortDate(selectedDate, true),
  };

  // Month-to-date: 1st of selected month to selected date
  const mtdFrom = formatDateParts(year, month, 1);
  const monthToDate = {
    from: mtdFrom,
    to: selectedDate,
    label: `${formatShortDate(mtdFrom, false)} – ${formatShortDate(selectedDate, true)}`,
  };

  // Monthly: entire previous calendar month
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  // Day 0 of current month in UTC gives the exact last day of previous month
  const lastDayPrevMonth = new Date(
    Date.UTC(year, month - 1, 0)
  ).getUTCDate();
  const prevFrom = formatDateParts(prevYear, prevMonth, 1);
  const prevTo = formatDateParts(prevYear, prevMonth, lastDayPrevMonth);

  const monthly = {
    from: prevFrom,
    to: prevTo,
    label: `${formatShortDate(prevFrom, false)} – ${formatShortDate(prevTo, true)}`,
  };

  return {
    selectedDate,
    daily,
    monthToDate,
    monthly,
  };
}

module.exports = {
  getReportRanges,
};
