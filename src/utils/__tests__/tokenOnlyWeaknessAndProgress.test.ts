import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  clearForceDemoMode,
  clearSupabaseConfig,
  saveSupabaseConfig,
  setSupabaseBaseFetchForTests,
  STUDENT_TOKEN_HEADER,
} from '../../services/supabaseClient';
import { analyticsDomain } from '../../services/domains/analyticsDomain';
import { errorBankDomain } from '../../services/domains/errorBankDomain';
import {
  clearStudentSessionSync,
  saveStudentSessionSync,
} from '../studentSessionStorage';

const ROOT_DIR = process.cwd();

console.log('Running tokenOnlyWeaknessAndProgress.test.ts...');

// 1. SQL migration 060 validates both RPCs accept x-student-token via resolve_authorized_student_id
{
  const sql = fs.readFileSync(
    path.join(
      ROOT_DIR,
      'supabase/migrations/060_token_auth_weakness_and_progress_rpcs.sql'
    ),
    'utf8'
  );
  assert.match(sql, /create or replace function public\.get_student_weakness_profile\(\s*p_pin text/i);
  assert.match(sql, /create or replace function public\.get_student_progress_summary\(\s*p_pin text\s*\)/i);
  const resolverMatches =
    sql.match(/v_auth_student_id\s*:=\s*public\.resolve_authorized_student_id\(/g) ?? [];
  assert.equal(resolverMatches.length, 2, 'Both RPCs must authenticate via resolve_authorized_student_id');
  const searchPathMatches = sql.match(/set search_path = public, extensions/g) ?? [];
  assert.equal(searchPathMatches.length, 2, 'Both SECURITY DEFINER RPCs must set search_path = public, extensions');
  assert.match(sql, /revoke all on function public\.get_student_weakness_profile\(text\) from public;/i);
  assert.match(sql, /grant execute on function public\.get_student_weakness_profile\(text\) to anon, authenticated, service_role;/i);
  assert.match(sql, /revoke all on function public\.get_student_progress_summary\(text\) from public;/i);
  assert.match(sql, /grant execute on function public\.get_student_progress_summary\(text\) to anon, authenticated, service_role;/i);
  assert.match(sql, /notify pgrst,\s*'reload schema'/i);
  console.log('✓ Test 1 passed: Migration 060 token auth & grants verified');
}

// 2. StudentHub uses canLoadStudentData instead of blocking empty PIN
{
  const hubSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/student/useStudentHubData.ts'),
    'utf8'
  );
  assert.equal(
    /loadWeaknessProfile[\s\S]{0,160}if\s*\(!pinToUse\.trim\(\)\)\s*return;/.test(hubSrc),
    false,
    'loadWeaknessProfile must not bail when plaintext PIN is cleared for token-only auth'
  );
  assert.equal(
    /loadMilestoneProgress[\s\S]{0,160}if\s*\(!pinToUse\.trim\(\)\)\s*return;/.test(hubSrc),
    false,
    'loadMilestoneProgress must not bail when plaintext PIN is cleared for token-only auth'
  );
  console.log('✓ Test 2 passed: StudentHub token-only guards verified');
}

// 3 & 4. Demo & Live token-only parity with empty PIN
const store = new Map<string, string>();
const storageStub: Storage = {
  get length() {
    return store.size;
  },
  clear() {
    store.clear();
  },
  getItem(k: string) {
    return store.get(k) ?? null;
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

const g = globalThis as {
  window?: unknown;
  localStorage?: Storage;
  CustomEvent?: unknown;
};
const prevWin = g.window;
const prevLs = g.localStorage;
const prevCustomEvent = g.CustomEvent;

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
  const { demoGetStudentProgressByPin, demoGetStudentWeaknessProfile, loadDemoSnapshot } =
    await import('../../services/demoStore');
  const demoStudent = loadDemoSnapshot().students[0];
  assert.ok(demoStudent?.id, 'Expected starter demo student');

  // 3. Demo mode works with empty PIN when studentId is provided
  const demoWeakness = demoGetStudentWeaknessProfile('', demoStudent.id);
  assert.equal(demoWeakness.student.id, demoStudent.id);
  const demoProgress = demoGetStudentProgressByPin('', demoStudent.id);
  assert.ok(demoProgress);
  console.log('✓ Test 3 passed: Demo empty-PIN fallback with studentId verified');

  // 4. Live mode calls both RPCs with x-student-token header even when PIN is empty
  clearForceDemoMode();
  saveSupabaseConfig('https://example.supabase.co', 'anon-key-test');
  const fakeToken = 'tok-test-0123456789abcdef0123456789abcdef';
  saveStudentSessionSync({
    studentId: demoStudent.id,
    pin: '',
    name: demoStudent.name,
    sessionToken: fakeToken,
    sessionExpiresAt: '2028-01-01T00:00:00Z',
  });

  const capturedCalls: Array<{ url: string; tokenHeader: string | null }> = [];
  setSupabaseBaseFetchForTests(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
    const hdrs = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    capturedCalls.push({ url, tokenHeader: hdrs.get(STUDENT_TOKEN_HEADER) });

    if (url.includes('/rpc/get_student_progress_summary')) {
      return new Response(
        JSON.stringify({
          student_profile: {
            id: demoStudent.id,
            name: demoStudent.name,
            baseline_listening: 300,
            baseline_reading: 160,
            current_listening: 300,
            current_reading: 160,
            target_score: 600,
            buffer_target_score: 650,
            target_listening: 395,
            target_reading: 255,
            completed_sessions: 0,
            total_sessions: 30,
            vocab_goal_count: 200,
          },
          checkpoints: [],
          cbt_metrics: {
            parts: {},
            part5_avg_seconds: null,
            part5_question_count: 0,
            part7_avg_seconds: null,
            total_answered_questions: 0,
            total_submissions: 0,
            global_lucky_guess_rate: 0,
            recent_lucky_guess_rate: 0,
            last_submission_at: null,
            submissions_last_14_days: 0,
          },
          error_bank_summary: {
            total_errors: 0,
            resolved_count: 0,
            mastered_count: 0,
            relapsed_count: 0,
            active_count: 0,
            verified_count: 0,
            repeat_error_count: 0,
            total_tracked_tags: 0,
            transfer_mastered_tags_count: 0,
            relapsed_tags_count: 0,
            tag_mastery_list: [],
          },
          vocab_habit_summary: {
            approved_total: 0,
            mastered_vocab_count: 0,
            overdue_srs_count: 0,
            gravity_recent_accuracy: null,
            gravity_games_count: 0,
          },
          reading_habit_summary: {
            total_assigned_sections: 0,
            completed_sections_count: 0,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/rpc/get_student_weakness_profile')) {
      return new Response(
        JSON.stringify({
          student: { id: demoStudent.id, name: demoStudent.name },
          error_items: [],
          part_stats: [],
          recent_time_logs: [],
          vocab_summary: { due_count: 0, approved_total: 0, top_missed_words: [] },
          pending_assignments: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('Not Found', { status: 404 });
  });

  const liveProgress = await analyticsDomain.getStudentProgressByPin('', {
    studentId: demoStudent.id,
  });
  const liveWeakness = await errorBankDomain.getStudentWeaknessProfile('', {
    studentId: demoStudent.id,
  });

  assert.ok(liveProgress, 'Live token-only progress summary should resolve');
  assert.equal(liveWeakness.student.id, demoStudent.id);
  const progressCall = capturedCalls.find((c) => c.url.includes('get_student_progress_summary'));
  const weaknessCall = capturedCalls.find((c) => c.url.includes('get_student_weakness_profile'));
  assert.equal(progressCall?.tokenHeader, fakeToken, 'Progress RPC must carry x-student-token');
  assert.equal(weaknessCall?.tokenHeader, fakeToken, 'Weakness RPC must carry x-student-token');
  console.log('✓ Test 4 passed: Live token-only RPC calls verified with x-student-token');
} finally {
  setSupabaseBaseFetchForTests(null);
  clearStudentSessionSync();
  clearSupabaseConfig();
  g.window = prevWin;
  g.localStorage = prevLs;
  g.CustomEvent = prevCustomEvent;
}

console.log('ALL tokenOnlyWeaknessAndProgress TESTS PASSED!');
