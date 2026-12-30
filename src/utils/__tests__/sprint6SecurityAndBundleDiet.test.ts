import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { generateUniqueSixDigitStudentPin } from '../pinGenerator';
import {
  clearStudentSessionSync,
  getSavedStudentSessionSync,
  hasActiveStudentSession,
  saveStudentSessionSync,
} from '../studentSessionStorage';

const ROOT_DIR = process.cwd();

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

console.log('Running sprint6SecurityAndBundleDiet.test.ts...');

// 1. 6-digit CSPRNG PIN generator uniqueness & format
{
  const existing = new Set(['100000', '999999', '123456']);
  for (let i = 0; i < 40; i += 1) {
    const pin = generateUniqueSixDigitStudentPin(existing);
    assert.match(pin, /^\d{6}$/, `Expected 6-digit numeric PIN, got ${pin}`);
    assert.equal(existing.has(pin), false, 'Generated PIN must avoid existing PINs');
    existing.add(pin);
  }
  console.log('✓ Test 1 passed: 6-digit CSPRNG PIN generator uniqueness');
}

// 2. Token-only student session (zero plaintext PIN stored in browser storage)
{
  const store = new Map<string, string>();
  const storageStub: Storage = {
    get length() { return store.size; },
    clear() { store.clear(); },
    getItem(k: string) { return store.get(k) ?? null; },
    key(i: number) { return Array.from(store.keys())[i] ?? null; },
    removeItem(k: string) { store.delete(k); },
    setItem(k: string, v: string) { store.set(k, v); },
  };
  const g = globalThis as { window?: unknown; localStorage?: Storage; CustomEvent?: unknown };
  const prevWin = g.window;
  const prevLs = g.localStorage;
  g.window = {
    localStorage: storageStub,
    sessionStorage: storageStub,
    dispatchEvent: () => true,
  };
  g.localStorage = storageStub;
  g.CustomEvent = class {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type;
      this.detail = init?.detail;
    }
  };
  try {
    clearStudentSessionSync();
    const saved = saveStudentSessionSync({
      studentId: '11111111-1111-4111-8111-111111111111',
      pin: '',
      name: 'Minh Anh',
      sessionToken: 'tok-secure-0123456789abcdef0123456789abcdef',
      sessionExpiresAt: '2027-06-01T00:00:00Z',
    });
    assert.ok(saved, 'Token-only session must be accepted without plaintext PIN');
    assert.equal(saved?.pin, '', 'Plaintext PIN must remain empty when redacted');
    assert.equal(hasActiveStudentSession(getSavedStudentSessionSync()), true);
    const raw = storageStub.getItem('toeic_student_session') ?? '';
    assert.equal(raw.includes('"pin":""'), true, 'Persisted JSON must not store plaintext PIN');
    clearStudentSessionSync();
    assert.equal(hasActiveStudentSession(getSavedStudentSessionSync()), false);
  } finally {
    g.window = prevWin;
    g.localStorage = prevLs;
  }
  console.log('✓ Test 2 passed: Token-only session storage redacts plaintext PIN');
}

// 3. Zero static runtime imports of demoStore or demoSeed in src/services/ and src/components/
{
  const staticDemoStoreRe = /^\s*import\s+(?!type\b)[^;]*?from\s+['"][^'"]*demoStore['"]/m;
  const staticDemoSeedRe = /^\s*import\s+(?!type\b)[^;]*?from\s+['"][^'"]*demoSeed['"]/m;
  const files = [
    ...collectTsFiles(path.join(ROOT_DIR, 'src/services')),
    ...collectTsFiles(path.join(ROOT_DIR, 'src/components')),
  ];
  const offenders: string[] = [];
  for (const file of files) {
    const rel = path.relative(ROOT_DIR, file);
    const inDemo = rel.startsWith('src/services/demo/');
    const seedOwner = /^src\/services\/demo\/(storage|auth|audition|auditionAssets)\.ts$/.test(rel);
    const content = fs.readFileSync(file, 'utf8');
    const importsDemoModule = /^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+['"][^'"]*\/demo\//m.test(content);
    if (
      staticDemoStoreRe.test(content) ||
      (!seedOwner && staticDemoSeedRe.test(content)) ||
      (!inDemo && rel !== 'src/services/demoStore.ts' && importsDemoModule)
    ) {
      offenders.push(rel);
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `Found forbidden static runtime demoStore/demoSeed imports: ${offenders.join(', ')}`
  );
  console.log('✓ Test 3 passed: Zero static demoStore/demoSeed runtime imports in services/components');
}

// 4. Solo-owner security invariants: TeacherLogin has no public signup, TeacherShell generic link never copies pin_code, vercel.json has CSP/X-Frame-Options
{
  const loginSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/teacher/TeacherLogin.tsx'),
    'utf8'
  );
  assert.equal(loginSrc.includes('signUpTeacher'), false, 'TeacherLogin must not expose public signUpTeacher');

  const shellSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/teacher/TeacherShell.tsx'),
    'utf8'
  );
  const copyFnMatch = shellSrc.match(/const handleCopyStudentPortalLink = \(\) => \{[\s\S]*?\};/);
  assert.ok(copyFnMatch, 'Expected handleCopyStudentPortalLink in TeacherShell.tsx');
  assert.equal(
    copyFnMatch[0].includes('pin_code'),
    false,
    'Generic Student Portal link copy must NEVER leak a student pin_code'
  );

  const vercelJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'vercel.json'), 'utf8')) as {
    headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };
  const globalHeaders = vercelJson.headers?.find((h) => h.source === '/(.*)')?.headers ?? [];
  const keys = new Set(globalHeaders.map((h) => h.key));
  assert.ok(keys.has('Content-Security-Policy'), 'vercel.json must define Content-Security-Policy');
  assert.ok(keys.has('X-Frame-Options'), 'vercel.json must define X-Frame-Options');
  assert.ok(keys.has('X-Content-Type-Options'), 'vercel.json must define X-Content-Type-Options');
  assert.ok(keys.has('Referrer-Policy'), 'vercel.json must define Referrer-Policy');
  console.log('✓ Test 4 passed: Solo-owner login, generic portal link & vercel.json security headers verified');
}

console.log('ALL sprint6SecurityAndBundleDiet TESTS PASSED!');
