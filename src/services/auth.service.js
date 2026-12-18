const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const env = require('../config/env');
const { createHttpError } = require('../utils/errors');
const {
  validateRegisterInput,
  validateLoginInput,
  validateProfileUpdateInput,
} = require('../utils/validation');

const SALT_ROUNDS = 10;

function formatUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role || 'patient',
    createdAt: row.created_at,
  };
}

function signToken(user) {
  return jwt.sign(
    { sub: user.id, name: user.name, email: user.email, role: user.role },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

/**
 * Registers a new user with a bcrypt-hashed password and issues a JWT.
 */
async function register(payload) {
  const { name, email, password } = validateRegisterInput(payload);

  const existing = await db.query(
    'SELECT id FROM users WHERE email = $1 LIMIT 1',
    [email]
  );
  if (existing.rowCount > 0) {
    throw createHttpError(409, 'An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  try {
    const result = await db.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, role, created_at`,
      [name, email, passwordHash]
    );
    const user = formatUser(result.rows[0]);
    const token = signToken(user);
    return { user, token };
  } catch (err) {
    if (err.code === '23505') {
      throw createHttpError(409, 'An account with this email already exists.');
    }
    throw err;
  }
}

/**
 * Authenticates an existing user with email and password.
 */
async function login(payload) {
  const { email, password } = validateLoginInput(payload);

  const result = await db.query(
    `SELECT id, name, email, password_hash, role, created_at
     FROM users
     WHERE email = $1
     LIMIT 1`,
    [email]
  );

  if (result.rowCount === 0) {
    throw createHttpError(401, 'Invalid email or password.');
  }

  const row = result.rows[0];
  const isMatch = await bcrypt.compare(password, row.password_hash);
  if (!isMatch) {
    throw createHttpError(401, 'Invalid email or password.');
  }

  const user = formatUser(row);
  const token = signToken(user);
  return { user, token };
}

/**
 * Fetches the authenticated user's profile by id.
 */
async function getProfile(userId) {
  const result = await db.query(
    `SELECT id, name, email, role, created_at
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [userId]
  );

  if (result.rowCount === 0) {
    throw createHttpError(404, 'User not found.');
  }

  return formatUser(result.rows[0]);
}

/**
 * Updates the authenticated user's name and/or password.
 */
async function updateProfile(userId, payload) {
  const updates = validateProfileUpdateInput(payload);

  const existingResult = await db.query(
    `SELECT id, name, email, password_hash, role, created_at
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [userId]
  );

  if (existingResult.rowCount === 0) {
    throw createHttpError(404, 'User not found.');
  }

  const existingUser = existingResult.rows[0];
  const nextName =
    updates.name !== undefined ? updates.name : existingUser.name;
  let nextPasswordHash = existingUser.password_hash;

  if (updates.newPassword !== undefined) {
    const matches = await bcrypt.compare(
      updates.currentPassword,
      existingUser.password_hash
    );
    if (!matches) {
      throw createHttpError(401, 'Current password is incorrect.');
    }
    nextPasswordHash = await bcrypt.hash(updates.newPassword, SALT_ROUNDS);
  }

  const updatedResult = await db.query(
    `UPDATE users
     SET name = $1,
         password_hash = $2
     WHERE id = $3
     RETURNING id, name, email, role, created_at`,
    [nextName, nextPasswordHash, userId]
  );

  const user = formatUser(updatedResult.rows[0]);
  const token = signToken(user);
  return { user, token };
}

module.exports = {
  register,
  login,
  getProfile,
  updateProfile,
};
