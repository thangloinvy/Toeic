import { getTagLabel } from '../constants/errorTaxonomy';
import {
  getMultiSelectRemediationAnswerKey,
  isManualReadingGradingMode,
  type ErrorBankRecord,
  type ErrorTagId,
  type MultiSelectPayload,
  type MultipleChoiceOption,
  type MultipleChoicePayload,
  type MultipleChoiceItem,
  type ReadingActivityRecord,
  type ReadingManualEvaluationEntry,
  type ReadingManualVerdict,
  type ReadingSectionRecord,
  type ReadingSubmissionRecord,
  type ReadingTeacherItemNotesMap,
  type ShortAnswerPayload,
  type ShortAnswerStudentResponse,
  type StudentRecord,
  type TextHighlightPayload,
  type ToeicPart,
  type TrueFalsePayload,
  type WritingProjectPayload,
  type WritingProjectStudentResponse,
  type FillWordBankPayload,
  type InlineChoicePayload,
  type MatchingPayload,
  type OrderingPayload,
  type ReadingActivityPayload,
  type ReadingActivityType,
  type ReadingAnswerKey,
  type ReadingGradingMode,
  type ReadingSectionCategory,
} from '../types';
import {
  extractMultipleChoiceQuestions,
  type ParsedReadingActivityDraft,
  type SectionPedagogicalIntent,
} from './readingBulkParser';
import { classifySectionPedagogicalIntent } from './readingZipSmartOrganizer';
import { autoMatchAudioUrlsToSections } from './readingAudioSegmenter';
import { isMultiSelectRemediationState } from './multiSelectRemediationEngine';
import { setActivityExplicitlyGraded } from './pendingGradingAuditor';
import { setQuestionFeedback } from './readingFeedbackCodec';
import { stripMarkdownForEvidenceMatching } from './readingWpmHelper';

export type AiCoachProvider = 'gemini' | 'openai' | 'openrouter' | 'demo';

export interface AiCoachUsageInfo {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  today_used: number;
  daily_limit: number;
}

export interface AiCoachMeta {
  provider: AiCoachProvider;
  model: string;
  latency_ms: number;
  usage: AiCoachUsageInfo;
}

export type AiReadingItemKind =
  | 'open_ended'
  | 'remediation_false'
  | 'remediation_missed';

export interface AiReadingGradingItemInput {
  activityId: string;
  itemKey: string;
  kind: AiReadingItemKind;
  activityTitle: string;
  instruction: string;
  questionPrompt: string;
  studentAnswer: string;
  studentCorrection?: string;
  studentEvidence?: string;
  referenceAnswer?: string;
}

export interface AiReadingGradingRequest {
  bookTitle: string;
  sectionTitle: string;
  studentName: string;
  passageExcerpt: string;
  items: AiReadingGradingItemInput[];
}

export interface AiReadingItemDraftResult {
  item_key: string;
  verdict: 'passed' | 'needs_revision';
  comment: string;
  suggested_rewrite: string;
}

export interface AiReadingActivityDraftResult {
  activity_id: string;
  verdict: 'passed' | 'needs_revision';
  score: number;
  max_score: number;
  activity_feedback: string;
  item_feedbacks: AiReadingItemDraftResult[];
}

export interface AiReadingGradingDraftResponse {
  overall_feedback: string;
  activities: AiReadingActivityDraftResult[];
}

export interface AiTwinSourceErrorSample {
  source_label: string;
  part: number;
  passage_text?: string;
  audio_script?: string;
  question_text: string;
  options: Record<string, string>;
  correct_option: string;
  selected_option?: string;
  explanation?: string;
  trap_reason?: string;
}

export interface AiTwinQuestionsRequest {
  part: ToeicPart;
  skillTag: ErrorTagId;
  skillTagLabel: string;
  skillTagHint?: string;
  twinCount: 2 | 3;
  studentName?: string;
  sourceErrors: AiTwinSourceErrorSample[];
}

export interface AiTwinQuestionItem {
  part: ToeicPart;
  source_label: string;
  passage_text: string | null;
  audio_script: string | null;
  question_text: string;
  options: {
    A: string;
    B: string;
    C: string;
    D: string;
  };
  correct_option: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  evidence_sentence: string | null;
}

export interface AiTwinQuestionsResponse {
  questions: AiTwinQuestionItem[];
}

function buildReferenceAnswerSummary(act: ReadingActivityRecord): string {
  const parts: string[] = [];
  if (act.teacher_reference?.trim()) {
    parts.push(act.teacher_reference.trim());
  }
  if (act.possible_answers?.answers?.length) {
    parts.push(
      act.possible_answers.answers
        .map((a) => (a.number ? `${a.number}. ${a.text}` : a.text))
        .join(' | ')
    );
  } else if (act.possible_answers?.raw_text?.trim()) {
    parts.push(act.possible_answers.raw_text.trim());
  }
  if (act.possible_answers?.note?.trim()) {
    parts.push(`Ghi chú: ${act.possible_answers.note.trim()}`);
  }
  return parts.join('\n').trim();
}

function formatStudentGenericAnswer(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw)) return raw.map((x) => String(x)).join(', ');
  if (raw && typeof raw === 'object') {
    const entries = Object.entries(raw as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
      .map(([k, v]) => `${k}: ${String(v)}`);
    return entries.join(' | ');
  }
  return '';
}

/**
 * Chuẩn bị payload chấm nháp Đọc mở rộng gửi Edge Function `ai-coach`.
 * Gom cả mục tự luận (`Students' own answers`) lẫn bài sửa lỗi & tìm bằng chứng (Remediation).
 */
export function buildReadingGradingAiPayload(params: {
  bookTitle: string;
  section: ReadingSectionRecord;
  student: StudentRecord;
  activities: readonly ReadingActivityRecord[];
  submission: ReadingSubmissionRecord;
}): AiReadingGradingRequest {
  const items: AiReadingGradingItemInput[] = [];
  const ordered = params.activities.toSorted((a, b) => a.sort_order - b.sort_order);

  ordered.forEach((act, idx) => {
    const activityTitle = act.title?.trim() || `Exercise ${idx + 1}`;
    const actRef = buildReferenceAnswerSummary(act);

    if (act.activity_type === 'short_answer') {
      const p = act.payload as ShortAnswerPayload;
      const saAns = (params.submission.answers?.[act.id] ??
        {}) as ShortAnswerStudentResponse;
      const responses = saAns.responses ?? {};
      const rewrites = saAns.redo_rewrites ?? {};

      if (p.questions && p.questions.length > 0) {
        p.questions.forEach((q, qIdx) => {
          const text = (rewrites[q.id]?.trim() || responses[q.id] || '').trim();
          const refParts = [q.sample_answer?.trim(), p.reference_note?.trim(), actRef]
            .filter(Boolean)
            .join('\n');
          items.push({
            activityId: act.id,
            itemKey: q.id,
            kind: 'open_ended',
            activityTitle,
            instruction: act.instruction,
            questionPrompt: q.prompt?.trim() || `Câu ${qIdx + 1}`,
            studentAnswer: text,
            referenceAnswer: refParts || undefined,
          });
        });
      } else {
        const text = saAns.choice
          ? `${p.choice_prompt?.label ?? 'Lựa chọn'}: ${saAns.choice}`
          : formatStudentGenericAnswer(saAns);
        items.push({
          activityId: act.id,
          itemKey: 'general',
          kind: 'open_ended',
          activityTitle,
          instruction: act.instruction,
          questionPrompt: act.instruction,
          studentAnswer: text,
          referenceAnswer:
            [p.reference_note?.trim(), actRef].filter(Boolean).join('\n') || undefined,
        });
      }
      return;
    }

    if (act.activity_type === 'writing_project') {
      const p = act.payload as WritingProjectPayload;
      const wpAns = (params.submission.answers?.[act.id] ?? {
        text: '',
      }) as WritingProjectStudentResponse;
      const text = (wpAns.redo_rewrite?.trim() || wpAns.text || '').trim();
      items.push({
        activityId: act.id,
        itemKey: 'project',
        kind: 'open_ended',
        activityTitle,
        instruction: act.instruction,
        questionPrompt: p.prompt_hint?.trim() || act.instruction,
        studentAnswer: text,
        referenceAnswer:
          [p.model_profile?.text?.trim(), actRef].filter(Boolean).join('\n') || undefined,
      });
      return;
    }

    if (act.activity_type === 'multi_select') {
      const remRaw =
        params.submission.answers?.[getMultiSelectRemediationAnswerKey(act.id)];
      if (isMultiSelectRemediationState(remRaw)) {
        const msPayload = act.payload as MultiSelectPayload;
        const itemMap = new Map((msPayload.items ?? []).map((it) => [it.id, it]));
        for (const [itemId, entry] of Object.entries(remRaw.items ?? {})) {
          const opt = itemMap.get(itemId);
          const refParts = [
            opt?.correction ? `Sửa đúng mẫu: ${opt.correction}` : '',
            opt?.evidence ? `Bằng chứng mẫu: ${opt.evidence}` : '',
            actRef,
          ]
            .filter(Boolean)
            .join('\n');
          items.push({
            activityId: act.id,
            itemKey: itemId,
            kind:
              entry.kind === 'wrong_extra' ? 'remediation_false' : 'remediation_missed',
            activityTitle,
            instruction: act.instruction,
            questionPrompt: opt?.text ?? `Mục ${itemId}`,
            studentAnswer:
              entry.kind === 'wrong_extra'
                ? 'Học sinh chọn nhầm câu SAI và đang thực hiện sửa lỗi + tìm bằng chứng.'
                : 'Học sinh bỏ sót câu ĐÚNG và đang bổ sung bằng chứng.',
            studentCorrection: entry.correction_text?.trim() || undefined,
            studentEvidence: entry.evidence_text?.trim() || undefined,
            referenceAnswer: refParts || undefined,
          });
        }
        return;
      }
    }

    if (isManualReadingGradingMode(act.grading_mode)) {
      const text = formatStudentGenericAnswer(params.submission.answers?.[act.id]);
      items.push({
        activityId: act.id,
        itemKey: 'general',
        kind: 'open_ended',
        activityTitle,
        instruction: act.instruction,
        questionPrompt: act.instruction,
        studentAnswer: text,
        referenceAnswer: actRef || undefined,
      });
    }
  });

  const cleanPassage = params.section.content_markdown?.trim()
    ? stripMarkdownForEvidenceMatching(params.section.content_markdown)
    : '';

  return {
    bookTitle: params.bookTitle,
    sectionTitle: params.section.title,
    studentName: params.student.name,
    passageExcerpt: cleanPassage.slice(0, 6000),
    items,
  };
}

function stripFences(raw: string): string {
  return String(raw ?? '')
    .replace(/^```(?:json|text|markdown)?\s*\n?/i, '')
    .replace(/\n?```\s*$/i, '')
    .trim();
}

export function sanitizeAiReadingGradingResponse(
  rawInput: unknown,
  validActivityIds: ReadonlySet<string>
): AiReadingGradingDraftResponse {
  let raw = rawInput;
  if (typeof raw === 'string') {
    raw = JSON.parse(stripFences(raw));
  }
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const overallFeedback = String(obj.overall_feedback ?? '').trim();
  const rawActivities = Array.isArray(obj.activities) ? obj.activities : [];

  const activities: AiReadingActivityDraftResult[] = [];
  for (const item of rawActivities) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const activityId = String(row.activity_id ?? '').trim();
    if (!activityId || (validActivityIds.size > 0 && !validActivityIds.has(activityId))) {
      continue;
    }

    const maxScoreRaw = Number(row.max_score ?? 10);
    const maxScore =
      Number.isFinite(maxScoreRaw) && maxScoreRaw >= 1
        ? Math.min(100, Math.round(maxScoreRaw))
        : 10;
    const scoreRaw = Number(row.score ?? (row.verdict === 'needs_revision' ? 5 : maxScore));
    const score = Number.isFinite(scoreRaw)
      ? Math.max(0, Math.min(maxScore, Math.round(scoreRaw * 2) / 2))
      : maxScore;

    const rawVerdict = String(row.verdict ?? '').trim().toLowerCase();
    const verdict: 'passed' | 'needs_revision' =
      rawVerdict === 'needs_revision' ? 'needs_revision' : 'passed';

    const rawItemFeedbacks = Array.isArray(row.item_feedbacks) ? row.item_feedbacks : [];
    const itemFeedbacks: AiReadingItemDraftResult[] = [];
    for (const sub of rawItemFeedbacks) {
      if (!sub || typeof sub !== 'object' || Array.isArray(sub)) continue;
      const subObj = sub as Record<string, unknown>;
      const itemKey = String(subObj.item_key ?? 'general').trim() || 'general';
      const subVerdict =
        String(subObj.verdict ?? '').trim().toLowerCase() === 'needs_revision'
          ? 'needs_revision'
          : 'passed';
      const comment = String(subObj.comment ?? '').trim();
      const suggestedRewrite = String(subObj.suggested_rewrite ?? '').trim();
      itemFeedbacks.push({
        item_key: itemKey,
        verdict: subVerdict,
        comment,
        suggested_rewrite: suggestedRewrite,
      });
    }

    activities.push({
      activity_id: activityId,
      verdict,
      score,
      max_score: maxScore,
      activity_feedback: String(row.activity_feedback ?? '').trim(),
      item_feedbacks: itemFeedbacks,
    });
  }

  return {
    overall_feedback: overallFeedback,
    activities,
  };
}

export function mapAiVerdictToManualVerdict(
  aiVerdict: 'passed' | 'needs_revision',
  itemFeedbacks: readonly AiReadingItemDraftResult[]
): ReadingManualVerdict {
  if (itemFeedbacks.length > 0) {
    const passCount = itemFeedbacks.filter((f) => f.verdict === 'passed').length;
    if (passCount > 0 && passCount < itemFeedbacks.length) {
      return 'partial';
    }
    if (passCount === 0) return 'needs_revision';
    return 'pass';
  }
  return aiVerdict === 'needs_revision' ? 'needs_revision' : 'pass';
}

export function applyAiReadingDraftToGradingState(params: {
  aiDraft: AiReadingGradingDraftResponse;
  activities: readonly ReadingActivityRecord[];
  submission: ReadingSubmissionRecord;
  prevFeedback: string;
  prevItemNotes: ReadingTeacherItemNotesMap;
  prevManualEvals: Record<string, ReadingManualEvaluationEntry>;
}): {
  nextFeedback: string;
  nextItemNotes: ReadingTeacherItemNotesMap;
  nextManualEvals: Record<string, ReadingManualEvaluationEntry>;
  appliedActivityCount: number;
  appliedItemCount: number;
  openedCommentKeys: string[];
  openedCorrectionKeys: string[];
} {
  const actMap = new Map(params.activities.map((a) => [a.id, a]));
  let nextItemNotes: ReadingTeacherItemNotesMap = { ...params.prevItemNotes };
  const nextManualEvals: Record<string, ReadingManualEvaluationEntry> = {
    ...params.prevManualEvals,
  };
  let appliedActivityCount = 0;
  let appliedItemCount = 0;
  const openedCommentKeys: string[] = [];
  const openedCorrectionKeys: string[] = [];
  const nowIso = new Date().toISOString();

  for (const actRes of params.aiDraft.activities) {
    const act = actMap.get(actRes.activity_id);
    if (!act) continue;
    appliedActivityCount += 1;

    const itemVerdicts: Record<string, ReadingManualVerdict> = {};
    for (const itemFb of actRes.item_feedbacks) {
      itemVerdicts[itemFb.item_key] =
        itemFb.verdict === 'needs_revision' ? 'needs_revision' : 'pass';

      if (act.activity_type === 'short_answer' || act.activity_type === 'writing_project') {
        const saAns = (params.submission.answers?.[act.id] ?? {}) as ShortAnswerStudentResponse;
        const wpAns = (params.submission.answers?.[act.id] ?? {}) as WritingProjectStudentResponse;
        const origText =
          act.activity_type === 'writing_project'
            ? (wpAns.text ?? '').trim()
            : (saAns.responses?.[itemFb.item_key] ?? '').trim();

        const hasRewrite =
          Boolean(itemFb.suggested_rewrite) &&
          itemFb.suggested_rewrite.toLowerCase() !== origText.toLowerCase();

        nextItemNotes = setQuestionFeedback(nextItemNotes, act.id, itemFb.item_key, {
          comment: itemFb.comment,
          ...(hasRewrite
            ? {
                corrected_sentence: itemFb.suggested_rewrite,
                original_snapshot: origText,
              }
            : {}),
        });
        const compositeKey = `${act.id}__${itemFb.item_key}`;
        if (itemFb.comment) openedCommentKeys.push(compositeKey);
        if (hasRewrite) openedCorrectionKeys.push(compositeKey);
        appliedItemCount += 1;
      }
    }

    // Build concise activity note (include per-item remediation notes if applicable)
    let generalComment = actRes.activity_feedback;
    if (act.activity_type === 'multi_select' && actRes.item_feedbacks.length > 0) {
      const remLines = actRes.item_feedbacks
        .map((it) => {
          const icon = it.verdict === 'passed' ? '✓' : '↺';
          return `${icon} [${it.item_key}] ${it.comment}`.trim();
        })
        .filter(Boolean);
      generalComment = [generalComment, ...remLines].filter(Boolean).join('\n');
      appliedItemCount += actRes.item_feedbacks.length;
    }

    if (generalComment.trim()) {
      nextItemNotes[act.id] = generalComment.trim();
    }

    if (
      isManualReadingGradingMode(act.grading_mode) ||
      act.activity_type === 'short_answer' ||
      act.activity_type === 'writing_project' ||
      actRes.item_feedbacks.length > 0
    ) {
      nextManualEvals[act.id] = {
        ...(nextManualEvals[act.id] ?? {}),
        verdict: mapAiVerdictToManualVerdict(actRes.verdict, actRes.item_feedbacks),
        score: actRes.score,
        max_score: actRes.max_score,
        comment: generalComment.trim() || undefined,
        graded_at: nowIso,
        ...(Object.keys(itemVerdicts).length > 0 ? { item_verdicts: itemVerdicts } : {}),
      };
      nextItemNotes = setActivityExplicitlyGraded(nextItemNotes, act.id, true);
    }
  }

  const nextFeedback = params.aiDraft.overall_feedback.trim()
    ? params.aiDraft.overall_feedback.trim()
    : params.prevFeedback;

  return {
    nextFeedback,
    nextItemNotes,
    nextManualEvals,
    appliedActivityCount,
    appliedItemCount,
    openedCommentKeys,
    openedCorrectionKeys,
  };
}

export function buildTwinQuestionAiRequestPayload(params: {
  part: ToeicPart;
  skillTag: ErrorTagId;
  twinCount: 2 | 3;
  studentName?: string;
  sourceErrors: readonly ErrorBankRecord[];
}): AiTwinQuestionsRequest {
  return {
    part: params.part,
    skillTag: params.skillTag,
    skillTagLabel: getTagLabel(params.skillTag),
    twinCount: params.twinCount,
    studentName: params.studentName,
    sourceErrors: params.sourceErrors.slice(0, 3).map((eb) => ({
      source_label: eb.source_label || `Part ${eb.part}`,
      part: eb.part,
      passage_text: eb.passage_text?.trim()?.slice(0, 600) || undefined,
      audio_script: eb.audio_script?.trim()?.slice(0, 450) || undefined,
      question_text: eb.question_text,
      options: {
        A: eb.options?.A ?? '',
        B: eb.options?.B ?? '',
        C: eb.options?.C ?? '',
        D: eb.options?.D ?? '',
      },
      correct_option: eb.correct_option,
      selected_option: eb.last_selected_option ?? eb.selected_option ?? undefined,
      explanation: eb.explanation?.trim() || undefined,
      trap_reason: eb.auto_tag_reason?.trim() || undefined,
    })),
  };
}

export function sanitizeAiTwinQuestionsResponse(
  rawInput: unknown,
  options: {
    part: ToeicPart;
    skillTag: ErrorTagId;
    twinCount: 2 | 3;
  }
): AiTwinQuestionsResponse {
  let raw = rawInput;
  if (typeof raw === 'string') {
    raw = JSON.parse(stripFences(raw));
  }
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const rawList = Array.isArray(obj.questions) ? obj.questions : [];
  const questions: AiTwinQuestionItem[] = [];

  for (let i = 0; i < rawList.length && questions.length < options.twinCount; i += 1) {
    const entry = rawList[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const row = entry as Record<string, unknown>;
    const qPartRaw = Number(row.part ?? options.part);
    const qPart = (
      qPartRaw >= 1 && qPartRaw <= 7 ? qPartRaw : options.part
    ) as ToeicPart;

    const optsRaw =
      row.options && typeof row.options === 'object' && !Array.isArray(row.options)
        ? (row.options as Record<string, unknown>)
        : {};
    const optA = String(optsRaw.A ?? '').trim();
    const optB = String(optsRaw.B ?? '').trim();
    const optC = String(optsRaw.C ?? '').trim();
    const optD = qPart === 2 ? '' : String(optsRaw.D ?? '').trim();

    const rawCorrect = String(row.correct_option ?? 'B').trim().toUpperCase();
    const correctOption: 'A' | 'B' | 'C' | 'D' =
      rawCorrect === 'A' ||
      rawCorrect === 'B' ||
      rawCorrect === 'C' ||
      (rawCorrect === 'D' && qPart !== 2)
        ? rawCorrect
        : 'B';

    const qText = String(row.question_text ?? '').trim();
    if (!qText || !optA || !optB || !optC || (qPart !== 2 && !optD)) {
      continue;
    }

    questions.push({
      part: qPart,
      source_label:
        String(row.source_label ?? '').trim() ||
        `TWIN · P${qPart} · ${options.skillTag} #${questions.length + 1}`,
      passage_text: row.passage_text ? String(row.passage_text).trim() : null,
      audio_script: row.audio_script ? String(row.audio_script).trim() : null,
      question_text: qText,
      options: { A: optA, B: optB, C: optC, D: optD },
      correct_option: correctOption,
      explanation: String(row.explanation ?? '').trim(),
      evidence_sentence: row.evidence_sentence
        ? String(row.evidence_sentence).trim()
        : null,
    });
  }

  return { questions };
}

export function formatAiTwinQuestionsAsPasteJson(
  questions: readonly AiTwinQuestionItem[]
): string {
  return JSON.stringify(questions, null, 2);
}

/**
 * Thin Demo Adapter: Trả kết quả nháp mẫu an toàn khi chạy Demo Mode (không gọi mạng).
 */
export function buildDemoAiReadingDraft(
  request: AiReadingGradingRequest
): AiReadingGradingDraftResponse {
  const byActivity = new Map<string, AiReadingGradingItemInput[]>();
  for (const item of request.items) {
    const arr = byActivity.get(item.activityId) ?? [];
    arr.push(item);
    byActivity.set(item.activityId, arr);
  }

  const activities: AiReadingActivityDraftResult[] = [];
  for (const [activityId, actItems] of byActivity.entries()) {
    const itemFeedbacks: AiReadingItemDraftResult[] = actItems.map((it) => {
      const hasContent =
        it.kind === 'open_ended'
          ? it.studentAnswer.trim().length >= 3
          : Boolean(
              it.studentEvidence &&
                it.studentEvidence.trim().length >= 10 &&
                (it.kind !== 'remediation_false' ||
                  (it.studentCorrection?.trim().length ?? 0) >= 8)
            );
      if (!hasContent) {
        return {
          item_key: it.itemKey,
          verdict: 'needs_revision',
          comment:
            'Em bổ sung thêm câu trả lời rõ ý hoặc trích dẫn bằng chứng cụ thể từ bài đọc nhé.',
          suggested_rewrite: '',
        };
      }
      if (it.kind !== 'open_ended') {
        return {
          item_key: it.itemKey,
          verdict: 'passed',
          comment:
            'Em đã tìm đúng bằng chứng trong bài đọc và giải thích hợp lý. Làm rất tốt!',
          suggested_rewrite: '',
        };
      }
      return {
        item_key: it.itemKey,
        verdict: 'passed',
        comment:
          'Ý trả lời rõ ràng và bám sát câu hỏi. Thầy/cô ghi nhận sự cố gắng diễn đạt của em!',
        suggested_rewrite: '',
      };
    });

    const passCount = itemFeedbacks.filter((f) => f.verdict === 'passed').length;
    const score =
      itemFeedbacks.length > 0
        ? Math.round((passCount / itemFeedbacks.length) * 10)
        : 10;

    activities.push({
      activity_id: activityId,
      verdict: passCount === itemFeedbacks.length ? 'passed' : 'needs_revision',
      score,
      max_score: 10,
      activity_feedback:
        passCount === itemFeedbacks.length
          ? 'Hoàn thành tốt các câu yêu cầu ở phần này!'
          : 'Có một số ý em cần bổ sung thêm chi tiết từ bài đọc để chặt chẽ hơn nhé.',
      item_feedbacks: itemFeedbacks,
    });
  }

  return {
    overall_feedback: `Rất khen ${request.studentName} đã hoàn thành mục "${request.sectionTitle}"! Em xem lại các góp ý chi tiết từng câu để diễn đạt tự nhiên và chính xác hơn nhé.`,
    activities,
  };
}

/**
 * Thin Demo Adapter: Sinh 2–3 câu hỏi Song sinh mẫu khi chạy Demo Mode.
 */
export function buildDemoAiTwinQuestions(
  request: AiTwinQuestionsRequest
): AiTwinQuestionsResponse {
  const letters: Array<'A' | 'B' | 'C' | 'D'> =
    request.part === 2 ? ['B', 'C', 'A'] : ['B', 'C', 'D'];
  const items: AiTwinQuestionItem[] = [];
  for (let i = 0; i < request.twinCount; i += 1) {
    const correct = letters[i % letters.length];
    items.push({
      part: request.part,
      source_label: `TWIN · P${request.part} · ${request.skillTag} #${i + 1}`,
      passage_text:
        request.part >= 6
          ? `MEMO: All regional branch managers must submit the revised equipment inventory by Friday at 4:00 p.m. Any late updates will delay next quarter's procurement budget.`
          : null,
      audio_script:
        request.part <= 4
          ? `Where will the regional training workshop be held next Thursday?`
          : null,
      question_text:
        request.part === 5
          ? i === 0
            ? 'The logistics coordinator reviewed the customs forms _____ before authorizing the overnight shipment.'
            : i === 1
              ? 'All newly hired laboratory technicians are required to complete safety training _____ to operating the equipment.'
              : 'Because of strong demand, the supplier agreed to extend our _____ pricing agreement for another twelve months.'
          : `[Demo Twin #${i + 1} · ${request.skillTag}] According to the notice, what must branch managers do by Friday afternoon?`,
      options:
        request.part === 2
          ? {
              A: 'Yes, the workshop lasted three hours.',
              B: 'In Conference Room B on the fourth floor.',
              C: 'The trainer confirmed our attendance.',
              D: '',
            }
          : request.part === 5
            ? i === 0
              ? {
                  A: 'careful',
                  B: 'carefully',
                  C: 'carefulness',
                  D: 'care',
                }
            : i === 1
              ? {
                  A: 'advance',
                  B: 'before',
                  C: 'prior',
                  D: 'earlier',
                }
              : {
                  A: 'favor',
                  B: 'favorably',
                  C: 'favoring',
                  D: 'favorable',
                }
            : {
                A: 'Cancel the procurement budget.',
                B: 'Submit the updated equipment inventory.',
                C: 'Hire additional regional staff.',
                D: 'Postpone the Friday deadline.',
              },
      correct_option: correct,
      explanation: `[Demo AI] Kiểm chứng bẫy ${request.skillTag} với ngữ cảnh hoàn toàn mới khác câu gốc. Đáp án (${correct}) phù hợp đúng cấu trúc ngữ pháp/ngữ cảnh.`,
      evidence_sentence:
        request.part >= 6
          ? 'All regional branch managers must submit the revised equipment inventory by Friday at 4:00 p.m.'
          : null,
    });
  }
  return { questions: items };
}

// ============================================================================
// Phase 3: 1-Click AI Extract Reading Activities & Suggested Answer Keys
// ============================================================================

export interface AiExtractReadingActivitiesRequest {
  bookTitle: string;
  sectionTitle: string;
  sectionCategory: ReadingSectionCategory;
  sectionMarkdown: string;
  storyContextExcerpt?: string;
  customHint?: string;
}

export interface AiExtractReadingActivitiesResponse {
  summary_note: string;
  activities: ParsedReadingActivityDraft[];
}

export function stripBase64ImagesForAiPrompt(markdown: string): string {
  return String(markdown ?? '')
    .replace(/!\[([^\]]*)\]\(data:image\/[a-zA-Z0-9.+-]+;base64,[^)]+\)/gi, '[$1]')
    .replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+/gi, '[image-omitted]')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const VALID_AI_READING_ACTIVITY_TYPES: ReadonlySet<ReadingActivityType> = new Set([
  'multi_select',
  'multiple_choice',
  'true_false',
  'fill_word_bank',
  'ordering',
  'matching',
  'inline_choice',
  'text_highlight',
  'short_answer',
  'writing_project',
]);

function normalizeItemExplanations(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = String(k ?? '').trim();
    const cleanVal = String(v ?? '').trim();
    if (cleanKey && cleanVal) {
      out[cleanKey] = cleanVal;
    }
  }
  return out;
}

export function sanitizeAiExtractReadingActivitiesResponse(
  raw: unknown
): AiExtractReadingActivitiesResponse {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const summaryNote =
    typeof obj.summary_note === 'string' && obj.summary_note.trim()
      ? obj.summary_note.trim()
      : 'Đã bóc tách bài tập & đáp án tham khảo bằng AI Co-Pilot.';

  const rawList = Array.isArray(obj.activities) ? obj.activities : [];
  const activities: ParsedReadingActivityDraft[] = [];

  rawList.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
    const item = entry as Record<string, unknown>;
    const rawType = String(item.activity_type ?? 'short_answer').trim() as ReadingActivityType;
    const activityType: ReadingActivityType = VALID_AI_READING_ACTIVITY_TYPES.has(rawType)
      ? rawType
      : 'short_answer';

    const title =
      typeof item.title === 'string' && item.title.trim()
        ? item.title.trim()
        : `Hoạt động ${activities.length + 1}`;
    const instruction =
      typeof item.instruction === 'string' && item.instruction.trim()
        ? item.instruction.trim()
        : 'Answer the questions below.';

    const rawPayload =
      item.payload && typeof item.payload === 'object' && !Array.isArray(item.payload)
        ? (item.payload as Record<string, unknown>)
        : {};
    const rawKey = item.answer_key;
    const rawGrading = String(item.grading_mode ?? '').trim();

    let payload: ReadingActivityPayload;
    let answerKey: ReadingAnswerKey = null;
    let gradingMode: ReadingGradingMode =
      rawGrading === 'manual' ||
      rawGrading === 'teacher_review' ||
      rawGrading === 'opinion_only'
        ? (rawGrading as ReadingGradingMode)
        : 'auto';

    if (activityType === 'multiple_choice') {
      const items: MultipleChoiceItem[] = (
        Array.isArray(rawPayload.items) ? rawPayload.items : []
      )
        .map((it, iIdx) => {
          if (!it || typeof it !== 'object') return null;
          const o = it as Record<string, unknown>;
          const id = String(o.id ?? iIdx + 1).trim();
          const prompt = String(o.prompt ?? o.question ?? o.text ?? '').trim();
          const rawOpts = Array.isArray(o.options) ? o.options : [];
          const options: MultipleChoiceOption[] = rawOpts
            .map((opt, oIdx) => {
              if (typeof opt === 'string') {
                return { id: String.fromCharCode(97 + oIdx), text: opt.trim() };
              }
              if (opt && typeof opt === 'object') {
                const oo = opt as Record<string, unknown>;
                const oid = String(oo.id ?? String.fromCharCode(97 + oIdx))
                  .trim()
                  .toLowerCase();
                const otext = String(oo.text ?? '').trim();
                return oid && otext ? { id: oid, text: otext } : null;
              }
              return null;
            })
            .filter((x): x is MultipleChoiceOption => Boolean(x));
          return id && prompt && options.length >= 2 ? { id, prompt, options } : null;
        })
        .filter((x): x is MultipleChoiceItem => Boolean(x));
      if (items.length === 0) return;
      payload = { items } as MultipleChoicePayload;
      if (rawKey && typeof rawKey === 'object' && !Array.isArray(rawKey)) {
        const keyMap: Record<string, string> = {};
        for (const it of items) {
          const val = (rawKey as Record<string, unknown>)[it.id];
          if (typeof val === 'string' && val.trim()) {
            const low = val.trim().toLowerCase();
            const matchOpt = it.options.find(
              (o) => o.id.toLowerCase() === low || o.text.toLowerCase() === low
            );
            if (matchOpt) keyMap[it.id] = matchOpt.id;
          }
        }
        if (Object.keys(keyMap).length > 0) answerKey = keyMap;
      }
    } else if (activityType === 'true_false') {
      const items = (Array.isArray(rawPayload.items) ? rawPayload.items : [])
        .map((it, iIdx) => {
          if (!it || typeof it !== 'object') return null;
          const o = it as Record<string, unknown>;
          const id = String(o.id ?? iIdx + 1).trim();
          const text = String(o.text ?? '').trim();
          return id && text ? { id, text } : null;
        })
        .filter((x): x is { id: string; text: string } => Boolean(x));
      if (items.length === 0) return;
      payload = { items } as TrueFalsePayload;

      if (rawKey && typeof rawKey === 'object' && !Array.isArray(rawKey)) {
        const keyMap: Record<string, boolean> = {};
        for (const it of items) {
          const val = (rawKey as Record<string, unknown>)[it.id];
          if (typeof val === 'boolean') keyMap[it.id] = val;
          else if (typeof val === 'string') {
            if (/^true$/i.test(val.trim())) keyMap[it.id] = true;
            else if (/^false$/i.test(val.trim())) keyMap[it.id] = false;
          }
        }
        if (Object.keys(keyMap).length > 0) answerKey = keyMap;
      }
    } else if (activityType === 'multi_select') {
      const items = (Array.isArray(rawPayload.items) ? rawPayload.items : [])
        .map((it, iIdx) => {
          if (!it || typeof it !== 'object') return null;
          const o = it as Record<string, unknown>;
          const id = String(o.id ?? iIdx + 1).trim();
          const text = String(o.text ?? '').trim();
          if (!id || !text) return null;
          return {
            id,
            text,
            ...(typeof o.evidence === 'string' && o.evidence.trim()
              ? { evidence: o.evidence.trim() }
              : {}),
            ...(typeof o.correction === 'string' && o.correction.trim()
              ? { correction: o.correction.trim() }
              : {}),
          };
        })
        .filter((x): x is MultiSelectPayload['items'][number] => Boolean(x));
      if (items.length === 0) return;

      const maxSel = Number(rawPayload.max_select);
      const validIds = new Set(items.map((i) => i.id));
      const keyArr = Array.isArray(rawKey)
        ? rawKey.map((v) => String(v).trim()).filter((v) => validIds.has(v))
        : [];
      payload = {
        items,
        ...(Number.isFinite(maxSel) && maxSel > 0 ? { max_select: maxSel } : {}),
        ...(typeof rawPayload.passage === 'string' && rawPayload.passage.trim()
          ? { passage: rawPayload.passage.trim() }
          : {}),
      } as MultiSelectPayload;
      answerKey = keyArr.length > 0 ? keyArr : null;
    } else if (activityType === 'fill_word_bank') {
      const variantRaw = String(rawPayload.variant ?? 'sentence_list');
      const variant =
        variantRaw === 'replace_underlined' || variantRaw === 'cloze_passage'
          ? variantRaw
          : 'sentence_list';
      const wordBank = Array.isArray(rawPayload.word_bank)
        ? rawPayload.word_bank.map((w) => String(w ?? '').trim()).filter(Boolean)
        : [];

      if (variant === 'cloze_passage') {
        const passage = String(rawPayload.passage ?? '').trim();
        if (!passage) return;
        const blankIds = Array.isArray(rawPayload.blank_ids)
          ? rawPayload.blank_ids.map((b) => String(b).trim()).filter(Boolean)
          : Array.from(passage.matchAll(/\{\{(\d+)\}\}/g)).map((m) => m[1]);
        payload = {
          variant: 'cloze_passage',
          reusable: Boolean(rawPayload.reusable),
          word_bank: wordBank,
          passage,
          blank_ids: blankIds,
        } as FillWordBankPayload;
      } else {
        const items = (Array.isArray(rawPayload.items) ? rawPayload.items : [])
          .map((it, iIdx) => {
            if (!it || typeof it !== 'object') return null;
            const o = it as Record<string, unknown>;
            const id = String(o.id ?? iIdx + 1).trim();
            const text = String(o.text ?? '').trim();
            return id && text ? { id, text } : null;
          })
          .filter((x): x is { id: string; text: string } => Boolean(x));
        if (items.length === 0) return;
        payload = {
          variant,
          reusable: Boolean(rawPayload.reusable),
          word_bank: wordBank,
          items,
        } as FillWordBankPayload;
      }

      if (rawKey && typeof rawKey === 'object' && !Array.isArray(rawKey)) {
        const keyMap: Record<string, string> = {};
        for (const [k, v] of Object.entries(rawKey as Record<string, unknown>)) {
          const cleanV = String(v ?? '').trim();
          if (cleanV) keyMap[String(k).trim()] = cleanV;
        }
        if (Object.keys(keyMap).length > 0) answerKey = keyMap;
      }
    } else if (activityType === 'ordering') {
      const items = (Array.isArray(rawPayload.items) ? rawPayload.items : [])
        .map((it, iIdx) => {
          if (!it || typeof it !== 'object') return null;
          const o = it as Record<string, unknown>;
          const id = String(o.id ?? String.fromCharCode(97 + iIdx)).trim();
          const text = String(o.text ?? '').trim();
          if (!id || !text) return null;
          return {
            id,
            label:
              typeof o.label === 'string' && o.label.trim()
                ? o.label.trim()
                : id,
            text,
          };
        })
        .filter((x): x is { id: string; label: string; text: string } =>
          Boolean(x)
        );
      if (items.length === 0) return;
      payload = { items } as OrderingPayload;
      const validIds = new Set(items.map((i) => i.id));
      if (Array.isArray(rawKey)) {
        const ord = rawKey.map((v) => String(v).trim()).filter((v) => validIds.has(v));
        if (ord.length > 0) answerKey = ord;
      }
    } else if (activityType === 'matching') {
      const leftSource = Array.isArray(rawPayload.left_items)
        ? rawPayload.left_items
        : Array.isArray(rawPayload.left)
          ? rawPayload.left
          : [];
      const rightSource = Array.isArray(rawPayload.right_items)
        ? rawPayload.right_items
        : Array.isArray(rawPayload.right)
          ? rawPayload.right
          : [];
      const leftItems = leftSource
        .map((it, iIdx) => {
          if (!it || typeof it !== 'object') return null;
          const o = it as Record<string, unknown>;
          const id = String(o.id ?? iIdx + 1).trim();
          const text = String(o.text ?? '').trim();
          return id && text ? { id, text } : null;
        })
        .filter((x): x is { id: string; text: string } => Boolean(x));
      const rightItems = rightSource
        .map((it, iIdx) => {
          if (!it || typeof it !== 'object') return null;
          const o = it as Record<string, unknown>;
          const id = String(o.id ?? String.fromCharCode(97 + iIdx)).trim();
          const text = String(o.text ?? '').trim();
          return id && text ? { id, text } : null;
        })
        .filter((x): x is { id: string; text: string } => Boolean(x));
      if (leftItems.length === 0 || rightItems.length === 0) return;
      payload = {
        left_items: leftItems,
        right_items: rightItems,
      } as MatchingPayload;

      if (rawKey && typeof rawKey === 'object' && !Array.isArray(rawKey)) {
        const keyMap: Record<string, string> = {};
        for (const [k, v] of Object.entries(rawKey as Record<string, unknown>)) {
          const cleanV = String(v ?? '').trim();
          if (cleanV) keyMap[String(k).trim()] = cleanV;
        }
        if (Object.keys(keyMap).length > 0) answerKey = keyMap;
      }
    } else if (activityType === 'inline_choice') {
      const items = (Array.isArray(rawPayload.items) ? rawPayload.items : [])
        .map((it, iIdx) => {
          if (!it || typeof it !== 'object') return null;
          const o = it as Record<string, unknown>;
          const id = String(o.id ?? iIdx + 1).trim();
          const optsRaw = Array.isArray(o.options) ? o.options : [];
          const optA = String(optsRaw[0] ?? '').trim();
          const optB = String(optsRaw[1] ?? '').trim();
          if (!id || !optA || !optB) return null;
          const rawTpl = String(o.template ?? o.text ?? '').trim();
          const template = rawTpl.includes('{{')
            ? rawTpl
            : rawTpl
              ? `${rawTpl} {{${optA}|${optB}}}`
              : `{{${optA}|${optB}}}`;
          return {
            id,
            template,
            options: [optA, optB] as [string, string],
          };
        })
        .filter((x): x is InlineChoicePayload['items'][number] => Boolean(x));
      if (items.length === 0) return;
      payload = { items } as InlineChoicePayload;

      if (rawKey && typeof rawKey === 'object' && !Array.isArray(rawKey)) {
        const keyMap: Record<string, string> = {};
        for (const [k, v] of Object.entries(rawKey as Record<string, unknown>)) {
          const cleanV = String(v ?? '').trim();
          if (cleanV) keyMap[String(k).trim()] = cleanV;
        }
        if (Object.keys(keyMap).length > 0) answerKey = keyMap;
      }
    } else if (activityType === 'text_highlight') {
      const text = String(rawPayload.text ?? '').trim();
      if (!text) return;
      payload = {
        text,
        ...(typeof rawPayload.target_hint === 'string' && rawPayload.target_hint.trim()
          ? { target_hint: rawPayload.target_hint.trim() }
          : {}),
      } as TextHighlightPayload;
      if (Array.isArray(rawKey)) {
        answerKey = rawKey.map((v) => String(v).trim()).filter(Boolean);
      }
    } else if (activityType === 'writing_project') {
      gradingMode = gradingMode === 'opinion_only' ? 'opinion_only' : 'manual';
      answerKey = null;
      payload = {
        ...(typeof rawPayload.prompt_hint === 'string' && rawPayload.prompt_hint.trim()
          ? { prompt_hint: rawPayload.prompt_hint.trim() }
          : typeof rawPayload.writing_prompt === 'string' && rawPayload.writing_prompt.trim()
            ? { prompt_hint: rawPayload.writing_prompt.trim() }
            : {}),
      } as WritingProjectPayload;
    } else {
      // short_answer
      const questions = (Array.isArray(rawPayload.questions) ? rawPayload.questions : [])
        .map((q, qIdx) => {
          if (!q || typeof q !== 'object') return null;
          const o = q as Record<string, unknown>;
          const id = String(o.id ?? qIdx + 1).trim();
          const prompt = String(o.prompt ?? '').trim();
          if (!id || !prompt) return null;
          return {
            id,
            prompt,
            ...(typeof o.sample_answer === 'string' && o.sample_answer.trim()
              ? { sample_answer: o.sample_answer.trim() }
              : {}),
          };
        })
        .filter((x): x is NonNullable<ShortAnswerPayload['questions']>[number] =>
          Boolean(x)
        );
      gradingMode = gradingMode === 'opinion_only' ? 'opinion_only' : 'manual';
      answerKey = null;
      payload = {
        questions:
          questions.length > 0
            ? questions
            : [{ id: '1', prompt: instruction }],
        ...(typeof rawPayload.reference_note === 'string' && rawPayload.reference_note.trim()
          ? { reference_note: rawPayload.reference_note.trim() }
          : {}),
      } as ShortAnswerPayload;
    }

    if (gradingMode === 'auto' && answerKey === null) {
      gradingMode = 'manual';
    }

    const warnings: string[] = [];
    if (gradingMode === 'auto' && answerKey !== null) {
      warnings.push('Đáp án do AI gợi ý — Thầy/cô kiểm tra lại trước khi lưu.');
    }

    activities.push({
      tempId: `ai-act-${Date.now().toString(36)}-${idx + 1}`,
      sort_order: activities.length + 1,
      title,
      instruction,
      activity_type: activityType,
      grading_mode: gradingMode,
      payload,
      answer_key: answerKey,
      item_explanations: normalizeItemExplanations(item.item_explanations),
      confidence: gradingMode === 'auto' ? 0.85 : 0.9,
      warnings,
      rawBlock: instruction,
    });
  });

  return {
    summary_note: summaryNote,
    activities,
  };
}

/**
 * Thin Demo Adapter: Mô phỏng bóc tách bài tập từ Markdown khi chạy Demo Mode.
 */
export function buildDemoAiExtractReadingActivities(
  request: AiExtractReadingActivitiesRequest
): AiExtractReadingActivitiesResponse {
  const cleanMd = stripBase64ImagesForAiPrompt(request.sectionMarkdown);
  const lines = cleanMd
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const numberedQuestions = lines
    .filter((l) => /^\d+[.)]\s+/.test(l))
    .map((l, idx) => ({
      id: String(idx + 1),
      prompt: l.replace(/^\d+[.)]\s+/, '').trim(),
      sample_answer: '(Gợi ý Demo AI — học sinh trả lời dựa theo nội dung chương truyện.)',
    }));

  const demoMcq = extractMultipleChoiceQuestions(lines);
  if (demoMcq && demoMcq.items.length >= 1) {
    const fallbackKey: Record<string, string> = {};
    demoMcq.items.forEach((it) => {
      fallbackKey[it.id] = demoMcq.answerKey[it.id] ?? it.options[0]?.id ?? 'a';
    });
    return {
      summary_note: `[Demo AI] Tách được 1 bài Trắc nghiệm (${demoMcq.items.length} câu A/B/C/D) từ "${request.sectionTitle}".`,
      activities: [
        {
          tempId: `demo-ai-${Date.now().toString(36)}-1`,
          sort_order: 1,
          title: `${request.sectionTitle} • Trắc nghiệm`,
          instruction: 'Choose the best answer (A, B, or C).',
          activity_type: 'multiple_choice',
          grading_mode: 'auto',
          payload: { items: demoMcq.items },
          answer_key: fallbackKey,
          item_explanations: {},
          confidence: 0.9,
          warnings: demoMcq.hasExplicitKey
            ? []
            : ['Đáp án do AI gợi ý — Thầy/cô kiểm tra lại trước khi lưu.'],
          rawBlock: cleanMd.slice(0, 400),
        },
      ],
    };
  }

  if (/true\s*(?:or|\/)\s*false/i.test(cleanMd) && numberedQuestions.length >= 2) {
    const tfItems = numberedQuestions.map((q) => ({ id: q.id, text: q.prompt }));
    const tfKey: Record<string, boolean> = {};
    tfItems.forEach((it, idx) => {
      tfKey[it.id] = idx % 2 === 0;
    });
    return {
      summary_note: `[Demo AI] Tách được 1 bài True/False (${tfItems.length} câu) từ "${request.sectionTitle}".`,
      activities: [
        {
          tempId: `demo-ai-${Date.now().toString(36)}-1`,
          sort_order: 1,
          title: `${request.sectionTitle} • True / False`,
          instruction: 'Are the sentences true or false?',
          activity_type: 'true_false',
          grading_mode: 'auto',
          payload: { items: tfItems },
          answer_key: tfKey,
          item_explanations: {},
          confidence: 0.85,
          warnings: ['Đáp án do AI gợi ý — Thầy/cô kiểm tra lại trước khi lưu.'],
          rawBlock: cleanMd.slice(0, 400),
        },
      ],
    };
  }

  return {
    summary_note: `[Demo AI] Đã chuyển nội dung "${request.sectionTitle}" thành 1 hoạt động trả lời mở.`,
    activities: [
      {
        tempId: `demo-ai-${Date.now().toString(36)}-1`,
        sort_order: 1,
        title: `${request.sectionTitle} • Hoạt động đọc hiểu`,
        instruction:
          lines.find((l) => /\?$/.test(l) || /^(think|read|answer)/i.test(l)) ??
          'Answer the questions based on the story.',
        activity_type: 'short_answer',
        grading_mode: 'manual',
        payload: {
          questions:
            numberedQuestions.length > 0
              ? numberedQuestions
              : [
                  {
                    id: '1',
                    prompt:
                      lines.find((l) => /\?$/.test(l)) ??
                      `What happens in "${request.sectionTitle}"?`,
                    sample_answer: 'Students’ own answers based on the chapter.',
                  },
                ],
        },
        answer_key: null,
        item_explanations: {},
        confidence: 0.9,
        warnings: [],
        rawBlock: cleanMd.slice(0, 400),
      },
    ],
  };
}

export interface AiClassifyReadingStructureSectionInput {
  tempId: string;
  title: string;
  wordCount: number;
  excerpt: string;
}

export interface AiClassifyReadingStructureRequest {
  bookTitle: string;
  sections: AiClassifyReadingStructureSectionInput[];
}

export interface AiClassifyReadingStructureItem {
  tempId: string;
  intent: SectionPedagogicalIntent;
  reason: string;
}

export interface AiClassifyReadingStructureResponse {
  items: AiClassifyReadingStructureItem[];
}

const VALID_INTENTS: ReadonlySet<SectionPedagogicalIntent> = new Set([
  'metadata_skip',
  'read_only_reference',
  'story_chapter',
  'exercise_block',
]);

export function stripMarkdownImagesForAiExcerpt(
  raw: string,
  maxLen = 280
): string {
  const cleaned = stripBase64ImagesForAiPrompt(String(raw ?? ''))
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/<img\b[^>]*>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, maxLen);
}

export function compactSectionIdsForAiRequest(
  sections: ReadonlyArray<AiClassifyReadingStructureSectionInput>
): {
  compacted: AiClassifyReadingStructureSectionInput[];
  aliasToOriginal: Map<string, string>;
  originalIds: Set<string>;
} {
  const aliasToOriginal = new Map<string, string>();
  const originalIds = new Set<string>();
  const compacted = sections.map((sec, idx) => {
    const originalId = String(sec.tempId ?? '').trim();
    const alias = `S${idx + 1}`;
    if (originalId) {
      aliasToOriginal.set(alias.toLowerCase(), originalId);
      originalIds.add(originalId);
    }
    return {
      ...sec,
      tempId: alias,
      excerpt: stripMarkdownImagesForAiExcerpt(sec.excerpt, 280),
    };
  });
  return { compacted, aliasToOriginal, originalIds };
}

export function restoreCompactSectionIdsFromAiResponse(
  items: ReadonlyArray<AiClassifyReadingStructureItem>,
  aliasToOriginal: ReadonlyMap<string, string>,
  originalIds: ReadonlySet<string>
): AiClassifyReadingStructureItem[] {
  const restored: AiClassifyReadingStructureItem[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const rawId = String(item.tempId ?? '').trim();
    if (!rawId) continue;
    const mapped =
      aliasToOriginal.get(rawId.toLowerCase()) ??
      (originalIds.has(rawId) ? rawId : '');
    if (!mapped || seen.has(mapped)) continue;
    seen.add(mapped);
    restored.push({
      ...item,
      tempId: mapped,
    });
  }
  return restored;
}

export function sanitizeAiClassifyReadingStructureResponse(
  raw: unknown
): AiClassifyReadingStructureResponse {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: AiClassifyReadingStructureItem[] = [];
  const seen = new Set<string>();

  for (const row of rawItems) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const tempId = String(rec.tempId ?? '').trim();
    const rawIntent = String(rec.intent ?? '').trim() as SectionPedagogicalIntent;
    if (!tempId || seen.has(tempId) || !VALID_INTENTS.has(rawIntent)) continue;
    seen.add(tempId);
    items.push({
      tempId,
      intent: rawIntent,
      reason: String(rec.reason ?? '').trim().slice(0, 120),
    });
  }

  return { items };
}

export function buildDemoAiClassifyReadingStructure(
  req: AiClassifyReadingStructureRequest
): AiClassifyReadingStructureResponse {
  const items: AiClassifyReadingStructureItem[] = req.sections.map((sec) => {
    const intent = classifySectionPedagogicalIntent({
      title: sec.title,
      category: 'chapter_check',
      content_markdown: sec.excerpt,
      activities: [],
    });
    const reason =
      intent === 'metadata_skip'
        ? 'Thông tin bìa / bản quyền / tác giả'
        : intent === 'read_only_reference'
          ? 'Mục giới thiệu / chỉ đọc'
          : intent === 'exercise_block'
            ? 'Khối câu hỏi & bài tập'
            : 'Chương truyện chính';
    return {
      tempId: sec.tempId,
      intent,
      reason,
    };
  });
  return { items };
}

// ----------------------------------------------------------------------------
// Reading Audio Auto-Matching (10s Opening Analysis + Track/Chapter Count Rules)
// ----------------------------------------------------------------------------

export interface AiMatchAudioSectionInput {
  id: string;
  title: string;
  sortOrder: number;
  isStoryChapter: boolean;
  excerpt: string;
  /** Nếu giáo viên đã gắn thủ công file cho mục này, AI giữ nguyên và dùng làm mỏ neo */
  alreadyMatchedAudioName?: string;
}

export interface AiMatchAudioActivityInput {
  id: string;
  sectionId: string;
  title: string;
  instruction: string;
  alreadyMatchedAudioName?: string;
}

export interface AiMatchAudioTrackInput {
  trackIndex: number;
  name: string;
  url: string;
}

export interface AiMatchReadingAudioRequest {
  bookTitle: string;
  totalTrackCount: number;
  storyChapterCount: number;
  skipExtraIntroFile: boolean;
  manualAnchorsSummary?: string[];
  sections: AiMatchAudioSectionInput[];
  activities: AiMatchAudioActivityInput[];
  tracks: AiMatchAudioTrackInput[];
}

export type AiAudioTargetType =
  | 'section'
  | 'activity'
  | 'intro_skip'
  | 'unmatched';

export interface AiMatchReadingAudioItem {
  trackIndex: number;
  transcriptSnippet: string;
  targetType: AiAudioTargetType;
  targetId: string;
  confidence: number;
  reason: string;
}

export interface AiMatchReadingAudioResponse {
  matches: AiMatchReadingAudioItem[];
}

export function compactAudioContextIdsForAiRequest(
  sections: ReadonlyArray<AiMatchAudioSectionInput>,
  activities: ReadonlyArray<AiMatchAudioActivityInput>
): {
  compactedSections: AiMatchAudioSectionInput[];
  compactedActivities: AiMatchAudioActivityInput[];
  sectionAliasToOriginal: Map<string, string>;
  activityAliasToOriginal: Map<string, string>;
  originalSectionIds: Set<string>;
  originalActivityIds: Set<string>;
} {
  const sectionAliasToOriginal = new Map<string, string>();
  const sectionOriginalToAlias = new Map<string, string>();
  const originalSectionIds = new Set<string>();

  const compactedSections = sections.map((sec, idx) => {
    const alias = `S${idx + 1}`;
    const orig = String(sec.id ?? '').trim();
    if (orig) {
      sectionAliasToOriginal.set(alias.toLowerCase(), orig);
      sectionOriginalToAlias.set(orig, alias);
      originalSectionIds.add(orig);
    }
    return {
      ...sec,
      id: alias,
      excerpt: stripMarkdownImagesForAiExcerpt(sec.excerpt, 260),
    };
  });

  const activityAliasToOriginal = new Map<string, string>();
  const originalActivityIds = new Set<string>();
  const compactedActivities = activities.map((act, idx) => {
    const alias = `A${idx + 1}`;
    const orig = String(act.id ?? '').trim();
    if (orig) {
      activityAliasToOriginal.set(alias.toLowerCase(), orig);
      originalActivityIds.add(orig);
    }
    return {
      ...act,
      id: alias,
      sectionId: sectionOriginalToAlias.get(act.sectionId) ?? act.sectionId,
      title: String(act.title ?? '').slice(0, 120),
      instruction: String(act.instruction ?? '').slice(0, 200),
    };
  });

  return {
    compactedSections,
    compactedActivities,
    sectionAliasToOriginal,
    activityAliasToOriginal,
    originalSectionIds,
    originalActivityIds,
  };
}

const VALID_AUDIO_TARGET_TYPES: ReadonlySet<AiAudioTargetType> = new Set([
  'section',
  'activity',
  'intro_skip',
  'unmatched',
]);

export function sanitizeAiMatchReadingAudioResponse(
  raw: unknown
): AiMatchReadingAudioResponse {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawMatches = Array.isArray(obj.matches) ? obj.matches : [];
  const matches: AiMatchReadingAudioItem[] = [];
  const seenTracks = new Set<number>();

  for (const row of rawMatches) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const trackIndex = Math.round(Number(rec.trackIndex));
    if (!Number.isFinite(trackIndex) || trackIndex < 0 || seenTracks.has(trackIndex)) {
      continue;
    }
    seenTracks.add(trackIndex);
    const rawType = String(rec.targetType ?? 'unmatched').trim() as AiAudioTargetType;
    const targetType = VALID_AUDIO_TARGET_TYPES.has(rawType) ? rawType : 'unmatched';
    const rawConf = Number(rec.confidence ?? 0.5);
    matches.push({
      trackIndex,
      transcriptSnippet: String(rec.transcriptSnippet ?? '').trim().slice(0, 240),
      targetType,
      targetId: String(rec.targetId ?? '').trim(),
      confidence: Number.isFinite(rawConf)
        ? Math.max(0, Math.min(1, rawConf))
        : 0.5,
      reason: String(rec.reason ?? '').trim().slice(0, 160),
    });
  }

  return { matches };
}

export function restoreAudioContextIdsFromAiResponse(
  items: ReadonlyArray<AiMatchReadingAudioItem>,
  sectionAliasToOriginal: ReadonlyMap<string, string>,
  activityAliasToOriginal: ReadonlyMap<string, string>,
  originalSectionIds: ReadonlySet<string>,
  originalActivityIds: ReadonlySet<string>
): AiMatchReadingAudioItem[] {
  return items.map((item) => {
    if (item.targetType === 'section') {
      const mapped =
        sectionAliasToOriginal.get(item.targetId.toLowerCase()) ??
        (originalSectionIds.has(item.targetId) ? item.targetId : '');
      return {
        ...item,
        targetType: mapped ? 'section' : 'unmatched',
        targetId: mapped,
      };
    }
    if (item.targetType === 'activity') {
      const mapped =
        activityAliasToOriginal.get(item.targetId.toLowerCase()) ??
        (originalActivityIds.has(item.targetId) ? item.targetId : '');
      return {
        ...item,
        targetType: mapped ? 'activity' : 'unmatched',
        targetId: mapped,
      };
    }
    return item;
  });
}

export function buildDemoAiMatchReadingAudio(
  req: AiMatchReadingAudioRequest
): AiMatchReadingAudioResponse {
  const existingSectionUrls: Record<string, string> = {};
  for (const s of req.sections) {
    if (s.alreadyMatchedAudioName?.trim()) {
      existingSectionUrls[s.id] = `__anchored__:${s.alreadyMatchedAudioName.trim()}`;
    }
  }
  const existingActivityUrls: Record<string, string> = {};
  for (const a of req.activities) {
    if (a.alreadyMatchedAudioName?.trim()) {
      existingActivityUrls[a.id] = `__anchored__:${a.alreadyMatchedAudioName.trim()}`;
    }
  }

  const autoRes = autoMatchAudioUrlsToSections(
    req.sections.map((s) => ({
      id: s.id,
      title: s.title,
      category: s.isStoryChapter ? 'chapter_check' : 'pre_reading',
      word_count: s.isStoryChapter ? 200 : 30,
      content_markdown: s.excerpt,
    })),
    req.tracks.map((t) => ({ name: t.name, url: t.url })),
    req.activities.map((a) => ({
      id: a.id,
      section_id: a.sectionId,
      title: a.title,
      instruction: a.instruction,
    })),
    {
      skipExtraLeadingIntroFile: req.skipExtraIntroFile,
      bookTitle: req.bookTitle,
      existingSectionUrls,
      existingActivityUrls,
    }
  );

  const sectionByUrl = new Map<string, { sectionId: string; reason: string }>();
  for (const d of autoRes.matchedDetails) {
    sectionByUrl.set(d.url, { sectionId: d.sectionId, reason: d.reason });
  }
  const actByUrl = new Map<string, { activityId: string; reason: string }>();
  for (const d of autoRes.matchedActivityDetails) {
    actByUrl.set(d.url, { activityId: d.activityId, reason: d.reason });
  }

  return {
    matches: req.tracks.map((t) => {
      const secHit = sectionByUrl.get(t.url);
      if (secHit) {
        return {
          trackIndex: t.trackIndex,
          transcriptSnippet: '',
          targetType: 'section',
          targetId: secHit.sectionId,
          confidence: 0.88,
          reason: secHit.reason,
        };
      }
      const actHit = actByUrl.get(t.url);
      if (actHit) {
        return {
          trackIndex: t.trackIndex,
          transcriptSnippet: '',
          targetType: 'activity',
          targetId: actHit.activityId,
          confidence: 0.86,
          reason: actHit.reason,
        };
      }
      if (autoRes.skippedIntroCandidate?.url === t.url) {
        return {
          trackIndex: t.trackIndex,
          transcriptSnippet: '',
          targetType: 'intro_skip',
          targetId: '',
          confidence: 0.85,
          reason: autoRes.skippedIntroCandidate.reason,
        };
      }
      return {
        trackIndex: t.trackIndex,
        transcriptSnippet: '',
        targetType: 'unmatched',
        targetId: '',
        confidence: 0,
        reason: 'Chưa khớp tự động — cần gắn thủ công hoặc kiểm tra trên Live AI.',
      };
    }),
  };
}

// ============================================================================
// TEACHER AI CO-PILOT v2: WRITING, VIDEO WORKSHEET & STREAMING STUDENT REPORT
// ============================================================================

export interface AiWritingGradingRequest {
  taskTitle: string;
  taskType: string;
  track: string;
  promptText: string;
  rubricText?: string;
  minWords: number;
  studentName: string;
  draftText: string;
  availableTagCodes: string[];
}

export interface AiWritingSuggestedAnnotation {
  quote: string;
  tag_code: string;
  comment: string;
  better_suggestion: string;
  must_fix: boolean;
}

export interface AiWritingGradingDraftResponse {
  criteria_scores: {
    task_achievement: number;
    coherence_cohesion: number;
    lexical_resource: number;
    grammar_accuracy: number;
    overall_band: number;
    scale_10_score?: number;
  };
  overall_feedback: string;
  sample_upgrade_text: string;
  suggested_annotations: AiWritingSuggestedAnnotation[];
}

function clampIeltsHalfBand(raw: unknown, fallback = 6.0): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(0, Math.min(9, n));
  return Math.round(clamped * 2) / 2;
}

export function sanitizeAiWritingGradingResponse(
  raw: unknown,
  availableTagCodes: readonly string[]
): AiWritingGradingDraftResponse {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const scObj =
    obj.criteria_scores && typeof obj.criteria_scores === 'object'
      ? (obj.criteria_scores as Record<string, unknown>)
      : {};

  const ta = clampIeltsHalfBand(scObj.task_achievement, 6.0);
  const cc = clampIeltsHalfBand(scObj.coherence_cohesion, 6.0);
  const lr = clampIeltsHalfBand(scObj.lexical_resource, 6.0);
  const ga = clampIeltsHalfBand(scObj.grammar_accuracy, 6.0);
  const avg = Math.round(((ta + cc + lr + ga) / 4) * 2) / 2;
  const overall = clampIeltsHalfBand(scObj.overall_band, avg);

  const rawScale10 = Number(scObj.scale_10_score);
  const scale10 =
    Number.isFinite(rawScale10) && rawScale10 >= 0 && rawScale10 <= 10
      ? Math.round(rawScale10 * 4) / 4
      : undefined;

  const validTags = new Set(
    availableTagCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)
  );
  const fallbackTag = availableTagCodes[0]?.trim().toUpperCase() || 'GRM';

  const rawAnns = Array.isArray(obj.suggested_annotations) ? obj.suggested_annotations : [];
  const suggested_annotations: AiWritingSuggestedAnnotation[] = [];
  for (const item of rawAnns.slice(0, 10)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const quote = String(rec.quote ?? '').trim().slice(0, 260);
    if (!quote) continue;
    const rawTag = String(rec.tag_code ?? '').trim().toUpperCase();
    const tag_code = validTags.size === 0 || validTags.has(rawTag) ? rawTag || fallbackTag : fallbackTag;
    suggested_annotations.push({
      quote,
      tag_code,
      comment: String(rec.comment ?? '').trim().slice(0, 420),
      better_suggestion: String(rec.better_suggestion ?? '').trim().slice(0, 420),
      must_fix: rec.must_fix !== false,
    });
  }

  return {
    criteria_scores: {
      task_achievement: ta,
      coherence_cohesion: cc,
      lexical_resource: lr,
      grammar_accuracy: ga,
      overall_band: overall,
      ...(scale10 !== undefined ? { scale_10_score: scale10 } : {}),
    },
    overall_feedback: String(obj.overall_feedback ?? '').trim().slice(0, 2000),
    sample_upgrade_text: String(obj.sample_upgrade_text ?? '').trim().slice(0, 2000),
    suggested_annotations,
  };
}

export function buildDemoAiWritingDraft(
  req: AiWritingGradingRequest
): AiWritingGradingDraftResponse {
  const words = req.draftText.trim().split(/\s+/).filter(Boolean).length;
  const meetsLen = words >= Math.max(40, req.minWords * 0.8);
  const ta = meetsLen ? 6.5 : 5.5;
  const cc = 6.0;
  const lr = 6.0;
  const ga = 6.0;
  const overall = Math.round(((ta + cc + lr + ga) / 4) * 2) / 2;
  const firstSentence =
    req.draftText
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .find((s) => s.length >= 18) ?? req.draftText.trim().slice(0, 120);

  return {
    criteria_scores: {
      task_achievement: ta,
      coherence_cohesion: cc,
      lexical_resource: lr,
      grammar_accuracy: ga,
      overall_band: overall,
      ...(req.track === 'thptqg' ? { scale_10_score: meetsLen ? 7.75 : 6.75 } : {}),
    },
    overall_feedback: `[Demo AI Draft] Bài viết của ${req.studentName} (${words} từ) trả lời đúng hướng đề "${req.taskTitle}". Giáo viên nên kiểm tra thêm mạch liên kết giữa các đoạn và nâng cấp từ vựng học thuật trước khi chốt điểm.`,
    sample_upgrade_text:
      'While convenience is a major driver of modern habits, long-term sustainability requires deliberate institutional policies alongside individual responsibility.',
    suggested_annotations: firstSentence
      ? [
          {
            quote: firstSentence.slice(0, 140),
            tag_code: req.availableTagCodes[0] || 'LEX',
            comment: 'Câu mở đầu rõ ý nhưng có thể nâng cấp cấu trúc học thuật hơn (Demo AI gợi ý).',
            better_suggestion: 'Diễn đạt lại bằng mệnh đề nhượng bộ (While / Although...) để tăng điểm GRA & LR.',
            must_fix: true,
          },
        ]
      : [],
  };
}

export interface AiVideoWorksheetGradingItemInput {
  index: number;
  question: string;
  studentAnswer: string;
  referenceAnswer?: string;
}

export interface AiVideoWorksheetGradingRequest {
  worksheetTitle: string;
  teacherGuidance?: string;
  studentName: string;
  items: AiVideoWorksheetGradingItemInput[];
}

export interface AiVideoWorksheetGradingItemResult {
  index: number;
  status: 'correct' | 'partial' | 'incorrect';
  note: string;
}

export interface AiVideoWorksheetGradingDraftResponse {
  overall_feedback: string;
  items: AiVideoWorksheetGradingItemResult[];
}

export function sanitizeAiVideoWorksheetGradingResponse(
  raw: unknown,
  validIndexes: ReadonlySet<number>
): AiVideoWorksheetGradingDraftResponse {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const seen = new Set<number>();
  const items: AiVideoWorksheetGradingItemResult[] = [];

  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const idx = Math.round(Number(rec.index));
    if (!Number.isFinite(idx) || !validIndexes.has(idx) || seen.has(idx)) continue;
    seen.add(idx);
    const rawStatus = String(rec.status ?? '').trim().toLowerCase();
    const status: 'correct' | 'partial' | 'incorrect' =
      rawStatus === 'correct' || rawStatus === 'partial' || rawStatus === 'incorrect'
        ? rawStatus
        : 'partial';
    items.push({
      index: idx,
      status,
      note: String(rec.note ?? '').trim().slice(0, 480),
    });
  }

  return {
    overall_feedback: String(obj.overall_feedback ?? '').trim().slice(0, 1500),
    items,
  };
}

export function buildDemoAiVideoWorksheetDraft(
  req: AiVideoWorksheetGradingRequest
): AiVideoWorksheetGradingDraftResponse {
  return {
    overall_feedback: `[Demo AI Draft] ${req.studentName} đã hoàn thành ${req.items.length} câu tự luận cho phiếu "${req.worksheetTitle}". Thầy/cô vui lòng rà soát lại các câu đánh dấu Một phần/Chưa đạt trước khi xác nhận.`,
    items: req.items.map((it) => {
      const ansLen = it.studentAnswer.trim().length;
      const status: 'correct' | 'partial' | 'incorrect' =
        ansLen >= 25 ? 'correct' : ansLen >= 8 ? 'partial' : 'incorrect';
      return {
        index: it.index,
        status,
        note:
          status === 'correct'
            ? 'Ý trả lời khá đầy đủ, đúng trọng tâm câu hỏi.'
            : status === 'partial'
              ? 'Có ý đúng nhưng cần bổ sung chi tiết từ video/văn bản.'
              : 'Câu trả lời quá ngắn hoặc bỏ trống, cần học viên bổ sung.',
      };
    }),
  };
}

export interface AiStudentReportSynthesisRequest {
  studentName: string;
  reportMarkdown: string;
  focusInstruction?: string;
}

export interface AiStudentReportSynthesisResponse {
  coaching_markdown: string;
  parent_summary: string;
  next_session_plan: string[];
}

export function sanitizeAiStudentReportSynthesisResponse(
  raw: unknown
): AiStudentReportSynthesisResponse {
  if (typeof raw === 'string') {
    return {
      coaching_markdown: raw.trim().slice(0, 12_000),
      parent_summary: '',
      next_session_plan: [],
    };
  }
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const plan = Array.isArray(obj.next_session_plan)
    ? obj.next_session_plan
        .map((x) => String(x ?? '').trim().slice(0, 260))
        .filter(Boolean)
        .slice(0, 10)
    : [];
  return {
    coaching_markdown: String(obj.coaching_markdown ?? '').trim().slice(0, 12_000),
    parent_summary: String(obj.parent_summary ?? '').trim().slice(0, 2000),
    next_session_plan: plan,
  };
}

export function buildDemoAiStudentReportSynthesis(
  req: AiStudentReportSynthesisRequest
): AiStudentReportSynthesisResponse {
  const coaching_markdown = [
    `## Nhận xét tổng hợp & Giáo án 1-1 cho ${req.studentName} (Demo AI)`,
    '',
    '### 1. Điểm mạnh nổi bật',
    '- Học viên duy trì tương tác trên nền tảng Fluency Coach và có dữ liệu chẩn đoán rõ ràng theo từng kỹ năng.',
    '',
    '### 2. Nút thắt cần tháo gỡ ngay buổi tới',
    '- Khóa các câu sai tái phạm trong Error Bank trước khi tăng độ khó đề mới.',
    '- Giữ nhịp ôn từ vựng SRS hàng ngày (ưu tiên chiều Việt → Anh) để tránh dồn nợ thẻ.',
    '',
    '### 3. Gợi ý cấu trúc buổi học kế tiếp',
    '1. **10 phút đầu:** Chữa 3–5 câu bẫy trọng tâm và yêu cầu học viên tự giải thích lại lý do.',
    '2. **25 phút giữa:** Luyện tập có định giờ trên kỹ năng yếu nhất (Nghe/Đọc/Viết).',
    '3. **10 phút cuối:** Chốt 10 từ khóa trọng tâm và giao bài tập Đọc mở rộng / Video phù hợp.',
  ].join('\n');

  return {
    coaching_markdown,
    parent_summary: `Tóm tắt tiến độ ${req.studentName}: Học viên đang bám lộ trình tốt, tuần tới sẽ tập trung khóa lỗi sai lặp lại và giữ đều nhịp ôn từ vựng hàng ngày.`,
    next_session_plan: [
      '10p: Chữa 3–5 câu lỗi trọng tâm trong Error Bank',
      '25p: Luyện kỹ năng yếu nhất theo đúng áp lực thời gian',
      '10p: Chốt từ vựng SRS & giao bài tập giữ nhịp',
    ],
  };
}
