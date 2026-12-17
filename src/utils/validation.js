const { createHttpError } = require('./errors');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MIN_PASSWORD_LENGTH = 6;
const MIN_GLUCOSE_VALUE = 40;
const MAX_GLUCOSE_VALUE = 600;
const MAX_READINGS_PER_DAY = 4;

const VALID_SLOTS = [
  'Morning (fasting)',
  'After breakfast',
  'After lunch',
  'After dinner',
];

/**
 * Formats a Date object as local calendar YYYY-MM-DD.
 */
function getTodayDateString(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Checks whether a string is a real YYYY-MM-DD calendar date.
 */
function isValidDateString(value) {
  if (typeof value !== 'string' || !DATE_REGEX.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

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

/**
 * Validates profile update fields (name and optional password change).
 */
function validateProfileUpdateInput(payload = {}) {
  const result = {};

  if (payload.name !== undefined) {
    const name = typeof payload.name === 'string' ? payload.name.trim() : '';
    if (!name) {
      throw createHttpError(400, 'Name is required.');
    }
    result.name = name;
  }

  const wantsPasswordChange =
    payload.newPassword !== undefined || payload.currentPassword !== undefined;

  if (wantsPasswordChange) {
    const currentPassword =
      typeof payload.currentPassword === 'string' ? payload.currentPassword : '';
    const newPassword =
      typeof payload.newPassword === 'string' ? payload.newPassword : '';

    if (!currentPassword) {
      throw createHttpError(400, 'Current password is required.');
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      throw createHttpError(
        400,
        `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`
      );
    }
    result.currentPassword = currentPassword;
    result.newPassword = newPassword;
  }

  if (result.name === undefined && !wantsPasswordChange) {
    throw createHttpError(400, 'No profile updates provided.');
  }

  return result;
}

/**
 * Validates reading input fields (date, slot, value) against required rules.
 */
function validateReadingInput(payload = {}, options = {}) {
  const today = options.today || getTodayDateString();
  const date = typeof payload.date === 'string' ? payload.date.trim() : '';
  const slot = typeof payload.slot === 'string' ? payload.slot.trim() : '';
  const rawValue = payload.value;

  if (!isValidDateString(date)) {
    throw createHttpError(400, 'Please enter a valid date.');
  }
  if (date > today) {
    throw createHttpError(400, 'Date cannot be in the future.');
  }
  if (!VALID_SLOTS.includes(slot)) {
    throw createHttpError(400, 'Please select a valid time slot.');
  }
  if (
    rawValue === undefined ||
    rawValue === null ||
    (typeof rawValue === 'string' && rawValue.trim() === '')
  ) {
    throw createHttpError(400, 'Please enter a glucose value.');
  }

  const parsedValue =
    typeof rawValue === 'boolean' || typeof rawValue === 'object'
      ? NaN
      : Number(rawValue);

  if (
    !Number.isInteger(parsedValue) ||
    parsedValue < MIN_GLUCOSE_VALUE ||
    parsedValue > MAX_GLUCOSE_VALUE
  ) {
    throw createHttpError(
      400,
      `Value must be between ${MIN_GLUCOSE_VALUE} and ${MAX_GLUCOSE_VALUE} mg/dl.`
    );
  }

  return { date, slot, value: parsedValue };
}

/**
 * Validates positive integer route ids.
 */
function parsePositiveIntId(rawId, label = 'ID') {
  const parsed = Number(rawId);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw createHttpError(400, `Invalid ${label}.`);
  }
  return parsed;
}

module.exports = {
  VALID_SLOTS,
  MAX_READINGS_PER_DAY,
  MIN_GLUCOSE_VALUE,
  MAX_GLUCOSE_VALUE,
  getTodayDateString,
  isValidDateString,
  validateRegisterInput,
  validateLoginInput,
  validateProfileUpdateInput,
  validateReadingInput,
  parsePositiveIntId,
};
