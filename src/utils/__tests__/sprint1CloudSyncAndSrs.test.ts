/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import {
  mergeCloudInterventionsIntoMap,
  normalizeLocalInterventionsForCloudMigration,
  hasCompletedErrorInterventionMigration,
  markErrorInterventionMigrationComplete,
  type ErrorInterventionMap,
} from '../errorInterventionStore';
import {
  normalizeMasteryThreshold,
  setErrorMasteryThreshold,
  getErrorMasteryThreshold,
} from '../errorMasteryConfig';
import { resolveVocabReviewTelemetry } from '../vocabStudy';
import {
  buildStudentFiveLayerDiagnosticReport,
  computeBidirectionalVocabTelemetry,
  stripUnrequestedCoachingText,
} from '../studentDiagnosticReportBuilder';
import {
  extractPinRateLimitRetrySeconds,
  isInvalidStudentPinError,
  isPinRateLimitedError,
  unwrapPinAuthRpcPayload,
} from '../studentSessionStorage';
import {
  demoFetchTeacherPedagogySettings,
  demoGradeStudentVocabCard,
  demoSaveTeacherPedagogySettings,
  saveDemoSnapshot,
} from '../../services/demoStore';
import { INITIAL_DEMO_SNAPSHOT } from '../../data/demoSeed';
import type {
  ErrorInterventionCloudRecord,
  StudentRecord,
  VocabCardRecord,
} from '../../types';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(msg ?? `Expected ${String(expected)}, got ${String(actual)}`);
    }
  },
};

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(idx: number) {
      return Array.from(map.keys())[idx] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, val: string) {
      map.set(key, String(val));
    },
  };
}

function setupMockWindowStorage(): Storage {
  const mem = createMemoryStorage();
  const win = {
    localStorage: mem,
    sessionStorage: createMemoryStorage(),
    dispatchEvent: () => true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  } as unknown as Window & typeof globalThis;
  (globalThis as { window?: unknown }).window = win;
  (globalThis as { localStorage?: unknown }).localStorage = mem;
  return mem;
}

console.log('Running sprint1CloudSyncAndSrs.test.ts...');

// ============================================================================
// TEST 1: One-Time Silent Migration normalization & Cloud merge
// ============================================================================
{
  const stuUuid = '11111111-1111-4111-8111-111111111111';
  const ebUuid = '22222222-2222-4222-8222-222222222222';
  const qUuid = '33333333-3333-4333-8333-333333333333';
  const teacherUuid = '44444444-4444-4444-8444-444444444444';

  const legacyMap: ErrorInterventionMap = {
    [`${stuUuid}::eb::${ebUuid}`]: [
      {
        kind: 'targeted_redo',
        title: 'Làm lại Part 5',
        code: null,
        assignedAt: '2026-12-01T10:00:00.000Z',
      },
      // Duplicate title+kind+code should be collapsed
      {
        kind: 'targeted_redo',
        title: 'Làm lại Part 5',
        code: null,
        assignedAt: '2026-12-01T10:05:00.000Z',
      },
    ],
    [`${stuUuid}::q::${qUuid}`]: [
      {
        kind: 'booster_drill',
        title: 'Booster Word Form',
        code: 'BOOST-01',
        assignedAt: '2026-12-02T11:00:00.000Z',
      },
    ],
    // Non-UUID demo keys MUST be safely filtered out without breaking SQL UUID casts
    'stu-demo-01::eb::eb-demo-01': [
      {
        kind: 'vocab_srs',
        title: 'Demo skip',
        assignedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
  };

  const normalized = normalizeLocalInterventionsForCloudMigration(legacyMap);
  assert.equal(normalized.length, 2, 'Should keep 2 valid deduplicated UUID entries');
  assert.equal(normalized[0].student_id, stuUuid);
  assert.equal(normalized[0].error_bank_id, ebUuid);
  assert.equal(normalized[0].question_id, null);
  assert.equal(normalized[1].question_id, qUuid);
  assert.equal(normalized[1].code, 'BOOST-01');

  const cloudRows: ErrorInterventionCloudRecord[] = [
    {
      id: '55555555-5555-4555-8555-555555555555',
      teacher_id: teacherUuid,
      student_id: stuUuid,
      error_bank_id: ebUuid,
      question_id: qUuid,
      intervention_type: 'listening_redo',
      title: 'Nghe 2 bước P2',
      code: null,
      note: null,
      created_at: '2026-12-03T08:00:00.000Z',
    },
  ];
  const merged = mergeCloudInterventionsIntoMap(cloudRows, legacyMap);
  assert.equal(merged[`${stuUuid}::eb::${ebUuid}`][0].kind, 'listening_redo');
  assert.equal(merged[`${stuUuid}::q::${qUuid}`][0].kind, 'listening_redo');

  setupMockWindowStorage();
  assert.equal(hasCompletedErrorInterventionMigration(teacherUuid), false);
  markErrorInterventionMigrationComplete(teacherUuid);
  assert.equal(hasCompletedErrorInterventionMigration(teacherUuid), true);

  console.log('✓ Test 1 passed: errorInterventionStore migration & cloud merge');
}

// ============================================================================
// TEST 2: Bidirectional SRS Telemetry & 5-Layer Diagnostic Gap
// ============================================================================
{
  const t1 = resolveVocabReviewTelemetry('good', 'en_to_vi', null);
  assert.equal(t1.direction, 'en_to_vi');
  assert.equal(t1.isCorrect, true);

  const t2 = resolveVocabReviewTelemetry('hard', 'vi_media_to_en', 'incorrect');
  assert.equal(t2.direction, 'vi_to_en');
  assert.equal(t2.isCorrect, false);

  const t3 = resolveVocabReviewTelemetry('hard', 'vi_media_to_en', 'correct');
  assert.equal(t3.direction, 'vi_to_en');
  assert.equal(t3.isCorrect, true);

  const stuA: StudentRecord = {
    id: 'stu-a',
    name: 'Minh Anh',
    pin_code: '1234',
    target_score: 700,
    current_listening: 320,
    current_reading: 290,
    created_at: '2026-11-01T00:00:00.000Z',
  };
  const stuB: StudentRecord = {
    id: 'stu-b',
    name: 'Other Student',
    pin_code: '9999',
    target_score: 500,
    current_listening: 200,
    current_reading: 200,
    created_at: '2026-11-01T00:00:00.000Z',
  };

  const vocabCards: VocabCardRecord[] = [
    {
      id: 'vc-1',
      student_id: stuA.id,
      word: 'implement',
      common_trap_meaning: '',
      toeic_meaning: 'thực thi, triển khai',
      example_sentence: '',
      source_label: 'Part 5',
      cohort: 'recent',
      status: 'approved',
      next_review_at: '2026-12-08T00:00:00.000Z',
      mastery_level: 2,
      en_to_vi_correct: 5,
      en_to_vi_wrong: 0,
      vi_to_en_correct: 0,
      vi_to_en_wrong: 3,
      created_at: '2026-11-10T00:00:00.000Z',
    },
    {
      id: 'vc-2',
      student_id: stuA.id,
      word: 'allocate',
      common_trap_meaning: '',
      toeic_meaning: 'phân bổ',
      example_sentence: '',
      source_label: 'Part 7',
      cohort: 'recent',
      status: 'approved',
      next_review_at: '2026-12-08T00:00:00.000Z',
      mastery_level: 2,
      en_to_vi_correct: 4,
      en_to_vi_wrong: 1,
      vi_to_en_correct: 2,
      vi_to_en_wrong: 2,
      created_at: '2026-11-10T00:00:00.000Z',
    },
    // Other student's card MUST be isolated out
    {
      id: 'vc-other',
      student_id: stuB.id,
      word: 'LEAKED_WORD',
      common_trap_meaning: '',
      toeic_meaning: 'rò rỉ',
      example_sentence: '',
      source_label: 'Part 5',
      cohort: 'recent',
      status: 'approved',
      next_review_at: '2026-12-08T00:00:00.000Z',
      mastery_level: 0,
      en_to_vi_correct: 0,
      en_to_vi_wrong: 10,
      vi_to_en_correct: 0,
      vi_to_en_wrong: 10,
      created_at: '2026-11-10T00:00:00.000Z',
    },
  ];

  const telemetryOnly = computeBidirectionalVocabTelemetry(
    vocabCards.filter((c) => c.student_id === stuA.id)
  );
  assert.ok(telemetryOnly !== null);
  assert.equal(telemetryOnly!.enToViCorrect, 9);
  assert.equal(telemetryOnly!.enToViWrong, 1);
  assert.equal(telemetryOnly!.enToViAccuracyPct, 90);
  assert.equal(telemetryOnly!.viToEnCorrect, 2);
  assert.equal(telemetryOnly!.viToEnWrong, 5);
  assert.equal(telemetryOnly!.viToEnAccuracyPct, 28.6);
  assert.equal(telemetryOnly!.passiveActiveGapPct, 61.4);
  assert.equal(telemetryOnly!.hasActiveRecallLag, true);
  assert.equal(telemetryOnly!.laggingActiveRecallWords[0].word, 'implement');

  const report = buildStudentFiveLayerDiagnosticReport(stuA, {
    allStudents: [stuA, stuB],
    errorBank: [],
    vocabCards,
  });

  assert.ok(report.reportPayload.layer3MasteryAndRecurrence.vocabSrsTelemetry !== null);
  assert.ok(report.formattedText.includes('EN → VI (Nhận diện thụ động): 9/10 (90%)'));
  assert.ok(report.formattedText.includes('VI → EN (Truy xuất chủ động): 2/7 (28.6%)'));
  assert.ok(report.formattedText.includes('implement'));
  assert.ok(!report.formattedText.includes('LEAKED_WORD'));

  // Anti-coaching guard check: stripUnrequestedCoachingText must NOT alter or remove our lines
  assert.equal(
    stripUnrequestedCoachingText(report.formattedText),
    report.formattedText
  );

  console.log('✓ Test 2 passed: 2-way SRS telemetry & 5-layer report isolation + anti-coaching');
}

// ============================================================================
// TEST 3: PIN Rate-Limit vs Invalid PIN Payload Unwrapping
// ============================================================================
{
  const rateLimitMsg =
    'PIN_RATE_LIMITED: Bạn đã nhập sai mã PIN quá 8 lần trong 5 phút. Vui lòng đợi 175 giây rồi thử lại.';
  assert.equal(isPinRateLimitedError(rateLimitMsg), true);
  assert.equal(extractPinRateLimitRetrySeconds(rateLimitMsg), 175);
  // Rate limit must NEVER wipe a student's saved local session
  assert.equal(isInvalidStudentPinError(rateLimitMsg), false);

  const invalidMsg = 'INVALID_STUDENT_PIN: Mã PIN học sinh không chính xác.';
  assert.equal(isInvalidStudentPinError(invalidMsg), true);
  assert.equal(isPinRateLimitedError(invalidMsg), false);

  let thrownMsg = '';
  try {
    unwrapPinAuthRpcPayload({
      ok: false,
      error_code: 'PIN_RATE_LIMITED',
      retry_after_seconds: 180,
      error_message: rateLimitMsg,
    });
  } catch (err) {
    thrownMsg = err instanceof Error ? err.message : '';
  }
  assert.equal(thrownMsg, rateLimitMsg);

  const okPayload = unwrapPinAuthRpcPayload({
    student: { id: 'stu-1', name: 'Test' },
    session_token: 'abc',
  });
  assert.equal(okPayload.student.id, 'stu-1');

  console.log('✓ Test 3 passed: PIN rate-limit unwrap & session safety');
}

// ============================================================================
// TEST 4: Thin Demo Adapter Parity for Mastery Settings & Directional Vocab
// ============================================================================
{
  setupMockWindowStorage();
  assert.equal(normalizeMasteryThreshold(1), 1);
  assert.equal(normalizeMasteryThreshold(3), 3);
  assert.equal(normalizeMasteryThreshold(99), 2);

  demoSaveTeacherPedagogySettings(3);
  assert.equal(getErrorMasteryThreshold(), 3);
  assert.equal(demoFetchTeacherPedagogySettings().mastery_streak_threshold, 3);
  setErrorMasteryThreshold(2);

  saveDemoSnapshot(structuredClone(INITIAL_DEMO_SNAPSHOT));
  const student = INITIAL_DEMO_SNAPSHOT.students[0];
  const card = INITIAL_DEMO_SNAPSHOT.vocabCards.find((c) => c.student_id === student.id);
  if (card) {
    const updated = demoGradeStudentVocabCard(
      card.id,
      student.pin_code,
      1,
      new Date().toISOString(),
      {
        direction: 'vi_media_to_en',
        isCorrect: false,
        gradeChoice: 'hard',
      }
    );
    assert.equal(updated.vi_to_en_wrong, 1);
    assert.equal(updated.vi_to_en_correct, 0);
    assert.equal(updated.last_review_direction, 'vi_to_en');
  }

  console.log('✓ Test 4 passed: Thin Demo Adapter parity');
}

// ============================================================================
// TEST 5: Migration 027 Top-Down DDL Order & Table Naming Consistency
// ============================================================================
{
  const sqlPath = path.resolve(
    process.cwd(),
    'supabase/migrations/027_pin_rate_limit_and_cloud_pedagogy_sync.sql'
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const lowerSql = sql
    .split('\n')
    .map((line) => (line.trimStart().startsWith('--') ? '' : line))
    .join('\n')
    .toLowerCase();

  assert.ok(
    sql.includes('create table if not exists public.pin_auth_rate_limits'),
    'Missing public.pin_auth_rate_limits creation'
  );
  assert.ok(
    !lowerSql.includes('pin_rate_limit ') && !lowerSql.includes('pin_rate_limits'),
    'No mismatched pin_auth_rate_limits table variants allowed'
  );

  const ddlMatches = Array.from(
    lowerSql.matchAll(
      /(?:^|\n)\s*(?:create\s+table\s+if\s+not\s+exists|alter\s+table\s+if\s+exists\s+public\.\w+\s+add\s+column)/g
    )
  );
  assert.equal(ddlMatches.length, 6, 'Expected 4 CREATE TABLE + 2 ALTER TABLE ADD COLUMN blocks');
  const lastTableDdlIndex = Math.max(...ddlMatches.map((m) => m.index ?? -1));

  const postDdlMarkers = [
    'enable row level security',
    '\nrevoke ',
    '\ngrant ',
    '\ncreate policy ',
    '\ncreate or replace function ',
  ];
  for (const marker of postDdlMarkers) {
    const idx = lowerSql.indexOf(marker);
    assert.ok(idx > lastTableDdlIndex, `Marker "${marker.trim()}" must come after all CREATE/ALTER TABLE DDL`);
  }

  console.log('✓ Test 5 passed: Migration 027 top-down DDL ordering & naming verified');
}

console.log('ALL sprint1CloudSyncAndSrs TESTS PASSED!');
