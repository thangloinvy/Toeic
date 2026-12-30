import { getTagLabel, isKnownErrorTagId, normalizeLegacyTag } from '../constants/errorTaxonomy';
import type {
  AssignmentRecord,
  ClassMemberRecord,
  ClassRecord,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ErrorStatus,
  ErrorTagId,
  ListeningRedoWithSubmission,
  QuestionRecord,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
  StudentFeedbackNotificationRecord,
  StudentProgressSummary,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  ToeicPart,
  VocabCardRecord,
} from '../types';
import { getErrorMasteryThreshold } from './errorMasteryConfig';
import { isReadingSubmissionCompletedByStudent } from './progressStatusHelpers';

export type DiagnosticReportScope = 'all_pending' | 'unmastered_only' | 'all';

export interface StudentDiagnosticReportOptions {
  /** true = Kèm chi tiết từng câu sai; false = Gộp theo nhóm Kỹ năng/Part */
  includeQuestionDetails?: boolean;
  /** 'all_pending' = Tất cả câu đang tồn đọng (status !== 'mastered'); 'unmastered_only' = Chỉ câu chưa xử lý/tái phát */
  scope?: DiagnosticReportScope;
  /** Nếu GV tick chọn thủ công các câu trong Kho Câu yếu */
  selectedErrorIds?: readonly string[];
  generatedAtIso?: string;
}

export interface StudentDiagnosticContextData {
  allStudents?: readonly StudentRecord[];
  errorBank: readonly ErrorBankRecord[];
  studentTagAttempts?: readonly import('../types').StudentTagAttemptRecord[];
  assignments?: readonly AssignmentRecord[];
  questions?: readonly QuestionRecord[];
  submissions?: readonly SubmissionRecord[];
  submissionAnswers?: readonly SubmissionAnswerRecord[];
  listeningRedos?: readonly ListeningRedoWithSubmission[];
  errorRedos?: readonly ErrorRedoTaskRecord[];
  feedbackNotifications?: readonly StudentFeedbackNotificationRecord[];
  readingBooks?: readonly ReadingBookRecord[];
  readingSections?: readonly ReadingSectionRecord[];
  readingSubmissions?: readonly ReadingSubmissionRecord[];
  vocabCards?: readonly VocabCardRecord[];
  classes?: readonly ClassRecord[];
  classMembers?: readonly ClassMemberRecord[];
  errorBankSummary?: StudentProgressSummary['error_bank_summary'];
}

export interface SkillGroupStatRow {
  skill: 'Listening' | 'Reading';
  wrongQuestionsCount: number;
  totalWrongAttempts: number;
  answeredCount: number | null;
  correctCount: number | null;
  accuracyPct: number | null;
  errorRatePct: number | null;
}

export interface PartTagStatRow {
  part: ToeicPart;
  skill: 'Listening' | 'Reading';
  tagId: ErrorTagId | 'unclassified';
  tagLabel: string;
  wrongQuestionsCount: number;
  totalWrongAttempts: number;
  partAnsweredCount: number | null;
  partCorrectCount: number | null;
  partAccuracyPct: number | null;
  partErrorRatePct: number | null;
}

export interface MechanismFrequencyRow {
  tagId: string;
  tagLabel: string;
  dimension: 'root_cause' | 'distractor_trap' | 'behavior_signal' | 'other';
  questionCount: number;
  totalWrongAttempts: number;
  parts: ToeicPart[];
}

export interface QuestionErrorDetailRow {
  id: string;
  sourceLabel: string;
  part: ToeicPart;
  skill: 'Listening' | 'Reading';
  status: ErrorStatus;
  statusLabel: string;
  wrongCount: number;
  tagLabels: string[];
  selectedOption: string | null;
  correctOption: string;
  questionText: string;
  teacherNote: string | null;
  timeSpentSeconds: number | null;
}

export interface VocabBidirectionalTelemetrySummary {
  trackedCardsCount: number;
  enToViCorrect: number;
  enToViWrong: number;
  enToViTotal: number;
  enToViAccuracyPct: number | null;
  viToEnCorrect: number;
  viToEnWrong: number;
  viToEnTotal: number;
  viToEnAccuracyPct: number | null;
  passiveActiveGapPct: number | null;
  hasActiveRecallLag: boolean;
  laggingActiveRecallWords: Array<{
    cardId: string;
    word: string;
    enToViCorrect: number;
    enToViWrong: number;
    viToEnCorrect: number;
    viToEnWrong: number;
  }>;
}

export interface Layer3MasterySummary {
  totalTracked: number;
  pendingCount: number;
  newCount: number;
  reviewingCount: number;
  resolvedCount: number;
  masteredCount: number;
  relapsedCount: number;
  masteryThreshold: number;
  recurrentCount: number;
  errorRedoSummary: {
    totalTasks: number;
    completedTasks: number;
    reviewedTasks: number;
    totalCorrect: number;
    totalQuestions: number;
  } | null;
  listeningRedoSummary: {
    totalTasks: number;
    submittedTasks: number;
    reviewedTasks: number;
    completedItems: number;
    totalItems: number;
  } | null;
  vocabSrsTelemetry?: VocabBidirectionalTelemetrySummary | null;
}

export interface ScoreTrendPoint {
  submissionId: string;
  submittedAt: string;
  assignmentTitle: string;
  scoreCorrect: number;
  scoreTotal: number;
  accuracyPct: number;
  scaledScore: number | null;
  scoreScaleType: string | null;
  totalSeconds: number | null;
}

export interface Layer4PaceAndTrendSummary {
  totalSubmissions: number;
  avgSecondsPerQuestion: number | null;
  totalSubmittedTimeSeconds: number | null;
  assignedCount: number;
  completedAssignedCount: number;
  completionRatePct: number | null;
  scoreTrend: ScoreTrendPoint[];
}

export interface FeedbackReceiptStatItem {
  id: string;
  moduleType: string;
  title: string;
  sentAt: string;
  statusLabel: 'chưa xem' | 'đã xem' | 'đã xác nhận';
  seenAt: string | null;
  acknowledgedAt: string | null;
  studentReaction: string | null;
  studentFollowupNote: string | null;
}

export interface ReadingBookStatItem {
  bookId: string;
  bookTitle: string;
  completedSectionsCount: number;
  totalSectionsCount: number;
  sections: Array<{
    sectionId: string;
    sectionTitle: string;
    status: string;
    submittedAt: string | null;
    reviewedAt: string | null;
    scoreLabel: string | null;
  }>;
}

export interface Layer5ReceiptsAndReadingSummary {
  feedbackReceipts: {
    totalSent: number;
    unseenCount: number;
    seenOnlyCount: number;
    acknowledgedCount: number;
    hasQuestionCount: number;
    items: FeedbackReceiptStatItem[];
  } | null;
  extensiveReading: {
    books: ReadingBookStatItem[];
  } | null;
}

export interface FiveLayerDiagnosticPayload {
  meta: {
    studentId: string;
    studentName: string;
    classNames: string[];
    scope: DiagnosticReportScope;
    includeQuestionDetails: boolean;
    generatedAtIso: string;
    filteredErrorCount: number;
  };
  layer1Distribution: {
    bySkill: SkillGroupStatRow[];
    byPartAndTag: PartTagStatRow[];
  };
  layer2Mechanisms: {
    frequencies: MechanismFrequencyRow[];
    questionDetails: QuestionErrorDetailRow[];
  };
  layer3MasteryAndRecurrence: Layer3MasterySummary;
  layer4PaceAndTrend: Layer4PaceAndTrendSummary;
  layer5ReceiptsAndReading: Layer5ReceiptsAndReadingSummary;
}

export interface BuiltStudentDiagnosticReport {
  reportPayload: FiveLayerDiagnosticPayload;
  formattedText: string;
  conciseSummaryForReceipt: string;
  rowsForExport: Array<Record<string, string | number>>;
}

const COACHING_HEADING_OR_SENTENCE_REGEX =
  /^\s*(?:[-*•#>]+\s*)?(?:\*\*)?\s*(?:khuyến nghị|đề xuất|nên tập trung|cách khắc phục|mẹo làm bài|mẹo ghi nhớ|mẹo tránh bẫy|lộ trình gợi ý|gợi ý ôn tập|gợi ý bài tập|gợi ý luyện tập|lời khuyên|hướng dẫn tự ôn)\b.*$/i;

const COACHING_INLINE_PHRASES: RegExp[] = [
  /\b(?:khuyến nghị|đề xuất|nên tập trung|cách khắc phục|mẹo làm bài|mẹo ghi nhớ|mẹo tránh bẫy|lộ trình gợi ý|gợi ý ôn tập|gợi ý bài tập|lời khuyên)\s*[:：\-]?\s*/gi,
  /\b(?:em nên|bạn nên|học sinh nên|hãy cố gắng|cần cố gắng|cố lên nhé|rất tốt|tuyệt vời|đáng khen)\b[!,.\s]*/gi,
];

/**
 * Chốt chặn đầu ra báo cáo: loại bỏ toàn bộ dòng hoặc cụm từ mang tính khuyên nhủ sư phạm,
 * mẹo làm bài, gợi ý bài tập hoặc đánh giá cảm tính tự thêm thắt.
 */
export function stripUnrequestedCoachingText(text: string): string {
  if (!text) return '';
  const cleanedLines: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    if (COACHING_HEADING_OR_SENTENCE_REGEX.test(rawLine)) {
      continue;
    }
    let line = rawLine;
    for (const pat of COACHING_INLINE_PHRASES) {
      line = line.replace(pat, '');
    }
    line = line.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').trimEnd();
    cleanedLines.push(line);
  }
  return cleanedLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function getStatusLabelVi(status: ErrorStatus): string {
  switch (status) {
    case 'new':
      return 'Mới sai';
    case 'reviewing':
      return 'Đang ôn tập';
    case 'resolved':
      return 'Đã xử lý câu cũ (Resolved)';
    case 'mastered':
      return 'Đã làm chủ (Mastered)';
    case 'relapsed':
      return 'Tái phát (Relapsed)';
  }
}

function getSkillForPart(part: number): 'Listening' | 'Reading' {
  return part <= 4 ? 'Listening' : 'Reading';
}

function formatDateTimeVi(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  try {
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function normalizeTagIdsForError(eb: ErrorBankRecord): ErrorTagId[] {
  const out: ErrorTagId[] = [];
  if (eb.primary_tag) {
    const p = normalizeLegacyTag(eb.primary_tag, eb.part);
    if (isKnownErrorTagId(p) && !out.includes(p)) out.push(p);
  }
  for (const raw of eb.error_tags ?? []) {
    const norm = normalizeLegacyTag(raw, eb.part);
    if (isKnownErrorTagId(norm) && !out.includes(norm)) out.push(norm);
  }
  return out;
}

function resolveQuestionTextClean(eb: ErrorBankRecord, linkedQ?: QuestionRecord): string {
  const qText = (linkedQ?.question_text || eb.question_text || '').trim();
  const safeQ = qText
    .replace(/\[(?:mẹo|gợi ý|khuyến nghị|đề xuất)[^\]]*\]/gi, '')
    .trim();
  return stripUnrequestedCoachingText(safeQ);
}

/**
 * Tổng hợp telemetry ôn tập từ vựng SRS theo 2 chiều:
 * - en_to_vi: Nhận diện thụ động (Anh -> Việt)
 * - vi_to_en: Truy xuất chủ động (Việt -> Anh)
 */
export function computeBidirectionalVocabTelemetry(
  cards: readonly VocabCardRecord[]
): VocabBidirectionalTelemetrySummary | null {
  const approved = cards.filter((c) => (c.status ?? 'approved') === 'approved');
  if (approved.length === 0) return null;

  let enToViCorrect = 0;
  let enToViWrong = 0;
  let viToEnCorrect = 0;
  let viToEnWrong = 0;
  const laggingCandidates: Array<{
    cardId: string;
    word: string;
    enToViCorrect: number;
    enToViWrong: number;
    viToEnCorrect: number;
    viToEnWrong: number;
    severity: number;
  }> = [];

  for (const c of approved) {
    const eCor = Math.max(0, Number(c.en_to_vi_correct ?? 0) || 0);
    const eWrg = Math.max(0, Number(c.en_to_vi_wrong ?? 0) || 0);
    const vCor = Math.max(0, Number(c.vi_to_en_correct ?? 0) || 0);
    const vWrg = Math.max(0, Number(c.vi_to_en_wrong ?? 0) || 0);

    enToViCorrect += eCor;
    enToViWrong += eWrg;
    viToEnCorrect += vCor;
    viToEnWrong += vWrg;

    if (vWrg > 0 && (vWrg > vCor || (eCor >= 1 && vCor === 0))) {
      laggingCandidates.push({
        cardId: c.id,
        word: c.word,
        enToViCorrect: eCor,
        enToViWrong: eWrg,
        viToEnCorrect: vCor,
        viToEnWrong: vWrg,
        severity: vWrg * 2 + eCor - vCor,
      });
    }
  }

  const enToViTotal = enToViCorrect + enToViWrong;
  const viToEnTotal = viToEnCorrect + viToEnWrong;
  if (enToViTotal === 0 && viToEnTotal === 0) {
    return null;
  }

  const enToViAccuracyPct =
    enToViTotal > 0 ? round1((enToViCorrect / enToViTotal) * 100) : null;
  const viToEnAccuracyPct =
    viToEnTotal > 0 ? round1((viToEnCorrect / viToEnTotal) * 100) : null;
  const passiveActiveGapPct =
    enToViAccuracyPct !== null && viToEnAccuracyPct !== null
      ? round1(enToViAccuracyPct - viToEnAccuracyPct)
      : null;

  const hasActiveRecallLag =
    passiveActiveGapPct !== null && passiveActiveGapPct >= 15 && viToEnTotal >= 2;

  laggingCandidates.sort((a, b) => b.severity - a.severity);

  return {
    trackedCardsCount: approved.length,
    enToViCorrect,
    enToViWrong,
    enToViTotal,
    enToViAccuracyPct,
    viToEnCorrect,
    viToEnWrong,
    viToEnTotal,
    viToEnAccuracyPct,
    passiveActiveGapPct,
    hasActiveRecallLag,
    laggingActiveRecallWords: laggingCandidates.slice(0, 5).map(({ severity: _s, ...rest }) => rest),
  };
}

/**
 * Tổng hợp dữ liệu thuần túy đúng 5 lớp chẩn đoán cho 1 học sinh cụ thể.
 * Cô lập tuyệt đối theo `student.id`; bỏ qua mọi chỉ số không có dữ liệu thực;
 * tuyệt đối không thêm thắt lời khuyên, mẹo hay gợi ý.
 */
export function buildStudentFiveLayerDiagnosticReport(
  student: StudentRecord,
  contextData: StudentDiagnosticContextData,
  options?: StudentDiagnosticReportOptions
): BuiltStudentDiagnosticReport {
  const includeQuestionDetails = options?.includeQuestionDetails ?? true;
  const scope: DiagnosticReportScope = options?.scope ?? 'all_pending';
  const generatedAtIso = options?.generatedAtIso ?? new Date().toISOString();
  const selectedIdSet =
    options?.selectedErrorIds && options.selectedErrorIds.length > 0
      ? new Set(options.selectedErrorIds)
      : null;

  // --------------------------------------------------------------------------
  // 0. Cô lập dữ liệu chặt chẽ theo đúng student.id (loại bỏ mọi HS khác & demo lạ)
  // --------------------------------------------------------------------------
  const validNonTargetDemoIds = new Set(
    (contextData.allStudents ?? [])
      .filter((s) => s.id !== student.id)
      .map((s) => s.id)
  );
  const belongsToStudent = (stuId?: string | null): boolean =>
    Boolean(stuId) && stuId === student.id && !validNonTargetDemoIds.has(stuId!);

  const assignments = contextData.assignments ?? [];
  const questions = contextData.questions ?? [];
  const assignById = new Map(assignments.map((a) => [a.id, a]));
  const questionById = new Map(questions.map((q) => [q.id, q]));

  const studentClassIds = new Set(
    (contextData.classMembers ?? [])
      .filter((m) => belongsToStudent(m.student_id))
      .map((m) => m.class_id)
  );
  const classNames = (contextData.classes ?? [])
    .filter((c) => studentClassIds.has(c.id))
    .map((c) => c.name);

  const allStudentErrors = (contextData.errorBank ?? []).filter((e) =>
    belongsToStudent(e.student_id)
  );

  const scopedErrors = allStudentErrors.filter((e) => {
    if (selectedIdSet && !selectedIdSet.has(e.id)) return false;
    if (scope === 'unmastered_only') {
      return e.status === 'new' || e.status === 'reviewing' || e.status === 'relapsed';
    }
    if (scope === 'all_pending') {
      return e.status !== 'mastered';
    }
    return true;
  });

  const studentSubmissions = (contextData.submissions ?? [])
    .filter((s) => belongsToStudent(s.student_id))
    .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at)); // cũ -> mới nhất
  const studentSubmissionIdSet = new Set(studentSubmissions.map((s) => s.id));
  const studentAnswers = (contextData.submissionAnswers ?? []).filter((sa) =>
    studentSubmissionIdSet.has(sa.submission_id)
  );

  // --------------------------------------------------------------------------
  // LỚP 1: Phân bố lỗi theo Kỹ năng & Part / Dạng bài
  // --------------------------------------------------------------------------
  const skillAccMap = new Map<
    'Listening' | 'Reading',
    { answered: number; correct: number }
  >();
  const partAccMap = new Map<ToeicPart, { answered: number; correct: number }>();

  for (const sa of studentAnswers) {
    const q = questionById.get(sa.question_id);
    if (!q) continue;
    const skill = q.skill_section === 'listening' ? 'Listening' : q.skill_section === 'reading' ? 'Reading' : getSkillForPart(q.part);
    const sCur = skillAccMap.get(skill) ?? { answered: 0, correct: 0 };
    sCur.answered += 1;
    if (sa.is_correct) sCur.correct += 1;
    skillAccMap.set(skill, sCur);

    const pCur = partAccMap.get(q.part) ?? { answered: 0, correct: 0 };
    pCur.answered += 1;
    if (sa.is_correct) pCur.correct += 1;
    partAccMap.set(q.part, pCur);
  }

  const skillErrorAgg = new Map<
    'Listening' | 'Reading',
    { wrongQuestionsCount: number; totalWrongAttempts: number }
  >();
  const partTagErrorAgg = new Map<
    string,
    {
      part: ToeicPart;
      skill: 'Listening' | 'Reading';
      tagId: ErrorTagId | 'unclassified';
      wrongQuestionsCount: number;
      totalWrongAttempts: number;
    }
  >();

  for (const eb of scopedErrors) {
    const linkedQ = eb.question_id ? questionById.get(eb.question_id) : undefined;
    const part = (linkedQ?.part ?? eb.part) as ToeicPart;
    const skill =
      linkedQ?.skill_section === 'listening'
        ? 'Listening'
        : linkedQ?.skill_section === 'reading'
          ? 'Reading'
          : getSkillForPart(part);
    const attempts = Math.max(1, eb.wrong_count ?? 1);

    const sk = skillErrorAgg.get(skill) ?? { wrongQuestionsCount: 0, totalWrongAttempts: 0 };
    sk.wrongQuestionsCount += 1;
    sk.totalWrongAttempts += attempts;
    skillErrorAgg.set(skill, sk);

    const tags = normalizeTagIdsForError(eb);
    const primary: ErrorTagId | 'unclassified' = tags[0] ?? 'unclassified';
    const ptKey = `${part}::${primary}`;
    const pt = partTagErrorAgg.get(ptKey) ?? {
      part,
      skill,
      tagId: primary,
      wrongQuestionsCount: 0,
      totalWrongAttempts: 0,
    };
    pt.wrongQuestionsCount += 1;
    pt.totalWrongAttempts += attempts;
    partTagErrorAgg.set(ptKey, pt);
  }

  const bySkill: SkillGroupStatRow[] = (['Listening', 'Reading'] as const)
    .filter((skill) => skillErrorAgg.has(skill) || skillAccMap.has(skill))
    .map((skill) => {
      const err = skillErrorAgg.get(skill) ?? { wrongQuestionsCount: 0, totalWrongAttempts: 0 };
      const acc = skillAccMap.get(skill);
      const answeredCount = acc && acc.answered > 0 ? acc.answered : null;
      const correctCount = acc && acc.answered > 0 ? acc.correct : null;
      const accuracyPct =
        answeredCount !== null && correctCount !== null
          ? round1((correctCount / answeredCount) * 100)
          : null;
      const errorRatePct = accuracyPct !== null ? round1(100 - accuracyPct) : null;
      return {
        skill,
        wrongQuestionsCount: err.wrongQuestionsCount,
        totalWrongAttempts: err.totalWrongAttempts,
        answeredCount,
        correctCount,
        accuracyPct,
        errorRatePct,
      };
    });

  const byPartAndTag: PartTagStatRow[] = Array.from(partTagErrorAgg.values())
    .map((row) => {
      const pAcc = partAccMap.get(row.part);
      const partAnsweredCount = pAcc && pAcc.answered > 0 ? pAcc.answered : null;
      const partCorrectCount = pAcc && pAcc.answered > 0 ? pAcc.correct : null;
      const partAccuracyPct =
        partAnsweredCount !== null && partCorrectCount !== null
          ? round1((partCorrectCount / partAnsweredCount) * 100)
          : null;
      const partErrorRatePct = partAccuracyPct !== null ? round1(100 - partAccuracyPct) : null;
      return {
        part: row.part,
        skill: row.skill,
        tagId: row.tagId,
        tagLabel:
          row.tagId === 'unclassified'
            ? 'Chưa phân loại'
            : stripUnrequestedCoachingText(getTagLabel(row.tagId)),
        wrongQuestionsCount: row.wrongQuestionsCount,
        totalWrongAttempts: row.totalWrongAttempts,
        partAnsweredCount,
        partCorrectCount,
        partAccuracyPct,
        partErrorRatePct,
      };
    })
    .sort((a, b) => a.part - b.part || b.wrongQuestionsCount - a.wrongQuestionsCount);

  // --------------------------------------------------------------------------
  // LỚP 2: Cơ chế lỗi & Bẫy sai + Chi tiết câu lỗi
  // --------------------------------------------------------------------------
  const mechAgg = new Map<
    string,
    {
      tagId: string;
      questionIds: Set<string>;
      totalWrongAttempts: number;
      parts: Set<ToeicPart>;
    }
  >();

  for (const eb of scopedErrors) {
    const tags = normalizeTagIdsForError(eb);
    const trapTypes = new Set<string>(tags);
    if (eb.diagnostic_evidence?.double_trap_label_vi) {
      trapTypes.add(stripUnrequestedCoachingText(eb.diagnostic_evidence.double_trap_label_vi));
    }
    if (trapTypes.size === 0) trapTypes.add('unclassified');

    const attempts = Math.max(1, eb.wrong_count ?? 1);
    for (const t of trapTypes) {
      const cur = mechAgg.get(t) ?? {
        tagId: t,
        questionIds: new Set<string>(),
        totalWrongAttempts: 0,
        parts: new Set<ToeicPart>(),
      };
      if (!cur.questionIds.has(eb.id)) {
        cur.questionIds.add(eb.id);
        cur.totalWrongAttempts += attempts;
      }
      cur.parts.add(eb.part);
      mechAgg.set(t, cur);
    }
  }

  const frequencies: MechanismFrequencyRow[] = Array.from(mechAgg.values())
    .map((m) => {
      const known = isKnownErrorTagId(m.tagId);
      const rawLbl =
        m.tagId === 'unclassified'
          ? 'Chưa gắn nhãn cơ chế'
          : known
            ? getTagLabel(m.tagId as ErrorTagId)
            : m.tagId;
      return {
        tagId: m.tagId,
        tagLabel: stripUnrequestedCoachingText(rawLbl),
        dimension: 'other' as const,
        questionCount: m.questionIds.size,
        totalWrongAttempts: m.totalWrongAttempts,
        parts: Array.from(m.parts).sort((a, b) => a - b),
      };
    })
    .sort((a, b) => b.questionCount - a.questionCount || b.totalWrongAttempts - a.totalWrongAttempts);

  const questionDetails: QuestionErrorDetailRow[] = includeQuestionDetails
    ? scopedErrors
        .toSorted((a, b) => a.part - b.part || (b.wrong_count ?? 1) - (a.wrong_count ?? 1))
        .map((eb) => {
          const linkedQ = eb.question_id ? questionById.get(eb.question_id) : undefined;
          const part = (linkedQ?.part ?? eb.part) as ToeicPart;
          const tags = normalizeTagIdsForError(eb).map((t) =>
            stripUnrequestedCoachingText(getTagLabel(t))
          );
          const sel = (eb.last_selected_option ?? eb.selected_option ?? '').trim() || null;
          const cor = (linkedQ?.correct_option ?? eb.correct_option ?? '').trim();
          const sec =
            typeof eb.last_time_spent_seconds === 'number' && eb.last_time_spent_seconds > 0
              ? eb.last_time_spent_seconds
              : null;
          const cleanNote = (eb.teacher_note ?? '').trim();
          return {
            id: eb.id,
            sourceLabel: eb.source_label || linkedQ?.source_label || 'Câu hỏi',
            part,
            skill: getSkillForPart(part),
            status: eb.status,
            statusLabel: getStatusLabelVi(eb.status),
            wrongCount: Math.max(1, eb.wrong_count ?? 1),
            tagLabels: tags.length > 0 ? tags : ['Chưa phân loại'],
            selectedOption: sel,
            correctOption: cor,
            questionText: resolveQuestionTextClean(eb, linkedQ),
            teacherNote: cleanNote ? stripUnrequestedCoachingText(cleanNote) : null,
            timeSpentSeconds: sec,
          };
        })
    : [];

  // --------------------------------------------------------------------------
  // LỚP 3: Trạng thái xử lý & Độ bền khắc phục (Mastery, Recurrence & Redo)
  // --------------------------------------------------------------------------
  const pendingCount = allStudentErrors.filter((e) => e.status !== 'mastered').length;
  const newCount = allStudentErrors.filter((e) => e.status === 'new').length;
  const reviewingCount = allStudentErrors.filter((e) => e.status === 'reviewing').length;
  const resolvedCount = allStudentErrors.filter((e) => e.status === 'resolved').length;
  const masteredCount = allStudentErrors.filter((e) => e.status === 'mastered').length;
  const relapsedCount = allStudentErrors.filter((e) => e.status === 'relapsed').length;
  const recurrentCount = allStudentErrors.filter(
    (e) =>
      e.status === 'relapsed' ||
      (e.wrong_count ?? 1) > 1 ||
      (e.review_pass_count ?? 0) > 0 && e.consecutive_correct_count === 0
  ).length;
  const masteryThreshold =
    allStudentErrors.find((e) => typeof e.mastery_threshold === 'number')?.mastery_threshold ??
    getErrorMasteryThreshold();

  const stuErrorRedos = (contextData.errorRedos ?? []).filter((r) =>
    belongsToStudent(r.student_id)
  );
  const errorRedoSummary =
    stuErrorRedos.length > 0
      ? {
          totalTasks: stuErrorRedos.length,
          completedTasks: stuErrorRedos.filter((r) => r.workflow_status === 'completed').length,
          reviewedTasks: stuErrorRedos.filter((r) => Boolean(r.teacher_reviewed_at)).length,
          totalCorrect: stuErrorRedos.reduce((s, r) => s + (r.score_correct ?? 0), 0),
          totalQuestions: stuErrorRedos.reduce((s, r) => s + (r.score_total ?? 0), 0),
        }
      : null;

  const stuListeningRedos = (contextData.listeningRedos ?? []).filter((lr) =>
    belongsToStudent(lr.task?.student_id)
  );
  const listeningRedoSummary =
    stuListeningRedos.length > 0
      ? {
          totalTasks: stuListeningRedos.length,
          submittedTasks: stuListeningRedos.filter(
            (lr) => lr.task.workflow_status === 'completed' || Boolean(lr.submission?.submitted_at)
          ).length,
          reviewedTasks: stuListeningRedos.filter((lr) =>
            Boolean(lr.submission?.teacher_reviewed_at)
          ).length,
          completedItems: stuListeningRedos.reduce(
            (s, lr) => s + (lr.submission?.completed_count ?? 0),
            0
          ),
          totalItems: stuListeningRedos.reduce(
            (s, lr) => s + (lr.submission?.total_count ?? lr.task.items?.length ?? 0),
            0
          ),
        }
      : null;

  const stuVocabCards = (contextData.vocabCards ?? []).filter((c) =>
    belongsToStudent(c.student_id)
  );
  const vocabSrsTelemetry = computeBidirectionalVocabTelemetry(stuVocabCards);

  // --------------------------------------------------------------------------
  // LỚP 4: Nhịp độ, Tỷ lệ hoàn thành & Chuỗi điểm số (Cũ -> Mới)
  // --------------------------------------------------------------------------
  const timedAnswers = studentAnswers.filter(
    (sa) => typeof sa.time_spent_seconds === 'number' && sa.time_spent_seconds > 0
  );
  const subsWithTime = studentSubmissions.filter(
    (s) => typeof s.total_seconds === 'number' && s.total_seconds > 0
  );
  const totalSubmittedTimeSeconds =
    subsWithTime.length > 0
      ? subsWithTime.reduce((sum, s) => sum + Math.max(0, s.total_seconds), 0)
      : null;

  let avgSecondsPerQuestion: number | null = null;
  if (timedAnswers.length > 0) {
    const sumSec = timedAnswers.reduce((s, a) => s + a.time_spent_seconds, 0);
    avgSecondsPerQuestion = round1(sumSec / timedAnswers.length);
  } else if (subsWithTime.length > 0) {
    const totalQ = subsWithTime.reduce((s, sub) => s + Math.max(0, sub.score_total), 0);
    if (totalQ > 0 && totalSubmittedTimeSeconds !== null) {
      avgSecondsPerQuestion = round1(totalSubmittedTimeSeconds / totalQ);
    }
  }

  const assignedToStudent = assignments.filter((a) => {
    if ((a.status ?? 'published') !== 'published') return false;
    const direct = a.student_id === student.id;
    const inList = (a.assigned_student_ids ?? []).includes(student.id);
    const inClass = (a.target_class_ids ?? []).some((cid) => studentClassIds.has(cid));
    const openAll =
      !a.student_id &&
      (a.assigned_student_ids ?? []).length === 0 &&
      (a.target_class_ids ?? []).length === 0;
    return direct || inList || inClass || openAll;
  });
  const submittedAssignIds = new Set(studentSubmissions.map((s) => s.assignment_id));
  const assignedCount = assignedToStudent.length;
  const completedAssignedCount = assignedToStudent.filter((a) =>
    submittedAssignIds.has(a.id)
  ).length;
  const completionRatePct =
    assignedCount > 0 ? round1((completedAssignedCount / assignedCount) * 100) : null;

  const scoreTrend: ScoreTrendPoint[] = studentSubmissions.map((sub) => {
    const asg = assignById.get(sub.assignment_id);
    const pct =
      sub.score_total > 0 ? round1((sub.score_correct / sub.score_total) * 100) : 0;
    return {
      submissionId: sub.id,
      submittedAt: sub.submitted_at,
      assignmentTitle: asg?.title ?? 'Bài tập',
      scoreCorrect: sub.score_correct,
      scoreTotal: sub.score_total,
      accuracyPct: pct,
      scaledScore:
        sub.scaled_score !== null && sub.scaled_score !== undefined
          ? Number(sub.scaled_score)
          : null,
      scoreScaleType: sub.score_scale_type ?? null,
      totalSeconds:
        typeof sub.total_seconds === 'number' && sub.total_seconds > 0
          ? sub.total_seconds
          : null,
    };
  });

  // --------------------------------------------------------------------------
  // LỚP 5: Tiếp nhận phản hồi & Đọc mở rộng
  // --------------------------------------------------------------------------
  const stuReceipts = (contextData.feedbackNotifications ?? [])
    .filter((n) => belongsToStudent(n.student_id))
    .sort((a, b) => a.sent_at.localeCompare(b.sent_at));

  const feedbackReceipts =
    stuReceipts.length > 0
      ? {
          totalSent: stuReceipts.length,
          unseenCount: stuReceipts.filter((n) => !n.seen_at && !n.acknowledged_at).length,
          seenOnlyCount: stuReceipts.filter((n) => Boolean(n.seen_at) && !n.acknowledged_at).length,
          acknowledgedCount: stuReceipts.filter((n) => Boolean(n.acknowledged_at)).length,
          hasQuestionCount: stuReceipts.filter((n) => n.student_reaction === 'has_question').length,
          items: stuReceipts.map<FeedbackReceiptStatItem>((n) => ({
            id: n.id,
            moduleType: n.module_type,
            title: stripUnrequestedCoachingText(n.title),
            sentAt: n.sent_at,
            statusLabel: n.acknowledged_at
              ? 'đã xác nhận'
              : n.seen_at
                ? 'đã xem'
                : 'chưa xem',
            seenAt: n.seen_at ?? null,
            acknowledgedAt: n.acknowledged_at ?? null,
            studentReaction: n.student_reaction ?? null,
            studentFollowupNote: n.student_followup_note
              ? stripUnrequestedCoachingText(n.student_followup_note)
              : null,
          })),
        }
      : null;

  const publishedBooks = (contextData.readingBooks ?? []).filter((b) => {
    if (b.status !== 'published') return false;
    const assignedIds = b.assigned_student_ids ?? [];
    return assignedIds.length === 0 || assignedIds.includes(student.id);
  });
  const allReadingSections = contextData.readingSections ?? [];
  const stuReadingSubs = (contextData.readingSubmissions ?? []).filter((rs) =>
    belongsToStudent(rs.student_id)
  );
  const readingSubBySection = new Map<string, ReadingSubmissionRecord>();
  for (const rs of stuReadingSubs) {
    readingSubBySection.set(rs.section_id, rs);
  }

  const extensiveReadingBooks: ReadingBookStatItem[] = publishedBooks
    .map((book) => {
      const secs = allReadingSections
        .filter((sec) => sec.book_id === book.id)
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
      if (secs.length === 0) return null;
      const completedSectionsCount = secs.filter((sec) => {
        const sub = readingSubBySection.get(sec.id);
        return isReadingSubmissionCompletedByStudent(sub);
      }).length;
      return {
        bookId: book.id,
        bookTitle: book.title,
        completedSectionsCount,
        totalSectionsCount: secs.length,
        sections: secs.map((sec) => {
          const sub = readingSubBySection.get(sec.id);
          const status = sub ? sub.status : 'chưa làm';
          const scoreLabel =
            sub && typeof sub.auto_score === 'number' && typeof sub.auto_total === 'number' && sub.auto_total > 0
              ? `${sub.auto_score}/${sub.auto_total}`
              : null;
          return {
            sectionId: sec.id,
            sectionTitle: sec.title,
            status,
            submittedAt: sub?.submitted_at ?? null,
            reviewedAt: sub?.reviewed_at ?? null,
            scoreLabel,
          };
        }),
      };
    })
    .filter((b): b is ReadingBookStatItem => Boolean(b));

  const reportPayload: FiveLayerDiagnosticPayload = {
    meta: {
      studentId: student.id,
      studentName: student.name,
      classNames,
      scope,
      includeQuestionDetails,
      generatedAtIso,
      filteredErrorCount: scopedErrors.length,
    },
    layer1Distribution: {
      bySkill,
      byPartAndTag,
    },
    layer2Mechanisms: {
      frequencies,
      questionDetails,
    },
    layer3MasteryAndRecurrence: {
      totalTracked: allStudentErrors.length,
      pendingCount,
      newCount,
      reviewingCount,
      resolvedCount,
      masteredCount,
      relapsedCount,
      masteryThreshold,
      recurrentCount,
      errorRedoSummary,
      listeningRedoSummary,
      vocabSrsTelemetry,
    },
    layer4PaceAndTrend: {
      totalSubmissions: studentSubmissions.length,
      avgSecondsPerQuestion,
      totalSubmittedTimeSeconds,
      assignedCount,
      completedAssignedCount,
      completionRatePct,
      scoreTrend,
    },
    layer5ReceiptsAndReading: {
      feedbackReceipts,
      extensiveReading:
        extensiveReadingBooks.length > 0 ? { books: extensiveReadingBooks } : null,
    },
  };

  // --------------------------------------------------------------------------
  // Trình bày văn bản thuần túy 5 lớp (KHÔNG lời khuyên / gợi ý)
  // --------------------------------------------------------------------------
  const lines: string[] = [
    `# BÁO CÁO DỮ LIỆU CHẨN ĐOÁN 5 LỚP — ${student.name}`,
    `- Thời điểm xuất: ${formatDateTimeVi(generatedAtIso)}`,
    ...(classNames.length > 0 ? [`- Lớp: ${classNames.join(', ')}`] : []),
    `- Phạm vi câu lỗi lọc: ${
      scope === 'unmastered_only'
        ? 'Chỉ câu chưa làm chủ (mới sai / đang ôn / tái phát)'
        : scope === 'all_pending'
          ? 'Tất cả câu đang tồn đọng'
          : 'Toàn bộ dữ liệu câu lỗi'
    } (${scopedErrors.length} câu)`,
    '',
    '## LỚP 1 — PHÂN BỐ LỖI THEO KỸ NĂNG & PART / DẠNG BÀI',
  ];

  if (bySkill.length === 0 && byPartAndTag.length === 0) {
    lines.push('- Không có dữ liệu phân bố lỗi trong phạm vi lọc.');
  } else {
    for (const sk of bySkill) {
      const ratePart =
        sk.answeredCount !== null && sk.accuracyPct !== null && sk.errorRatePct !== null
          ? ` | Đã làm: ${sk.correctCount}/${sk.answeredCount} (Chính xác: ${sk.accuracyPct}% · Sai: ${sk.errorRatePct}%)`
          : '';
      lines.push(
        `- Kỹ năng ${sk.skill}: ${sk.wrongQuestionsCount} câu sai | ${sk.totalWrongAttempts} lượt sai tích lũy${ratePart}`
      );
    }
    for (const row of byPartAndTag) {
      const ratePart =
        row.partAnsweredCount !== null && row.partAccuracyPct !== null
          ? ` | Tỷ lệ đúng Part ${row.part}: ${row.partAccuracyPct}% (Sai ${row.partErrorRatePct}%)`
          : '';
      lines.push(
        `  - ${row.skill} · Part ${row.part} · ${row.tagLabel}: ${row.wrongQuestionsCount} câu (${row.totalWrongAttempts} lượt sai)${ratePart}`
      );
    }
  }

  lines.push('');
  lines.push('## LỚP 2 — CƠ CHẾ LỖI & BẪY SAI');
  if (frequencies.length === 0) {
    lines.push('- Không có bản ghi lỗi trong phạm vi lọc.');
  } else {
    lines.push('### Thống kê tần suất nhãn lỗi / bẫy');
    for (const f of frequencies) {
      lines.push(
        `- ${f.tagLabel}: ${f.questionCount} câu | ${f.totalWrongAttempts} lượt sai tích lũy (Part ${f.parts.join(', ')})`
      );
    }
  }

  if (includeQuestionDetails && questionDetails.length > 0) {
    lines.push('');
    lines.push('### Danh sách chi tiết câu lỗi');
    questionDetails.forEach((q, idx) => {
      const metaBits = [
        `${q.skill} · Part ${q.part}`,
        `Nhãn: ${q.tagLabels.join(', ')}`,
        `Sai ${q.wrongCount} lần`,
        `HS chọn: ${q.selectedOption ?? 'bỏ trống'}`,
        `Đáp án: ${q.correctOption}`,
        `Trạng thái: ${q.statusLabel}`,
      ];
      if (q.timeSpentSeconds !== null) {
        metaBits.push(`${q.timeSpentSeconds}s`);
      }
      lines.push(`${idx + 1}. [${q.sourceLabel}] ${metaBits.join(' | ')}`);
      if (q.questionText) {
        lines.push(`   - Nội dung gốc: ${q.questionText}`);
      }
      if (q.teacherNote) {
        lines.push(`   - Ghi chú gốc: ${q.teacherNote}`);
      }
    });
  }

  lines.push('');
  lines.push('## LỚP 3 — TRẠNG THÁI XỬ LÝ & ĐỘ BỀN KHẮC PHỤC');
  lines.push(
    `- Tổng câu theo dõi: ${allStudentErrors.length} | Đang tồn đọng: ${pendingCount} | Đạt làm chủ (mastered): ${masteredCount} | Ngưỡng đúng liên tiếp: ${masteryThreshold}`
  );
  lines.push(
    `- Chi tiết trạng thái: Mới sai ${newCount} | Đang ôn ${reviewingCount} | Đã xử lý câu cũ (resolved) ${resolvedCount} | Tái phát (relapsed) ${relapsedCount}`
  );
  lines.push(`- Số câu có tái phạm / sai lặp lại: ${recurrentCount}`);
  if (errorRedoSummary) {
    lines.push(
      `- Giao làm lại câu yếu (Targeted Redo): ${errorRedoSummary.completedTasks}/${errorRedoSummary.totalTasks} gói hoàn thành (${errorRedoSummary.reviewedTasks} đã duyệt) | Điểm: ${errorRedoSummary.totalCorrect}/${errorRedoSummary.totalQuestions}`
    );
  }
  if (listeningRedoSummary) {
    lines.push(
      `- Giao làm lại Nghe (Listening Redo): ${listeningRedoSummary.submittedTasks}/${listeningRedoSummary.totalTasks} gói đã nộp (${listeningRedoSummary.reviewedTasks} đã duyệt) | Số câu xong: ${listeningRedoSummary.completedItems}/${listeningRedoSummary.totalItems}`
    );
  }
  if (vocabSrsTelemetry) {
    const enLabel =
      vocabSrsTelemetry.enToViTotal > 0
        ? `EN → VI (Nhận diện thụ động): ${vocabSrsTelemetry.enToViCorrect}/${vocabSrsTelemetry.enToViTotal} (${vocabSrsTelemetry.enToViAccuracyPct}%)`
        : 'EN → VI (Nhận diện thụ động): chưa có lượt ôn';
    const viLabel =
      vocabSrsTelemetry.viToEnTotal > 0
        ? `VI → EN (Truy xuất chủ động): ${vocabSrsTelemetry.viToEnCorrect}/${vocabSrsTelemetry.viToEnTotal} (${vocabSrsTelemetry.viToEnAccuracyPct}%)`
        : 'VI → EN (Truy xuất chủ động): chưa có lượt ôn';
    const gapLabel =
      vocabSrsTelemetry.passiveActiveGapPct !== null
        ? ` | Chênh lệch 2 chiều: ${vocabSrsTelemetry.passiveActiveGapPct >= 0 ? '+' : ''}${vocabSrsTelemetry.passiveActiveGapPct} điểm %`
        : '';
    lines.push(`- Ôn từ vựng SRS 2 chiều: ${enLabel} | ${viLabel}${gapLabel}`);
    if (vocabSrsTelemetry.laggingActiveRecallWords.length > 0) {
      const wordsStr = vocabSrsTelemetry.laggingActiveRecallWords
        .map(
          (w) =>
            `${w.word} (VI→EN ${w.viToEnCorrect}/${w.viToEnCorrect + w.viToEnWrong}; EN→VI ${w.enToViCorrect}/${w.enToViCorrect + w.enToViWrong})`
        )
        .join(', ');
      lines.push(`- Từ vựng truy xuất chủ động (VI → EN) thấp: ${wordsStr}`);
    }
  }

  lines.push('');
  lines.push('## LỚP 4 — NHỊP ĐỘ, HOÀN THÀNH & CHUỖI ĐIỂM SỐ');
  lines.push(`- Số bài đã nộp: ${studentSubmissions.length}`);
  if (avgSecondsPerQuestion !== null) {
    lines.push(`- Thời gian trung bình mỗi câu: ${avgSecondsPerQuestion} giây/câu`);
  }
  if (totalSubmittedTimeSeconds !== null) {
    lines.push(`- Tổng thời gian các bài đã nộp: ${totalSubmittedTimeSeconds} giây`);
  }
  if (assignedCount > 0 && completionRatePct !== null) {
    lines.push(
      `- Tỷ lệ hoàn thành bài được giao: ${completedAssignedCount}/${assignedCount} (${completionRatePct}%)`
    );
  }
  if (scoreTrend.length > 0) {
    lines.push('- Chuỗi điểm theo thời gian (cũ → mới nhất):');
    scoreTrend.forEach((pt, idx) => {
      const scaled =
        pt.scaledScore !== null ? ` · Quy đổi: ${pt.scaledScore} (${pt.scoreScaleType})` : '';
      const secPart = pt.totalSeconds !== null ? ` · ${pt.totalSeconds}s` : '';
      lines.push(
        `  ${idx + 1}. ${formatDateTimeVi(pt.submittedAt)} | ${pt.assignmentTitle}: ${pt.scoreCorrect}/${pt.scoreTotal} (${pt.accuracyPct}%)${scaled}${secPart}`
      );
    });
  }

  lines.push('');
  lines.push('## LỚP 5 — TIẾP NHẬN PHẢN HỒI & ĐỌC MỞ RỘNG');
  if (feedbackReceipts) {
    lines.push(
      `- Tiếp nhận phản hồi GV: Tổng gửi ${feedbackReceipts.totalSent} | Chưa xem ${feedbackReceipts.unseenCount} | Đã xem ${feedbackReceipts.seenOnlyCount} | Đã xác nhận ${feedbackReceipts.acknowledgedCount}${
        feedbackReceipts.hasQuestionCount > 0
          ? ` | Có câu hỏi lại: ${feedbackReceipts.hasQuestionCount}`
          : ''
      }`
    );
    for (const item of feedbackReceipts.items) {
      const timeDetail = item.acknowledgedAt
        ? `xác nhận lúc ${formatDateTimeVi(item.acknowledgedAt)}`
        : item.seenAt
          ? `xem lúc ${formatDateTimeVi(item.seenAt)}`
          : `gửi lúc ${formatDateTimeVi(item.sentAt)}`;
      const reactDetail = item.studentReaction ? ` | Phản ứng: ${item.studentReaction}` : '';
      const noteDetail = item.studentFollowupNote ? ` | Hỏi lại: ${item.studentFollowupNote}` : '';
      lines.push(`  - [${item.moduleType}] ${item.title}: ${item.statusLabel} (${timeDetail})${reactDetail}${noteDetail}`);
    }
  }
  if (extensiveReadingBooks.length > 0) {
    for (const bk of extensiveReadingBooks) {
      lines.push(
        `- Sách Đọc mở rộng "${bk.bookTitle}": ${bk.completedSectionsCount}/${bk.totalSectionsCount} mục hoàn thành`
      );
      for (const sec of bk.sections) {
        const sc = sec.scoreLabel ? ` · Điểm ${sec.scoreLabel}` : '';
        lines.push(`  - ${sec.sectionTitle}: ${sec.status}${sc}`);
      }
    }
  }
  if (!feedbackReceipts && extensiveReadingBooks.length === 0) {
    lines.push('- Chưa ghi nhận dữ liệu phản hồi hoặc Đọc mở rộng cho học sinh này.');
  }

  const formattedText = stripUnrequestedCoachingText(lines.join('\n'));

  const conciseSummaryForReceipt = stripUnrequestedCoachingText(
    [
      `L1 Lỗi: ${scopedErrors.length} câu (${bySkill.map((s) => `${s.skill} ${s.wrongQuestionsCount}`).join(', ') || '0'})`,
      `L3 Trạng thái: ${pendingCount} tồn đọng / ${masteredCount} mastered / ${recurrentCount} tái phạm`,
      `L4 Bài nộp: ${studentSubmissions.length}${avgSecondsPerQuestion !== null ? `, ${avgSecondsPerQuestion}s/câu` : ''}`,
      feedbackReceipts ? `L5 Phản hồi: ${feedbackReceipts.acknowledgedCount + feedbackReceipts.seenOnlyCount}/${feedbackReceipts.totalSent} đã xem` : '',
    ]
      .filter(Boolean)
      .join(' | ')
  );

  // Bảng phẳng cho xuất CSV
  const rowsForExport: Array<Record<string, string | number>> = [];
  for (const row of byPartAndTag) {
    rowsForExport.push({
      lop_du_lieu: 'Lop_1_Phan_bo',
      hoc_sinh: student.name,
      ky_nang: row.skill,
      part: row.part,
      nhan_loi: row.tagLabel,
      so_cau_sai: row.wrongQuestionsCount,
      tong_lan_sai: row.totalWrongAttempts,
      ty_le_chinh_xac_pct: row.partAccuracyPct ?? '',
      chi_tiet: '',
    });
  }
  for (const q of questionDetails) {
    rowsForExport.push({
      lop_du_lieu: 'Lop_2_Chi_tiet_cau_loi',
      hoc_sinh: student.name,
      ky_nang: q.skill,
      part: q.part,
      nhan_loi: q.tagLabels.join('; '),
      so_cau_sai: 1,
      tong_lan_sai: q.wrongCount,
      ty_le_chinh_xac_pct: '',
      chi_tiet: stripUnrequestedCoachingText(
        `[${q.sourceLabel}] HS:${q.selectedOption ?? 'blank'} | Key:${q.correctOption} | ${q.statusLabel} | ${q.questionText}`
      ),
    });
  }
  rowsForExport.push({
    lop_du_lieu: 'Lop_3_Do_ben',
    hoc_sinh: student.name,
    ky_nang: 'Tong_hop',
    part: '',
    nhan_loi: `Ton_dong:${pendingCount}|Mastered:${masteredCount}|Tai_pham:${recurrentCount}|Nguong:${masteryThreshold}`,
    so_cau_sai: pendingCount,
    tong_lan_sai: recurrentCount,
    ty_le_chinh_xac_pct: '',
    chi_tiet: `Resolved:${resolvedCount};Relapsed:${relapsedCount}`,
  });
  if (vocabSrsTelemetry) {
    rowsForExport.push({
      lop_du_lieu: 'Lop_3_SRS_2_chieu',
      hoc_sinh: student.name,
      ky_nang: 'Vocab_SRS',
      part: '',
      nhan_loi: `EN->VI:${vocabSrsTelemetry.enToViAccuracyPct ?? ''}%|VI->EN:${vocabSrsTelemetry.viToEnAccuracyPct ?? ''}%|Gap:${vocabSrsTelemetry.passiveActiveGapPct ?? ''}`,
      so_cau_sai: vocabSrsTelemetry.enToViWrong + vocabSrsTelemetry.viToEnWrong,
      tong_lan_sai: vocabSrsTelemetry.viToEnWrong,
      ty_le_chinh_xac_pct: vocabSrsTelemetry.viToEnAccuracyPct ?? '',
      chi_tiet: `EN->VI ${vocabSrsTelemetry.enToViCorrect}/${vocabSrsTelemetry.enToViTotal} | VI->EN ${vocabSrsTelemetry.viToEnCorrect}/${vocabSrsTelemetry.viToEnTotal}`,
    });
  }
  for (const pt of scoreTrend) {
    rowsForExport.push({
      lop_du_lieu: 'Lop_4_Nhip_do_diem_so',
      hoc_sinh: student.name,
      ky_nang: 'Submission',
      part: '',
      nhan_loi: pt.assignmentTitle,
      so_cau_sai: Math.max(0, pt.scoreTotal - pt.scoreCorrect),
      tong_lan_sai: pt.totalSeconds ?? '',
      ty_le_chinh_xac_pct: pt.accuracyPct,
      chi_tiet: `${pt.submittedAt} | ${pt.scoreCorrect}/${pt.scoreTotal}`,
    });
  }
  if (feedbackReceipts) {
    for (const item of feedbackReceipts.items) {
      rowsForExport.push({
        lop_du_lieu: 'Lop_5_Tiep_nhan_phan_hoi',
        hoc_sinh: student.name,
        ky_nang: item.moduleType,
        part: '',
        nhan_loi: item.title,
        so_cau_sai: '',
        tong_lan_sai: '',
        ty_le_chinh_xac_pct: '',
        chi_tiet: `${item.statusLabel}${item.studentReaction ? ` | ${item.studentReaction}` : ''}`,
      });
    }
  }
  for (const bk of extensiveReadingBooks) {
    rowsForExport.push({
      lop_du_lieu: 'Lop_5_Doc_mo_rong',
      hoc_sinh: student.name,
      ky_nang: 'Reading',
      part: '',
      nhan_loi: bk.bookTitle,
      so_cau_sai: '',
      tong_lan_sai: '',
      ty_le_chinh_xac_pct: round1((bk.completedSectionsCount / Math.max(1, bk.totalSectionsCount)) * 100),
      chi_tiet: `${bk.completedSectionsCount}/${bk.totalSectionsCount} mục`,
    });
  }

  return {
    reportPayload,
    formattedText,
    conciseSummaryForReceipt,
    rowsForExport,
  };
}

export interface EightModuleParentMetricRow {
  moduleKey: string;
  moduleLabel: string;
  count7d: number;
  count30d: number;
  detail: string;
}

export interface EightModuleParentReportData {
  studentName: string;
  generatedDate: string;
  streakDays: number;
  activeDays14d: number;
  dueSrsCount: number;
  relapsedTagsCount: number;
  rows: EightModuleParentMetricRow[];
}

export function buildEightModuleParentReportSummary(params: {
  studentName: string;
  telemetry: {
    current_streak_days: number;
    active_days_last_14d: number;
    due_srs_cards_count: number;
    relapsed_tags_count: number;
    weekly_8module_counts: {
      exams: number;
      reading: number;
      video_worksheets: number;
      vocab: number;
      writing: number;
      structure_clinic: number;
      speaking: number;
      drills: number;
    };
    monthly_8module_counts: {
      exams: number;
      reading: number;
      video_worksheets: number;
      vocab: number;
      writing: number;
      structure_clinic: number;
      speaking: number;
      drills: number;
    };
  };
  latestScaledScoreLabel?: string | null;
  avgReadingWpm?: number | null;
  latestWritingBand?: number | null;
  latestSpeakingBand?: number | null;
}): EightModuleParentReportData {
  const w = params.telemetry.weekly_8module_counts;
  const m = params.telemetry.monthly_8module_counts;
  const generatedDate = new Date().toLocaleDateString('vi-VN');
  const rows: EightModuleParentMetricRow[] = [
    {
      moduleKey: 'exams',
      moduleLabel: '1. Đề thi CBT (TOEIC / IELTS / THPTQG)',
      count7d: w.exams,
      count30d: m.exams,
      detail: params.latestScaledScoreLabel ? `Điểm quy đổi gần nhất: ${params.latestScaledScoreLabel}` : 'Chưa có bài thi quy đổi',
    },
    {
      moduleKey: 'vocab',
      moduleLabel: '2. Từ vựng FSRS & Arcade',
      count7d: w.vocab,
      count30d: m.vocab,
      detail: `Thẻ đến hạn hiện tại: ${params.telemetry.due_srs_cards_count}`,
    },
    {
      moduleKey: 'reading',
      moduleLabel: '3. Đọc mở rộng (Extensive Reading)',
      count7d: w.reading,
      count30d: m.reading,
      detail: params.avgReadingWpm ? `Tốc độ đọc TB: ${Math.round(params.avgReadingWpm)} WPM` : 'Đang theo dõi theo chương',
    },
    {
      moduleKey: 'video_worksheets',
      moduleLabel: '4. Phiếu Video Worksheet',
      count7d: w.video_worksheets,
      count30d: m.video_worksheets,
      detail: `${w.video_worksheets} phiếu tuần này · ${m.video_worksheets} phiếu / 30 ngày`,
    },
    {
      moduleKey: 'writing',
      moduleLabel: '5. Writing Studio',
      count7d: w.writing,
      count30d: m.writing,
      detail: typeof params.latestWritingBand === 'number' ? `Band gần nhất: ${params.latestWritingBand.toFixed(1)}` : 'Chưa có điểm Band',
    },
    {
      moduleKey: 'structure_clinic',
      moduleLabel: '6. Phòng khám Cấu trúc câu',
      count7d: w.structure_clinic,
      count30d: m.structure_clinic,
      detail: `${w.structure_clinic} phiếu tuần này`,
    },
    {
      moduleKey: 'speaking',
      moduleLabel: '7. Speaking & Shadowing',
      count7d: w.speaking,
      count30d: m.speaking,
      detail: typeof params.latestSpeakingBand === 'number' ? `Band gần nhất: ${params.latestSpeakingBand.toFixed(1)}` : 'Theo dõi theo bản thu',
    },
    {
      moduleKey: 'drills',
      moduleLabel: '8. Nghe 2 bước · Làm lại lỗi · Đọc nhanh',
      count7d: w.drills,
      count30d: m.drills,
      detail:
        params.telemetry.relapsed_tags_count > 0
          ? `${params.telemetry.relapsed_tags_count} kỹ năng cần ôn lại (Relapsed)`
          : 'Không có kỹ năng tái phạm',
    },
  ];

  return {
    studentName: params.studentName,
    generatedDate,
    streakDays: params.telemetry.current_streak_days,
    activeDays14d: params.telemetry.active_days_last_14d,
    dueSrsCount: params.telemetry.due_srs_cards_count,
    relapsedTagsCount: params.telemetry.relapsed_tags_count,
    rows,
  };
}

export function formatEightModuleParentReportText(data: EightModuleParentReportData): string {
  const lines: string[] = [
    `SỐ LIỆU TỔNG HỢP 8 KỸ NĂNG — ${data.studentName} (${data.generatedDate})`,
    `Nhịp học Cloud: Chuỗi ${data.streakDays} ngày · Hoạt động ${data.activeDays14d}/14 ngày gần nhất · Tồn thẻ FSRS: ${data.dueSrsCount}`,
    '---',
    ...data.rows.map(
      (r) => `• ${r.moduleLabel}: ${r.count7d} lượt (7 ngày) / ${r.count30d} lượt (30 ngày) — ${r.detail}`
    ),
  ];
  return lines.join('\n');
}
