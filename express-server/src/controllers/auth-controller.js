const { asyncHandler } = require('../middleware/async-handler');

function createAuthController(authService) {
  return {
    register: asyncHandler(async (req, res) => {
      const result = await authService.register({
        email: req.body.email,
        password: req.body.password,
      });
      res.status(201).json(result);
    }),

    login: asyncHandler(async (req, res) => {
      res.json(
        await authService.login({
          email: req.body.email,
          password: req.body.password,
        }),
      );
    }),

    logout: asyncHandler(async (req, res) => {
      res.json(await authService.logout(req.user, req.authClaims));
    }),

    me: (req, res) => {
      res.json({ user: req.user });
    },
  };
}

module.exports = { createAuthController };
