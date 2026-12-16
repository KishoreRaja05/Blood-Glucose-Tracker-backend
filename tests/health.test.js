const request = require('supertest');
const app = require('../src/app');

describe('Health endpoint', () => {
  it('GET /api/health returns status ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(
      expect.objectContaining({
        status: 'ok',
        service: 'sweety-api',
      })
    );
  });
});
