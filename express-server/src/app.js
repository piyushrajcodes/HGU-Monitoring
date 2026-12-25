const crypto = require('node:crypto');
const cors = require('cors');
const express = require('express');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');

const { loadConfig } = require('./config/env');
const { AppError } = require('./errors/app-error');
const { createAuthMiddleware } = require('./middleware/auth');
const { asyncHandler } = require('./middleware/async-handler');
const { errorHandler, notFound } = require('./middleware/error-handler');
const { createAdminController } = require('./controllers/admin-controller');
const { createAnomalyController } = require('./controllers/anomaly-controller');
const { createAuthController } = require('./controllers/auth-controller');
const { createMonitoringController } = require('./controllers/monitoring-controller');
const { createAdminRoutes } = require('./routes/admin-routes');
const { createAnomalyRoutes } = require('./routes/anomaly-routes');
const { createAuthRoutes } = require('./routes/auth-routes');
const { createMonitoringRoutes } = require('./routes/monitoring-routes');
const { AnomalyActionService } = require('./services/anomaly-action-service');
const { AuthService } = require('./services/auth-service');
const { PythonClient } = require('./services/python-client');
const { TokenService } = require('./services/token-service');

function createApp(options = {}) {
  const config = options.config || loadConfig();
  const pythonClient = options.pythonClient || new PythonClient(config);
  const tokenService = options.tokenService || new TokenService(config);
  const authService =
    options.authService ||
    new AuthService({ pythonClient, tokenService, config });
  const { requireAuth, requireRoles } = createAuthMiddleware({
    tokenService,
    authService,
  });
  const monitoringController = createMonitoringController(pythonClient);
  const actionService = new AnomalyActionService({
    pythonClient,
    mlClient: pythonClient,
  });
  const app = express();
  app.disable('x-powered-by');
  app.locals.services = { pythonClient, tokenService, authService, actionService };
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new AppError(403, 'cors_origin_denied', 'Origin is not allowed.'));
      },
    }),
  );
  app.use(
    rateLimit({
      windowMs: config.rateLimitWindowMs,
      limit: config.rateLimitMax,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (req, res, next) =>
        next(new AppError(429, 'rate_limit_exceeded', 'Too many requests.')),
    }),
  );
  app.use(express.json({ limit: '64kb', strict: true }));
  app.use((req, res, next) => {
    const requestId = crypto.randomUUID();
    const started = process.hrtime.bigint();
    res.setHeader('X-Request-Id', requestId);
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      console.info(
        JSON.stringify({
          event: 'api_request',
          request_id: requestId,
          method: req.method,
          path: req.path,
          status: res.statusCode,
          duration_ms: Number(durationMs.toFixed(2)),
        }),
      );
    });
    next();
  });

  const authLimiter = rateLimit({
    windowMs: config.rateLimitWindowMs,
    limit: config.authRateLimitMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res, next) =>
      next(new AppError(429, 'rate_limit_exceeded', 'Too many requests.')),
  });
  const authController = createAuthController(authService);
  const anomalyController = createAnomalyController(actionService);
  const adminController = createAdminController(pythonClient);

  app.use(
    '/api/auth',
    createAuthRoutes({ controller: authController, requireAuth, authLimiter }),
  );
  app.use(
    '/api/anomalies',
    createAnomalyRoutes({
      controller: { monitoring: monitoringController, actions: anomalyController },
      requireAuth,
      requireRoles,
    }),
  );
  app.use(
    '/api',
    createMonitoringRoutes({
      controller: monitoringController,
      requireAuth,
    }),
  );
  app.use(
    '/api/admin',
    createAdminRoutes({
      controller: adminController,
      requireAuth,
      requireRoles,
    }),
  );
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp, asyncHandler };
