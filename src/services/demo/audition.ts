import { loadDemoSnapshot, makeId, saveDemoSnapshot } from './storage';
import { ensureDemoPin5678Student } from './studentHub';
import { DEMO_TEACHER_ACCOUNT } from '../../data/demoSeed';
import { isDemoUnlockPin } from '../../utils/vocabGames';
import { AuditionChunkErrorStat, AuditionChunkStatKind, AuditionSessionSummary, AuditionWordAttemptPayload, AuditionWordAttemptRecord, AuditionWordHistoryStat, StudentAuditionHistoryPayload, TeacherAuditionAnalyticsPayload, VocabGameSessionRecord, VocabGameType } from '../../types';

export function demoSaveVocabGameSession(params: {
  pin: string;
  gameType: VocabGameType;
  score: number;
  durationSeconds: number;
  accuracy: number | null;
  missedWords: string[];
}): VocabGameSessionRecord {
  const snap = loadDemoSnapshot();
  const cleanPin = params.pin.trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }
  const record: VocabGameSessionRecord = {
    id: makeId('vgs'),
    student_id: student.id,
    game_type: params.gameType,
    score: Math.max(0, Math.round(params.score)),
    duration_seconds: Math.max(0, Math.round(params.durationSeconds)),
    accuracy:
      params.accuracy === null || Number.isNaN(params.accuracy)
        ? null
        : Number(params.accuracy.toFixed(2)),
    missed_words: Array.from(new Set(params.missedWords.filter(Boolean))),
    played_at: new Date().toISOString(),
  };
  snap.vocabGameSessions = [record, ...(snap.vocabGameSessions ?? [])];
  saveDemoSnapshot(snap);
  return record;
}

export function demoSaveAuditionSessionAnalytics(params: {
  pin: string;
  score: number;
  durationSeconds: number;
  accuracy: number | null;
  missedWords: string[];
  isCompleted: boolean;
  summary: AuditionSessionSummary;
  wordResults: AuditionWordAttemptPayload[];
}): VocabGameSessionRecord {
  const snap = loadDemoSnapshot();
  const cleanPin = params.pin.trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }
  const nowIso = new Date().toISOString();
  const record: VocabGameSessionRecord = {
    id: makeId('vgs'),
    student_id: student.id,
    student_name: student.name,
    game_type: 'audition',
    score: Math.max(0, Math.round(params.score)),
    duration_seconds: Math.max(0, Math.round(params.durationSeconds)),
    accuracy:
      params.accuracy === null || Number.isNaN(params.accuracy)
        ? null
        : Number(params.accuracy.toFixed(2)),
    missed_words: Array.from(new Set(params.missedWords.filter(Boolean))),
    is_completed: params.isCompleted,
    audition_summary: params.summary,
    played_at: nowIso,
  };

  const attemptRows: AuditionWordAttemptRecord[] = (params.wordResults ?? [])
    .filter((w) => w.word.trim().length > 0)
    .map((w) => ({
      ...w,
      id: makeId('awa'),
      teacher_id: DEMO_TEACHER_ACCOUNT.id,
      student_id: student.id,
      session_id: record.id,
      word: w.word.trim(),
      word_key: w.word.trim().toLowerCase(),
      created_at: nowIso,
    }));

  snap.vocabGameSessions = [record, ...(snap.vocabGameSessions ?? [])];
  snap.auditionWordAttempts = [...attemptRows, ...(snap.auditionWordAttempts ?? [])].slice(0, 600);
  saveDemoSnapshot(snap);
  return record;
}

function aggregateDemoWordStats(
  attempts: AuditionWordAttemptRecord[],
  studentNameById?: Map<string, string>,
  includeStudentMeta = false
): AuditionWordHistoryStat[] {
  const byKey = new Map<
    string,
    {
      student_id: string;
      student_name?: string;
      word_key: string;
      word: string;
      total_attempts: number;
      clean_hits: number;
      miss_count: number;
      bad_count: number;
      wrong_key_count: number;
      wrong_keys: Set<string>;
      timingSum: number;
      timingCount: number;
      last_bucket: AuditionWordHistoryStat['last_bucket'];
      last_played_at: string;
    }
  >();

  const sorted = [...attempts].sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );

  for (const row of sorted) {
    const mapKey = includeStudentMeta ? `${row.student_id}::${row.word_key}` : row.word_key;
    let cur = byKey.get(mapKey);
    if (!cur) {
      cur = {
        student_id: row.student_id,
        student_name: studentNameById?.get(row.student_id),
        word_key: row.word_key,
        word: row.word,
        total_attempts: 0,
        clean_hits: 0,
        miss_count: 0,
        bad_count: 0,
        wrong_key_count: 0,
        wrong_keys: new Set<string>(),
        timingSum: 0,
        timingCount: 0,
        last_bucket: row.mastery_bucket,
        last_played_at: row.created_at,
      };
      byKey.set(mapKey, cur);
    }
    cur.total_attempts += row.attempts_count || 1;
    cur.clean_hits += (row.perfect_count || 0) + (row.great_count || 0) + (row.cool_count || 0);
    cur.miss_count += row.miss_count || 0;
    cur.bad_count += row.bad_count || 0;
    cur.wrong_key_count += row.wrong_key_count || 0;
    for (const wk of row.wrong_keys ?? []) {
      if (wk) cur.wrong_keys.add(wk);
    }
    if (typeof row.avg_timing_offset_ms === 'number' && Number.isFinite(row.avg_timing_offset_ms)) {
      cur.timingSum += row.avg_timing_offset_ms;
      cur.timingCount += 1;
    }
  }

  return Array.from(byKey.values())
    .map((item) => ({
      word_key: item.word_key,
      word: item.word,
      total_attempts: item.total_attempts,
      clean_hits: item.clean_hits,
      miss_count: item.miss_count,
      bad_count: item.bad_count,
      wrong_key_count: item.wrong_key_count,
      wrong_keys: Array.from(item.wrong_keys),
      avg_timing_offset_ms:
        item.timingCount > 0 ? Math.round(item.timingSum / item.timingCount) : null,
      last_bucket: item.last_bucket,
      last_played_at: item.last_played_at,
      ...(includeStudentMeta
        ? { student_id: item.student_id, student_name: item.student_name }
        : {}),
    }))
    .sort(
      (a, b) =>
        b.miss_count * 4 +
        b.bad_count * 2 +
        b.wrong_key_count -
        (a.miss_count * 4 + a.bad_count * 2 + a.wrong_key_count)
    );
}

export function demoGetStudentAuditionHistory(
  pin?: string | null,
  limit = 20
): StudentAuditionHistoryPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = String(pin ?? '').trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = cleanPin
    ? snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin)
    : null;
  if (!student) return { sessions: [], word_stats: [] };

  const sessions = (snap.vocabGameSessions ?? [])
    .filter((s) => s.student_id === student.id && s.game_type === 'audition')
    .sort((a, b) => (b.played_at || '').localeCompare(a.played_at || ''))
    .slice(0, limit);

  const attempts = (snap.auditionWordAttempts ?? []).filter(
    (a) => a.student_id === student.id
  );

  return {
    sessions,
    word_stats: aggregateDemoWordStats(attempts),
  };
}

export function demoGetTeacherStudentAuditionAnalytics(
  studentId?: string | null,
  limit = 30
): TeacherAuditionAnalyticsPayload {
  const snap = loadDemoSnapshot();
  const nameById = new Map(snap.students.map((s) => [s.id, s.name]));
  const sessions = (snap.vocabGameSessions ?? [])
    .filter(
      (s) =>
        s.game_type === 'audition' &&
        (!studentId || s.student_id === studentId)
    )
    .sort((a, b) => (b.played_at || '').localeCompare(a.played_at || ''))
    .slice(0, limit)
    .map((s) => ({
      ...s,
      student_name: s.student_name ?? nameById.get(s.student_id) ?? 'Học sinh',
    }));

  const attempts = (snap.auditionWordAttempts ?? []).filter(
    (a) => !studentId || a.student_id === studentId
  );

  const weak_words = aggregateDemoWordStats(attempts, nameById, true).slice(0, 40);

  const chunkMap = new Map<AuditionChunkStatKind, { attempts: number; errors: number }>();
  for (const row of attempts) {
    for (const [kind, stat] of Object.entries(row.chunk_errors ?? {})) {
      const k = kind as AuditionChunkStatKind;
      if (!stat) continue;
      const cur = chunkMap.get(k) ?? { attempts: 0, errors: 0 };
      cur.attempts += stat.attempts || 0;
      cur.errors += stat.errors || 0;
      chunkMap.set(k, cur);
    }
  }
  const chunk_stats: AuditionChunkErrorStat[] = Array.from(chunkMap.entries())
    .map(([kind, st]) => ({ kind, attempts: st.attempts, errors: st.errors }))
    .sort((a, b) => b.errors - a.errors || b.attempts - a.attempts);

  return { sessions, weak_words, chunk_stats };
}
