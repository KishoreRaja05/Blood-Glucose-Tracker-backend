const request = require('supertest');
const jwt = require('jsonwebtoken');
const env = require('../src/config/env');

const mockState = {
  readings: [],
  nextId: 1,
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

    // assertSlotAndDailyLimit: SELECT id, slot FROM readings WHERE user_id = $1 AND reading_date = $2 [AND id <> $3]
    if (normalized.startsWith('SELECT id, slot FROM readings')) {
      const [userId, date, excludeId] = params;
      const rows = mockState.readings
        .filter(
          (r) =>
            r.user_id === userId &&
            r.reading_date === date &&
            (excludeId === undefined || r.id !== excludeId)
        )
        .map((r) => ({ id: r.id, slot: r.slot }));
      return { rowCount: rows.length, rows };
    }

    // count for paginated listReadings
    if (normalized.startsWith('SELECT COUNT(*)::int AS total FROM readings WHERE')) {
      const userId = params[0];
      let rows = mockState.readings.filter((r) => r.user_id === userId);
      const eqMatch = normalized.match(/reading_date = \$(\d+)/);
      const gteMatch = normalized.match(/reading_date >= \$(\d+)/);
      const lteMatch = normalized.match(/reading_date <= \$(\d+)/);
      const slotMatch = normalized.match(/slot = \$(\d+)/);
      const valueGteMatch = normalized.match(/value >= \$(\d+)/);
      const valueLteMatch = normalized.match(/value <= \$(\d+)/);
      if (eqMatch) {
        rows = rows.filter((r) => r.reading_date === params[Number(eqMatch[1]) - 1]);
      }
      if (gteMatch) {
        rows = rows.filter((r) => r.reading_date >= params[Number(gteMatch[1]) - 1]);
      }
      if (lteMatch) {
        rows = rows.filter((r) => r.reading_date <= params[Number(lteMatch[1]) - 1]);
      }
      if (slotMatch) {
        rows = rows.filter((r) => r.slot === params[Number(slotMatch[1]) - 1]);
      }
      if (valueGteMatch) {
        rows = rows.filter((r) => r.value >= params[Number(valueGteMatch[1]) - 1]);
      }
      if (valueLteMatch) {
        rows = rows.filter((r) => r.value <= params[Number(valueLteMatch[1]) - 1]);
      }
      return { rowCount: 1, rows: [{ total: rows.length }] };
    }

    // listReadings (with optional LIMIT/OFFSET)
    if (normalized.includes('FROM readings WHERE') && normalized.includes('ORDER BY')) {
      const userId = params[0];
      let rows = mockState.readings.filter((r) => r.user_id === userId);

      // Parse parameterized filters in order
      const eqMatch = normalized.match(/reading_date = \$(\d+)/);
      const gteMatch = normalized.match(/reading_date >= \$(\d+)/);
      const lteMatch = normalized.match(/reading_date <= \$(\d+)/);
      const slotMatch = normalized.match(/slot = \$(\d+)/);
      const valueGteMatch = normalized.match(/value >= \$(\d+)/);
      const valueLteMatch = normalized.match(/value <= \$(\d+)/);
      const limitMatch = normalized.match(/LIMIT \$(\d+) OFFSET \$(\d+)/);

      if (eqMatch) {
        const target = params[Number(eqMatch[1]) - 1];
        rows = rows.filter((r) => r.reading_date === target);
      }
      if (gteMatch) {
        const from = params[Number(gteMatch[1]) - 1];
        rows = rows.filter((r) => r.reading_date >= from);
      }
      if (lteMatch) {
        const to = params[Number(lteMatch[1]) - 1];
        rows = rows.filter((r) => r.reading_date <= to);
      }
      if (slotMatch) {
        const slot = params[Number(slotMatch[1]) - 1];
        rows = rows.filter((r) => r.slot === slot);
      }
      if (valueGteMatch) {
        const min = params[Number(valueGteMatch[1]) - 1];
        rows = rows.filter((r) => r.value >= min);
      }
      if (valueLteMatch) {
        const max = params[Number(valueLteMatch[1]) - 1];
        rows = rows.filter((r) => r.value <= max);
      }

      rows = [...rows]
        .sort((a, b) => {
          if (a.reading_date !== b.reading_date) {
            return a.reading_date < b.reading_date ? 1 : -1;
          }
          return (SLOT_ORDER[a.slot] || 5) - (SLOT_ORDER[b.slot] || 5);
        })
        .map((r) => ({ ...r, date: r.reading_date }));

      if (limitMatch) {
        const limit = params[Number(limitMatch[1]) - 1];
        const offset = params[Number(limitMatch[2]) - 1];
        rows = rows.slice(offset, offset + limit);
      }

      return { rowCount: rows.length, rows };
    }

    // createReading
    if (normalized.startsWith('INSERT INTO readings')) {
      const [userId, date, slot, value] = params;
      const now = new Date().toISOString();
      const row = {
        id: mockState.nextId++,
        user_id: userId,
        reading_date: date,
        slot,
        value,
        created_at: now,
        updated_at: now,
      };
      mockState.readings.push(row);
      return {
        rowCount: 1,
        rows: [{ ...row, date: row.reading_date }],
      };
    }

    // ownership check on update
    if (normalized.startsWith('SELECT id FROM readings WHERE id = $1 AND user_id = $2')) {
      const [id, userId] = params;
      const found = mockState.readings.filter(
        (r) => r.id === id && r.user_id === userId
      );
      return { rowCount: found.length, rows: found.map((r) => ({ id: r.id })) };
    }

    // updateReading
    if (normalized.startsWith('UPDATE readings')) {
      const [date, slot, value, id, userId] = params;
      const target = mockState.readings.find(
        (r) => r.id === id && r.user_id === userId
      );
      target.reading_date = date;
      target.slot = slot;
      target.value = value;
      target.updated_at = new Date().toISOString();
      return {
        rowCount: 1,
        rows: [{ ...target, date: target.reading_date }],
      };
    }

    // deleteReading
    if (normalized.startsWith('DELETE FROM readings WHERE id = $1 AND user_id = $2')) {
      const [id, userId] = params;
      const idx = mockState.readings.findIndex(
        (r) => r.id === id && r.user_id === userId
      );
      if (idx === -1) {
        return { rowCount: 0, rows: [] };
      }
      mockState.readings.splice(idx, 1);
      return { rowCount: 1, rows: [{ id }] };
    }

    throw new Error(`Unhandled query in readings.test.js: ${normalized}`);
  }),
  pool: { end: jest.fn() },
}));

jest.mock('../src/services/cache.service', () => ({
  invalidateUser: jest.fn(async () => {}),
}));

const app = require('../src/app');
const cacheService = require('../src/services/cache.service');
const { getTodayDateString } = require('../src/utils/validation');

function makeToken(user) {
  return jwt.sign(
    { sub: user.id, name: user.name, email: user.email },
    env.jwtSecret,
    { expiresIn: '1h' }
  );
}

describe('Readings API (/api/readings)', () => {
  const userA = { id: 1, name: 'User A', email: 'a@example.com' };
  const userB = { id: 2, name: 'User B', email: 'b@example.com' };
  const tokenA = makeToken(userA);
  const tokenB = makeToken(userB);
  const today = getTodayDateString();

  beforeEach(() => {
    mockState.readings.length = 0;
    mockState.nextId = 1;
    cacheService.invalidateUser.mockClear();
  });

  it('requires authentication on /api/readings', async () => {
    const res = await request(app).get('/api/readings');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Authentication required.');
  });

  it('creates, lists (in slot order), edits, and deletes readings', async () => {
    const createLunch = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: today, slot: 'After lunch', value: 145 });
    expect(createLunch.status).toBe(201);
    expect(createLunch.body.reading).toEqual(
      expect.objectContaining({
        id: 1,
        userId: 1,
        date: today,
        slot: 'After lunch',
        value: 145,
      })
    );

    const createMorning = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: today, slot: 'Morning (fasting)', value: 96 });
    expect(createMorning.status).toBe(201);

    const listRes = await request(app)
      .get(`/api/readings?date=${today}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.readings.map((r) => r.slot)).toEqual([
      'Morning (fasting)',
      'After lunch',
    ]);

    // Update keeping same slot works cleanly
    const editRes = await request(app)
      .put('/api/readings/1')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: today, slot: 'After lunch', value: 152 });
    expect(editRes.status).toBe(200);
    expect(editRes.body.reading.value).toBe(152);

    const deleteRes = await request(app)
      .delete('/api/readings/1')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.id).toBe(1);

    const afterDelete = await request(app)
      .get('/api/readings')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(afterDelete.body.readings).toHaveLength(1);
  });

  it('rejects duplicate slot on the same date', async () => {
    await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: today, slot: 'After lunch', value: 140 });

    const dupRes = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: today, slot: 'After lunch', value: 150 });

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error).toBe(
      'You already have an After lunch reading for this date.'
    );
  });

  it('enforces maximum 4 readings per day', async () => {
    const slots = [
      'Morning (fasting)',
      'After breakfast',
      'After lunch',
      'After dinner',
    ];
    for (const slot of slots) {
      const res = await request(app)
        .post('/api/readings')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ date: today, slot, value: 110 });
      expect(res.status).toBe(201);
    }

    const fifthRes = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: today, slot: 'Morning (fasting)', value: 115 });

    expect(fifthRes.status).toBe(400);
    expect(fifthRes.body.error).toBe('You can add only 4 readings per day.');
  });

  it('returns clear validation errors for missing/invalid value and future date', async () => {
    const missingVal = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: today, slot: 'Morning (fasting)', value: '' });
    expect(missingVal.status).toBe(400);
    expect(missingVal.body.error).toBe('Please enter a glucose value.');

    const outOfRange = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: today, slot: 'Morning (fasting)', value: 700 });
    expect(outOfRange.status).toBe(400);
    expect(outOfRange.body.error).toBe(
      'Value must be between 40 and 600 mg/dl.'
    );

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const futureDate = getTodayDateString(tomorrow);
    const futureRes = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: futureDate, slot: 'Morning (fasting)', value: 100 });
    expect(futureRes.status).toBe(400);
    expect(futureRes.body.error).toBe('Date cannot be in the future.');
  });

  it('isolates readings per user so User B cannot view, edit, or delete User A data', async () => {
    const created = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: today, slot: 'Morning (fasting)', value: 98 });
    const readingId = created.body.reading.id;

    const listB = await request(app)
      .get('/api/readings')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(listB.status).toBe(200);
    expect(listB.body.readings).toEqual([]);

    const editB = await request(app)
      .put(`/api/readings/${readingId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ date: today, slot: 'Morning (fasting)', value: 120 });
    expect(editB.status).toBe(404);

    const deleteB = await request(app)
      .delete(`/api/readings/${readingId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(deleteB.status).toBe(404);
  });

  it('supports pagination via ?page=1&limit=2 on GET /api/readings', async () => {
    const slots = [
      'Morning (fasting)',
      'After breakfast',
      'After lunch',
      'After dinner',
    ];
    for (let i = 0; i < slots.length; i += 1) {
      await request(app)
        .post('/api/readings')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ date: today, slot: slots[i], value: 100 + i * 10 });
    }

    const page1 = await request(app)
      .get('/api/readings?page=1&limit=2')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(page1.status).toBe(200);
    expect(page1.body.readings).toHaveLength(2);
    expect(page1.body.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 4,
      totalPages: 2,
    });

    const page2 = await request(app)
      .get('/api/readings?page=2&limit=2')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(page2.status).toBe(200);
    expect(page2.body.readings).toHaveLength(2);
    expect(page2.body.readings.map((r) => r.slot)).toEqual([
      'After lunch',
      'After dinner',
    ]);

    const badPage = await request(app)
      .get('/api/readings?page=0&limit=20')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(badPage.status).toBe(400);
    expect(badPage.body.error).toBe('Invalid pagination parameters.');
  });

  it('filters paginated readings by date range, slot, and value range', async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayDate = getTodayDateString(yesterday);

    const seeds = [
      { date: today, slot: 'Morning (fasting)', value: 80 },
      { date: today, slot: 'After lunch', value: 150 },
      { date: today, slot: 'After dinner', value: 210 },
      { date: yesterdayDate, slot: 'After lunch', value: 130 },
    ];
    for (const item of seeds) {
      const created = await request(app)
        .post('/api/readings')
        .set('Authorization', `Bearer ${tokenA}`)
        .send(item);
      expect(created.status).toBe(201);
    }

    const res = await request(app)
      .get(
        `/api/readings?page=1&limit=10&from=${today}&to=${today}&slot=After%20lunch&minValue=100&maxValue=200`
      )
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.readings).toEqual([
      expect.objectContaining({ date: today, slot: 'After lunch', value: 150 }),
    ]);
    expect(res.body.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
    });

    const badSlot = await request(app)
      .get('/api/readings?slot=Night')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(badSlot.status).toBe(400);
    expect(badSlot.body.error).toBe('Please select a valid time slot.');

    const invertedRange = await request(app)
      .get('/api/readings?minValue=200&maxValue=100')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(invertedRange.status).toBe(400);
    expect(invertedRange.body.error).toBe(
      'Minimum value cannot be greater than maximum value.'
    );
  });

  it('invalidates cached reports after create, update, and delete but not on validation failure', async () => {
    const created = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: today, slot: 'After lunch', value: 145 });
    expect(created.status).toBe(201);
    expect(cacheService.invalidateUser).toHaveBeenCalledWith(1);

    const updated = await request(app)
      .put(`/api/readings/${created.body.reading.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: today, slot: 'After lunch', value: 152 });
    expect(updated.status).toBe(200);
    expect(cacheService.invalidateUser).toHaveBeenCalledTimes(2);

    const deleted = await request(app)
      .delete(`/api/readings/${created.body.reading.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(deleted.status).toBe(200);
    expect(cacheService.invalidateUser).toHaveBeenCalledTimes(3);

    const invalid = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ date: today, slot: 'After lunch', value: 700 });
    expect(invalid.status).toBe(400);
    expect(cacheService.invalidateUser).toHaveBeenCalledTimes(3);
  });
});
