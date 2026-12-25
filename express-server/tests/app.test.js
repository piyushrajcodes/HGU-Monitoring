const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const request = require('supertest');
const test = require('node:test');

const { createApp } = require('../src/app');
const { AppError } = require('../src/errors/app-error');
const { anomalyIdFromTimestamp } = require('../src/services/anomaly-action-service');

const config = {
  nodeEnv: 'test',
  port: 3000,
  mlServiceUrl: 'http://127.0.0.1:5001',
  pythonInternalUrl: 'http://127.0.0.1:5001',
  internalApiKey: 'test-internal-key-that-is-at-least-32-bytes',
  jwtSecret: 'test-jwt-secret-that-is-at-least-32-bytes-long',
  jwtExpiresIn: '1h',
  bcryptRounds: 4,
  corsOrigins: ['http://localhost:5173'],
  rateLimitWindowMs: 900000,
  rateLimitMax: 200,
  authRateLimitMax: 20,
  requestTimeoutMs: 1000,
};

class FakePythonClient {
  constructor() {
    this.users = new Map();
    this.revoked = new Set();
    this.calls = [];
    this.anomalyTimestamp = '2026-10-01T00:00:00';
  }

  async createUser(body) {
    this.calls.push(['createUser', body]);
    const user = {
      id: `user-${this.users.size + 1}`,
      email: body.email,
      role: body.role,
      is_active: true,
      created_at: '2026-10-01T00:00:00',
      password_hash: body.password_hash,
    };
    this.users.set(user.email, user);
    return user;
  }

  async getUserByEmail(email) {
    this.calls.push(['getUserByEmail', email]);
    const user = this.users.get(email);
    if (!user) {
      throw Object.assign(new Error('not found'), { status: 404, code: 'user_not_found' });
    }
    return user;
  }

  async writeAudit(body) {
    this.calls.push(['writeAudit', body]);
    return { id: 'audit-1' };
  }

  async verifySession(userId, jti) {
    const user = [...this.users.values()].find((candidate) => candidate.id === userId);
    return {
      valid: Boolean(user && user.is_active && !this.revoked.has(jti)),
      user: user || null,
    };
  }

  async revokeSession(userId, jti) {
    this.revoked.add(jti);
  }

  async getOverview() {
    this.calls.push(['getOverview']);
    return { total_records: 11545, total_sensor_tags: 273 };
  }

  async getTags(params) {
    this.calls.push(['getTags', params]);
    return { items: [], total: 0 };
  }

  async getAnomalies(params) {
    this.calls.push(['getAnomalies', params]);
    return {
      items: [{ timestamp: this.anomalyTimestamp, hotelling_t2: 12.5 }],
      total: 1,
    };
  }

  async createAnomalyAction(body) {
    this.calls.push(['createAnomalyAction', body]);
    return { id: 'action-1', action_type: body.action_type };
  }

  async getAnomalyActions() {
    return { items: [] };
  }

  async listUsers() {
    return { users: [...this.users.values()].map(({ password_hash, ...user }) => user) };
  }

  async getModelStatus() {
    return { model_type: 'PCA anomaly detection', pca_component_count: 69 };
  }

  async getAudit() {
    return { items: [] };
  }

  async predict() {
    throw new AppError(501, 'prediction_not_configured', 'Prediction model is not configured.');
  }
}

function createTestApp() {
  const pythonClient = new FakePythonClient();
  const app = createApp({ config, pythonClient });
  return { app, pythonClient };
}

async function createUser(app, pythonClient, email, password, role = 'viewer') {
  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  const user = await pythonClient.createUser({
    email,
    password_hash: passwordHash,
    role,
  });
  return user;
}

async function bearerToken(app, user) {
  return app.locals.services.tokenService.issue(user).access_token;
}

test('register assigns viewer role, hashes passwords, and login returns a JWT', async () => {
  const { app, pythonClient } = createTestApp();
  const password = 'SecureTestPass123';
  const registration = await request(app)
    .post('/api/auth/register')
    .send({ email: 'viewer@example.com', password });

  assert.equal(registration.status, 201);
  assert.equal(registration.body.user.role, 'viewer');
  const savedUser = pythonClient.users.get('viewer@example.com');
  assert.notEqual(savedUser.password_hash, password);
  assert.equal(await bcrypt.compare(password, savedUser.password_hash), true);

  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: 'viewer@example.com', password });
  assert.equal(login.status, 200);
  assert.match(login.body.access_token, /^ey/);
});

test('invalid login, invalid JWT, and logout revocation are enforced', async () => {
  const { app, pythonClient } = createTestApp();
  const user = await createUser(app, pythonClient, 'engineer@example.com', 'CorrectPass123', 'engineer');
  const invalidLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: user.email, password: 'WrongPassword123' });
  assert.equal(invalidLogin.status, 401);

  const invalidToken = await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer invalid');
  assert.equal(invalidToken.status, 401);

  const token = await bearerToken(app, user);
  assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status, 200);
  const logout = await request(app)
    .post('/api/auth/logout')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(logout.status, 200);
  const afterLogout = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(afterLogout.status, 401);
});

test('monitoring proxies real service responses and rejects invalid query values', async () => {
  const { app, pythonClient } = createTestApp();
  const user = await createUser(app, pythonClient, 'viewer@example.com', 'CorrectPass123');
  const token = await bearerToken(app, user);

  const overview = await request(app)
    .get('/api/dashboard/overview')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(overview.status, 200);
  assert.equal(overview.body.total_records, 11545);
  assert.ok(pythonClient.calls.some(([name]) => name === 'getOverview'));

  const invalidQuery = await request(app)
    .get('/api/tags?limit=invalid')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(invalidQuery.status, 400);
});

test('malformed JSON and rate limits return consistent JSON errors', async () => {
  const { app } = createTestApp();
  const malformed = await request(app)
    .post('/api/auth/register')
    .set('Content-Type', 'application/json')
    .send('{"email":');
  assert.equal(malformed.status, 400);
  assert.equal(malformed.body.error.code, 'invalid_json');

  const limitedApp = createApp({
    config: { ...config, authRateLimitMax: 1 },
    pythonClient: new FakePythonClient(),
  });
  const loginBody = { email: 'unknown@example.com', password: 'InvalidPass123' };
  await request(limitedApp).post('/api/auth/login').send(loginBody);
  const limited = await request(limitedApp).post('/api/auth/login').send(loginBody);
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error.code, 'rate_limit_exceeded');
});

test('viewer cannot record anomaly actions; engineer action is candidate-validated', async () => {
  const { app, pythonClient } = createTestApp();
  const viewer = await createUser(app, pythonClient, 'viewer@example.com', 'ViewerPass123');
  const viewerToken = await bearerToken(app, viewer);
  const anomalyId = anomalyIdFromTimestamp(pythonClient.anomalyTimestamp);

  const denied = await request(app)
    .post(`/api/anomalies/${anomalyId}/acknowledge`)
    .set('Authorization', `Bearer ${viewerToken}`)
    .send({});
  assert.equal(denied.status, 403);

  const engineer = await createUser(app, pythonClient, 'engineer@example.com', 'EngineerPass123', 'engineer');
  const engineerToken = await bearerToken(app, engineer);
  const action = await request(app)
    .post(`/api/anomalies/${anomalyId}/acknowledge`)
    .set('Authorization', `Bearer ${engineerToken}`)
    .send({ comment: 'Reviewed by engineer.' });
  assert.equal(action.status, 201);
  assert.equal(action.body.action_type, 'acknowledged');
  assert.ok(
    pythonClient.calls.some(
      ([name, body]) =>
        name === 'createAnomalyAction' &&
        body.timestamp === pythonClient.anomalyTimestamp,
    ),
  );
});

test('prediction route clearly preserves the upstream not-configured response', async () => {
  const { app, pythonClient } = createTestApp();
  const user = await createUser(app, pythonClient, 'viewer@example.com', 'ViewerPass123');
  const token = await bearerToken(app, user);
  const response = await request(app)
    .post('/api/predict')
    .set('Authorization', `Bearer ${token}`)
    .send({});

  assert.equal(response.status, 501);
  assert.equal(response.body.error.code, 'prediction_not_configured');
});

test('admin routes are role-protected and expose user, model, and audit services', async () => {
  const { app, pythonClient } = createTestApp();
  const viewer = await createUser(app, pythonClient, 'viewer@example.com', 'ViewerPass123');
  const viewerToken = await bearerToken(app, viewer);
  const denied = await request(app)
    .get('/api/admin/users')
    .set('Authorization', `Bearer ${viewerToken}`);
  assert.equal(denied.status, 403);

  const admin = await createUser(app, pythonClient, 'admin@example.com', 'AdminPass123', 'admin');
  const adminToken = await bearerToken(app, admin);
  const users = await request(app)
    .get('/api/admin/users')
    .set('Authorization', `Bearer ${adminToken}`);
  const model = await request(app)
    .get('/api/admin/model/status')
    .set('Authorization', `Bearer ${adminToken}`);
  const audit = await request(app)
    .get('/api/admin/audit?limit=10')
    .set('Authorization', `Bearer ${adminToken}`);

  assert.equal(users.status, 200);
  assert.equal(users.body.users.length, 2);
  assert.equal(model.body.pca_component_count, 69);
  assert.equal(audit.status, 200);
});
