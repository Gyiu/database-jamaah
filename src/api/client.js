const TOKEN_KEY = 'dbt_auth_token';

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

let unauthorizedHandler = null;
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export async function apiFetch(path, options = {}) {
  const token = getStoredToken();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    if (res.status === 401 && unauthorizedHandler && !path.startsWith('/api/auth/login')) {
      unauthorizedHandler();
    }
    const message = data?.error || `Permintaan gagal (${res.status})`;
    const error = new Error(message);
    error.status = res.status;
    throw error;
  }

  return data;
}

export async function apiDownload(path, fallbackFilename) {
  const token = getStoredToken();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { headers });
  if (!res.ok) {
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : null;
    if (res.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }
    const error = new Error(data?.error || `Gagal mengunduh file (${res.status})`);
    error.status = res.status;
    throw error;
  }

  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match ? match[1] : fallbackFilename;

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function apiImportSpreadsheet(
  path,
  { file, googleSheetUrl, autoCreateMaster = true, extraFields = {} }
) {
  if (file) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('autoCreateMaster', String(autoCreateMaster));
    for (const [key, val] of Object.entries(extraFields)) {
      if (val !== undefined && val !== null) {
        formData.append(key, String(val));
      }
    }
    return apiFetch(path, {
      method: 'POST',
      body: formData,
    });
  }

  return apiFetch(path, {
    method: 'POST',
    body: JSON.stringify({
      googleSheetUrl,
      autoCreateMaster,
      ...extraFields,
    }),
  });
}

export function subscribeDataImported(callback) {
  window.addEventListener('dbt:data-imported', callback);
  return () => window.removeEventListener('dbt:data-imported', callback);
}
