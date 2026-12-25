const { asyncHandler } = require('../middleware/async-handler');

function createAdminController(pythonClient) {
  return {
    users: asyncHandler(async (req, res) => {
      res.json(await pythonClient.listUsers());
    }),
    updateUser: asyncHandler(async (req, res) => {
      const user = await pythonClient.updateUser(req.params.id, req.body);
      await pythonClient.writeAudit({
        event_type: 'admin.user.updated',
        user_id: req.user.id,
        resource_type: 'user',
        resource_id: user.id,
        details: {
          changed_fields: Object.keys(req.body),
        },
      });
      res.json({ user });
    }),
    audit: asyncHandler(async (req, res) => {
      res.json(await pythonClient.getAudit(Number(req.query.limit || 100)));
    }),
    model: asyncHandler(async (req, res) => {
      res.json(await pythonClient.getModelStatus());
    }),
  };
}

module.exports = { createAdminController };
