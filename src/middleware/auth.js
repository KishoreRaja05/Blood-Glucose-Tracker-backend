const jwt = require('jsonwebtoken');
const env = require('../config/env');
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
    };
    return next();
  } catch (_err) {
    return next(createHttpError(401, 'Invalid or expired token.'));
  }
}

module.exports = { requireAuth };
