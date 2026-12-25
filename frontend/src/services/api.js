import axios from 'axios';

const TOKEN_KEY = 'hgu_access_token';
const apiOrigin = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000'
).replace(/\/+$/, '');
const api = axios.create({
  baseURL: apiOrigin.endsWith('/api') ? apiOrigin : `${apiOrigin}/api`,
  timeout: 15000,
  headers: { Accept: 'application/json' },
});

export function getAccessToken() {
  return window.sessionStorage.getItem(TOKEN_KEY);
}

export function saveAccessToken(token) {
  window.sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearAccessToken() {
  window.sessionStorage.removeItem(TOKEN_KEY);
}

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = error.config?.url || '';
    const isCredentialRequest =
      requestUrl.endsWith('/auth/login') || requestUrl.endsWith('/auth/register');
    if (error.response?.status === 401 && !isCredentialRequest) {
      clearAccessToken();
      window.dispatchEvent(new CustomEvent('hgu:session-expired'));
    }
    return Promise.reject(error);
  },
);

export default api;
