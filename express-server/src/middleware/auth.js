const { AppError } = require('../errors/app-error');
const { asyncHandler } = require('./async-handler');

function createAuthMiddleware({ tokenService, authService }) {
  const requireAuth = asyncHandler(async (req, res, next) => {
    const header = req.get('authorization') || '';
    const match = header.match(/^Bearer\s+([^\s]+)$/i);
    if (!match) {
      throw new AppError(401, 'authentication_required', 'A bearer token is required.');
    }
    const claims = tokenService.verify(match[1]);
    req.authClaims = claims;
    req.user = await authService.verifySession(claims);
    return next();
  });

  const requireRoles = (...roles) => (req, res, next) => {
    if (!req.user) {
      return next(
        new AppError(401, 'authentication_required', 'Authentication is required.'),
      );
    }
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, 'forbidden', 'Your role cannot access this resource.'));
    }
    return next();
  };

  return { requireAuth, requireRoles };
}

module.exports = { createAuthMiddleware };
