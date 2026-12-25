const assert = require('node:assert/strict');
const test = require('node:test');
const { loadConfig } = require('../src/config/env');

const validEnv = {
  JWT_SECRET: 'jwt-secret-that-is-long-enough-for-tests-123456',
  HGU_INTERNAL_API_KEY: 'internal-key-that-is-long-enough-for-tests-123456',
};

test('configuration rejects template secrets and shared JWT/internal secrets', () => {
  assert.throws(
    () =>
      loadConfig({
        ...validEnv,
        JWT_SECRET: 'replace-with-a-random-secret-at-least-32-characters',
      }),
    /project-root \.env file/,
  );
  assert.throws(
    () =>
      loadConfig({
        ...validEnv,
        HGU_INTERNAL_API_KEY: validEnv.JWT_SECRET,
      }),
    /must be different/,
  );
});

test('configuration enforces a safe bcrypt work factor', () => {
  assert.throws(
    () => loadConfig({ ...validEnv, BCRYPT_ROUNDS: '4' }),
    /BCRYPT_ROUNDS/,
  );
  assert.equal(loadConfig(validEnv).bcryptRounds, 12);
});
