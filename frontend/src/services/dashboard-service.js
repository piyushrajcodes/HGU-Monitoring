import api from './api';

function requireObject(payload, name) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(`The ${name} endpoint returned an invalid response.`);
  }
  return payload;
}

function requireItems(payload, name) {
  requireObject(payload, name);
  if (!Array.isArray(payload.items)) {
    throw new Error(`The ${name} endpoint did not return an items list.`);
  }
  return payload.items;
}

export async function login(credentials) {
  const { data } = await api.post('/auth/login', credentials);
  return requireObject(data, 'login');
}

export async function register(credentials) {
  const { data } = await api.post('/auth/register', credentials);
  return requireObject(data, 'registration');
}

export async function getCurrentUser() {
  const { data } = await api.get('/auth/me');
  return requireObject(data, 'current user');
}

export async function logout() {
  const { data } = await api.post('/auth/logout');
  return requireObject(data, 'logout');
}

export async function getOverview() {
  const { data } = await api.get('/dashboard/overview');
  const overview = requireObject(data, 'dashboard overview');
  if (
    !Number.isFinite(overview.record_count) ||
    !Number.isFinite(overview.sensor_tag_count) ||
    !Number.isFinite(overview.anomaly_candidate_count)
  ) {
    throw new Error('The dashboard overview is missing expected dataset fields.');
  }
  return overview;
}

export async function getTags() {
  const { data } = await api.get('/tags', {
    params: { limit: 1000, offset: 0 },
  });
  return requireItems(data, 'sensor tags');
}

export async function getTagHistory(tagId, params) {
  const { data } = await api.get(
    `/tags/${encodeURIComponent(tagId)}/history`,
    { params },
  );
  const history = requireObject(data, 'sensor history');
  if (!Array.isArray(history.items)) {
    throw new Error('The sensor history endpoint did not return an items list.');
  }
  return history.items;
}

export async function getAnomalies() {
  const { data } = await api.get('/anomalies', {
    params: {
      limit: 8,
      offset: 0,
      sort_by: 'timestamp',
      sort_order: 'desc',
    },
  });
  const items = requireItems(data, 'anomalies');
  if (!Number.isFinite(data.total)) {
    throw new Error('The anomalies endpoint did not return a total count.');
  }
  return { total: data.total, items };
}
