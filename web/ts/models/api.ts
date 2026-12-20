export async function apiFetch<T = any>(
  path: string,
  options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}
): Promise<T> {
  const headers: Record<string, string> = { ...(options.headers || {}) };
  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, {
    method: options.method || 'GET',
    credentials: 'include',
    headers,
    body: options.body !== undefined ? (typeof options.body === 'string' ? options.body : JSON.stringify(options.body)) : undefined
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data?.error?.message || `HTTP ${res.status}`) as Error & { status?: number; code?: string; data?: any };
    err.status = res.status;
    err.code = data?.error?.code || 'ERROR';
    err.data = data;
    throw err;
  }
  return data as T;
}
