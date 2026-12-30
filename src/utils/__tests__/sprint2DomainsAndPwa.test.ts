import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  clearAssignmentBrowserDraft,
  clearStudentSession,
  dataService,
  getExamDraftStorageKey,
  loadStudentSession,
  resolveEffectiveStudentPin,
  saveStudentSession,
} from '../../services/dataService';
import { isChunkLoadError } from '../lazyWithRetry';
import { classifySwRequest, isBypassedApiOrMediaUrl } from '../pwaSwPolicy';

const ROOT = process.cwd();

console.log('Running sprint2DomainsAndPwa.test.ts...');

// Test 1: Strangler Facade backward compatibility & domain line-count budget (< 900 lines)
{
  assert.equal(typeof getExamDraftStorageKey, 'function');
  assert.equal(typeof resolveEffectiveStudentPin, 'function');
  assert.equal(typeof saveStudentSession, 'function');
  assert.equal(typeof loadStudentSession, 'function');
  assert.equal(typeof clearStudentSession, 'function');
  assert.equal(typeof clearAssignmentBrowserDraft, 'function');

  const expectedMethods = [
    'isLiveSupabase',
    'getCurrentTeacher',
    'signInTeacher',
    'signUpTeacher',
    'signOutTeacher',
    'fetchWorkspace',
    'loginStudentHub',
    'createQuickTestStudent',
    'resetTestStudentData',
    'createAssignmentWithQuestions',
    'updateAssignmentWithQuestions',
    'startStudentExam',
    'submitStudentExam',
    'updateQuestionKeyAndRegrade',
    'bulkUpdateQuestionKeysAndRegrade',
    'getStudentWeaknessProfile',
    'recordErrorReviewAttempt',
    'fetchTeacherPedagogySettings',
    'saveTeacherPedagogySettings',
    'fetchStudentPedagogySettings',
    'getStudentVocabDeck',
    'gradeStudentVocabCard',
    'saveStudentVocabStudyDirection',
    'approvePendingVocabCard',
    'assignLibraryItemsToStudents',
    'getStudentReadingBooks',
    'seedEllisIslandBook',
    'seedInitialCloudData',
    'getTeacherStudentProgress',
  ] as const;

  for (const method of expectedMethods) {
    assert.equal(
      typeof (dataService as Record<string, unknown>)[method],
      'function',
      `dataService.${method} must be exposed by Strangler Facade`,
    );
  }

  const domainsDir = path.join(ROOT, 'src/services/domains');
  const domainFiles = fs.readdirSync(domainsDir).filter((f) => f.endsWith('.ts'));
  assert.ok(domainFiles.length >= 8, 'Expected >= 8 domain files under src/services/domains');
  for (const file of domainFiles) {
    const lines = fs.readFileSync(path.join(domainsDir, file), 'utf8').split('\n').length;
    assert.ok(lines < 900, `Domain module ${file} has ${lines} lines (must stay < 900)`);
  }
  console.log(`✓ Test 1 passed: ${domainFiles.length} domains (<900 lines each) & dataService facade intact`);
}

// Test 2: lazyWithRetry chunk error classification
{
  assert.equal(
    isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://app.example/assets/x.js')),
    true,
  );
  assert.equal(
    isChunkLoadError(new Error('Importing a module script failed.')),
    true,
  );
  assert.equal(
    isChunkLoadError(new TypeError('Load failed')),
    true,
  );
  assert.equal(
    isChunkLoadError(new SyntaxError("Unexpected token '<'")),
    true,
  );
  assert.equal(
    isChunkLoadError(new TypeError("'text/html' is not a valid JavaScript MIME type.")),
    true,
  );
  assert.equal(
    isChunkLoadError(new Error('Network validation failed: invalid PIN')),
    false,
  );
  console.log('✓ Test 2 passed: isChunkLoadError accurately classifies stale chunk failures');
}

// Test 3: Service Worker URL/method/header security bypass invariants
{
  const origin = 'https://toeic.example.com';

  // Must NEVER cache Supabase or authenticated/mutation/audio traffic
  assert.equal(classifySwRequest({ url: `${origin}/rest/v1/rpc/login_student_hub`, method: 'POST', selfOrigin: origin }), 'BYPASS');
  assert.equal(classifySwRequest({ url: `${origin}/rest/v1/students?select=*`, method: 'GET', selfOrigin: origin }), 'BYPASS');
  assert.equal(classifySwRequest({ url: `${origin}/auth/v1/token`, method: 'GET', selfOrigin: origin }), 'BYPASS');
  assert.equal(classifySwRequest({ url: `${origin}/functions/v1/resolve-media-url`, method: 'GET', selfOrigin: origin }), 'BYPASS');
  assert.equal(classifySwRequest({ url: `${origin}/storage/v1/object/sign/audio/q7.mp3`, method: 'GET', selfOrigin: origin }), 'BYPASS');
  assert.equal(classifySwRequest({ url: `${origin}/realtime/v1/websocket`, method: 'GET', selfOrigin: origin }), 'BYPASS');
  assert.equal(classifySwRequest({ url: `${origin}/sw.js`, method: 'GET', selfOrigin: origin }), 'BYPASS');
  assert.equal(classifySwRequest({ url: 'https://abcxyz.supabase.co/rest/v1/rpc/get_student_vocab_deck', method: 'GET', selfOrigin: origin }), 'BYPASS');
  assert.equal(
    classifySwRequest({ url: `${origin}/assets/audio-track.mp3`, method: 'GET', selfOrigin: origin, hasRangeHeader: true }),
    'BYPASS',
  );
  assert.equal(
    classifySwRequest({ url: `${origin}/student-data.json`, method: 'GET', selfOrigin: origin, hasAuthOrStudentToken: true }),
    'BYPASS',
  );
  assert.equal(isBypassedApiOrMediaUrl('/media/part2-q7.mp3'), true);

  // Must use NETWORK_FIRST for HTML / SPA routes
  assert.equal(classifySwRequest({ url: `${origin}/`, method: 'GET', selfOrigin: origin, mode: 'navigate', destination: 'document' }), 'NETWORK_FIRST');
  assert.equal(classifySwRequest({ url: `${origin}/student`, method: 'GET', selfOrigin: origin, mode: 'navigate' }), 'NETWORK_FIRST');
  assert.equal(classifySwRequest({ url: `${origin}/exam/HW-460`, method: 'GET', selfOrigin: origin, mode: 'navigate' }), 'NETWORK_FIRST');
  assert.equal(classifySwRequest({ url: `${origin}/index.html`, method: 'GET', selfOrigin: origin }), 'NETWORK_FIRST');

  // Must use CACHE_FIRST for hashed Vite /assets/*
  assert.equal(classifySwRequest({ url: `${origin}/assets/TeacherShell-UalN2cHP.js`, method: 'GET', selfOrigin: origin }), 'CACHE_FIRST');
  assert.equal(classifySwRequest({ url: `${origin}/assets/index-LmfC4I-R.css`, method: 'GET', selfOrigin: origin }), 'CACHE_FIRST');

  // Must use STALE_WHILE_REVALIDATE for PWA manifest & icons
  assert.equal(classifySwRequest({ url: `${origin}/manifest.webmanifest`, method: 'GET', selfOrigin: origin }), 'STALE_WHILE_REVALIDATE');
  assert.equal(classifySwRequest({ url: `${origin}/icons/icon-192.png`, method: 'GET', selfOrigin: origin }), 'STALE_WHILE_REVALIDATE');

  console.log('✓ Test 3 passed: PWA Service Worker policy enforces strict API/Auth/Token/Range bypass');
}

// Test 4: Verify public/sw.js, public/manifest.webmanifest, icons & index.html wiring
{
  const swSource = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  for (const guard of ['/rest/v1/', '/auth/v1/', '/functions/v1/', '/storage/v1/', '/realtime/', 'x-student-token', 'range', "text/html"]) {
    assert.ok(swSource.includes(guard), `public/sw.js missing guard for ${guard}`);
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.webmanifest'), 'utf8')) as {
    display: string;
    icons: Array<{ src: string }>;
  };
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.length >= 3);

  for (const iconFile of ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) {
    const buf = fs.readFileSync(path.join(ROOT, 'public/icons', iconFile));
    assert.deepEqual(
      Array.from(buf.subarray(0, 8)),
      [137, 80, 78, 71, 13, 10, 26, 10],
      `${iconFile} must have a valid PNG signature`,
    );
  }

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('/manifest.webmanifest'));
  assert.ok(indexHtml.includes('/icons/apple-touch-icon.png'));
  assert.ok(indexHtml.includes('viewport-fit=cover'));
  assert.ok(indexHtml.includes('apple-mobile-web-app-capable'));

  const appSource = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  const boundarySource = fs.readFileSync(
    path.join(ROOT, 'src/components/student/StudentErrorBoundary.tsx'),
    'utf8',
  );
  assert.ok(!appSource.includes("from './services/dataService'"), 'App.tsx must not statically import dataService');
  assert.equal(
    appSource.match(/\.getCurrentTeacher\s*\(/g)?.length, 1,
    'Only the teacher route effect should request the current teacher',
  );
  assert.ok(!appSource.includes("from './services/demoStore'"), 'App.tsx must not statically import demoStore');
  assert.ok(
    !boundarySource.includes("from '../../services/dataService'"),
    'StudentErrorBoundary.tsx must not statically import dataService',
  );

  console.log('✓ Test 4 passed: sw.js, manifest.webmanifest, PNG icons, index.html & entry isolation verified');
}

console.log('ALL sprint2DomainsAndPwa TESTS PASSED!');
