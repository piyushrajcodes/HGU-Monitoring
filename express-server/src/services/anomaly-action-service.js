const { AppError } = require('../errors/app-error');

const TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/;

function timestampFromAnomalyId(anomalyId) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(anomalyId)) {
    throw new AppError(400, 'invalid_anomaly_id', 'Invalid anomaly identifier.');
  }
  const timestamp = Buffer.from(anomalyId, 'base64url').toString('utf8');
  if (
    Buffer.from(timestamp, 'utf8').toString('base64url') !== anomalyId ||
    !TIMESTAMP_PATTERN.test(timestamp) ||
    Number.isNaN(Date.parse(`${timestamp}Z`))
  ) {
    throw new AppError(400, 'invalid_anomaly_id', 'Invalid anomaly identifier.');
  }
  return timestamp;
}

function anomalyIdFromTimestamp(timestamp) {
  return Buffer.from(timestamp, 'utf8').toString('base64url');
}

class AnomalyActionService {
  constructor({ pythonClient, mlClient }) {
    this.pythonClient = pythonClient;
    this.mlClient = mlClient;
  }

  async _ensureCandidate(timestamp) {
    const result = await this.mlClient.getAnomalies({
      start: timestamp,
      end: timestamp,
      limit: 5000,
      offset: 0,
    });
    if (!result.items.some((item) => item.timestamp === timestamp)) {
      throw new AppError(404, 'anomaly_not_found', 'No anomaly candidate exists at this timestamp.');
    }
  }

  async record(user, anomalyId, actionType, comment) {
    const timestamp = timestampFromAnomalyId(anomalyId);
    await this._ensureCandidate(timestamp);
    const action = await this.pythonClient.createAnomalyAction({
      user_id: user.id,
      timestamp,
      action_type: actionType,
      comment: comment || null,
    });
    return { ...action, anomaly_id: anomalyId };
  }

  async list(anomalyId) {
    const timestamp = timestampFromAnomalyId(anomalyId);
    await this._ensureCandidate(timestamp);
    const result = await this.pythonClient.getAnomalyActions(timestamp);
    return { anomaly_id: anomalyId, items: result.items };
  }
}

module.exports = {
  AnomalyActionService,
  anomalyIdFromTimestamp,
  timestampFromAnomalyId,
};
