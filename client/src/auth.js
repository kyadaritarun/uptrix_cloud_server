// Login token handling. The token lives in sessionStorage (cleared when the tab closes).
const KEY = 'uptrix_token';

export const getToken = () => sessionStorage.getItem(KEY) || '';
export const setToken = (token) => sessionStorage.setItem(KEY, token);
export const clearToken = () => {
  sessionStorage.removeItem(KEY);
  sessionStorage.removeItem('uptrix_user');
};

/** WebSocket URL that carries the login token (browsers cannot set headers on WebSockets). */
export function wsUrl(type) {
  const wsBase = (import.meta.env.VITE_WS_URL || '').replace(/\/+$/, '');
  const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
  
  if (wsBase) {
    return `${wsBase}/ws?type=${type}&token=${encodeURIComponent(getToken())}`;
  }
  if (apiBase) {
    const wsFromApi = apiBase.replace(/^http/i, 'ws');
    return `${wsFromApi}/ws?type=${type}&token=${encodeURIComponent(getToken())}`;
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?type=${type}&token=${encodeURIComponent(getToken())}`;
}

/**
 * Wraps window.fetch once so every call to /api/* automatically sends the token,
 * and an expired/invalid token sends the user back to the login page.
 */
export function installAuthFetch() {
  if (window.__uptrixFetchPatched) return;
  window.__uptrixFetchPatched = true;
  const original = window.fetch.bind(window);

  window.fetch = async (input, init = {}) => {
    let url = typeof input === 'string' ? input : input?.url || '';
    const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

    const isApi = url.startsWith('/api/') || (apiBase && url.startsWith(`${apiBase}/api/`));
    const isLogin = url.includes('/api/auth/login');

    if (apiBase && typeof input === 'string' && input.startsWith('/api/')) {
      input = `${apiBase}${input}`;
      url = input;
    }

    if (isApi && !isLogin) {
      const headers = new Headers(init.headers || {});
      const token = getToken();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      init = { ...init, headers };
    }

    const response = await original(input, init);
    if (isApi && !isLogin && response.status === 401) {
      clearToken();
      window.dispatchEvent(new Event('uptrix:logout'));
    }
    return response;
  };
}
