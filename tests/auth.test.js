const request = require('supertest');
const jwt = require('jsonwebtoken');

// In-memory store backing mocked pg queries so auth tests run deterministically
const mockState = {
  users: [],
  nextUserId: 1,
};

jest.mock('../src/config/db', () => ({
  query: jest.fn(async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (normalized.startsWith('SELECT id FROM users WHERE email = $1')) {
      const found = mockState.users.filter((u) => u.email === params[0]);
      return { rowCount: found.length, rows: found.map((u) => ({ id: u.id })) };
    }

    if (normalized.startsWith('INSERT INTO users')) {
      const [name, email, passwordHash] = params;
      if (mockState.users.some((u) => u.email === email)) {
        const dupErr = new Error('duplicate key value violates unique constraint');
        dupErr.code = '23505';
        throw dupErr;
      }
      const user = {
        id: mockState.nextUserId++,
        name,
        email,
        password_hash: passwordHash,
        created_at: new Date().toISOString(),
      };
      mockState.users.push(user);
      return {
        rowCount: 1,
        rows: [
          {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role || 'patient',
            created_at: user.created_at,
          },
        ],
      };
    }

    if (normalized.startsWith('SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = $1')) {
      const found = mockState.users.filter((u) => u.email === params[0]);
      return { rowCount: found.length, rows: found };
    }

    if (normalized.startsWith('SELECT id, name, email, role, created_at FROM users WHERE id = $1')) {
      const found = mockState.users.filter((u) => u.id === params[0]);
      return {
        rowCount: found.length,
        rows: found.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role || 'patient',
          created_at: u.created_at,
        })),
      };
    }

    if (normalized.startsWith('SELECT id, name, email, password_hash, role, created_at FROM users WHERE id = $1')) {
      const found = mockState.users.filter((u) => u.id === params[0]);
      return { rowCount: found.length, rows: found };
    }

    if (normalized.startsWith('UPDATE users SET name = $1, password_hash = $2 WHERE id = $3')) {
      const [name, passwordHash, userId] = params;
      const target = mockState.users.find((u) => u.id === userId);
      if (!target) {
        return { rowCount: 0, rows: [] };
      }
      target.name = name;
      target.password_hash = passwordHash;
      return {
        rowCount: 1,
        rows: [
          {
            id: target.id,
            name: target.name,
            email: target.email,
            role: target.role || 'patient',
            created_at: target.created_at,
          },
        ],
      };
    }

    throw new Error(`Unhandled query in auth.test.js: ${normalized}`);
  }),
  pool: { end: jest.fn() },
}));

const app = require('../src/app');

describe('Auth API (/api/auth)', () => {
  beforeEach(() => {
    mockState.users.length = 0;
    mockState.nextUserId = 1;
  });

  describe('POST /api/auth/register', () => {
    it('registers a user with bcrypt-hashed password and returns JWT', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Asha Rao',
        email: 'Asha@Example.com ',
        password: 'securePassword1',
      });

      expect(res.status).toBe(201);
      expect(res.body.token).toEqual(expect.any(String));
      expect(res.body.user).toEqual(
        expect.objectContaining({
          id: 1,
          name: 'Asha Rao',
          email: 'asha@example.com',
        })
      );
      expect(res.body.user.password_hash).toBeUndefined();
      expect(res.body.user.password).toBeUndefined();

      expect(mockState.users).toHaveLength(1);
      expect(mockState.users[0].password_hash).not.toBe('securePassword1');
      expect(mockState.users[0].password_hash).toMatch(/^\$2[aby]\$/);
    });

    it('rejects duplicate email registration with 409', async () => {
      await request(app).post('/api/auth/register').send({
        name: 'Asha',
        email: 'asha@example.com',
        password: 'password123',
      });

      const res = await request(app).post('/api/auth/register').send({
        name: 'Asha Two',
        email: 'ASHA@example.com',
        password: 'password123',
      });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('An account with this email already exists.');
    });

    it('validates name, email, and password length', async () => {
      const noName = await request(app).post('/api/auth/register').send({
        name: '   ',
        email: 'user@example.com',
        password: 'password123',
      });
      expect(noName.status).toBe(400);
      expect(noName.body.error).toBe('Name is required.');

      const badEmail = await request(app).post('/api/auth/register').send({
        name: 'User',
        email: 'not-an-email',
        password: 'password123',
      });
      expect(badEmail.status).toBe(400);
      expect(badEmail.body.error).toBe('Please enter a valid email address.');

      const shortPass = await request(app).post('/api/auth/register').send({
        name: 'User',
        email: 'user@example.com',
        password: '123',
      });
      expect(shortPass.status).toBe(400);
      expect(shortPass.body.error).toBe('Password must be at least 6 characters.');
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await request(app).post('/api/auth/register').send({
        name: 'Demo Patient',
        email: 'demo@sweety.app',
        password: 'Password123!',
      });
    });

    it('logs in with valid credentials and returns token', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: ' DEMO@sweety.app ',
        password: 'Password123!',
      });

      expect(res.status).toBe(200);
      expect(res.body.token).toEqual(expect.any(String));
      expect(res.body.user).toEqual(
        expect.objectContaining({
          name: 'Demo Patient',
          email: 'demo@sweety.app',
        })
      );
      expect(res.body.user.password_hash).toBeUndefined();
    });

    it('includes the role in the user payload and JWT', async () => {
      const doctor = mockState.users.find((u) => u.email === 'demo@sweety.app');
      doctor.role = 'doctor';

      const res = await request(app).post('/api/auth/login').send({
        email: 'demo@sweety.app',
        password: 'Password123!',
      });

      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe('doctor');
      expect(jwt.decode(res.body.token)).toEqual(
        expect.objectContaining({ sub: doctor.id, role: 'doctor' })
      );
    });

    it('rejects wrong password with 401', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'demo@sweety.app',
        password: 'WrongPassword!',
      });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Invalid email or password.');
    });

    it('rejects unknown email with 401', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'nobody@sweety.app',
        password: 'Password123!',
      });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Invalid email or password.');
    });

    it('rejects missing email or password with 400', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: '',
        password: '',
      });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Email and password are required.');
    });
  });

  describe('GET /api/auth/me', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const noToken = await request(app).get('/api/auth/me');
      expect(noToken.status).toBe(401);
      expect(noToken.body.error).toBe('Authentication required.');

      const badToken = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalid.jwt.token');
      expect(badToken.status).toBe(401);
      expect(badToken.body.error).toBe('Invalid or expired token.');
    });

    it('returns current user profile for a valid JWT', async () => {
      const registerRes = await request(app).post('/api/auth/register').send({
        name: 'Test Patient',
        email: 'patient@example.com',
        password: 'Password123!',
      });

      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${registerRes.body.token}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.user).toEqual(
        expect.objectContaining({
          id: 1,
          name: 'Test Patient',
          email: 'patient@example.com',
        })
      );
    });
  });

  describe('PUT /api/auth/me', () => {
    it('updates the authenticated user name and returns a refreshed token', async () => {
      const reg = await request(app).post('/api/auth/register').send({
        name: 'Test Patient',
        email: 'patient@example.com',
        password: 'Password123!',
      });

      const updateRes = await request(app)
        .put('/api/auth/me')
        .set('Authorization', `Bearer ${reg.body.token}`)
        .send({ name: 'Updated Patient' });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.token).toEqual(expect.any(String));
      expect(updateRes.body.user).toEqual(
        expect.objectContaining({
          id: 1,
          name: 'Updated Patient',
          email: 'patient@example.com',
        })
      );
    });

    it('updates password when current password matches and allows login with new password', async () => {
      const reg = await request(app).post('/api/auth/register').send({
        name: 'Test Patient',
        email: 'patient@example.com',
        password: 'OldPassword1!',
      });

      const updateRes = await request(app)
        .put('/api/auth/me')
        .set('Authorization', `Bearer ${reg.body.token}`)
        .send({
          currentPassword: 'OldPassword1!',
          newPassword: 'NewPassword2!',
        });

      expect(updateRes.status).toBe(200);

      const loginNew = await request(app).post('/api/auth/login').send({
        email: 'patient@example.com',
        password: 'NewPassword2!',
      });
      expect(loginNew.status).toBe(200);
    });

    it('rejects password update when current password is incorrect', async () => {
      const reg = await request(app).post('/api/auth/register').send({
        name: 'Test Patient',
        email: 'patient@example.com',
        password: 'OldPassword1!',
      });

      const updateRes = await request(app)
        .put('/api/auth/me')
        .set('Authorization', `Bearer ${reg.body.token}`)
        .send({
          currentPassword: 'WrongPassword!',
          newPassword: 'NewPassword2!',
        });

      expect(updateRes.status).toBe(401);
      expect(updateRes.body.error).toBe('Current password is incorrect.');
    });

    it('rejects empty name or missing authentication on PUT /api/auth/me', async () => {
      const unauth = await request(app)
        .put('/api/auth/me')
        .send({ name: 'Test' });
      expect(unauth.status).toBe(401);

      const reg = await request(app).post('/api/auth/register').send({
        name: 'Test Patient',
        email: 'patient@example.com',
        password: 'Password123!',
      });

      const emptyName = await request(app)
        .put('/api/auth/me')
        .set('Authorization', `Bearer ${reg.body.token}`)
        .send({ name: '   ' });
      expect(emptyName.status).toBe(400);
      expect(emptyName.body.error).toBe('Name is required.');
    });
  });
});
