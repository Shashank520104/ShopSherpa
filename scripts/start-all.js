const { spawn } = require('node:child_process');
const path = require('node:path');
const { seedDatabase } = require('../shared/seed');

const ROOT = path.resolve(__dirname, '..');

seedDatabase(false);

const SERVICES = [
  { name: 'identity-service', script: 'services/identity-service/server.js' },
  { name: 'merchant-service', script: 'services/merchant-service/server.js' },
  { name: 'catalogue-service', script: 'services/catalogue-service/server.js' },
  { name: 'feed-service', script: 'services/feed-service/server.js' },
  { name: 'pricing-service', script: 'services/pricing-service/server.js' },
  { name: 'agent-gateway-service', script: 'services/agent-gateway-service/server.js' },
  { name: 'checkout-service', script: 'services/checkout-service/server.js' },
  { name: 'sourcing-service', script: 'services/sourcing-service/server.js' },
  { name: 'fulfilment-service', script: 'services/fulfilment-service/server.js' },
  { name: 'ai-gateway-service', script: 'services/ai-gateway-service/server.js' },
  { name: 'api-gateway', script: 'services/api-gateway/server.js' }
];

const children = [];

function startAll() {
  for (const svc of SERVICES) {
    const child = spawn(process.execPath, [path.join(ROOT, svc.script)], {
      cwd: ROOT,
      stdio: 'inherit',
      env: process.env
    });
    children.push(child);
  }
}

function shutdown() {
  for (const c of children) {
    try {
      c.kill();
    } catch (_) {}
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

startAll();
