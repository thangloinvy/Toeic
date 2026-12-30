import { loadDemoSnapshot, makeId, saveDemoSnapshot } from './storage';
import { DEMO_ERROR_REDO_KEY } from './redo';
import { ResetTestStudentResult, StudentRecord, isTestStudentAccount, normalizeStudentRecord } from '../../types';

export function generateUniqueSixDigitPin(existingPins: ReadonlySet<string>): string {
  const normalizedExisting = new Set(
    Array.from(existingPins).map((p) => p.trim().toUpperCase())
  );
  for (let i = 0; i < 600; i++) {
    const candidate = String(Math.floor(100000 + Math.random() * 900000));
    if (!normalizedExisting.has(candidate)) {
      return candidate;
    }
  }
  return String(Date.now()).slice(-6).padStart(6, '9');
}

export function demoCreateQuickTestStudent(options?: { name?: string }): StudentRecord {
  const snap = loadDemoSnapshot();
  const usedPins = new Set(snap.students.map((s) => s.pin_code.trim().toUpperCase()));
  const pin = generateUniqueSixDigitPin(usedPins);
  const created = normalizeStudentRecord<StudentRecord>({
    id: makeId('stu-test'),
    name: options?.name?.trim() || 'Học sinh Kiểm thử',
    pin_code: pin,
    current_listening: 0,
    current_reading: 0,
    target_score: 650,
    active_tracks: ['toeic', 'ielts', 'thptqg', 'communication'],
    track_targets: {
      toeic: { target: 650 },
      ielts: { target_overall: 6.5 },
      thptqg: { target_score: 8.5 },
    },
    baseline_scores: {},
    current_scores: {},
    is_demo_account: true,
    is_test_student: true,
    isTestStudent: true,
    created_at: new Date().toISOString(),
  });
  // Intentionally NOT added to snap.classMembers so real class rosters stay clean
  snap.students = [...snap.students, created];
  saveDemoSnapshot(snap);
  return created;
}

export function demoResetTestStudentData(studentId: string): ResetTestStudentResult {
  if (!studentId) {
    throw new Error('INVALID_STUDENT_ID: Thiếu student_id cần reset.');
  }
  const snap = loadDemoSnapshot();
  const student = snap.students.find((s) => s.id === studentId);
  if (!student) {
    throw new Error('INVALID_STUDENT_ID: Không tìm thấy tài khoản học sinh.');
  }
  if (!isTestStudentAccount(student)) {
    throw new Error(
      'FORBIDDEN_RESET_REAL_STUDENT: Chỉ được phép xóa dữ liệu của Tài khoản Học sinh Test (isTestStudent = true).'
    );
  }

  const stuSubIds = new Set(
    snap.submissions.filter((s) => s.student_id === studentId).map((s) => s.id)
  );
  const prevSubAns = snap.submissionAnswers.length;
  snap.submissionAnswers = snap.submissionAnswers.filter(
    (sa) => !stuSubIds.has(sa.submission_id)
  );
  const delSubAns = prevSubAns - snap.submissionAnswers.length;

  const prevSubs = snap.submissions.length;
  snap.submissions = snap.submissions.filter((s) => s.student_id !== studentId);
  const delSubs = prevSubs - snap.submissions.length;

  const prevEb = snap.errorBank.length;
  snap.errorBank = snap.errorBank.filter((e) => e.student_id !== studentId);
  const delEb = prevEb - snap.errorBank.length;

  const prevTagAtt = (snap.studentTagAttempts ?? []).length;
  snap.studentTagAttempts = (snap.studentTagAttempts ?? []).filter(
    (t) => t.student_id !== studentId
  );
  const delTagAtt = prevTagAtt - snap.studentTagAttempts.length;

  const prevTagMas = (snap.studentTagMastery ?? []).length;
  snap.studentTagMastery = (snap.studentTagMastery ?? []).filter(
    (t) => t.student_id !== studentId
  );
  const delTagMas = prevTagMas - snap.studentTagMastery.length;

  const prevReading = (snap.readingSubmissions ?? []).length;
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (r) => r.student_id !== studentId
  );
  const delReading = prevReading - snap.readingSubmissions.length;

  const prevGames = (snap.vocabGameSessions ?? []).length;
  snap.vocabGameSessions = (snap.vocabGameSessions ?? []).filter(
    (g) => g.student_id !== studentId
  );
  const delGames = prevGames - snap.vocabGameSessions.length;

  snap.checkpoints = snap.checkpoints.filter((c) => c.student_id !== studentId);
  snap.studentScoreCheckpoints = (snap.studentScoreCheckpoints ?? []).filter(
    (c) => c.student_id !== studentId
  );

  // Clean vocab cards generated during testing, reset remaining assigned cards
  const nowIso = new Date().toISOString();
  const prevVocab = snap.vocabCards.length;
  snap.vocabCards = snap.vocabCards
    .filter((c) => {
      const createdByTest = c.created_by_student_id === studentId;
      const isStudentSelfCard =
        c.student_id === studentId &&
        (c.requested_by === 'student' || (c.source_label ?? '').startsWith('Speaking:'));
      return !createdByTest && !isStudentSelfCard;
    })
    .map((c) =>
      c.student_id === studentId
        ? { ...c, mastery_level: 1, next_review_at: nowIso }
        : c
    );
  const delVocab = prevVocab - snap.vocabCards.length;

  if (Array.isArray(snap.vocabLibrary)) {
    snap.vocabLibrary = snap.vocabLibrary.filter(
      (l) => l.created_by_student_id !== studentId
    );
  }

  saveDemoSnapshot(snap);

  // Clean auxiliary demo localStorage queues for this student without touching student_sessions
  let auxDeleted = 0;
  if (typeof localStorage !== 'undefined') {
    const cleanArrayKey = (key: string, pred: (row: Record<string, unknown>) => boolean) => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return;
        const kept = parsed.filter((item) => !pred(item as Record<string, unknown>));
        auxDeleted += parsed.length - kept.length;
        localStorage.setItem(key, JSON.stringify(kept));
      } catch {
        // ignore storage parse error
      }
    };
    cleanArrayKey(DEMO_ERROR_REDO_KEY, (r) => r.student_id === studentId);
    cleanArrayKey('toeic_cbt_listening_redo_demo_v1', (r) => {
      const task = r.task as Record<string, unknown> | undefined;
      return r.student_id === studentId || task?.student_id === studentId;
    });
    cleanArrayKey(
      'toeic_cbt_feedback_notifications_demo_v1',
      (r) => r.student_id === studentId
    );
    cleanArrayKey(
      'toeic_cbt_question_issue_reports_demo_v1',
      (r) => r.student_id === studentId
    );
  }

  const totalDeleted =
    delSubAns +
    delSubs +
    delEb +
    delTagAtt +
    delTagMas +
    delReading +
    delGames +
    delVocab +
    auxDeleted;

  return {
    student_id: studentId,
    total_deleted: totalDeleted,
    deleted_submissions: delSubs,
    deleted_submission_answers: delSubAns,
    deleted_error_bank: delEb,
    deleted_games: delGames,
    deleted_reading: delReading,
    deleted_vocab_cards: delVocab,
  };
}
