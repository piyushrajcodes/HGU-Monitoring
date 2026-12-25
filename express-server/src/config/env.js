const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({
  path: process.env.ENV_FILE || path.resolve(__dirname, '../../../.env'),
});

function loadConfig(env = process.env) {
  const jwtSecret = env.JWT_SECRET;
  const internalApiKey = env.HGU_INTERNAL_API_KEY;
  if (
    !jwtSecret ||
    jwtSecret.length < 32 ||
    /^(replace-with|change-me)/i.test(jwtSecret)
  ) {
    throw new Error(
      'JWT_SECRET is missing, is still a template value, or is shorter than 32 characters. Set it in the project-root .env file.',
    );
  }
  if (
    !internalApiKey ||
    internalApiKey.length < 32 ||
    /^(replace-with|change-me)/i.test(internalApiKey)
  ) {
    throw new Error(
      'HGU_INTERNAL_API_KEY is missing, is still a template value, or is shorter than 32 characters. Set it in the project-root .env file.',
    );
  }
  if (jwtSecret === internalApiKey) {
    throw new Error('JWT_SECRET and HGU_INTERNAL_API_KEY must be different values.');
  }
  const bcryptRounds = Number(env.BCRYPT_ROUNDS || 12);
  if (!Number.isInteger(bcryptRounds) || bcryptRounds < 10 || bcryptRounds > 15) {
    throw new Error('BCRYPT_ROUNDS must be an integer from 10 to 15.');
  }

  return {
    nodeEnv: env.NODE_ENV || 'development',
    port: Number(env.PORT || 3000),
    mlServiceUrl: env.ML_SERVICE_URL || 'http://127.0.0.1:5001',
    pythonInternalUrl: env.PYTHON_INTERNAL_URL || 'http://127.0.0.1:5001',
    internalApiKey,
    jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN || '1h',
    bcryptRounds,
    corsOrigins: (env.CORS_ORIGINS || 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    rateLimitWindowMs: Number(env.RATE_LIMIT_WINDOW_MS || 900000),
    rateLimitMax: Number(env.RATE_LIMIT_MAX || 200),
    authRateLimitMax: Number(env.AUTH_RATE_LIMIT_MAX || 20),
    requestTimeoutMs: Number(env.REQUEST_TIMEOUT_MS || 5000),
  };
}

module.exports = { loadConfig };
