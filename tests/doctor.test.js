const request = require('supertest');
const jwt = require('jsonwebtoken');
const env = require('../src/config/env');

const mockState = {
  users: [],
  assignments: [],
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

    // requireDoctor re-checks the role from the database.
    if (normalized.startsWith('SELECT role FROM users WHERE id = $1')) {
      const user = mockState.users.find((u) => u.id === params[0]);
      return user
        ? { rowCount: 1, rows: [{ role: user.role }] }
        : { rowCount: 0, rows: [] };
    }

    // Doctor patient list.
    if (normalized.startsWith('SELECT u.id, u.name, u.email FROM doctor_patients')) {
      const doctorId = params[0];
      const rows = mockState.assignments
        .filter((a) => a.doctor_id === doctorId)
        .map((a) => mockState.users.find((u) => u.id === a.patient_id))
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id)
        .map((u) => ({ id: u.id, name: u.name, email: u.email }));
      return { rowCount: rows.length, rows };
    }

    // Assignment guard for a specific patient.
    if (normalized.startsWith('SELECT 1 FROM doctor_patients WHERE doctor_id = $1')) {
      const [doctorId, patientId] = params;
      const found = mockState.assignments.some(
        (a) => a.doctor_id === doctorId && a.patient_id === patientId
      );
      return { rowCount: found ? 1 : 0, rows: found ? [{ '?column?': 1 }] : [] };
    }

    // Aggregate stats query in reports.service.js.
    if (normalized.includes('MAX(value)::int AS highest')) {
      const [userId, from, to] = params;
      const values = mockState.readings
        .filter(
          (r) =>
            r.user_id === userId && r.reading_date >= from && r.reading_date <= to
        )
        .map((r) => r.value);
      if (!values.length) {
        return {
          rowCount: 1,
          rows: [{ count: 0, highest: null, lowest: null, average: null }],
        };
      }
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

    // listReadings query used inside the daily report.
    if (normalized.includes('FROM readings WHERE') && normalized.includes('ORDER BY')) {
      const userId = params[0];
      const eqMatch = normalized.match(/reading_date = \$(\d+)/);
      const rows = mockState.readings
        .filter((r) => r.user_id === userId)
        .filter(
          (r) => !eqMatch || r.reading_date === params[Number(eqMatch[1]) - 1]
        )
        .sort((a, b) => (SLOT_ORDER[a.slot] || 5) - (SLOT_ORDER[b.slot] || 5))
        .map((r) => ({ ...r, date: r.reading_date }));
      return { rowCount: rows.length, rows };
    }

    throw new Error(`Unhandled query in doctor.test.js: ${normalized}`);
  }),
  pool: { end: jest.fn() },
}));

jest.mock('../src/services/cache.service', () => ({
  getReport: jest.fn(async (_userId, _type, _date, loader) => loader()),
}));

const app = require('../src/app');
const cacheService = require('../src/services/cache.service');

function makeToken(user) {
  return jwt.sign(
    { sub: user.id, name: user.name, email: user.email, role: user.role || 'patient' },
    env.jwtSecret,
    { expiresIn: '1h' }
  );
}

describe('Doctor API (/api/doctor)', () => {
  const doctor = { id: 10, name: 'Dr. Meera Iyer', email: 'doctor@sweety.app', role: 'doctor' };
  const patientA = { id: 1, name: 'Asha Rao', email: 'asha@example.com', role: 'patient' };
  const patientB = { id: 2, name: 'Ravi Kumar', email: 'ravi@example.com', role: 'patient' };
  const patientC = { id: 3, name: 'Unassigned Patient', email: 'other@example.com', role: 'patient' };

  const doctorToken = makeToken(doctor);
  const patientToken = makeToken(patientA);
  const forgedDoctorToken = makeToken({ ...patientC, role: 'doctor' });

  beforeEach(() => {
    mockState.users = [doctor, patientA, patientB, patientC];
    mockState.assignments = [
      { doctor_id: doctor.id, patient_id: patientA.id },
      { doctor_id: doctor.id, patient_id: patientB.id },
    ];
    mockState.readings = [
      {
        id: 1,
        user_id: patientA.id,
        reading_date: '2026-10-15',
        slot: 'Morning (fasting)',
        value: 90,
      },
      {
        id: 2,
        user_id: patientA.id,
        reading_date: '2026-10-15',
        slot: 'After breakfast',
        value: 140,
      },
    ];
    cacheService.getReport.mockClear();
  });

  it('requires authentication', async () => {
    const res = await request(app).get('/api/doctor/patients');
    expect(res.status).toBe(401);
  });

  it('rejects patients with 403 even if their token claims a doctor role', async () => {
    const patientRes = await request(app)
      .get('/api/doctor/patients')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(patientRes.status).toBe(403);
    expect(patientRes.body.error).toBe('Doctor access required.');

    const forgedRes = await request(app)
      .get('/api/doctor/patients')
      .set('Authorization', `Bearer ${forgedDoctorToken}`);
    expect(forgedRes.status).toBe(403);
    expect(forgedRes.body.error).toBe('Doctor access required.');
  });

  it('lists only assigned patients for the doctor', async () => {
    const res = await request(app)
      .get('/api/doctor/patients')
      .set('Authorization', `Bearer ${doctorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.patients).toEqual([
      { id: patientA.id, name: patientA.name, email: patientA.email },
      { id: patientB.id, name: patientB.name, email: patientB.email },
    ]);
  });

  it('returns an assigned patient report using the patient cache key', async () => {
    const res = await request(app)
      .get(`/api/doctor/patients/${patientA.id}/reports?date=2026-10-15`)
      .set('Authorization', `Bearer ${doctorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.selectedDate).toBe('2026-10-15');
    expect(res.body.daily.stats).toEqual({
      count: 2,
      highest: 140,
      lowest: 90,
      average: 115,
    });
    expect(res.body.daily.readings).toHaveLength(2);
    expect(cacheService.getReport).toHaveBeenCalledWith(
      patientA.id,
      'reports',
      '2026-10-15',
      expect.any(Function)
    );
  });

  it('denies reports for a patient who is not assigned to the doctor', async () => {
    const res = await request(app)
      .get(`/api/doctor/patients/${patientC.id}/reports?date=2026-10-15`)
      .set('Authorization', `Bearer ${doctorToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('You are not assigned to this patient.');
    expect(cacheService.getReport).not.toHaveBeenCalled();
  });

  it('rejects an invalid report date with 400', async () => {
    const res = await request(app)
      .get(`/api/doctor/patients/${patientA.id}/reports?date=2026-02-30`)
      .set('Authorization', `Bearer ${doctorToken}`);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Please enter a valid date.');
  });

  it('exposes no write endpoints under /api/doctor', async () => {
    const res = await request(app)
      .post('/api/doctor/patients')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ patient_id: patientC.id });

    expect(res.status).toBe(404);
  });
});
