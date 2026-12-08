export class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function apiBase() {
  return String(import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
}

export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`${apiBase()}${path}`, {
      method: options.method || 'GET',
      credentials: 'include',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
      body: options.body ? JSON.stringify(options.body) : options.raw,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the DukaanOS API. Locally, start it with npm run dev. On the public website, set VITE_API_BASE to the API host.', 'NETWORK');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data?.error
      || (response.status === 404
        ? 'The API route was not found. This host is serving the website, but the DukaanOS API is not connected.'
        : `The server returned HTTP ${response.status} without an error message.`);
    throw new ApiError(response.status, message, data?.code || 'ERROR');
  }
  if (!data) throw new ApiError(response.status, 'The server response was not JSON.', 'BAD_RESPONSE');
  return data;
}
