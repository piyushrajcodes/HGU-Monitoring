const express = require('express');
const { body, param, query } = require('express-validator');
const { validateRequest } = require('../middleware/validate-request');

const tagId = param('tag_id')
  .matches(/^[A-Za-z0-9._-]{1,128}$/)
  .withMessage('tag_id has invalid characters.');
const dateQuery = (name) =>
  query(name).optional().isISO8601({ strict: true }).withMessage(`${name} must be an ISO-8601 date.`);
const pagination = [
  query('limit').optional().isInt({ min: 1, max: 20000 }),
  query('offset').optional().isInt({ min: 0 }),
];

function createMonitoringRoutes({ controller, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/dashboard/overview', controller.overview);
  router.get(
    '/tags',
    query('search').optional().isString().isLength({ max: 128 }),
    query('limit').optional().isInt({ min: 1, max: 1000 }),
    query('offset').optional().isInt({ min: 0 }),
    validateRequest,
    controller.tags,
  );
  router.get('/tags/:tag_id/statistics', tagId, validateRequest, controller.tagStatistics);
  router.get(
    '/tags/:tag_id/history',
    tagId,
    dateQuery('start'),
    dateQuery('end'),
    ...pagination,
    validateRequest,
    controller.tagHistory,
  );
  router.get(
    '/data-quality',
    controller.dataQuality,
  );
  router.get('/model/status', controller.modelStatus);
  router.post(
    '/predict',
    body().custom((value) => value === undefined || (value !== null && typeof value === 'object' && !Array.isArray(value))),
    validateRequest,
    controller.predict,
  );
  return router;
}

module.exports = { createMonitoringRoutes, dateQuery, pagination, tagId };
