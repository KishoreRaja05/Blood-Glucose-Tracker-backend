const { createHttpError } = require('./errors');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;

/**
 * Validates and normalizes user registration fields.
 */
function validateRegisterInput(payload = {}) {
  const name = typeof payload.name === 'string' ? payload.name.trim() : '';
  const email =
    typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const password = typeof payload.password === 'string' ? payload.password : '';

  if (!name) {
    throw createHttpError(400, 'Name is required.');
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    throw createHttpError(400, 'Please enter a valid email address.');
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw createHttpError(
      400,
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
    );
  }

  return { name, email, password };
}

/**
 * Validates and normalizes user login fields.
 */
function validateLoginInput(payload = {}) {
  const email =
    typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const password = typeof payload.password === 'string' ? payload.password : '';

  if (!email || !password) {
    throw createHttpError(400, 'Email and password are required.');
  }

  return { email, password };
}

module.exports = {
  validateRegisterInput,
  validateLoginInput,
};
