const { asyncHandler } = require('../middleware/async-handler');
const { anomalyIdFromTimestamp } = require('../services/anomaly-action-service');

function createMonitoringController(pythonClient) {
  return {
    overview: asyncHandler(async (req, res) => {
      res.json(await pythonClient.getOverview());
    }),
    tags: asyncHandler(async (req, res) => {
      res.json(
        await pythonClient.getTags({
          search: req.query.search,
          limit: req.query.limit,
          offset: req.query.offset,
        }),
      );
    }),
    tagStatistics: asyncHandler(async (req, res) => {
      res.json(await pythonClient.getTagStatistics(req.params.tag_id));
    }),
    tagHistory: asyncHandler(async (req, res) => {
      res.json(
        await pythonClient.getTagHistory(req.params.tag_id, {
          start: req.query.start,
          end: req.query.end,
          limit: req.query.limit,
          offset: req.query.offset,
        }),
      );
    }),
    anomalies: asyncHandler(async (req, res) => {
      const result = await pythonClient.getAnomalies({
        start: req.query.start,
        end: req.query.end,
        tag_id: req.query.tag_id,
        period: req.query.period,
        min_t2: req.query.min_t2,
        min_spe: req.query.min_spe,
        sort_by: req.query.sort_by,
        sort_order: req.query.sort_order,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      res.json({
        ...result,
        items: result.items.map((item) => ({
          ...item,
          anomaly_id: anomalyIdFromTimestamp(item.timestamp),
        })),
      });
    }),
    dataQuality: asyncHandler(async (req, res) => {
      res.json(await pythonClient.getDataQuality());
    }),
    modelStatus: asyncHandler(async (req, res) => {
      res.json(await pythonClient.getModelStatus());
    }),
    predict: asyncHandler(async (req, res) => {
      const result = await pythonClient.predict(req.body || {});
      res.json(result);
    }),
  };
}

module.exports = { createMonitoringController };
