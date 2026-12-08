import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  demoSubmitStudentExam,
  loadDemoSnapshot,
  resetDemoSnapshot,
} from '../../services/demoStore';
import {
  AudioPrefetchQueue,
  extractPrefetchPlanForUnit,
  isBrowserDataSaverActive,
  resolvePlayablePrefetchUrl,
} from '../audioPrefetchQueue';
import {
  buildEmergencySubmissionBackupJson,
  buildExamDraftKey,
  createDebouncedDraftSaver,
  createExamDraftStore,
  EXAM_DRAFT_TTL_MS,
  generateClientAttemptId,
  isTransientNetworkSubmitError,
  type ExamDraftStorageDriver,
  type PersistedExamDraft,
} from '../examDraftStore';

function createInMemoryDriver(): ExamDraftStorageDriver {
  const map = new Map<string, PersistedExamDraft>();
  return {
    async get(key) {
      return map.get(key) ?? null;
    },
    async put(draft) {
      map.set(draft.draftKey, structuredClone(draft));
    },
    async delete(key) {
      map.delete(key);
    },
    async getAll() {
      return Array.from(map.values()).map((d) => structuredClone(d));
    },
  };
}

function makeMockStorage() {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.has(k) ? store.get(k)! : null;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, v);
    },
  };
}

function installMockLocalStorage() {
  const storage = makeMockStorage();
  (globalThis as unknown as { localStorage?: Storage }).localStorage =
    storage as unknown as Storage;
  (globalThis as unknown as { window?: { localStorage: Storage } }).window = {
    localStorage: storage as unknown as Storage,
  };
  return storage;
}

async function runTests() {
  console.log('Running sprint3ExamEngineAndAudioPrefetch.test.ts...');
  installMockLocalStorage();

  // Test 1: examDraftStore composite key isolation, full telemetry restore & pending_sync clientAttemptId preservation
  {
    let clock = 1_700_000_000_000;
    const store = createExamDraftStore({
      driver: createInMemoryDriver(),
      now: () => clock,
    });

    const keyA = buildExamDraftKey('stu-1', 'hw-460');
    const keyB = buildExamDraftKey('stu-2', 'hw-460');
    assert.equal(keyA, 'stu-1:HW-460');
    assert.notEqual(keyA, keyB);

    const attemptA = generateClientAttemptId();
    assert.match(
      attemptA,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    const draftA: PersistedExamDraft = {
      draftKey: keyA,
      studentId: 'stu-1',
      studentName: 'Minh Khôi',
      assignmentCode: 'HW-460',
      assignmentTitle: 'Micro Homework 460',
      clientAttemptId: attemptA,
      status: 'in_progress',
      pin: '1234',
      startedAt: '2026-12-08T07:00:00.000Z',
      updatedAt: clock,
      remainingSeconds: 820,
      elapsedTotal: 80,
      currentIndex: 3,
      answers: { q1: 'B', q2: 'C' },
      textAnswers: { q3: 'invoice' },
      multiAnswers: { q4: ['A', 'C'] },
      initialOptions: { q1: 'A', q2: 'C' },
      luckyGuesses: { q2: true },
      timeSpentByQ: { q1: 35, q2: 45 },
      answerChanges: { q1: 1 },
      audioReplays: { q1: 2 },
      tabSwitchCount: 1,
      timeLogByPart: { part2: 35, part5: 45 },
    };

    await store.saveExamDraft(draftA);
    const restoredA = await store.loadExamDraft({
      studentId: 'stu-1',
      assignmentCode: 'HW-460',
    });
    assert.ok(restoredA);
    assert.equal(restoredA.clientAttemptId, attemptA);
    assert.equal(restoredA.remainingSeconds, 820);
    assert.equal(restoredA.elapsedTotal, 80);
    assert.deepEqual(restoredA.answers, { q1: 'B', q2: 'C' });
    assert.deepEqual(restoredA.luckyGuesses, { q2: true });
    assert.deepEqual(restoredA.answerChanges, { q1: 1 });
    assert.deepEqual(restoredA.audioReplays, { q1: 2 });

    // Student B on same assignment has zero collision
    const restoredB = await store.loadExamDraft({
      studentId: 'stu-2',
      assignmentCode: 'HW-460',
    });
    assert.equal(restoredB, null);

    // Transition to pending_sync preserves exact clientAttemptId
    clock += 5000;
    const synced = await store.markExamDraftPendingSync({
      draft: restoredA,
      errorMessage: 'Failed to fetch',
    });
    assert.equal(synced.status, 'pending_sync');
    assert.equal(synced.clientAttemptId, attemptA);

    const emergencyJson = JSON.parse(buildEmergencySubmissionBackupJson(synced)) as {
      schema: string;
      clientAttemptId: string;
      answers: Record<string, string>;
    };
    assert.equal(emergencyJson.schema, 'toeic_cbt_emergency_exam_backup_v1');
    assert.equal(emergencyJson.clientAttemptId, attemptA);
    assert.deepEqual(emergencyJson.answers, { q1: 'B', q2: 'C' });

    await store.deleteExamDraft('stu-1', 'HW-460');
    assert.equal(
      await store.loadExamDraft({ studentId: 'stu-1', assignmentCode: 'HW-460' }),
      null,
    );
    console.log('✓ Test 1 passed: Composite key isolation, telemetry restore, pending_sync & JSON backup');
  }

  // Test 2: Debounced 250ms saver, localStorage fallback when IndexedDB fails, & 14-day TTL cleanup
  {
    installMockLocalStorage();
    let clock = 1_700_000_000_000;
    const brokenDriver: ExamDraftStorageDriver = {
      async get() {
        throw new Error('SecurityError: IndexedDB blocked');
      },
      async put() {
        throw new Error('SecurityError: IndexedDB blocked');
      },
      async delete() {
        throw new Error('SecurityError: IndexedDB blocked');
      },
      async getAll() {
        throw new Error('SecurityError: IndexedDB blocked');
      },
    };
    const fallbackStore = createExamDraftStore({
      driver: brokenDriver,
      now: () => clock,
    });
    const debounced = createDebouncedDraftSaver({
      store: fallbackStore,
      debounceMs: 25,
    });

    const oldAttempt = generateClientAttemptId();
    await fallbackStore.saveExamDraft({
      draftKey: buildExamDraftKey('stu-old', 'DRILL-OLD'),
      studentId: 'stu-old',
      assignmentCode: 'DRILL-OLD',
      clientAttemptId: oldAttempt,
      status: 'in_progress',
      pin: '9999',
      startedAt: '2026-11-01T00:00:00.000Z',
      updatedAt: clock,
      remainingSeconds: 300,
      elapsedTotal: 60,
      currentIndex: 0,
      answers: { q1: 'A' },
      textAnswers: {},
      multiAnswers: {},
      initialOptions: {},
      luckyGuesses: {},
      timeSpentByQ: {},
      answerChanges: {},
      audioReplays: {},
      tabSwitchCount: 0,
      timeLogByPart: {},
    });

    const freshAttempt = generateClientAttemptId();
    const freshDraft: PersistedExamDraft = {
      draftKey: buildExamDraftKey('stu-fresh', 'HW-460'),
      studentId: 'stu-fresh',
      assignmentCode: 'HW-460',
      clientAttemptId: freshAttempt,
      status: 'in_progress',
      pin: '1111',
      startedAt: '2026-12-08T00:00:00.000Z',
      updatedAt: clock + EXAM_DRAFT_TTL_MS,
      remainingSeconds: 600,
      elapsedTotal: 20,
      currentIndex: 1,
      answers: { q1: 'D' },
      textAnswers: {},
      multiAnswers: {},
      initialOptions: { q1: 'D' },
      luckyGuesses: {},
      timeSpentByQ: { q1: 20 },
      answerChanges: {},
      audioReplays: {},
      tabSwitchCount: 0,
      timeLogByPart: { part5: 20 },
    };

    debounced.schedule(freshDraft);
    await new Promise((r) => setTimeout(r, 50));

    // Advance clock 15 days so stu-old is expired (>14d) while stu-fresh (updated at +14d) remains valid
    clock += EXAM_DRAFT_TTL_MS + 24 * 60 * 60 * 1000;
    const prunedCount = await fallbackStore.pruneExpiredExamDrafts();
    assert.equal(prunedCount, 1);

    assert.equal(
      await fallbackStore.loadExamDraft({ studentId: 'stu-old', assignmentCode: 'DRILL-OLD' }),
      null,
    );
    const loadedFresh = await fallbackStore.loadExamDraft({
      studentId: 'stu-fresh',
      assignmentCode: 'HW-460',
    });
    assert.ok(loadedFresh);
    assert.deepEqual(loadedFresh.answers, { q1: 'D' });

    assert.equal(isTransientNetworkSubmitError(new TypeError('Failed to fetch'), true), true);
    assert.equal(isTransientNetworkSubmitError(new Error('timeout waiting'), true), true);
    assert.equal(isTransientNetworkSubmitError(new Error('Any error'), false), true);
    assert.equal(
      isTransientNetworkSubmitError(new Error('INVALID_STUDENT_PIN: Sai PIN'), false),
      false,
    );
    console.log('✓ Test 2 passed: localStorage fallback, debounced saver & 14-day TTL cleanup');
  }

  // Test 3: Server Idempotency Parity in demoStore & Migration 028 structural checks
  {
    installMockLocalStorage();
    const snap = resetDemoSnapshot();
    const stu = snap.students[0];
    const assign = snap.assignments.find((a) => (a.status ?? 'published') === 'published')!;
    const qs = snap.questions.filter((q) => q.assignment_id === assign.id);
    assert.ok(stu && assign && qs.length > 0);

    const beforeSubCount = snap.submissions.filter(
      (s) => s.student_id === stu.id && s.assignment_id === assign.id,
    ).length;

    const retryAttemptId = generateClientAttemptId();
    const wrongAnswers = qs.map((q) => ({
      question_id: q.id,
      selected_option: q.correct_option === 'A' ? 'B' : 'A',
      initial_option: q.correct_option === 'A' ? 'B' : 'A',
      is_lucky_guess: false,
      time_spent_seconds: 15,
      answer_change_count: 0,
      audio_replay_count: 0,
    }));

    const res1 = demoSubmitStudentExam({
      code: assign.code,
      pin: stu.pin_code,
      startedAt: '2026-12-08T07:00:00.000Z',
      totalSeconds: 60,
      tabSwitchCount: 0,
      timeLogByPart: { part5: 60 },
      answers: wrongAnswers,
      clientAttemptId: retryAttemptId,
    });
    assert.equal(res1.idempotent_replay, false);

    const afterFirstSnap = loadDemoSnapshot();
    const afterFirstErrWrong =
      afterFirstSnap.errorBank.find(
        (e) => e.student_id === stu.id && e.question_id === qs[0].id,
      )?.wrong_count ?? 0;

    // Duplicate retry with same clientAttemptId must replay without creating a 2nd submission or incrementing wrong_count
    const res2 = demoSubmitStudentExam({
      code: assign.code,
      pin: stu.pin_code,
      startedAt: '2026-12-08T07:00:00.000Z',
      totalSeconds: 60,
      tabSwitchCount: 0,
      timeLogByPart: { part5: 60 },
      answers: wrongAnswers,
      clientAttemptId: retryAttemptId,
    });
    assert.equal(res2.idempotent_replay, true);
    assert.equal(res2.submission_id, res1.submission_id);
    assert.equal(res2.score_correct, res1.score_correct);

    const afterSecondSnap = loadDemoSnapshot();
    const afterSecondCount = afterSecondSnap.submissions.filter(
      (s) => s.student_id === stu.id && s.assignment_id === assign.id,
    ).length;
    const afterSecondErrWrong =
      afterSecondSnap.errorBank.find(
        (e) => e.student_id === stu.id && e.question_id === qs[0].id,
      )?.wrong_count ?? 0;

    assert.equal(afterSecondCount, beforeSubCount + 1);
    assert.equal(afterSecondErrWrong, afterFirstErrWrong);

    const sql028 = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/028_idempotent_exam_submission.sql'),
      'utf8',
    );
    const ddlPos = sql028.indexOf('add column if not exists client_attempt_id uuid');
    const idxPos = sql028.indexOf('idx_submissions_student_assignment_client_attempt');
    const fnPos = sql028.indexOf('create or replace function public.submit_student_exam');
    assert.ok(ddlPos > 0 && idxPos > ddlPos && fnPos > idxPos, '028 DDL must precede function');
    assert.ok(sql028.includes('where client_attempt_id is not null'));
    assert.ok(sql028.includes('p_client_attempt_id uuid default null'));
    assert.ok(sql028.includes('pg_advisory_xact_lock'));
    assert.ok(sql028.includes("notify pgrst, 'reload schema'"));
    console.log('✓ Test 3 passed: Idempotent clientAttemptId submission & Migration 028 structure verified');
  }

  // Test 4: Smart AudioPrefetchQueue (wait N ready, concurrency=1, Part jump cancel, saveData guard)
  {
    assert.equal(isBrowserDataSaverActive({ connection: { saveData: true } }), true);
    assert.equal(isBrowserDataSaverActive({ connection: { saveData: false } }), false);
    assert.equal(resolvePlayablePrefetchUrl('tts://hello world'), null);
    assert.equal(
      resolvePlayablePrefetchUrl('https://cdn.example.com/p1-q1.mp3 '),
      'https://cdn.example.com/p1-q1.mp3',
    );

    const units = [
      { part: 1, sharedAudioUrl: 'https://cdn.example.com/q1.mp3' },
      { part: 1, sharedAudioUrl: 'https://cdn.example.com/q2.mp3' },
      { part: 2, sharedAudioUrl: 'https://cdn.example.com/q7.mp3' },
      { part: 3, sharedAudioUrl: 'https://cdn.example.com/32-34.mp3' },
      { part: 5, sharedAudioUrl: null },
    ];
    const plan0 = extractPrefetchPlanForUnit(units, 0, 2);
    assert.equal(plan0.currentAudioUrl, 'https://cdn.example.com/q1.mp3');
    assert.deepEqual(plan0.upcomingAudioUrls, [
      'https://cdn.example.com/q2.mp3',
      'https://cdn.example.com/q7.mp3',
    ]);

    let activeDownloads = 0;
    let maxConcurrent = 0;
    const startedUrls: string[] = [];
    const abortedUrls: string[] = [];
    const resolvers = new Map<string, () => void>();

    const queue = new AudioPrefetchQueue({
      isSaveDataEnabled: () => false,
      loader: (url, signal) =>
        new Promise<void>((resolve) => {
          activeDownloads += 1;
          maxConcurrent = Math.max(maxConcurrent, activeDownloads);
          startedUrls.push(url);
          const finish = () => {
            activeDownloads -= 1;
            resolvers.delete(url);
            resolve();
          };
          resolvers.set(url, finish);
          signal.addEventListener(
            'abort',
            () => {
              abortedUrls.push(url);
              finish();
            },
            { once: true },
          );
        }),
    });

    // Before N ready: zero prefetch downloads may start
    queue.syncActiveUnit({ unitIndex: 0, ...plan0 });
    assert.equal(startedUrls.length, 0);

    // Signal N ready -> N+1 starts immediately; N+2 waits until N+1 finishes
    queue.notifyCurrentAudioReady('https://cdn.example.com/q1.mp3');
    await Promise.resolve();
    assert.deepEqual(startedUrls, ['https://cdn.example.com/q2.mp3']);
    assert.equal(maxConcurrent, 1);

    // Complete N+1 -> N+2 starts sequentially
    resolvers.get('https://cdn.example.com/q2.mp3')?.();
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(startedUrls, [
      'https://cdn.example.com/q2.mp3',
      'https://cdn.example.com/q7.mp3',
    ]);
    assert.equal(maxConcurrent, 1);

    // Jump to Part 3 while q7 is still downloading -> q7 must abort immediately
    const plan3 = extractPrefetchPlanForUnit(units, 3, 2);
    queue.syncActiveUnit({ unitIndex: 3, ...plan3 });
    assert.ok(abortedUrls.includes('https://cdn.example.com/q7.mp3'));

    // Data Saver mode blocks all prefetching completely
    const savedCalls: string[] = [];
    const saveDataQueue = new AudioPrefetchQueue({
      isSaveDataEnabled: () => true,
      loader: async (url) => {
        savedCalls.push(url);
      },
    });
    saveDataQueue.syncActiveUnit({ unitIndex: 0, ...plan0 });
    saveDataQueue.notifyCurrentAudioReady('https://cdn.example.com/q1.mp3');
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(savedCalls, []);

    console.log('✓ Test 4 passed: AudioPrefetchQueue concurrency=1, Part-jump abort & saveData guard');
  }

  console.log('ALL sprint3ExamEngineAndAudioPrefetch TESTS PASSED!');
}

void runTests();
