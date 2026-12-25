const express = require('express');
const { body, param, query } = require('express-validator');
const { validateRequest } = require('../middleware/validate-request');

function createAdminRoutes({ controller, requireAuth, requireRoles }) {
  const router = express.Router();
  router.use(requireAuth, requireRoles('admin'));
  router.get('/users', controller.users);
  router.patch(
    '/users/:id',
    param('id').isUUID(),
    body().custom(
      (value) =>
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.keys(value).length > 0 &&
        Object.keys(value).every((key) => ['role', 'is_active'].includes(key)),
    ),
    body('role').optional().isIn(['admin', 'engineer', 'viewer']),
    body('is_active').optional().isBoolean(),
    validateRequest,
    controller.updateUser,
  );
  router.get(
    '/audit',
    query('limit').optional().isInt({ min: 1, max: 1000 }),
    validateRequest,
    controller.audit,
  );
  router.get('/model/status', controller.model);
  return router;
}

module.exports = { createAdminRoutes };
