const mockState = {
  users: [],
  readings: [],
  reminderLogs: new Map(),
  nextReminderId: 1,
};

jest.mock('../src/config/db', () => ({
  query: jest.fn(async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (
      normalized.startsWith(
        'SELECT u.id, u.name, u.email, COUNT(r.id)::int AS reading_count'
      )
    ) {
      const [date, max] = params;
      const rows = mockState.users
        .map((user) => ({
          id: user.id,
          name: user.name,
          email: user.email,
          reading_count: mockState.readings.filter(
            (r) => r.user_id === user.id && r.reading_date === date
          ).length,
        }))
        .filter((row) => row.reading_count < max);
      return { rowCount: rows.length, rows };
    }

    if (normalized.startsWith('INSERT INTO reminder_logs')) {
      const [userId, date, readingCount, message] = params;
      const key = `${userId}:${date}`;
      const existing = mockState.reminderLogs.get(key);
      const row = {
        id: existing ? existing.id : mockState.nextReminderId++,
        user_id: userId,
        date,
        reading_count: readingCount,
        message,
      };
      mockState.reminderLogs.set(key, row);
      return { rowCount: 1, rows: [row] };
    }

    throw new Error(`Unhandled query in reminders.test.js: ${normalized}`);
  }),
  pool: { end: jest.fn() },
}));

jest.mock('bullmq', () => ({
  Worker: jest.fn(),
  Queue: jest.fn(),
}));

const remindersService = require('../src/services/reminders.service');
const { buildProcessor } = require('../src/workers/reminder.worker');
const { registerDailySchedule } = require('../src/jobs/scheduleReminders');
const { getTodayDateString } = require('../src/utils/validation');
const env = require('../src/config/env');

describe('Daily reminder job', () => {
  beforeEach(() => {
    mockState.users = [
      { id: 1, name: 'No Readings', email: 'none@example.com' },
      { id: 2, name: 'Partial', email: 'partial@example.com' },
      { id: 3, name: 'Complete', email: 'complete@example.com' },
    ];
    mockState.readings = [
      { user_id: 2, reading_date: '2026-10-15' },
      { user_id: 2, reading_date: '2026-10-15' },
      { user_id: 2, reading_date: '2026-10-15' },
      { user_id: 3, reading_date: '2026-10-15' },
      { user_id: 3, reading_date: '2026-10-15' },
      { user_id: 3, reading_date: '2026-10-15' },
      { user_id: 3, reading_date: '2026-10-15' },
    ];
    mockState.reminderLogs.clear();
    mockState.nextReminderId = 1;
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('builds the exact reminder messages for zero and partial logs', () => {
    expect(remindersService.buildMessage(0)).toBe(
      'You have not logged any glucose readings today. Please add your readings.'
    );
    expect(remindersService.buildMessage(3)).toBe(
      'You have logged 3 of 4 glucose readings today. Please complete your daily log.'
    );
  });

  it('logs reminders only for users below 4 readings, including zero-reading users', async () => {
    const summary = await remindersService.runDailyReminders('2026-10-15');

    expect(summary.date).toBe('2026-10-15');
    expect(summary.userCount).toBe(2);
    expect(summary.reminders.map((r) => r.userId)).toEqual([1, 2]);
    expect(summary.reminders.map((r) => r.readingCount)).toEqual([0, 3]);
    expect(summary.reminders[0].message).toContain('not logged any glucose readings');
    expect(summary.reminders[1].message).toContain('3 of 4');
    expect(summary.reminders.every((r) => r.date === '2026-10-15')).toBe(true);
  });

  it('is idempotent when the daily pass runs twice', async () => {
    const first = await remindersService.runDailyReminders('2026-10-15');
    const second = await remindersService.runDailyReminders('2026-10-15');

    expect(second.userCount).toBe(2);
    expect(second.reminders.map((r) => r.id)).toEqual(first.reminders.map((r) => r.id));
    expect(mockState.reminderLogs.size).toBe(2);
  });

  it('rejects an invalid reminder date', async () => {
    await expect(
      remindersService.runDailyReminders('2026-02-30')
    ).rejects.toMatchObject({ status: 400, message: 'Please enter a valid date.' });
  });

  it('processor uses the scheduled job date, or today when absent', async () => {
    const processor = buildProcessor();

    const scheduled = await processor({ data: { date: '2026-10-15' } });
    expect(scheduled.date).toBe('2026-10-15');
    expect(scheduled.userCount).toBe(2);

    const todayRun = await processor({ data: {} });
    expect(todayRun.date).toBe(getTodayDateString());
  });

  it('registers a single idempotent cron scheduler with the configured timezone', async () => {
    const queue = {
      upsertJobScheduler: jest.fn(async () => ({ id: 'daily-reminders' })),
    };

    const result = await registerDailySchedule(queue);

    expect(result.id).toBe('daily-reminders');
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'daily-reminders',
      { pattern: env.reminderCron, tz: env.reminderTimezone },
      expect.objectContaining({ name: 'daily-reminder', data: {} })
    );
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);
  });
});
