import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const EXTS = new Set(['.ts', '.js', '.css', '.html', '.sql']);
const SKIP = new Set(['node_modules', '.git', 'data']);

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (EXTS.has(path.extname(entry.name))) files.push(full);
  }
  return files;
}

function stripStrings(text: string): string {
  return text
    .replace(/`(?:\\[\s\S]|[^\\`])*`/g, '""')
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, '""');
}

const violations: string[] = [];
for (const f of walk(ROOT)) {
  const ext = path.extname(f);
  const content = fs.readFileSync(f, 'utf8');
  if (ext === '.html' && /<!--[\s\S]*?-->/.test(content)) {
    violations.push(`${path.relative(ROOT, f)}: HTML comment found`);
  }
  if (ext === '.sql' && /(--|\/\*)/.test(content)) {
    violations.push(`${path.relative(ROOT, f)}: SQL comment found`);
  }
  if (ext === '.css' && /\/\*/.test(content)) {
    violations.push(`${path.relative(ROOT, f)}: CSS comment found`);
  }
  if (ext === '.js' || ext === '.ts') {
    const cleaned = stripStrings(content);
    if (/(^|\s)\/\/|\/\*/m.test(cleaned)) {
      violations.push(`${path.relative(ROOT, f)}: TS/JS comment found`);
    }
  }
}

if (violations.length > 0) {
  console.error('Comment violations found:\n' + violations.join('\n'));
  process.exit(1);
}
console.log('Zero comments verified across all source files.');
