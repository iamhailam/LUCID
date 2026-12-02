export function getApiBaseUrl(customEnv = import.meta.env) {
  const configured = customEnv?.VITE_API_BASE_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }
  return '/api/v1';
}

export async function fetchApiStatus(endpoint) {
  const url = `${getApiBaseUrl()}${endpoint}`;
  try {
    const response = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    const payload = await response.json().catch(() => null);
    return {
      ok: response.ok,
      status: response.status,
      data: payload,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      data: {
        code: 'NETWORK_ERROR',
        message: 'Không thể kết nối tới máy chủ API cục bộ.',
      },
    };
  }
}
