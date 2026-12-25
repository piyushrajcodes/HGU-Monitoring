const express = require('express');
const { body, param, query } = require('express-validator');
const { validateRequest } = require('../middleware/validate-request');

const anomalyId = param('id')
  .matches(/^[A-Za-z0-9_-]{1,128}$/)
  .withMessage('id must be a valid anomaly identifier.');
const dateQuery = (name) =>
  query(name).optional().isISO8601({ strict: true }).withMessage(`${name} must be an ISO-8601 date.`);

function createAnomalyRoutes({ controller, requireAuth, requireRoles }) {
  const router = express.Router();
  router.get(
    '/',
    requireAuth,
    dateQuery('start'),
    dateQuery('end'),
    query('tag_id').optional().matches(/^[A-Za-z0-9._-]{1,128}$/),
    query('period').optional().isIn(['train', 'holdout']),
    query('min_t2').optional().isFloat({ min: 0 }),
    query('min_spe').optional().isFloat({ min: 0 }),
    query('sort_by').optional().isIn(['timestamp', 'hotelling_t2', 'spe_q_residual']),
    query('sort_order').optional().isIn(['asc', 'desc']),
    query('limit').optional().isInt({ min: 1, max: 5000 }),
    query('offset').optional().isInt({ min: 0 }),
    validateRequest,
    controller.monitoring.anomalies,
  );
  router.get('/:id/actions', requireAuth, anomalyId, validateRequest, controller.actions.listActions);
  router.post(
    '/:id/acknowledge',
    requireAuth,
    requireRoles('admin', 'engineer'),
    anomalyId,
    body('comment').optional().isString().isLength({ max: 2000 }),
    validateRequest,
    controller.actions.acknowledge,
  );
  router.post(
    '/:id/comment',
    requireAuth,
    requireRoles('admin', 'engineer'),
    anomalyId,
    body('comment').isString().trim().notEmpty().isLength({ max: 2000 }),
    validateRequest,
    controller.actions.comment,
  );
  router.post(
    '/:id/false-positive',
    requireAuth,
    requireRoles('admin', 'engineer'),
    anomalyId,
    body('comment').optional().isString().isLength({ max: 2000 }),
    validateRequest,
    controller.actions.falsePositive,
  );
  return router;
}

module.exports = { createAnomalyRoutes };
