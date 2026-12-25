const axios = require('axios');
const { UpstreamError } = require('../errors/app-error');

class PythonClient {
  constructor(config, axiosFactory = axios.create) {
    this.ml = axiosFactory({
      baseURL: `${config.mlServiceUrl.replace(/\/+$/, '')}/ml`,
      timeout: config.requestTimeoutMs,
      headers: { Accept: 'application/json' },
    });
    this.internal = axiosFactory({
      baseURL: `${config.pythonInternalUrl.replace(/\/+$/, '')}/internal`,
      timeout: config.requestTimeoutMs,
      headers: {
        Accept: 'application/json',
        'X-Internal-Api-Key': config.internalApiKey,
      },
    });
  }

  async mlRequest(method, path, options = {}) {
    return this._request(this.ml, method, path, options);
  }

  async internalRequest(method, path, options = {}) {
    return this._request(this.internal, method, path, options);
  }

  async _request(client, method, path, options) {
    try {
      const response = await client.request({ method, url: path, ...options });
      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response) {
        const body = error.response.data;
        const responseError = body && body.error ? body.error : {};
        throw new UpstreamError(
          error.response.status,
          responseError.code || 'upstream_error',
          responseError.message || 'An upstream service rejected the request.',
          { upstreamStatus: error.response.status },
        );
      }
      if (axios.isAxiosError(error)) {
        throw new UpstreamError(
          503,
          'upstream_unavailable',
          'A required backend service is unavailable.',
        );
      }
      throw error;
    }
  }

  getOverview() {
    return this.mlRequest('get', '/overview');
  }

  getTags(params) {
    return this.mlRequest('get', '/tags', { params });
  }

  getTagStatistics(tagId) {
    return this.mlRequest('get', `/tags/${encodeURIComponent(tagId)}/statistics`);
  }

  getTagHistory(tagId, params) {
    return this.mlRequest('get', `/tags/${encodeURIComponent(tagId)}/history`, {
      params,
    });
  }

  getAnomalies(params) {
    return this.mlRequest('get', '/anomalies', { params });
  }

  getDataQuality() {
    return this.mlRequest('get', '/data-quality');
  }

  getModelStatus() {
    return this.mlRequest('get', '/model/status');
  }

  predict(body) {
    return this.mlRequest('post', '/predict', { data: body });
  }

  createUser(body) {
    return this.internalRequest('post', '/users', { data: body });
  }

  getUserByEmail(email) {
    return this.internalRequest('get', '/users/by-email', { params: { email } });
  }

  getUserById(userId) {
    return this.internalRequest('get', `/users/${encodeURIComponent(userId)}`);
  }

  listUsers() {
    return this.internalRequest('get', '/users');
  }

  updateUser(userId, body) {
    return this.internalRequest('patch', `/users/${encodeURIComponent(userId)}`, {
      data: body,
    });
  }

  verifySession(userId, jti) {
    return this.internalRequest('post', '/sessions/verify', {
      data: { user_id: userId, jti },
    });
  }

  revokeSession(userId, jti, expiresAt) {
    return this.internalRequest('post', '/sessions/revoke', {
      data: { user_id: userId, jti, expires_at: expiresAt },
    });
  }

  writeAudit(body) {
    return this.internalRequest('post', '/audit', { data: body });
  }

  getAudit(limit) {
    return this.internalRequest('get', '/audit', { params: { limit } });
  }

  createAnomalyAction(body) {
    return this.internalRequest('post', '/anomaly-actions', { data: body });
  }

  getAnomalyActions(timestamp) {
    return this.internalRequest('get', '/anomaly-actions', {
      params: { timestamp },
    });
  }
}

module.exports = { PythonClient };
