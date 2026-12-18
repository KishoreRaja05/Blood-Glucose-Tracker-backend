const jwt = require('jsonwebtoken');
const env = require('../config/env');
const db = require('../config/db');
const { createHttpError } = require('../utils/errors');

/**
 * Verifies the Bearer JWT and attaches the authenticated user to req.user.
 */
function requireAuth(req, _res, next) {
  const authHeader = req.headers.authorization || '';
  const [scheme, token] = authHeader.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(createHttpError(401, 'Authentication required.'));
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    req.user = {
      id: Number(payload.sub),
      name: payload.name,
      email: payload.email,
      role: payload.role || 'patient',
    };
    return next();
  } catch (_err) {
    return next(createHttpError(401, 'Invalid or expired token.'));
  }
}

/**
 * Re-checks the current role from the database (never trusting the JWT alone)
 * so a token is not enough to access doctor-only endpoints.
 */
async function requireDoctor(req, _res, next) {
  try {
    const result = await db.query(
      'SELECT role FROM users WHERE id = $1 LIMIT 1',
      [req.user.id]
    );
    const role = result.rows[0] && result.rows[0].role;

    if (result.rowCount === 0 || role !== 'doctor') {
      return next(createHttpError(403, 'Doctor access required.'));
    }

    req.user.role = role;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Reading mutations are patient-only; doctors have a strictly read-only portal.
 */
function requirePatient(req, _res, next) {
  if (req.user.role === 'doctor') {
    return next(createHttpError(403, 'Doctor accounts cannot add or edit readings.'));
  }
  return next();
}

module.exports = { requireAuth, requireDoctor, requirePatient };
