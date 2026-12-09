import { getTagLabel } from '../constants/errorTaxonomy';
import {
  getMultiSelectRemediationAnswerKey,
  isManualReadingGradingMode,
  type ErrorBankRecord,
  type ErrorTagId,
  type MultiSelectPayload,
  type ReadingActivityRecord,
  type ReadingManualEvaluationEntry,
  type ReadingManualVerdict,
  type ReadingSectionRecord,
  type ReadingSubmissionRecord,
  type ReadingTeacherItemNotesMap,
  type ShortAnswerPayload,
  type ShortAnswerStudentResponse,
  type StudentRecord,
  type ToeicPart,
  type WritingProjectPayload,
  type WritingProjectStudentResponse,
} from '../types';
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
