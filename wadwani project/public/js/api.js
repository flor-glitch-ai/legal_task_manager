export async function api(url, options = {}) {
  const opts = {
    credentials: 'same-origin',
    ...options,
  };

  if (opts.body && !(opts.body instanceof FormData) && typeof opts.body === 'object') {
    opts.headers = {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    };
    opts.body = JSON.stringify(opts.body);
  }

  const res = await fetch(url, opts);
  const contentType = res.headers.get('content-type') || '';

  let data = null;
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    const text = await res.text();
    data = { raw: text };
  }

  if (!res.ok) {
    if (res.status === 401 && !url.includes('/api/auth/login') && !url.includes('/api/auth/me')) {
      window.dispatchEvent(new CustomEvent('lfms:unauthorized'));
    }
    throw new Error((data && data.error) || `Request failed (${res.status})`);
  }

  return data;
}
