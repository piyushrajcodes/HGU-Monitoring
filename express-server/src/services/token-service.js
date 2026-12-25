const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { AppError } = require('../errors/app-error');

class TokenService {
  constructor(config) {
    this.config = config;
  }

  issue(user) {
    const jti = crypto.randomUUID();
    const token = jwt.sign(
      { email: user.email, role: user.role },
      this.config.jwtSecret,
      {
        subject: user.id,
        jwtid: jti,
        expiresIn: this.config.jwtExpiresIn,
        algorithm: 'HS256',
      },
    );
    const payload = jwt.decode(token);
    return {
      access_token: token,
      token_type: 'Bearer',
      expires_at: payload.exp,
      expires_in: this.config.jwtExpiresIn,
    };
  }

  verify(token) {
    try {
      const payload = jwt.verify(token, this.config.jwtSecret, {
        algorithms: ['HS256'],
      });
      if (!payload.sub || !payload.jti || !payload.role) {
        throw new AppError(401, 'invalid_token', 'Invalid authentication token.');
      }
      return payload;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError(401, 'invalid_token', 'Invalid or expired authentication token.');
    }
  }
}

module.exports = { TokenService };
