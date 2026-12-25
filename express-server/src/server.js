const { createApp } = require('./app');
const { loadConfig } = require('./config/env');

const config = loadConfig();
const app = createApp({ config });
const server = app.listen(config.port, '127.0.0.1', () => {
  console.info(
    JSON.stringify({
      event: 'server_started',
      port: config.port,
      environment: config.nodeEnv,
    }),
  );
});

function shutdown(signal) {
  console.info(JSON.stringify({ event: 'server_shutdown', signal }));
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
