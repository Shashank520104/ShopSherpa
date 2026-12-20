import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedDatabase } from '../shared/seed.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

seedDatabase(false);

const SERVICES = [
  'services/identity-service/server.ts',
  'services/merchant-service/server.ts',
  'services/catalogue-service/server.ts',
  'services/feed-service/server.ts',
  'services/pricing-service/server.ts',
  'services/agent-gateway-service/server.ts',
  'services/checkout-service/server.ts',
  'services/sourcing-service/server.ts',
  'services/fulfilment-service/server.ts',
  'services/ai-gateway-service/server.ts',
  'services/api-gateway/server.ts'
];

const children: ChildProcess[] = [];

for (const script of SERVICES) {
  const child = spawn(process.execPath, [path.join(ROOT, script)], {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env
  });
  children.push(child);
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
