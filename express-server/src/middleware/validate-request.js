const { validationResult } = require('express-validator');
const { AppError } = require('../errors/app-error');

function validateRequest(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    return next(
      new AppError(
        400,
        'invalid_request',
        'Request validation failed.',
        result.array().map(({ path, msg, location }) => ({ path, location, message: msg })),
      ),
    );
  }
  return next();
}

module.exports = { validateRequest };
