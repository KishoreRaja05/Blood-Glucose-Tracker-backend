const db = require('../config/db');
const reportsService = require('./reports.service');
const { createHttpError } = require('../utils/errors');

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

module.exports = { listPatients, assertAssignment, getPatientReport };
