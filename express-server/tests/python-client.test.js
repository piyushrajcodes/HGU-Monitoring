const assert = require('node:assert/strict');
const test = require('node:test');
const { PythonClient } = require('../src/services/python-client');

const config = {
  mlServiceUrl: 'http://127.0.0.1:5001',
  pythonInternalUrl: 'http://127.0.0.1:5001',
  internalApiKey: 'internal-key-that-is-long-enough-for-tests-123456',
  requestTimeoutMs: 2000,
};

test('Python client forwards requests to Flask and preserves configured responses', async () => {
  const clients = [];
  const pythonClient = new PythonClient(config, (options) => {
    const client = {
      options,
      request: async (requestOptions) => ({
        data: { base_url: options.baseURL, requested_path: requestOptions.url },
      }),
    };
    clients.push(client);
    return client;
  });

  const result = await pythonClient.mlRequest('get', '/overview');
  assert.equal(result.base_url, 'http://127.0.0.1:5001/ml');
  assert.equal(result.requested_path, '/overview');
  assert.equal(clients[1].options.headers['X-Internal-Api-Key'], config.internalApiKey);
});

test('Python client preserves an upstream 501 and normalizes network failures', async () => {
  const pythonClient = new PythonClient(config, () => ({
    request: async () => {
      const error = new Error('upstream response');
      error.isAxiosError = true;
      error.response = {
        status: 501,
        data: {
          error: {
            code: 'prediction_not_configured',
            message: 'Prediction model is not configured.',
          },
        },
      };
      throw error;
    },
  }));
  await assert.rejects(pythonClient.predict({}), (error) => {
    assert.equal(error.status, 501);
    assert.equal(error.code, 'prediction_not_configured');
    return true;
  });

  const unavailableClient = new PythonClient(config, () => ({
    request: async () => {
      const error = new Error('network failure');
      error.isAxiosError = true;
      throw error;
    },
  }));
  await assert.rejects(unavailableClient.getOverview(), (error) => {
    assert.equal(error.status, 503);
    assert.equal(error.code, 'upstream_unavailable');
    return true;
  });
});
