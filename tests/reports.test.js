const request = require('supertest');
const jwt = require('jsonwebtoken');
const env = require('../src/config/env');

const mockState = {
  readings: [],
};

const SLOT_ORDER = {
  'Morning (fasting)': 1,
  'After breakfast': 2,
  'After lunch': 3,
  'After dinner': 4,
};

jest.mock('../src/config/db', () => ({
  query: jest.fn(async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    // Aggregate stats query in reports.service.js
    if (normalized.includes('MAX(value)::int AS highest')) {
      const [userId, from, to] = params;
      const matched = mockState.readings.filter(
        (r) =>
          r.user_id === userId &&
          r.reading_date >= from &&
          r.reading_date <= to
      );
      if (matched.length === 0) {
        return {
          rowCount: 1,
          rows: [{ count: 0, highest: null, lowest: null, average: null }],
        };
      }
      const values = matched.map((r) => r.value);
      const sum = values.reduce((acc, v) => acc + v, 0);
      return {
        rowCount: 1,
        rows: [
          {
            count: values.length,
            highest: Math.max(...values),
            lowest: Math.min(...values),
            average: Number((sum / values.length).toFixed(1)),
          },
        ],
      };
    }

    // Daily listReadings query
    if (normalized.includes('FROM readings WHERE') && normalized.includes('ORDER BY')) {
      const [userId, targetDate] = params;
      const rows = mockState.readings
        .filter((r) => r.user_id === userId && r.reading_date === targetDate)
        .sort(
          (a, b) => (SLOT_ORDER[a.slot] || 5) - (SLOT_ORDER[b.slot] || 5)
        )
        .map((r) => ({ ...r, date: r.reading_date }));
      return { rowCount: rows.length, rows };
    }

    throw new Error(`Unhandled query in reports.test.js: ${normalized}`);
  }),
  pool: { end: jest.fn() },
}));

const app = require('../src/app');

function makeToken(user) {
  return jwt.sign(
    { sub: user.id, name: user.name, email: user.email },
    env.jwtSecret,
    { expiresIn: '1h' }
  );
}

describe('Reports API (/api/reports)', () => {
  const userA = { id: 1, name: 'User A', email: 'a@example.com' };
  const userB = { id: 2, name: 'User B', email: 'b@example.com' };
  const tokenA = makeToken(userA);

  beforeEach(() => {
    mockState.readings.length = 0;
  });

  it('requires authentication on /api/reports', async () => {
    const res = await request(app).get('/api/reports?date=2026-10-15');
    expect(res.status).toBe(401);
  });

  it('returns empty-state stats when user has no readings', async () => {
    const res = await request(app)
      .get('/api/reports?date=2026-10-15')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      selectedDate: '2026-10-15',
      daily: {
        range: { from: '2026-10-15', to: '2026-10-15', label: '15 Oct 2026' },
        stats: { count: 0, highest: null, lowest: null, average: null },
        readings: [],
      },
      monthToDate: {
        range: {
          from: '2026-10-01',
          to: '2026-10-15',
          label: '1 Oct – 15 Oct 2026',
        },
        stats: { count: 0, highest: null, lowest: null, average: null },
      },
      monthly: {
        range: {
          from: '2026-09-01',
          to: '2026-09-30',
          label: '1 Sep – 30 Sep 2026',
        },
        stats: { count: 0, highest: null, lowest: null, average: null },
      },
    });
  });

  it('computes Daily, Month-to-date, and Monthly aggregates scoped to the user', async () => {
    mockState.readings.push(
      // Daily (2026-10-15) for userA: [100, 145, 130] -> avg 125
      {
        id: 1,
        user_id: 1,
        reading_date: '2026-10-15',
        slot: 'After lunch',
        value: 145,
      },
      {
        id: 2,
        user_id: 1,
        reading_date: '2026-10-15',
        slot: 'Morning (fasting)',
        value: 100,
      },
      {
        id: 3,
        user_id: 1,
        reading_date: '2026-10-15',
        slot: 'After dinner',
        value: 130,
      },
      // Earlier in October (2026-10-02) -> included in MTD, not Daily
      {
        id: 4,
        user_id: 1,
        reading_date: '2026-10-02',
        slot: 'After breakfast',
        value: 162,
      },
      // After selected date (2026-10-20) -> excluded from MTD!
      {
        id: 5,
        user_id: 1,
        reading_date: '2026-10-20',
        slot: 'After lunch',
        value: 300,
      },
      // Previous month (2026-09-10, 2026-09-30) -> Monthly only
      {
        id: 6,
        user_id: 1,
        reading_date: '2026-09-10',
        slot: 'Morning (fasting)',
        value: 92,
      },
      {
        id: 7,
        user_id: 1,
        reading_date: '2026-09-30',
        slot: 'After lunch',
        value: 155,
      },
      {
        id: 8,
        user_id: 1,
        reading_date: '2026-09-30',
        slot: 'After dinner',
        value: 131,
      },
      // User B reading on 2026-10-15 -> must be ignored for User A
      {
        id: 9,
        user_id: 2,
        reading_date: '2026-10-15',
        slot: 'Morning (fasting)',
        value: 500,
      }
    );

    const res = await request(app)
      .get('/api/reports?date=2026-10-15')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.daily.stats).toEqual({
      count: 3,
      highest: 145,
      lowest: 100,
      average: 125,
    });
    expect(res.body.daily.readings.map((r) => r.slot)).toEqual([
      'Morning (fasting)',
      'After lunch',
      'After dinner',
    ]);

    // MTD: 100, 145, 130, 162 -> sum 537 / 4 = 134.25 -> 134.3
    expect(res.body.monthToDate.stats).toEqual({
      count: 4,
      highest: 162,
      lowest: 100,
      average: 134.3,
    });

    // Monthly (Sep): 92, 155, 131 -> sum 378 / 3 = 126
    expect(res.body.monthly.stats).toEqual({
      count: 3,
      highest: 155,
      lowest: 92,
      average: 126,
    });
  });

  it('rejects invalid date query parameter with 400', async () => {
    const res = await request(app)
      .get('/api/reports?date=2026-02-30')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Please enter a valid date.');
  });
});
