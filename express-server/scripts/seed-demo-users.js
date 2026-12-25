const path = require('node:path');
const dotenv = require('dotenv');
const bcrypt = require('bcrypt');
const { loadConfig } = require('../src/config/env');
const { PythonClient } = require('../src/services/python-client');

dotenv.config({
  path: process.env.ENV_FILE || path.resolve(__dirname, '../../.env'),
});

async function seedDemoUsers() {
  if (
    process.env.NODE_ENV !== 'development' ||
    process.env.DEMO_USERS_ENABLED !== 'true'
  ) {
    throw new Error(
      'Demo-user seeding requires NODE_ENV=development and DEMO_USERS_ENABLED=true.',
    );
  }

  const config = loadConfig();
  const pythonClient = new PythonClient(config);
  const demoUsers = [
    ['DEMO_ADMIN_EMAIL', 'DEMO_ADMIN_PASSWORD', 'admin'],
    ['DEMO_ENGINEER_EMAIL', 'DEMO_ENGINEER_PASSWORD', 'engineer'],
    ['DEMO_VIEWER_EMAIL', 'DEMO_VIEWER_PASSWORD', 'viewer'],
  ];

  for (const [emailKey, passwordKey, role] of demoUsers) {
    const email = process.env[emailKey];
    const password = process.env[passwordKey];
    if (!email || !password || Buffer.byteLength(password, 'utf8') < 10) {
      throw new Error(`${emailKey} and a ${passwordKey} of at least 10 bytes are required.`);
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new Error(`${passwordKey} must not exceed 72 UTF-8 bytes.`);
    }

    try {
      await pythonClient.getUserByEmail(email);
      console.info(`Demo account already exists for role ${role}.`);
    } catch (error) {
      if (error.code !== 'user_not_found' && error.status !== 404) {
        throw error;
      }
      const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
      await pythonClient.createUser({
        email,
        password_hash: passwordHash,
        role,
      });
      console.info(`Created development demo account for role ${role}.`);
    }
  }
}

seedDemoUsers().catch((error) => {
  console.error(`Demo-user seeding failed: ${error.message}`);
  process.exitCode = 1;
});
