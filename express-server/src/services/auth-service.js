const bcrypt = require('bcrypt');
const { AppError } = require('../errors/app-error');

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    is_active: user.is_active,
    created_at: user.created_at,
  };
}

class AuthService {
  constructor({ pythonClient, tokenService, config, passwordHasher = bcrypt }) {
    this.pythonClient = pythonClient;
    this.tokenService = tokenService;
    this.config = config;
    this.passwordHasher = passwordHasher;
  }

  async register({ email, password }) {
    const hash = await this.passwordHasher.hash(password, this.config.bcryptRounds);
    const user = await this.pythonClient.createUser({
      email: email.trim().toLowerCase(),
      password_hash: hash,
      role: 'viewer',
    });
    await this.pythonClient.writeAudit({
      event_type: 'auth.register.success',
      user_id: user.id,
      resource_type: 'user',
      resource_id: user.id,
      details: { assigned_role: 'viewer' },
    });
    return { user: publicUser(user), ...this.tokenService.issue(user) };
  }

  async login({ email, password }) {
    const normalizedEmail = email.trim().toLowerCase();
    let user;
    try {
      user = await this.pythonClient.getUserByEmail(normalizedEmail);
    } catch (error) {
      if (!(error.status === 404 || error.code === 'user_not_found')) {
        throw error;
      }
    }

    const passwordMatches =
      user &&
      user.is_active &&
      (await this.passwordHasher.compare(password, user.password_hash));
    if (!passwordMatches) {
      await this.pythonClient.writeAudit({
        event_type: 'auth.login.failed',
        details: {},
      });
      throw new AppError(401, 'invalid_credentials', 'Invalid email or password.');
    }

    await this.pythonClient.writeAudit({
      event_type: 'auth.login.success',
      user_id: user.id,
      resource_type: 'user',
      resource_id: user.id,
      details: {},
    });
    return { user: publicUser(user), ...this.tokenService.issue(user) };
  }

  async logout(user, tokenClaims) {
    await this.pythonClient.revokeSession(
      user.id,
      tokenClaims.jti,
      tokenClaims.exp,
    );
    await this.pythonClient.writeAudit({
      event_type: 'auth.logout',
      user_id: user.id,
      resource_type: 'user',
      resource_id: user.id,
      details: {},
    });
    return { logged_out: true };
  }

  async verifySession(tokenClaims) {
    const result = await this.pythonClient.verifySession(
      tokenClaims.sub,
      tokenClaims.jti,
    );
    if (!result.valid || !result.user) {
      throw new AppError(401, 'invalid_session', 'Authentication session is no longer valid.');
    }
    return publicUser(result.user);
  }
}

module.exports = { AuthService, publicUser };
