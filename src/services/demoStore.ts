import { DEMO_TEACHER_ACCOUNT, INITIAL_DEMO_SNAPSHOT } from '../data/demoSeed';
import { buildEllisIslandSeedBundle } from '../data/ellisIslandSeed';
import {
  AssignmentRecord,
  ErrorBankRecord,
  QuestionRecord,
  ReadingActivityRecord,
  ReadingAnswerKey,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingStudentActivityAnswer,
  ReadingSubmissionRecord,
  StudentAnswerSubmitItem,
  StudentExamStartPayload,
  StudentHubAssignmentItem,
  StudentHubPayload,
  StudentPublicExamInfo,
  StudentReadingBookDetailPayload,
  StudentReadingBookSummary,
  StudentSubmissionResult,
  StudentVocabDeckPayload,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TeacherProfile,
  TimeLogByPartSeconds,
  VocabCardRecord,
  VocabGameSessionRecord,
  VocabGameType,
  WorkspaceSnapshot,
} from '../types';
import { evaluateReadingSection } from '../utils/readingEngine';
import { getTodayDateString } from '../utils/srs';

export const DEMO_STORE_KEY = 'toeic_cbt_platform_demo_v1';
const DEMO_AUTH_KEY = 'toeic_cbt_demo_auth_v1';

export function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function loadDemoSnapshot(): WorkspaceSnapshot {
  try {
    const raw = localStorage.getItem(DEMO_STORE_KEY);
    if (!raw) {
      saveDemoSnapshot(INITIAL_DEMO_SNAPSHOT);
      return structuredClone(INITIAL_DEMO_SNAPSHOT);
    }
    const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
    if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.assignments)) {
      return structuredClone(INITIAL_DEMO_SNAPSHOT);
    }
    return {
      students: parsed.students,
      checkpoints: Array.isArray(parsed.checkpoints) ? parsed.checkpoints : [],
      folders: Array.isArray(parsed.folders)
        ? parsed.folders
        : structuredClone(INITIAL_DEMO_SNAPSHOT.folders),
      assignments: parsed.assignments.map((a) => ({
        ...a,
        status: a.status ?? 'published',
      })),
      questions: Array.isArray(parsed.questions) ? parsed.questions : [],
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
      submissionAnswers: Array.isArray(parsed.submissionAnswers) ? parsed.submissionAnswers : [],
      errorBank: Array.isArray(parsed.errorBank) ? parsed.errorBank : [],
      vocabCards: Array.isArray(parsed.vocabCards) ? parsed.vocabCards : [],
      vocabGameSessions: Array.isArray(parsed.vocabGameSessions)
        ? parsed.vocabGameSessions
        : structuredClone(INITIAL_DEMO_SNAPSHOT.vocabGameSessions ?? []),
      readingBooks:
        Array.isArray(parsed.readingBooks) && parsed.readingBooks.length > 0
          ? parsed.readingBooks
          : structuredClone(INITIAL_DEMO_SNAPSHOT.readingBooks ?? []),
      readingSections:
        Array.isArray(parsed.readingSections) && parsed.readingSections.length > 0
          ? parsed.readingSections
          : structuredClone(INITIAL_DEMO_SNAPSHOT.readingSections ?? []),
      readingActivities:
        Array.isArray(parsed.readingActivities) && parsed.readingActivities.length > 0
          ? parsed.readingActivities
          : structuredClone(INITIAL_DEMO_SNAPSHOT.readingActivities ?? []),
      readingSubmissions: Array.isArray(parsed.readingSubmissions)
        ? parsed.readingSubmissions
        : [],
    };
  } catch {
    return structuredClone(INITIAL_DEMO_SNAPSHOT);
  }
}

export function saveDemoSnapshot(snapshot: WorkspaceSnapshot): void {
  try {
    localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage limits
  }
}

export function resetDemoSnapshot(): WorkspaceSnapshot {
  const fresh = structuredClone(INITIAL_DEMO_SNAPSHOT);
  saveDemoSnapshot(fresh);
  return fresh;
}

export function getDemoTeacherSession(): TeacherProfile | null {
  try {
    const raw = localStorage.getItem(DEMO_AUTH_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as TeacherProfile;
  } catch {
    return null;
  }
}

export function loginDemoTeacher(email: string, password: string): TeacherProfile {
  const e = email.trim().toLowerCase();
  if (
    e === DEMO_TEACHER_ACCOUNT.email.toLowerCase() &&
    password === DEMO_TEACHER_ACCOUNT.password
  ) {
    const profile: TeacherProfile = {
      id: DEMO_TEACHER_ACCOUNT.id,
      email: DEMO_TEACHER_ACCOUNT.email,
      name: DEMO_TEACHER_ACCOUNT.name,
      mode: 'demo',
    };
    localStorage.setItem(DEMO_AUTH_KEY, JSON.stringify(profile));
    return profile;
  }
  throw new Error(
    `Tài khoản Demo mặc định: ${DEMO_TEACHER_ACCOUNT.email} / ${DEMO_TEACHER_ACCOUNT.password}`
  );
}

export function logoutDemoTeacher(): void {
  try {
    localStorage.removeItem(DEMO_AUTH_KEY);
  } catch {
    // ignore
  }
}

export function demoGetAssignmentPublicInfo(code: string): StudentPublicExamInfo | null {
  const snap = loadDemoSnapshot();
  const assign = snap.assignments.find(
    (a) => a.code.toLowerCase() === code.trim().toLowerCase()
  );
  if (!assign) return null;
  const student = assign.student_id
    ? snap.students.find((s) => s.id === assign.student_id)
    : null;
  const qCount = snap.questions.filter((q) => q.assignment_id === assign.id).length;

  return {
    id: assign.id,
    code: assign.code,
    title: assign.title,
    type: assign.type,
    status: assign.status ?? 'published',
    time_limit_minutes: assign.time_limit_minutes,
    show_result_immediately: assign.show_result_immediately,
    student_name: student?.name ?? null,
    question_count: qCount,
  };
}

export function demoStartStudentExam(
  code: string,
  pin: string
): StudentExamStartPayload {
  const snap = loadDemoSnapshot();
  const assign = snap.assignments.find(
    (a) => a.code.toLowerCase() === code.trim().toLowerCase()
  );
  if (!assign) {
    throw new Error(`Không tìm thấy mã bài tập "${code}".`);
  }

  if ((assign.status ?? 'published') !== 'published') {
    throw new Error('ASSIGNMENT_NOT_PUBLISHED');
  }

  const cleanPin = pin.trim();
  const student = assign.student_id
    ? snap.students.find(
        (s) => s.id === assign.student_id && s.pin_code === cleanPin
      )
    : snap.students.find((s) => s.pin_code === cleanPin);

  if (!student) {
    throw new Error('Mã PIN 4 số không chính xác. (Gợi ý Demo: 4601)');
  }

  const questions = snap.questions
    .filter((q) => q.assignment_id === assign.id)
    .sort((a, b) => a.order_index - b.order_index)
    .map(({ correct_option: _c, explanation: _e, evidence_sentence: _ev, ...rest }) => rest);

  return {
    assignment: {
      id: assign.id,
      code: assign.code,
      title: assign.title,
      type: assign.type,
      status: assign.status ?? 'published',
      folder_id: assign.folder_id ?? null,
      time_limit_minutes: assign.time_limit_minutes,
      show_result_immediately: assign.show_result_immediately,
      max_audio_replays: assign.max_audio_replays ?? null,
      pre_read_seconds: assign.pre_read_seconds ?? null,
    },
    student: { id: student.id, name: student.name },
    questions,
  };
}

export function demoStartTeacherPreview(code: string): StudentExamStartPayload {
  const snap = loadDemoSnapshot();
  const assign = snap.assignments.find(
    (a) => a.code.toLowerCase() === code.trim().toLowerCase()
  );
  if (!assign) {
    throw new Error(`Không tìm thấy mã bài tập "${code}".`);
  }

  const questions = snap.questions
    .filter((q) => q.assignment_id === assign.id)
    .sort((a, b) => a.order_index - b.order_index);

  return {
    assignment: {
      id: assign.id,
      code: assign.code,
      title: assign.title,
      type: assign.type,
      status: assign.status ?? 'draft',
      folder_id: assign.folder_id ?? null,
      time_limit_minutes: assign.time_limit_minutes,
      show_result_immediately: assign.show_result_immediately,
      max_audio_replays: assign.max_audio_replays ?? null,
      pre_read_seconds: assign.pre_read_seconds ?? null,
    },
    student: { id: 'preview-teacher', name: 'Giáo viên (Kiểm tra thử)' },
    questions,
  };
}

export function demoResetAssignmentData(assignmentId: string): {
  deleted_submissions: number;
  deleted_error_bank: number;
} {
  const snap = loadDemoSnapshot();
  const qIds = new Set(
    snap.questions.filter((q) => q.assignment_id === assignmentId).map((q) => q.id)
  );
  const subIds = new Set(
    snap.submissions.filter((s) => s.assignment_id === assignmentId).map((s) => s.id)
  );

  const prevErrorCount = snap.errorBank.length;
  snap.errorBank = snap.errorBank.filter((eb) => !eb.question_id || !qIds.has(eb.question_id));
  const deletedErrors = prevErrorCount - snap.errorBank.length;

  snap.submissionAnswers = snap.submissionAnswers.filter(
    (sa) => !subIds.has(sa.submission_id)
  );
  const prevSubCount = snap.submissions.length;
  snap.submissions = snap.submissions.filter((s) => s.assignment_id !== assignmentId);
  const deletedSubs = prevSubCount - snap.submissions.length;

  saveDemoSnapshot(snap);
  return {
    deleted_submissions: deletedSubs,
    deleted_error_bank: deletedErrors,
  };
}

export function demoDeleteSingleSubmission(submissionId: string): void {
  const snap = loadDemoSnapshot();
  snap.submissionAnswers = snap.submissionAnswers.filter(
    (sa) => sa.submission_id !== submissionId
  );
  snap.submissions = snap.submissions.filter((s) => s.id !== submissionId);
  saveDemoSnapshot(snap);
}

export function demoSubmitStudentExam(params: {
  code: string;
  pin: string;
  startedAt: string;
  totalSeconds: number;
  tabSwitchCount: number;
  timeLogByPart: TimeLogByPartSeconds;
  answers: StudentAnswerSubmitItem[];
}): StudentSubmissionResult {
  const snap = loadDemoSnapshot();
  const assign = snap.assignments.find(
    (a) => a.code.toLowerCase() === params.code.trim().toLowerCase()
  );
  if (!assign) throw new Error('Không tìm thấy bài tập.');

  const cleanPin = params.pin.trim();
  const student = assign.student_id
    ? snap.students.find(
        (s) => s.id === assign.student_id && s.pin_code === cleanPin
      )
    : snap.students.find((s) => s.pin_code === cleanPin);
  if (!student) throw new Error('Mã PIN không hợp lệ.');

  const assignQuestions = snap.questions
    .filter((q) => q.assignment_id === assign.id)
    .sort((a, b) => a.order_index - b.order_index);

  const ansMap = new Map(params.answers.map((a) => [a.question_id, a]));
  const subId = makeId('sub');
  const nowIso = new Date().toISOString();

  let scoreCorrect = 0;
  const newSubAnswers: SubmissionAnswerRecord[] = [];
  const reviewItems: StudentSubmissionResult['review_items'] = [];

  for (const q of assignQuestions) {
    const input = ansMap.get(q.id);
    const selected = input?.selected_option ?? null;
    const isCorrect = Boolean(selected) && selected === q.correct_option;
    const isLucky = Boolean(input?.is_lucky_guess);

    if (isCorrect) scoreCorrect += 1;

    newSubAnswers.push({
      id: makeId('sa'),
      submission_id: subId,
      question_id: q.id,
      selected_option: selected,
      initial_option: input?.initial_option ?? selected,
      is_correct: isCorrect,
      is_lucky_guess: isLucky,
      time_spent_seconds: Math.max(0, input?.time_spent_seconds ?? 0),
      answer_change_count: Math.max(0, input?.answer_change_count ?? 0),
      audio_replay_count: Math.max(0, input?.audio_replay_count ?? 0),
    });

    // Auto-sync error_bank
    const existingErrIdx = snap.errorBank.findIndex(
      (eb) => eb.student_id === student.id && eb.source_label === q.source_label
    );

    if (!isCorrect || isLucky) {
      if (existingErrIdx === -1) {
        const newErr: ErrorBankRecord = {
          id: makeId('eb'),
          student_id: student.id,
          question_id: q.id,
          source_label: q.source_label,
          part: q.part,
          question_text: q.question_text,
          passage_text: q.passage_text ?? null,
          options: q.options,
          correct_option: q.correct_option,
          selected_option: selected,
          explanation: q.explanation,
          evidence_sentence: q.evidence_sentence ?? null,
          error_tags: [],
          teacher_note:
            isLucky && isCorrect
              ? 'Học sinh tự tích Khoanh đại — chờ giáo viên gắn nhãn.'
              : '',
          status: 'new',
          consecutive_correct_count: 0,
          visual_chunks: [],
          created_at: nowIso,
        };
        snap.errorBank.unshift(newErr);
      } else {
        const cur = snap.errorBank[existingErrIdx];
        snap.errorBank[existingErrIdx] = {
          ...cur,
          selected_option: selected,
          consecutive_correct_count: 0,
          status: cur.status === 'mastered' ? 'reviewing' : cur.status,
        };
      }
    } else if (existingErrIdx !== -1) {
      const cur = snap.errorBank[existingErrIdx];
      const nextCount = cur.consecutive_correct_count + 1;
      snap.errorBank[existingErrIdx] = {
        ...cur,
        consecutive_correct_count: nextCount,
        status: nextCount >= 2 ? 'mastered' : 'reviewing',
      };
    }

    if (assign.show_result_immediately) {
      reviewItems.push({
        question_id: q.id,
        order_index: q.order_index,
        part: q.part,
        group_id: q.group_id ?? null,
        source_label: q.source_label,
        audio_url: q.audio_url ?? null,
        passage_text: q.passage_text ?? null,
        question_text: q.question_text,
        options: q.options,
        selected_option: selected,
        correct_option: q.correct_option,
        is_correct: isCorrect,
        is_lucky_guess: isLucky,
        explanation: q.explanation,
        evidence_sentence: q.evidence_sentence ?? null,
      });
    }
  }

  const newSubmission: SubmissionRecord = {
    id: subId,
    assignment_id: assign.id,
    student_id: student.id,
    started_at: params.startedAt || nowIso,
    submitted_at: nowIso,
    total_seconds: Math.max(0, params.totalSeconds),
    score_correct: scoreCorrect,
    score_total: assignQuestions.length,
    tab_switch_count: Math.max(0, params.tabSwitchCount),
    time_log_by_part: params.timeLogByPart,
    status: 'submitted',
  };

  snap.submissions.unshift(newSubmission);
  snap.submissionAnswers.push(...newSubAnswers);
  saveDemoSnapshot(snap);

  return {
    submission_id: subId,
    assignment_title: assign.title,
    student_name: student.name,
    score_correct: scoreCorrect,
    score_total: assignQuestions.length,
    total_seconds: params.totalSeconds,
    show_result_immediately: assign.show_result_immediately,
    review_items: reviewItems,
  };
}

export function exportDemoSnapshotJson(): string {
  return JSON.stringify(loadDemoSnapshot(), null, 2);
}

export function importDemoSnapshotJson(raw: string): WorkspaceSnapshot {
  const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
  if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.assignments)) {
    throw new Error('File JSON không đúng cấu trúc dữ liệu của TOEIC 1-1 Coach.');
  }
  const normalized: WorkspaceSnapshot = {
    students: parsed.students,
    checkpoints: Array.isArray(parsed.checkpoints) ? parsed.checkpoints : [],
    folders: Array.isArray(parsed.folders) ? parsed.folders : [],
    assignments: parsed.assignments,
    questions: Array.isArray(parsed.questions) ? parsed.questions : [],
    submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
    submissionAnswers: Array.isArray(parsed.submissionAnswers) ? parsed.submissionAnswers : [],
    errorBank: Array.isArray(parsed.errorBank) ? parsed.errorBank : [],
    vocabCards: Array.isArray(parsed.vocabCards) ? parsed.vocabCards : [],
    vocabGameSessions: Array.isArray(parsed.vocabGameSessions) ? parsed.vocabGameSessions : [],
    readingBooks: Array.isArray(parsed.readingBooks) ? parsed.readingBooks : [],
    readingSections: Array.isArray(parsed.readingSections) ? parsed.readingSections : [],
    readingActivities: Array.isArray(parsed.readingActivities) ? parsed.readingActivities : [],
    readingSubmissions: Array.isArray(parsed.readingSubmissions) ? parsed.readingSubmissions : [],
  };
  saveDemoSnapshot(normalized);
  return normalized;
}

function buildDemoStudentHubPayload(
  snap: WorkspaceSnapshot,
  studentId: string
): StudentHubPayload {
  const student = snap.students.find((s) => s.id === studentId);
  if (!student) {
    throw new Error('Không tìm thấy hồ sơ học sinh.');
  }

  const publishedAssignments: StudentHubAssignmentItem[] = snap.assignments
    .filter(
      (a) =>
        (a.status ?? 'published') === 'published' &&
        (!a.student_id || a.student_id === student.id)
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((a) => {
      const qCount = snap.questions.filter((q) => q.assignment_id === a.id).length;
      const latestSub =
        snap.submissions
          .filter((s) => s.assignment_id === a.id && s.student_id === student.id)
          .sort((x, y) => y.submitted_at.localeCompare(x.submitted_at))[0] ?? null;

      return {
        id: a.id,
        code: a.code,
        title: a.title,
        type: a.type,
        status: a.status ?? 'published',
        time_limit_minutes: a.time_limit_minutes,
        show_result_immediately: a.show_result_immediately,
        question_count: qCount,
        created_at: a.created_at,
        latest_submission: latestSub
          ? {
              id: latestSub.id,
              score_correct: latestSub.score_correct,
              score_total: latestSub.score_total,
              total_seconds: latestSub.total_seconds,
              submitted_at: latestSub.submitted_at,
              status: latestSub.status,
            }
          : null,
      };
    });

  const vocabCards = snap.vocabCards
    .filter((c) => c.student_id === student.id)
    .sort((a, b) => a.next_review_at.localeCompare(b.next_review_at));

  const recentSessions = (snap.vocabGameSessions ?? [])
    .filter((g) => g.student_id === student.id)
    .sort((a, b) => b.played_at.localeCompare(a.played_at))
    .slice(0, 10);

  return {
    student: {
      id: student.id,
      name: student.name,
      current_listening: student.current_listening,
      current_reading: student.current_reading,
      target_score: student.target_score,
    },
    assignments: publishedAssignments,
    vocab_cards: vocabCards,
    recent_game_sessions: recentSessions,
  };
}

export function demoLoginStudentHub(pin: string): StudentHubPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = pin.trim().toUpperCase();
  if (!cleanPin) {
    throw new Error('Vui lòng nhập mã PIN học sinh.');
  }
  const student = snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
  if (!student) {
    throw new Error('Mã PIN không chính xác. (Gợi ý Demo: 4601)');
  }
  return buildDemoStudentHubPayload(snap, student.id);
}

export function demoGetTeacherStudentHubPreview(studentId?: string | null): StudentHubPayload {
  const snap = loadDemoSnapshot();
  const target = studentId
    ? snap.students.find((s) => s.id === studentId)
    : snap.students[0];
  if (!target) {
    throw new Error('Không tìm thấy hồ sơ học sinh.');
  }
  return buildDemoStudentHubPayload(snap, target.id);
}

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

export function demoGetStudentVocabDeck(
  pin: string,
  studentId?: string | null
): StudentVocabDeckPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = pin.trim();
  const student = studentId
    ? snap.students.find((s) => s.id === studentId && s.pin_code === cleanPin)
    : snap.students.find((s) => s.pin_code === cleanPin);

  if (!student) {
    throw new Error('Mã PIN 4 số không chính xác. (Gợi ý Demo: 4601)');
  }

  const cards = snap.vocabCards
    .filter((c) => c.student_id === student.id)
    .sort((a, b) => a.next_review_at.localeCompare(b.next_review_at));

  return {
    student: { id: student.id, name: student.name },
    cards,
  };
}

export function demoGetTeacherVocabPreview(
  studentId?: string | null
): StudentVocabDeckPayload {
  const snap = loadDemoSnapshot();
  const student = studentId
    ? snap.students.find((s) => s.id === studentId)
    : snap.students[0];
  if (!student) {
    throw new Error('Không tìm thấy hồ sơ học sinh.');
  }
  const cards = snap.vocabCards
    .filter((c) => c.student_id === student.id)
    .sort((a, b) => a.next_review_at.localeCompare(b.next_review_at));
  return {
    student: { id: student.id, name: student.name },
    cards,
  };
}

export function demoGradeVocabCardAsTeacher(
  cardId: string,
  masteryLevel: number,
  nextReviewAt: string
): VocabCardRecord {
  const snap = loadDemoSnapshot();
  const card = snap.vocabCards.find((c) => c.id === cardId);
  if (!card) throw new Error('Không tìm thấy thẻ từ vựng.');
  const updated: VocabCardRecord = {
    ...card,
    mastery_level: Math.max(0, Math.min(5, masteryLevel)),
    next_review_at: nextReviewAt,
  };
  snap.vocabCards = snap.vocabCards.map((c) => (c.id === cardId ? updated : c));
  saveDemoSnapshot(snap);
  return updated;
}

export function demoGradeStudentVocabCard(
  cardId: string,
  pin: string,
  masteryLevel: number,
  nextReviewAt: string
): VocabCardRecord {
  const snap = loadDemoSnapshot();
  const cleanPin = pin.trim();
  const card = snap.vocabCards.find((c) => c.id === cardId);
  if (!card) throw new Error('Không tìm thấy thẻ từ vựng.');
  const student = snap.students.find(
    (s) => s.id === card.student_id && s.pin_code === cleanPin
  );
  if (!student) throw new Error('Mã PIN không hợp lệ.');

  const updated: VocabCardRecord = {
    ...card,
    mastery_level: Math.max(0, Math.min(5, masteryLevel)),
    next_review_at: nextReviewAt,
  };
  snap.vocabCards = snap.vocabCards.map((c) => (c.id === cardId ? updated : c));
  saveDemoSnapshot(snap);
  return updated;
}

// ============================================================================
// EXTENSIVE READING — DEMO SANDBOX STORE
// ============================================================================

function isBookAssignedToStudent(book: ReadingBookRecord, studentId: string): boolean {
  const assigned = book.assigned_student_ids ?? [];
  return assigned.length === 0 || assigned.includes(studentId);
}

export function demoGetStudentReadingBooks(
  pin: string,
  previewStudentId?: string | null
): StudentReadingBookSummary[] {
  const snap = loadDemoSnapshot();
  const student = previewStudentId
    ? snap.students.find((s) => s.id === previewStudentId) ?? snap.students[0]
    : snap.students.find((s) => s.pin_code.trim().toUpperCase() === pin.trim().toUpperCase());

  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const books = (snap.readingBooks ?? []).filter(
    (b) => b.status === 'published' && isBookAssignedToStudent(b, student.id)
  );
  const allSections = snap.readingSections ?? [];
  const allSubs = (snap.readingSubmissions ?? []).filter((sub) => sub.student_id === student.id);

  return books.map((book) => {
    const bSections = allSections.filter((s) => s.book_id === book.id);
    const bSubs = allSubs.filter((sub) => sub.book_id === book.id);
    return {
      book,
      total_sections: bSections.length,
      completed_sections: bSubs.filter(
        (sub) => sub.status === 'submitted' || sub.status === 'reviewed'
      ).length,
      reviewed_sections: bSubs.filter((sub) => sub.status === 'reviewed').length,
      in_progress_sections: bSubs.filter((sub) => sub.status === 'in_progress').length,
      section_progress: bSubs.map((sub) => ({
        section_id: sub.section_id,
        status: sub.status,
        auto_score: sub.auto_score,
        auto_total: sub.auto_total,
        time_spent_seconds: sub.time_spent_seconds,
        submitted_at: sub.submitted_at,
        reviewed_at: sub.reviewed_at,
      })),
    };
  });
}

export function demoGetReadingBookDetail(
  pin: string,
  bookId: string,
  options?: { isTeacherPreview?: boolean; studentId?: string | null }
): StudentReadingBookDetailPayload {
  const snap = loadDemoSnapshot();
  const isPreview = Boolean(options?.isTeacherPreview);

  const student = isPreview
    ? snap.students.find((s) => s.id === options?.studentId) ?? snap.students[0]
    : snap.students.find((s) => s.pin_code.trim().toUpperCase() === pin.trim().toUpperCase());

  if (!student && !isPreview) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const book = (snap.readingBooks ?? []).find((b) => b.id === bookId);
  if (!book || (!isPreview && book.status !== 'published')) {
    throw new Error('Không tìm thấy cuốn sách hoặc sách chưa được mở.');
  }

  const sections = (snap.readingSections ?? [])
    .filter((s) => s.book_id === book.id)
    .sort((a, b) => a.sort_order - b.sort_order);

  const sectionIds = new Set(sections.map((s) => s.id));
  const submissions = isPreview
    ? []
    : (snap.readingSubmissions ?? []).filter(
        (sub) => sub.book_id === book.id && student && sub.student_id === student.id
      );

  const submittedSecIds = new Set(
    submissions
      .filter((sub) => sub.status === 'submitted' || sub.status === 'reviewed')
      .map((sub) => sub.section_id)
  );

  const rawActivities = (snap.readingActivities ?? [])
    .filter((a) => sectionIds.has(a.section_id))
    .sort((a, b) => a.sort_order - b.sort_order);

  const activities: ReadingActivityRecord[] = rawActivities.map((act) => {
    const hasKey =
      act.answer_key !== null &&
      act.answer_key !== undefined &&
      (Array.isArray(act.answer_key)
        ? act.answer_key.length > 0
        : Object.keys(act.answer_key).length > 0);
    const canRevealKey =
      isPreview ||
      ((book.show_answers_after_submit ?? true) && submittedSecIds.has(act.section_id));

    return {
      ...act,
      has_answer_key: hasKey,
      answer_key: canRevealKey ? act.answer_key : null,
    };
  });

  return {
    book,
    sections,
    activities,
    submissions,
  };
}

export function demoSaveStudentReadingSection(params: {
  pin: string;
  bookId: string;
  sectionId: string;
  answers: Record<string, ReadingStudentActivityAnswer>;
  status: 'in_progress' | 'submitted';
  timeSpentSeconds: number;
}): ReadingSubmissionRecord {
  const snap = loadDemoSnapshot();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === params.pin.trim().toUpperCase()
  );
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const section = (snap.readingSections ?? []).find(
    (s) => s.id === params.sectionId && s.book_id === params.bookId
  );
  if (!section) {
    throw new Error('Không tìm thấy mục đọc hiểu.');
  }
  if (!section.is_unlocked) {
    throw new Error('Mục này đang được giáo viên khóa tạm thời.');
  }

  const secActivities = (snap.readingActivities ?? []).filter(
    (a) => a.section_id === params.sectionId
  );
  const evalRes = evaluateReadingSection(secActivities, params.answers);

  const existingList = snap.readingSubmissions ?? [];
  const existing = existingList.find(
    (sub) => sub.student_id === student.id && sub.section_id === params.sectionId
  );

  const nowIso = new Date().toISOString();
  const saved: ReadingSubmissionRecord = existing
    ? {
        ...existing,
        answers: params.answers,
        auto_score: evalRes.autoScore,
        auto_total: evalRes.autoTotal,
        status: params.status,
        time_spent_seconds: Math.max(existing.time_spent_seconds ?? 0, params.timeSpentSeconds),
        submitted_at:
          params.status === 'submitted' ? nowIso : existing.submitted_at,
        updated_at: nowIso,
      }
    : {
        id: makeId('rsub'),
        student_id: student.id,
        book_id: params.bookId,
        section_id: params.sectionId,
        answers: params.answers,
        auto_score: evalRes.autoScore,
        auto_total: evalRes.autoTotal,
        status: params.status,
        time_spent_seconds: Math.max(0, params.timeSpentSeconds),
        teacher_feedback: null,
        teacher_item_notes: {},
        submitted_at: params.status === 'submitted' ? nowIso : null,
        reviewed_at: null,
        updated_at: nowIso,
      };

  snap.readingSubmissions = existing
    ? existingList.map((s) => (s.id === existing.id ? saved : s))
    : [saved, ...existingList];

  saveDemoSnapshot(snap);
  return saved;
}

export function demoAddStudentVocabByPin(params: {
  pin: string;
  word: string;
  toeicMeaning: string;
  commonTrapMeaning?: string;
  partOfSpeech?: string;
  exampleSentence?: string;
  sourceLabel?: string;
}): VocabCardRecord {
  const snap = loadDemoSnapshot();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === params.pin.trim().toUpperCase()
  );
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const cleanWord = params.word.trim();
  const existing = snap.vocabCards.find(
    (c) => c.student_id === student.id && c.word.trim().toLowerCase() === cleanWord.toLowerCase()
  );

  if (existing) {
    const updated: VocabCardRecord = {
      ...existing,
      toeic_meaning: params.toeicMeaning.trim(),
      common_trap_meaning: params.commonTrapMeaning?.trim() || existing.common_trap_meaning,
      part_of_speech: params.partOfSpeech?.trim() || existing.part_of_speech,
      example_sentence: params.exampleSentence?.trim() || existing.example_sentence,
      source_label: params.sourceLabel?.trim() || existing.source_label,
    };
    snap.vocabCards = snap.vocabCards.map((c) => (c.id === existing.id ? updated : c));
    saveDemoSnapshot(snap);
    return updated;
  }

  const created: VocabCardRecord = {
    id: makeId('vc'),
    student_id: student.id,
    word: cleanWord,
    part_of_speech: params.partOfSpeech?.trim() || undefined,
    common_trap_meaning: params.commonTrapMeaning?.trim() || '',
    toeic_meaning: params.toeicMeaning.trim(),
    example_sentence: params.exampleSentence?.trim() || '',
    source_label: params.sourceLabel?.trim() || 'Extensive Reading',
    cohort: 'recent',
    next_review_at: getTodayDateString(),
    mastery_level: 0,
    created_at: new Date().toISOString(),
  };
  snap.vocabCards = [created, ...snap.vocabCards];
  saveDemoSnapshot(snap);
  return created;
}

export function demoSeedEllisIslandBook(): ReadingBookRecord {
  const snap = loadDemoSnapshot();
  const existing = (snap.readingBooks ?? []).find(
    (b) => b.title.trim().toLowerCase() === 'ellis island'
  );
  if (existing) return existing;

  const seed = buildEllisIslandSeedBundle();
  snap.readingBooks = [seed.book, ...(snap.readingBooks ?? [])];
  snap.readingSections = [...(snap.readingSections ?? []), ...seed.sections];
  snap.readingActivities = [...(snap.readingActivities ?? []), ...seed.activities];
  saveDemoSnapshot(snap);
  return seed.book;
}

export function demoUpsertReadingBook(
  book: Omit<ReadingBookRecord, 'id' | 'created_at'> & { id?: string }
): ReadingBookRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingBooks ?? [];
  if (book.id) {
    const prev = list.find((b) => b.id === book.id);
    if (prev) {
      const updated: ReadingBookRecord = { ...prev, ...book, id: prev.id };
      snap.readingBooks = list.map((b) => (b.id === prev.id ? updated : b));
      saveDemoSnapshot(snap);
      return updated;
    }
  }
  const created: ReadingBookRecord = {
    id: book.id || makeId('rb'),
    title: book.title.trim(),
    level: book.level ?? null,
    description: book.description ?? null,
    cover_url: book.cover_url ?? null,
    status: book.status,
    show_answers_after_submit: book.show_answers_after_submit ?? true,
    assigned_student_ids: book.assigned_student_ids ?? [],
    created_at: new Date().toISOString(),
  };
  snap.readingBooks = [created, ...list];
  saveDemoSnapshot(snap);
  return created;
}

export function demoDeleteReadingBook(bookId: string): void {
  const snap = loadDemoSnapshot();
  const secIds = new Set(
    (snap.readingSections ?? []).filter((s) => s.book_id === bookId).map((s) => s.id)
  );
  snap.readingBooks = (snap.readingBooks ?? []).filter((b) => b.id !== bookId);
  snap.readingSections = (snap.readingSections ?? []).filter((s) => s.book_id !== bookId);
  snap.readingActivities = (snap.readingActivities ?? []).filter(
    (a) => !secIds.has(a.section_id)
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (sub) => sub.book_id !== bookId
  );
  saveDemoSnapshot(snap);
}

export function demoUpsertReadingSection(
  section: Omit<ReadingSectionRecord, 'id'> & { id?: string }
): ReadingSectionRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingSections ?? [];
  if (section.id) {
    const prev = list.find((s) => s.id === section.id);
    if (prev) {
      const updated: ReadingSectionRecord = { ...prev, ...section, id: prev.id };
      snap.readingSections = list.map((s) => (s.id === prev.id ? updated : s));
      saveDemoSnapshot(snap);
      return updated;
    }
  }
  const created: ReadingSectionRecord = {
    id: section.id || makeId('rs'),
    book_id: section.book_id,
    category: section.category,
    title: section.title.trim(),
    sort_order: section.sort_order,
    is_unlocked: section.is_unlocked,
  };
  snap.readingSections = [...list, created];
  saveDemoSnapshot(snap);
  return created;
}

export function demoDeleteReadingSection(sectionId: string): void {
  const snap = loadDemoSnapshot();
  snap.readingSections = (snap.readingSections ?? []).filter((s) => s.id !== sectionId);
  snap.readingActivities = (snap.readingActivities ?? []).filter(
    (a) => a.section_id !== sectionId
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (sub) => sub.section_id !== sectionId
  );
  saveDemoSnapshot(snap);
}

export function demoUpdateReadingActivityAnswerKey(
  activityId: string,
  answerKey: ReadingAnswerKey
): ReadingActivityRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingActivities ?? [];
  const target = list.find((a) => a.id === activityId);
  if (!target) throw new Error('Không tìm thấy bài tập.');
  const updated: ReadingActivityRecord = { ...target, answer_key: answerKey };
  snap.readingActivities = list.map((a) => (a.id === activityId ? updated : a));

  // Đồng bộ chấm lại tự động các bài nộp hiện có của section này!
  const secActivities = snap.readingActivities.filter(
    (a) => a.section_id === updated.section_id
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).map((sub) => {
    if (sub.section_id !== updated.section_id) return sub;
    const evalRes = evaluateReadingSection(secActivities, sub.answers);
    return {
      ...sub,
      auto_score: evalRes.autoScore,
      auto_total: evalRes.autoTotal,
    };
  });

  saveDemoSnapshot(snap);
  return updated;
}

export function demoReviewReadingSubmission(params: {
  submissionId: string;
  teacherFeedback: string;
  teacherItemNotes: Record<string, string>;
}): ReadingSubmissionRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingSubmissions ?? [];
  const target = list.find((s) => s.id === params.submissionId);
  if (!target) throw new Error('Không tìm thấy bài nộp của học sinh.');
  const nowIso = new Date().toISOString();
  const updated: ReadingSubmissionRecord = {
    ...target,
    status: 'reviewed',
    teacher_feedback: params.teacherFeedback.trim() || null,
    teacher_item_notes: params.teacherItemNotes,
    reviewed_at: nowIso,
    updated_at: nowIso,
  };
  snap.readingSubmissions = list.map((s) => (s.id === params.submissionId ? updated : s));
  saveDemoSnapshot(snap);
  return updated;
}

export function demoResetReadingSubmission(
  studentId: string,
  sectionId: string
): void {
  const snap = loadDemoSnapshot();
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (sub) => !(sub.student_id === studentId && sub.section_id === sectionId)
  );
  saveDemoSnapshot(snap);
}

export type { AssignmentRecord, QuestionRecord };
