import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');
const JITI_BIN = path.join(ROOT_DIR, 'node_modules', '.bin', 'jiti');

function collectTestFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTestFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.test.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

if (!fs.existsSync(JITI_BIN)) {
  console.error(`Missing jiti binary at ${JITI_BIN}. Run "pnpm install" first.`);
  process.exit(1);
}

const testFiles = collectTestFiles(SRC_DIR).sort((a, b) => a.localeCompare(b));
if (testFiles.length === 0) {
  console.error('No *.test.ts files found under src/.');
  process.exit(1);
}

let passed = 0;
let failed = 0;
const failedFiles = [];
const suiteStart = Date.now();

console.log(`Running ${testFiles.length} test suites via jiti...\n`);

for (const file of testFiles) {
  const relPath = path.relative(ROOT_DIR, file);
  const start = Date.now();
  console.log(`▶ ${relPath}`);
  const res = spawnSync(JITI_BIN, [file], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: process.env,
  });
  const elapsed = Date.now() - start;

  if (res.error || res.signal || res.status !== 0) {
    failed += 1;
    failedFiles.push(relPath);
    const reason = res.error
      ? res.error.message
      : res.signal
        ? `killed by signal ${res.signal}`
        : `exit code ${res.status}`;
    console.error(`✖ FAIL: ${relPath} (${elapsed}ms) — ${reason}\n`);
  } else {
    passed += 1;
    console.log(`✔ PASS: ${relPath} (${elapsed}ms)\n`);
  }
}

const totalMs = Date.now() - suiteStart;
console.log(`==================================================`);
console.log(`Passed ${passed}/${testFiles.length} test suites in ${totalMs}ms`);
if (failed > 0) {
  console.error(`Failed ${failed} test suite(s): ${failedFiles.join(', ')}`);
  process.exit(1);
}
