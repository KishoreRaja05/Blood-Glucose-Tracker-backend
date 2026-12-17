const request = require('supertest');
const app = require('../src/app');

describe('Health endpoint', () => {
  it('GET /api/health returns status ok and security headers', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.body).toEqual(
      expect.objectContaining({
        status: 'ok',
        service: 'sweety-api',
      })
    );
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Route not found.' });
  });
});
