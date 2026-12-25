const express = require('express');
const { body } = require('express-validator');
const { validateRequest } = require('../middleware/validate-request');

function createAuthRoutes({ controller, requireAuth, authLimiter }) {
  const router = express.Router();
  const credentials = [
    body('email').isEmail().withMessage('email must be valid.').bail().isLength({ max: 320 }),
    body('password')
      .isString()
      .withMessage('password is required.')
      .bail()
      .isLength({ min: 10, max: 72 })
      .withMessage('password must be 10 to 72 characters.')
      .bail()
      .custom((value) => Buffer.byteLength(value, 'utf8') <= 72)
      .withMessage('password must be at most 72 UTF-8 bytes.'),
  ];

  router.post('/register', authLimiter, credentials, validateRequest, controller.register);
  router.post('/login', authLimiter, credentials, validateRequest, controller.login);
  router.post('/logout', requireAuth, controller.logout);
  router.get('/me', requireAuth, controller.me);
  return router;
}

module.exports = { createAuthRoutes };
