const { asyncHandler } = require('../middleware/async-handler');

function createAnomalyController(actionService) {
  return {
    acknowledge: asyncHandler(async (req, res) => {
      res.status(201).json(
        await actionService.record(
          req.user,
          req.params.id,
          'acknowledged',
          req.body.comment,
        ),
      );
    }),
    comment: asyncHandler(async (req, res) => {
      res.status(201).json(
        await actionService.record(
          req.user,
          req.params.id,
          'comment',
          req.body.comment,
        ),
      );
    }),
    falsePositive: asyncHandler(async (req, res) => {
      res.status(201).json(
        await actionService.record(
          req.user,
          req.params.id,
          'false_positive',
          req.body.comment,
        ),
      );
    }),
    listActions: asyncHandler(async (req, res) => {
      res.json(await actionService.list(req.params.id));
    }),
  };
}

module.exports = { createAnomalyController };
