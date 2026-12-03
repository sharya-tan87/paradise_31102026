const crypto = require('crypto');
const request = require('supertest');

// The PHI encryption key is validated when the models load; a random key is
// enough here because these requests never touch the database.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');

const app = require('../../app');
const { sequelize } = require('../../models');

afterAll(() => sequelize.close());

describe('HTTP smoke test', () => {
    it('GET /health reports the process is up', async () => {
        const response = await request(app).get('/health');

        expect(response.status).toBe(200);
        expect(response.headers['content-type']).toMatch(/application\/json/);
        expect(response.body.status).toBe('ok');
        expect(Number.isNaN(Date.parse(response.body.timestamp))).toBe(false);
    });

    it('unknown routes return the JSON error shape instead of HTML', async () => {
        const response = await request(app).get('/api/this-route-does-not-exist');

        expect(response.status).toBe(404);
        expect(response.headers['content-type']).toMatch(/application\/json/);
        expect(response.body).toMatchObject({ success: false });
        expect(typeof response.body.message).toBe('string');
    });
});
