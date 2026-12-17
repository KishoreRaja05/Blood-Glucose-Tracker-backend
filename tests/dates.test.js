const { getReportRanges } = require('../src/utils/dates');
const { getTodayDateString } = require('../src/utils/validation');

describe('Report date range helper (getReportRanges)', () => {
  it('computes Daily, Month-to-date, and Monthly ranges for 2026-10-15', () => {
    const result = getReportRanges('2026-10-15');

    expect(result).toEqual({
      selectedDate: '2026-10-15',
      daily: {
        from: '2026-10-15',
        to: '2026-10-15',
        label: '15 Oct 2026',
      },
      monthToDate: {
        from: '2026-10-01',
        to: '2026-10-15',
        label: '1 Oct – 15 Oct 2026',
      },
      monthly: {
        from: '2026-09-01',
        to: '2026-09-30',
        label: '1 Sep – 30 Sep 2026',
      },
    });
  });

  it('rolls back to December of previous year when selected date is in January', () => {
    const result = getReportRanges('2026-01-15');

    expect(result.monthToDate).toEqual({
      from: '2026-01-01',
      to: '2026-01-15',
      label: '1 Jan – 15 Jan 2026',
    });
    expect(result.monthly).toEqual({
      from: '2025-12-01',
      to: '2025-12-31',
      label: '1 Dec – 31 Dec 2025',
    });
  });

  it('handles leap-year and non-leap-year February for March dates', () => {
    const leap = getReportRanges('2024-03-10');
    expect(leap.monthly).toEqual({
      from: '2024-02-01',
      to: '2024-02-29',
      label: '1 Feb – 29 Feb 2024',
    });

    const nonLeap = getReportRanges('2026-03-10');
    expect(nonLeap.monthly).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
      label: '1 Feb – 28 Feb 2026',
    });
  });

  it('defaults to today when date is omitted and rejects invalid dates', () => {
    const result = getReportRanges(undefined);
    expect(result.selectedDate).toBe(getTodayDateString());

    expect(() => getReportRanges('2026-02-30')).toThrow(
      'Please enter a valid date.'
    );
    expect(() => getReportRanges('not-a-date')).toThrow(
      'Please enter a valid date.'
    );
  });
});
