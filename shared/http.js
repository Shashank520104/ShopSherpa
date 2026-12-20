const http = require('node:http');
const { AppError, makeRequestId, formatError } = require('./errors');

function parseCookies(header) {
  const cookies = {};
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

function readRawBody(req, maxBytes = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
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

function parseJsonSafe(raw) {
  if (!raw || !raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch (_) {
    throw new AppError(400, 'INVALID_JSON', 'Request body must be valid JSON');
  }
}

function sendJson(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  });
  res.end(body);
}

function createRouter() {
  const routes = [];

  function add(method, pattern, handler) {
    const keys = [];
    const regexStr = '^' + pattern.replace(/:([a-zA-Z0-9_]+)/g, (_, k) => {
      keys.push(k);
      return '([^/]+)';
    }) + '$';
    routes.push({ method: method.toUpperCase(), regex: new RegExp(regexStr), keys, handler });
  }

  function match(method, pathname) {
    const m = method.toUpperCase();
    for (const r of routes) {
      if (r.method !== m) continue;
      const hit = r.regex.exec(pathname);
      if (hit) {
        const params = {};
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

function createServiceServer(serviceName, port, router, options = {}) {
  const maxBodyBytes = options.maxBodyBytes || 10 * 1024 * 1024;
  const server = http.createServer(async (req, res) => {
    const requestId = req.headers['x-request-id'] || makeRequestId();
    res.setHeader('X-Request-Id', requestId);
    const urlObj = new URL(req.url, `http://127.0.0.1:${port}`);
    const pathname = urlObj.pathname;

    if (pathname === '/health') {
      sendJson(res, 200, { service: serviceName, status: 'ok', time: new Date().toISOString() });
      return;
    }

    const found = router.match(req.method, pathname);
    if (!found) {
      sendJson(res, 404, {
        error: { code: 'NOT_FOUND', message: 'Endpoint not found', fields: [], request_id: requestId }
      });
      return;
    }

    try {
      const rawBody = await readRawBody(req, maxBodyBytes);
      const contentType = req.headers['content-type'] || '';
      const body = contentType.includes('application/json') ? parseJsonSafe(rawBody) : rawBody;
      const query = Object.fromEntries(urlObj.searchParams.entries());
      const cookies = parseCookies(req.headers.cookie);

      const ctx = {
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
      sendJson(res, formatted.status, formatted.body, err.extraHeaders || {});
    }
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`${serviceName} listening on http://127.0.0.1:${port}`);
  });

  return server;
}

async function serviceFetch(url, options = {}) {
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = { raw: text };
  }
  return { status: res.status, ok: res.ok, data };
}

module.exports = {
  parseCookies,
  readRawBody,
  sendJson,
  createRouter,
  createServiceServer,
  serviceFetch
};
