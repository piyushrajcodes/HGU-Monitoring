class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

class UpstreamError extends AppError {
  constructor(status, code, message, details) {
    super(status, code, message, details);
    this.name = 'UpstreamError';
  }
}

module.exports = { AppError, UpstreamError };
