const db = require('../config/db');
const reportsService = require('./reports.service');
const { createHttpError } = require('../utils/errors');
const {
  VALID_SLOTS,
  MIN_GLUCOSE_VALUE,
  MAX_GLUCOSE_VALUE,
  isValidDateString,
} = require('../utils/validation');

const SLOT_ORDER_SQL = `
  CASE r.slot
    WHEN 'Morning (fasting)' THEN 1
    WHEN 'After breakfast' THEN 2
    WHEN 'After lunch' THEN 3
    WHEN 'After dinner' THEN 4
    ELSE 5
  END
`;

/**
 * Lists only the patients explicitly assigned to this doctor.
 */
async function listPatients(doctorId) {
  const result = await db.query(
    `SELECT u.id, u.name, u.email
     FROM doctor_patients dp
     JOIN users u ON u.id = dp.patient_id
     WHERE dp.doctor_id = $1
     ORDER BY u.name, u.id`,
    [doctorId]
  );

  return result.rows.map((row) => ({
    id: Number(row.id),
    name: row.name,
    email: row.email,
  }));
}

/**
 * Guards every patient-specific read with the assignment join table.
 */
async function assertAssignment(doctorId, patientId) {
  const result = await db.query(
    `SELECT 1 FROM doctor_patients
     WHERE doctor_id = $1 AND patient_id = $2
     LIMIT 1`,
    [doctorId, patientId]
  );
  return result.rowCount > 0;
}

/**
 * Returns the patient's normal report payload through the same cached
 * reportsService function the patient uses, so edits invalidate both views.
 */
async function getPatientReport(doctorId, rawPatientId, rawDate) {
  const patientId = Number(rawPatientId);
  if (!Number.isInteger(patientId) || patientId <= 0) {
    throw createHttpError(404, 'Patient not found.');
  }

  const assigned = await assertAssignment(doctorId, patientId);
  if (!assigned) {
    throw createHttpError(403, 'You are not assigned to this patient.');
  }

  return reportsService.getReports(patientId, rawDate);
}

function parseOptionalPatientId(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const patientId = Number(raw);
  if (!Number.isInteger(patientId) || patientId <= 0) {
    throw createHttpError(400, 'Please select a valid patient.');
  }
  return patientId;
}

function parseFilterValue(raw, label) {
  if (raw === undefined || raw === null || raw === '') return null;
  const value = Number(raw);
  if (
    !Number.isInteger(value) ||
    value < MIN_GLUCOSE_VALUE ||
    value > MAX_GLUCOSE_VALUE
  ) {
    throw createHttpError(
      400,
      `${label} must be between ${MIN_GLUCOSE_VALUE} and ${MAX_GLUCOSE_VALUE} mg/dl.`
    );
  }
  return value;
}

function parsePagination(rawPage, rawLimit) {
  const page = rawPage !== undefined ? Number(rawPage) : 1;
  const limit = rawLimit !== undefined ? Number(rawLimit) : 20;
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 200
  ) {
    throw createHttpError(400, 'Invalid pagination parameters.');
  }
  return { page, limit };
}

/**
 * Validates optional filters and confirms a patient filter is assigned to
 * this doctor before any readings are read.
 */
async function prepareAssignedFilters(doctorId, filters = {}) {
  const patientId = parseOptionalPatientId(filters.patientId);
  if (patientId !== null && !(await assertAssignment(doctorId, patientId))) {
    throw createHttpError(403, 'You are not assigned to this patient.');
  }
  return { ...filters, patientId };
}

/**
 * Builds a WHERE clause that can only ever match this doctor's assignments.
 */
function buildAssignedFilterSql(doctorId, filters = {}) {
  const conditions = ['dp.doctor_id = $1'];
  const params = [doctorId];

  if (filters.patientId !== null && filters.patientId !== undefined) {
    params.push(filters.patientId);
    conditions.push(`r.user_id = $${params.length}`);
  }

  if (filters.date !== undefined && filters.date !== '') {
    if (!isValidDateString(filters.date)) {
      throw createHttpError(400, 'Please enter a valid date.');
    }
    params.push(filters.date);
    conditions.push(`r.reading_date = $${params.length}`);
  }

  if (filters.from !== undefined && filters.from !== '') {
    if (!isValidDateString(filters.from)) {
      throw createHttpError(400, 'Please enter a valid date.');
    }
    params.push(filters.from);
    conditions.push(`r.reading_date >= $${params.length}`);
  }

  if (filters.to !== undefined && filters.to !== '') {
    if (!isValidDateString(filters.to)) {
      throw createHttpError(400, 'Please enter a valid date.');
    }
    params.push(filters.to);
    conditions.push(`r.reading_date <= $${params.length}`);
  }

  if (filters.slot !== undefined && filters.slot !== '') {
    if (!VALID_SLOTS.includes(filters.slot)) {
      throw createHttpError(400, 'Please select a valid time slot.');
    }
    params.push(filters.slot);
    conditions.push(`r.slot = $${params.length}`);
  }

  const minValue = parseFilterValue(filters.minValue, 'Minimum value');
  const maxValue = parseFilterValue(filters.maxValue, 'Maximum value');
  if (minValue !== null) {
    params.push(minValue);
    conditions.push(`r.value >= $${params.length}`);
  }
  if (maxValue !== null) {
    params.push(maxValue);
    conditions.push(`r.value <= $${params.length}`);
  }
  if (minValue !== null && maxValue !== null && minValue > maxValue) {
    throw createHttpError(
      400,
      'Minimum value cannot be greater than maximum value.'
    );
  }

  return { whereSql: conditions.join(' AND '), params };
}

function formatAssignedReading(row) {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    patientName: row.patient_name,
    patientEmail: row.patient_email,
    date: row.date,
    slot: row.slot,
    value: Number(row.value),
  };
}

async function fetchAssignedReadings(doctorId, filters, pagination = null) {
  const { whereSql, params } = buildAssignedFilterSql(doctorId, filters);
  const queryParams = [...params];
  let limitSql = '';

  if (pagination) {
    const limitParam = queryParams.length + 1;
    const offsetParam = limitParam + 1;
    queryParams.push(pagination.limit, pagination.offset);
    limitSql = ` LIMIT $${limitParam} OFFSET $${offsetParam}`;
  }

  const result = await db.query(
    `SELECT r.id, r.user_id, u.name AS patient_name, u.email AS patient_email,
            TO_CHAR(r.reading_date, 'YYYY-MM-DD') AS date, r.slot, r.value
     FROM readings r
     JOIN doctor_patients dp ON dp.patient_id = r.user_id
     JOIN users u ON u.id = r.user_id
     WHERE ${whereSql}
     ORDER BY r.reading_date DESC, u.name ASC, ${SLOT_ORDER_SQL} ASC${limitSql}`,
    queryParams
  );

  return result.rows.map(formatAssignedReading);
}

function summarizeValues(readings) {
  const values = readings.map((reading) => Number(reading.value));
  if (!values.length) {
    return { count: 0, highest: null, lowest: null, average: null };
  }
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    count: values.length,
    highest: Math.max(...values),
    lowest: Math.min(...values),
    average: Number((sum / values.length).toFixed(1)),
  };
}

/**
 * Read-only paginated readings across all assigned patients.
 */
async function listAssignedReadings(doctorId, filters = {}) {
  const normalized = await prepareAssignedFilters(doctorId, filters);
  const { page, limit } = parsePagination(filters.page, filters.limit);
  const { whereSql, params } = buildAssignedFilterSql(doctorId, normalized);

  const countResult = await db.query(
    `SELECT COUNT(*)::int AS total
     FROM readings r
     JOIN doctor_patients dp ON dp.patient_id = r.user_id
     WHERE ${whereSql}`,
    params
  );
  const total = Number(countResult.rows[0]?.total || 0);
  const offset = (page - 1) * limit;
  const readings = await fetchAssignedReadings(doctorId, normalized, {
    limit,
    offset,
  });

  return {
    readings,
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}

/**
 * Read-only analytics over the same assigned-patient filters.
 */
async function getAssignedAnalytics(doctorId, filters = {}) {
  const normalized = await prepareAssignedFilters(doctorId, filters);
  const readings = await fetchAssignedReadings(doctorId, normalized);
  const allPatients = await listPatients(doctorId);
  const patients = normalized.patientId
    ? allPatients.filter((patient) => patient.id === normalized.patientId)
    : allPatients;

  const { slotAverages, bandDistribution } =
    reportsService.buildAnalyticsBreakdown(readings);

  return {
    selectedDate: normalized.date || null,
    filters: {
      from: normalized.from || null,
      to: normalized.to || null,
      slot: normalized.slot || null,
      minValue: normalized.minValue ?? null,
      maxValue: normalized.maxValue ?? null,
    },
    stats: summarizeValues(readings),
    slotAverages,
    bandDistribution,
    byPatient: patients.map((patient) => ({
      ...patient,
      stats: summarizeValues(
        readings.filter((reading) => reading.userId === patient.id)
      ),
    })),
  };
}

module.exports = {
  listPatients,
  assertAssignment,
  getPatientReport,
  listAssignedReadings,
  getAssignedAnalytics,
};
