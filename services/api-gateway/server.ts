import http from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRequestId } from '../../shared/errors.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const WEB_DIR = path.resolve(__dirname, '..', '..', 'web');

const TARGETS = {
  identity: process.env.IDENTITY_URL || 'http://127.0.0.1:4001',
  merchant: process.env.MERCHANT_URL || 'http://127.0.0.1:4002',
  catalogue: process.env.CATALOGUE_URL || 'http://127.0.0.1:4003',
  feed: process.env.FEED_URL || 'http://127.0.0.1:4004',
  pricing: process.env.PRICING_URL || 'http://127.0.0.1:4005',
  agent: process.env.AGENT_GATEWAY_URL || 'http://127.0.0.1:4006',
  checkout: process.env.CHECKOUT_URL || 'http://127.0.0.1:4007',
  sourcing: process.env.SOURCING_URL || 'http://127.0.0.1:4008',
  fulfilment: process.env.FULFILMENT_URL || 'http://127.0.0.1:4009'
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function resolveTarget(pathname: string): string | null {
  if (pathname.startsWith('/agent/v1')) return TARGETS.agent;
  if (pathname.startsWith('/api/v1/auth') || pathname === '/api/v1/me' || pathname.startsWith('/api/v1/addresses')) return TARGETS.identity;
  if (pathname.startsWith('/api/v1/merchant/feeds') || pathname.startsWith('/api/v1/merchant/offers/stock') || pathname.startsWith('/api/v1/files/errors')) return TARGETS.feed;
  if (pathname.startsWith('/api/v1/merchant/products')) return TARGETS.catalogue;
  if (pathname.startsWith('/api/v1/merchant/returns')) return TARGETS.fulfilment;
  if (pathname.startsWith('/api/v1/merchant') || pathname.startsWith('/api/v1/ops/merchants') || pathname === '/api/v1/ops/audit' || pathname === '/api/v1/reports/merchant-quality') return TARGETS.merchant;
  if (pathname.startsWith('/api/v1/search') || pathname.startsWith('/api/v1/categories') || pathname.startsWith('/api/v1/products') || pathname.startsWith('/api/v1/ops/joins') || pathname.startsWith('/api/v1/ai/')) return TARGETS.catalogue;
  if (pathname.endsWith('/approve') || pathname.endsWith('/decline') || pathname.startsWith('/api/v1/integrations/payment-events') || pathname.startsWith('/api/v1/payments/')) return TARGETS.checkout;
  if (pathname.startsWith('/api/v1/quotes')) return TARGETS.pricing;
  if (pathname.startsWith('/api/v1/agent-apps') || pathname.startsWith('/api/v1/agent-profiles') || pathname.startsWith('/api/v1/ops/agents')) return TARGETS.agent;
  if (pathname.startsWith('/api/v1/rfqs') || pathname.startsWith('/api/v1/approvals') || pathname.startsWith('/api/v1/purchase-orders') || pathname === '/api/v1/reports/sourcing') return TARGETS.sourcing;
  if (pathname.startsWith('/api/v1/orders') || pathname.startsWith('/api/v1/refunds')) return TARGETS.fulfilment;
  return null;
}

function readReqBuffer(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function serveStatic(pathname: string, res: ServerResponse): void {
  const rel = pathname === '/' ? '/index.html' : pathname;
  let filePath = path.join(WEB_DIR, rel);
  if (!filePath.startsWith(WEB_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(WEB_DIR, 'index.html');
  }
  const ext = path.extname(filePath);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin'
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const pathname = urlObj.pathname;

  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ service: 'api-gateway', status: 'ok' }));
    return;
  }

  const target = resolveTarget(pathname);
  if (!target) {
    serveStatic(pathname, res);
    return;
  }

  const requestId = String(req.headers['x-request-id'] || makeRequestId());
  try {
    const method = req.method || 'GET';
    const bodyBuf = ['GET', 'HEAD'].includes(method) ? undefined : await readReqBuffer(req);
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string' && k !== 'host' && k !== 'content-length') {
        headers[k] = v;
      }
    }
    headers['x-request-id'] = requestId;

    const upstream = await fetch(`${target}${urlObj.pathname}${urlObj.search}`, {
      method,
      headers,
      body: bodyBuf as any
    });

    const respHeaders: Record<string, string | string[]> = {};
    upstream.headers.forEach((v, k) => {
      if (k !== 'transfer-encoding' && k !== 'connection') {
        respHeaders[k] = v;
      }
    });
    const setCookie = upstream.headers.getSetCookie ? upstream.headers.getSetCookie() : [];
    if (setCookie.length > 0) {
      respHeaders['set-cookie'] = setCookie;
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    res.writeHead(upstream.status, respHeaders);
    res.end(buf);
  } catch (_) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error: { code: 'BAD_GATEWAY', message: 'Upstream service unavailable', fields: [], request_id: requestId }
    }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`api-gateway listening on http://127.0.0.1:${PORT}`);
});
