import type {
  ReadingActivityRecord,
  ReadingManualEvaluationEntry,
  ReadingManualVerdict,
  ReadingSubmissionRecord,
  ReadingSourceCitation,
  ReadingTeacherItemNotesMap,
  ShortAnswerPayload,
  ShortAnswerStudentResponse,
  WritingProjectStudentResponse,
} from '../types';
import { getQuestionFeedback } from './readingFeedbackCodec';
import { extractReadingFeedbackPreview } from '../services/modules/feedbackReceiptService';

export interface StudentPreviewManualScoreItem {
  activityId: string;
  label: string;
  score: number | null;
  maxScore: number;
  verdict: ReadingManualVerdict | null;
}

export interface StudentPreviewQuestionItem {
  activityId: string;
  activityLabel: string;
  itemKey: string;
  questionLabel: string;
  prompt?: string;
  originalText: string;
  correctedText: string;
  comment: string;
  citations?: ReadingSourceCitation[];
  chips: string[];
  redoRequired: boolean;
}

export interface StudentPreviewRedoItem {
  activityLabel: string;
  questionLabel: string;
  reason: string;
}

export interface StudentPreviewAnswerKeyItem {
  activityId: string;
  activityLabel: string;
  summary: string;
}

export interface StudentFeedbackPreviewModel {
  studentName: string;
  scores: {
    autoScore: number;
    autoTotal: number;
    manualItems: StudentPreviewManualScoreItem[];
    hasAnyScore: boolean;
  };
  overallFeedback: string | null;
  publishedQuestions: StudentPreviewQuestionItem[];
  redoQuestions: StudentPreviewRedoItem[];
  visibleAnswerKeys: StudentPreviewAnswerKeyItem[];
  hasHiddenTeacherReference: boolean;
  notificationPreview: {
    title: string;
    summaryPreview: string;
    requiresRedo: boolean;
    willSendOnPublish: true;
    note: string;
  };
}

export interface BuildStudentFeedbackPreviewParams {
  studentName: string;
  bookTitle: string;
  sectionTitle: string;
  activities: readonly ReadingActivityRecord[];
  submission: ReadingSubmissionRecord;
  feedbackDraft: string;
  itemNotesDraft: ReadingTeacherItemNotesMap;
  manualEvaluations?: Record<string, ReadingManualEvaluationEntry>;
  redoRequired?: boolean;
  isDraftOnly?: boolean;
}

export function buildStudentFeedbackPreview(
  params: BuildStudentFeedbackPreviewParams
): StudentFeedbackPreviewModel {
  const {
    studentName,
    bookTitle,
    sectionTitle,
    activities,
    submission,
    feedbackDraft,
    itemNotesDraft,
    manualEvaluations = {},
    redoRequired = false,
  } = params;

  const sortedActs = [...activities].sort((a, b) => a.sort_order - b.sort_order);
  const manualItems: StudentPreviewManualScoreItem[] = [];
  const publishedQuestions: StudentPreviewQuestionItem[] = [];
  const redoQuestions: StudentPreviewRedoItem[] = [];
  const visibleAnswerKeys: StudentPreviewAnswerKeyItem[] = [];
  let hasHiddenTeacherReference = false;

  sortedActs.forEach((act, actIdx) => {
    const activityLabel = act.title?.trim() || `Exercise ${actIdx + 1}`;
    const evalEntry = manualEvaluations[act.id] ?? submission.manual_evaluations?.[act.id];

    if (
      evalEntry &&
      (evalEntry.score !== undefined && evalEntry.score !== null || Boolean(evalEntry.verdict))
    ) {
      manualItems.push({
        activityId: act.id,
        label: activityLabel,
        score:
          typeof evalEntry.score === 'number' && Number.isFinite(evalEntry.score)
            ? evalEntry.score
            : null,
        maxScore:
          typeof evalEntry.max_score === 'number' &&
          Number.isFinite(evalEntry.max_score) &&
          evalEntry.max_score > 0
            ? evalEntry.max_score
            : 10,
        verdict: evalEntry.verdict ?? null,
      });
    }

    if (act.teacher_reference?.trim() || act.possible_answers?.raw_text?.trim()) {
      hasHiddenTeacherReference = true;
    }

    if (act.activity_type === 'short_answer') {
      const payload = act.payload as ShortAnswerPayload;
      const saAns = (submission.answers?.[act.id] ?? {}) as ShortAnswerStudentResponse;
      const responses = saAns.responses ?? {};
      const qs = payload.questions ?? [];
      const sampleCount = qs.filter((q) => Boolean(q.sample_answer?.trim())).length;
      if (sampleCount > 0) {
        visibleAnswerKeys.push({
          activityId: act.id,
          activityLabel,
          summary: `${sampleCount}/${qs.length} câu có gợi ý đáp án mẫu được hiển thị sau khi trả bài.`,
        });
      }

      qs.forEach((q, qIdx) => {
        const qFb = getQuestionFeedback(itemNotesDraft, act.id, q.id, qIdx);
        const correctedText = qFb?.corrected_sentence?.trim() ?? '';
        const comment = qFb?.comment?.trim() ?? '';
        const chips = qFb?.error_chips ?? [];
        const itemRedo = Boolean(qFb?.redo_required);
        const citations = qFb?.source_citations ?? [];
        if (!correctedText && !comment && chips.length === 0 && !itemRedo && !citations.length) return;

        const questionLabel = `Câu ${qIdx + 1}`;
        publishedQuestions.push({
          activityId: act.id,
          activityLabel,
          itemKey: q.id,
          questionLabel,
          prompt: q.prompt,
          originalText: responses[q.id] ?? '',
          correctedText,
          comment,
          ...(citations.length ? { citations } : {}),
          chips,
          redoRequired: itemRedo,
        });

        if (itemRedo) {
          redoQuestions.push({
            activityLabel,
            questionLabel,
            reason: comment || chips.join(', ') || 'Thầy/cô yêu cầu em viết lại câu này.',
          });
        }
      });
    } else if (act.activity_type === 'writing_project') {
      const wpAns = (submission.answers?.[act.id] ?? { text: '' }) as WritingProjectStudentResponse;
      const qFb = getQuestionFeedback(itemNotesDraft, act.id, 'project', 0);
      const correctedText = qFb?.corrected_sentence?.trim() ?? '';
      const comment = qFb?.comment?.trim() ?? '';
      const chips = qFb?.error_chips ?? [];
      const itemRedo = Boolean(qFb?.redo_required);
      const citations = qFb?.source_citations ?? [];
      if (correctedText || comment || chips.length > 0 || itemRedo || citations.length) {
        publishedQuestions.push({
          activityId: act.id,
          activityLabel,
          itemKey: 'project',
          questionLabel: 'Bài viết',
          originalText: wpAns.text ?? '',
          correctedText,
          comment,
          ...(citations.length ? { citations } : {}),
          chips,
          redoRequired: itemRedo,
        });
        if (itemRedo) {
          redoQuestions.push({
            activityLabel,
            questionLabel: 'Bài viết',
            reason: comment || chips.join(', ') || 'Thầy/cô yêu cầu em viết lại bài.',
          });
        }
      }
    } else if (act.grading_mode === 'auto') {
      visibleAnswerKeys.push({
        activityId: act.id,
        activityLabel,
        summary: 'Đáp án đúng & giải thích phần trắc nghiệm tự chấm.',
      });
    }
  });

  const cleanOverall = feedbackDraft.trim() || null;
  const effectiveRequiresRedo = redoRequired || redoQuestions.length > 0;
  const notifTitle =
    bookTitle && sectionTitle ? `${bookTitle} · ${sectionTitle}` : sectionTitle || bookTitle || 'Đọc mở rộng';
  const summaryPreview =
    extractReadingFeedbackPreview(feedbackDraft, itemNotesDraft) ||
    (effectiveRequiresRedo
      ? 'Thầy/cô yêu cầu em xem sửa lỗi & viết lại câu chuẩn.'
      : 'Thầy/cô đã chấm và nhận xét bài đọc mở rộng.');

  return {
    studentName,
    scores: {
      autoScore: submission.auto_score ?? 0,
      autoTotal: submission.auto_total ?? 0,
      manualItems,
      hasAnyScore: (submission.auto_total ?? 0) > 0 || manualItems.some((m) => m.score !== null || m.verdict !== null),
    },
    overallFeedback: cleanOverall,
    publishedQuestions,
    redoQuestions,
    visibleAnswerKeys,
    hasHiddenTeacherReference,
    notificationPreview: {
      title: notifTitle,
      summaryPreview,
      requiresRedo: effectiveRequiresRedo,
      willSendOnPublish: true,
      note: 'Thông báo chỉ gửi khi bấm Trả bài — Lưu nháp sẽ không gửi.',
    },
  };
}
