const { AppError } = require('../errors/app-error');

function notFound(req, res, next) {
  next(new AppError(404, 'not_found', 'API route not found.'));
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }
  const status = Number.isInteger(error.status) ? error.status : 500;
  const code =
    error.type === 'entity.parse.failed'
      ? 'invalid_json'
      : error.type === 'entity.too.large'
        ? 'request_too_large'
        : error.code || 'internal_error';
  if (status >= 500) {
    console.error(
      JSON.stringify({
        event: 'api_error',
        method: req.method,
        path: req.path,
        status,
        code,
      }),
    );
  }
  const payload = {
    error: {
      code,
      message:
        code === 'invalid_json'
          ? 'Request body must be valid JSON.'
          : code === 'request_too_large'
            ? 'Request body exceeds the allowed size.'
            : status >= 500 && code === 'internal_error'
              ? 'The API could not complete the request.'
              : error.message,
    },
  };
  if (error.details) {
    payload.error.details = error.details;
  }
  if (error instanceof AppError && error.details?.upstreamStatus) {
    payload.error.upstream_status = error.details.upstreamStatus;
  }
  return res.status(status).json(payload);
}

module.exports = { notFound, errorHandler };
