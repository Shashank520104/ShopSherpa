import http from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { AppError, makeRequestId, formatError } from './errors.ts';
import type { RequestContext, RouteHandler, ServiceFetchResult } from './types.ts';

export function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  const parts = header.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      cookies[k] = decodeURIComponent(v);
    }
  }
  return cookies;
}

export function readRawBody(req: IncomingMessage, maxBytes: number = 10 * 1024 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds limit'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseJsonSafe(raw: string): Record<string, any> {
  if (!raw || !raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch (_) {
    throw new AppError(400, 'INVALID_JSON', 'Request body must be valid JSON');
  }
}

export function sendJson(
  res: ServerResponse,
  status: number,
  data: unknown,
  headers: Record<string, string | string[]> = {}
): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  });
  res.end(body);
}

export interface Router {
  get: (p: string, h: RouteHandler) => void;
  post: (p: string, h: RouteHandler) => void;
  patch: (p: string, h: RouteHandler) => void;
  put: (p: string, h: RouteHandler) => void;
  delete: (p: string, h: RouteHandler) => void;
  match: (method: string, pathname: string) => { handler: RouteHandler; params: Record<string, string> } | null;
}

interface RouteEntry {
  method: string;
  regex: RegExp;
  keys: string[];
  handler: RouteHandler;
}

export function createRouter(): Router {
  const routes: RouteEntry[] = [];

  function add(method: string, pattern: string, handler: RouteHandler) {
    const keys: string[] = [];
    const regexStr = '^' + pattern.replace(/:([a-zA-Z0-9_]+)/g, (_, k: string) => {
      keys.push(k);
      return '([^/]+)';
    }) + '$';
    routes.push({ method: method.toUpperCase(), regex: new RegExp(regexStr), keys, handler });
  }

  function match(method: string, pathname: string) {
    const m = method.toUpperCase();
    for (const r of routes) {
      if (r.method !== m) continue;
      const hit = r.regex.exec(pathname);
      if (hit) {
        const params: Record<string, string> = {};
        r.keys.forEach((k, i) => {
          params[k] = decodeURIComponent(hit[i + 1]);
        });
        return { handler: r.handler, params };
      }
    }
    return null;
  }

  return {
    get: (p, h) => add('GET', p, h),
    post: (p, h) => add('POST', p, h),
    patch: (p, h) => add('PATCH', p, h),
    put: (p, h) => add('PUT', p, h),
    delete: (p, h) => add('DELETE', p, h),
    match
  };
}

export function createServiceServer(
  serviceName: string,
  port: number,
  router: Router,
  options: { maxBodyBytes?: number } = {}
) {
  const maxBodyBytes = options.maxBodyBytes || 10 * 1024 * 1024;
  const server = http.createServer(async (req, res) => {
    const requestId = String(req.headers['x-request-id'] || makeRequestId());
    res.setHeader('X-Request-Id', requestId);
    const urlObj = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    const pathname = urlObj.pathname;

    if (pathname === '/health') {
      sendJson(res, 200, { service: serviceName, status: 'ok', time: new Date().toISOString() });
      return;
    }

    const found = router.match(req.method || 'GET', pathname);
    if (!found) {
      sendJson(res, 404, {
        error: { code: 'NOT_FOUND', message: 'Endpoint not found', fields: [], request_id: requestId }
      });
      return;
    }

    try {
      const rawBody = await readRawBody(req, maxBodyBytes);
      const contentType = String(req.headers['content-type'] || '');
      const body = contentType.includes('application/json') ? parseJsonSafe(rawBody) : ({ raw: rawBody } as Record<string, any>);
      const query = Object.fromEntries(urlObj.searchParams.entries());
      const cookies = parseCookies(req.headers.cookie);

      const ctx: RequestContext = {
        req,
        res,
        requestId,
        pathname,
        params: found.params,
        query,
        cookies,
        headers: req.headers,
        rawBody,
        body,
        send: (status, data, extraHeaders = {}) => sendJson(res, status, data, extraHeaders)
      };

      await found.handler(ctx);
    } catch (err) {
      if (!(err instanceof AppError)) {
        console.error(`[${serviceName}]`, requestId, err);
      }
      const formatted = formatError(err, requestId);
      const extraHeaders = err instanceof AppError && err.extraHeaders ? err.extraHeaders : {};
      sendJson(res, formatted.status, formatted.body, extraHeaders);
    }
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`${serviceName} listening on http://127.0.0.1:${port}`);
  });

  return server;
}

export async function serviceFetch<T = any>(
  url: string,
  options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}
): Promise<ServiceFetchResult<T>> {
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = { raw: text };
  }
  return { status: res.status, ok: res.ok, data };
}
