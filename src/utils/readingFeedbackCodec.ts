import type {
  ReadingActivityRecord,
  ReadingQuestionFeedbackEntry,
  ReadingSubmissionRecord,
  ReadingTeacherItemNotesMap,
  ReadingWorkflowMeta,
  ShortAnswerPayload,
  ShortAnswerStudentResponse,
  WritingProjectStudentResponse,
} from '../types/reading';

import { parseReadingSourceCitations } from './readingSourceCitations';

export interface ReadingErrorChipDef {
  id: string;
  label: string;
  quickComment: string;
  tone: 'error' | 'praise';
}

export const READING_ERROR_CHIPS: readonly ReadingErrorChipDef[] = [
  {
    id: 'missing_be',
    label: 'Thiếu động từ to be',
    quickComment: 'Chú ý thêm đầy đủ động từ "to be" (am/is/are/was/were) trước tính từ hoặc V-ing.',
    tone: 'error',
  },
  {
    id: 'articles',
    label: 'Mạo từ (a/an/the)',
    quickComment: 'Kiểm tra lại mạo từ a/an/the hoặc tính từ sở hữu trước danh từ đếm được số ít.',
    tone: 'error',
  },
  {
    id: 'verb_tense',
    label: 'Chia thì động từ',
    quickComment: 'Chú ý chia đúng thì của động từ cho khớp với ngữ cảnh thời gian của câu.',
    tone: 'error',
  },
  {
    id: 'sentence_structure',
    label: 'Cấu trúc câu',
    quickComment: 'Kiểm tra lại trật tự Chủ ngữ + Động từ và liên từ nối hai vế câu.',
    tone: 'error',
  },
  {
    id: 'capitalization_punct',
    label: 'Viết hoa & Dấu câu',
    quickComment: 'Nhớ viết hoa chữ cái đầu câu, đại từ "I" và thêm dấu phẩy/dấu chấm đúng chỗ.',
    tone: 'error',
  },
  {
    id: 'spelling_vocab',
    label: 'Chính tả / Từ vựng',
    quickComment: 'Rà lại chính tả và chọn từ tự nhiên hơn trong ngữ cảnh bài đọc.',
    tone: 'error',
  },
  {
    id: 'great_idea',
    label: '🌟 Ý tưởng rất tốt',
    quickComment: 'Ý tưởng trả lời rất hay, đúng trọng tâm và có suy nghĩ riêng!',
    tone: 'praise',
  },
] as const;

export const READING_WORKFLOW_META_KEY = '__meta_workflow';

export function makeQuestionFeedbackKey(
  activityId: string,
  itemKey: string | number
): string {
  return `__q__${activityId}__${String(itemKey)}`;
}

/**
 * Đọc nhận xét chung cấp Exercise (tương thích 100% chuỗi cũ `teacher_item_notes[activityId]`).
 */
export function getActivityGeneralNote(
  notes: ReadingTeacherItemNotesMap | null | undefined,
  activityId: string
): string {
  if (!notes) return '';
  const raw = notes[activityId];
  if (typeof raw === 'string') return raw;
  return '';
}

function parseQuestionEntry(raw: unknown): ReadingQuestionFeedbackEntry | null {
  if (!raw) return null;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('{')) return { comment: trimmed };
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return { comment: trimmed };
    }
  }
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
    return null;
  }
  const rec = obj as Record<string, unknown>;
  const entry: ReadingQuestionFeedbackEntry = {
    ...(Array.isArray(rec.source_citations) ? { source_citations: parseReadingSourceCitations(rec.source_citations) } : {}),
    comment: typeof rec.comment === 'string' ? rec.comment : undefined,
    corrected_sentence:
      typeof rec.corrected_sentence === 'string' ? rec.corrected_sentence : undefined,
    error_chips: Array.isArray(rec.error_chips)
      ? rec.error_chips.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : undefined,
    redo_required: typeof rec.redo_required === 'boolean' ? rec.redo_required : undefined,
    original_snapshot:
      typeof rec.original_snapshot === 'string' ? rec.original_snapshot : undefined,
  };
  const hasContent = Boolean(
    (entry.source_citations?.length ?? 0) > 0 ||
      entry.comment?.trim() ||
      entry.corrected_sentence?.trim() ||
      (entry.error_chips && entry.error_chips.length > 0) ||
      entry.redo_required
  );
  return hasContent ? entry : null;
}

export function getQuestionFeedback(
  notes: ReadingTeacherItemNotesMap | null | undefined,
  activityId: string,
  itemKey: string,
  fallbackIndex?: number
): ReadingQuestionFeedbackEntry | null {
  if (!notes) return null;
  const cleanKey = String(itemKey ?? '').trim();
  if (cleanKey) {
    return parseQuestionEntry(notes[makeQuestionFeedbackKey(activityId, cleanKey)]);
  }
  if (typeof fallbackIndex === 'number') {
    return parseQuestionEntry(notes[makeQuestionFeedbackKey(activityId, fallbackIndex)]);
  }
  return null;
}

export function setQuestionFeedback(
  notes: ReadingTeacherItemNotesMap | null | undefined,
  activityId: string,
  itemKey: string,
  patch: Partial<ReadingQuestionFeedbackEntry>
): ReadingTeacherItemNotesMap {
  const next: ReadingTeacherItemNotesMap = { ...(notes ?? {}) };
  const key = makeQuestionFeedbackKey(activityId, itemKey);
  const existing = getQuestionFeedback(next, activityId, itemKey) ?? {};
  const merged: ReadingQuestionFeedbackEntry = {
    ...existing,
    ...patch,
  };

  if (patch.source_citations !== undefined) merged.source_citations = parseReadingSourceCitations(patch.source_citations);
  const hasContent = Boolean(
    (merged.source_citations?.length ?? 0) > 0 ||
    merged.comment?.trim() ||
      merged.corrected_sentence?.trim() ||
      (merged.error_chips && merged.error_chips.length > 0) ||
      merged.redo_required
  );

  if (!hasContent) {
    delete next[key];
  } else {
    next[key] = merged;
  }
  return next;
}

export function questionRequiresReadingRedo(notes: ReadingTeacherItemNotesMap | null | undefined, activityId: string, itemKey: string, fallbackIndex?: number): boolean {
  const question = getQuestionFeedback(notes, activityId, itemKey, fallbackIndex);
  if (!question) return false;
  const explicitTargets = Object.entries(notes ?? {}).some(([key, raw]) => key.startsWith('__q__') && parseQuestionEntry(raw)?.redo_required === true);
  if (explicitTargets) return question.redo_required === true;
  return Boolean(question.redo_required || question.corrected_sentence?.trim() || question.comment?.trim() || question.error_chips?.length);
}

export function getReadingWorkflowMeta(
  notes: ReadingTeacherItemNotesMap | null | undefined
): ReadingWorkflowMeta | null {
  if (!notes) return null;
  let raw = notes[READING_WORKFLOW_META_KEY];
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.redo_required !== 'boolean') return null;
  return {
    redo_required: rec.redo_required,
    requested_at: typeof rec.requested_at === 'string' ? rec.requested_at : undefined,
    resolved_at: typeof rec.resolved_at === 'string' ? rec.resolved_at : undefined,
  };
}

export function setReadingWorkflowMeta(
  notes: ReadingTeacherItemNotesMap | null | undefined,
  meta: ReadingWorkflowMeta
): ReadingTeacherItemNotesMap {
  return {
    ...(notes ?? {}),
    [READING_WORKFLOW_META_KEY]: meta,
  };
}

export function isSubmissionRedoPendingForStudent(
  sub: Pick<ReadingSubmissionRecord, 'status' | 'teacher_item_notes'> | null | undefined
): boolean {
  if (!sub || sub.status !== 'reviewed') return false;
  return Boolean(getReadingWorkflowMeta(sub.teacher_item_notes)?.redo_required);
}

export function isSubmissionRedoResubmitted(
  sub: Pick<ReadingSubmissionRecord, 'status' | 'teacher_item_notes'> | null | undefined
): boolean {
  if (!sub || sub.status !== 'submitted') return false;
  return Boolean(getReadingWorkflowMeta(sub.teacher_item_notes)?.redo_required);
}

export function hasAnyQuestionFeedbackInActivity(
  notes: ReadingTeacherItemNotesMap | null | undefined,
  activityId: string
): boolean {
  if (!notes) return false;
  const prefix = `__q__${activityId}__`;
  return Object.keys(notes).some(
    (k) => {
      if (!k.startsWith(prefix)) return false;
      const fb = parseQuestionEntry(notes[k]);
      return Boolean(fb?.comment?.trim() || fb?.corrected_sentence?.trim() ||
        fb?.error_chips?.length || fb?.redo_required);
    }
  );
}

export function hasAnyStructuredFeedback(
  notes: ReadingTeacherItemNotesMap | null | undefined,
  activityId: string
): boolean {
  return (
    Boolean(getActivityGeneralNote(notes, activityId).trim()) ||
    hasAnyQuestionFeedbackInActivity(notes, activityId)
  );
}

export function buildStructuredZaloReport(params: {
  bookTitle: string;
  sectionTitle: string;
  studentName: string;
  autoScore: number;
  autoTotal: number;
  activities: readonly ReadingActivityRecord[];
  answers: Record<string, unknown>;
  teacherFeedback: string;
  teacherItemNotes: ReadingTeacherItemNotesMap;
  redoRequired?: boolean;
}): string {
  const lines: string[] = [];
  lines.push(
    `📚 NHẬN XÉT ĐỌC MỞ RỘNG · ${params.bookTitle.toUpperCase()}`,
    `• Học sinh: ${params.studentName}`,
    `• Mục bài: ${params.sectionTitle}`
  );
  if (params.autoTotal > 0) {
    lines.push(`• Điểm trắc nghiệm tự động: ${params.autoScore}/${params.autoTotal}`);
  }
  if (params.redoRequired) {
    lines.push(`• Trạng thái: ↺ Thầy/cô nhờ em gõ lại các câu cần chỉnh bên dưới nhé.`);
  } else {
    lines.push(`• Trạng thái: ✅ Thầy/cô đã chấm và gửi nhận xét chi tiết`);
  }

  const orderedActs = params.activities.toSorted((a, b) => a.sort_order - b.sort_order);

  for (let idx = 0; idx < orderedActs.length; idx++) {
    const act = orderedActs[idx];
    const exLabel = act.title?.trim() || `Exercise ${idx + 1}`;
    const exNote = getActivityGeneralNote(params.teacherItemNotes, act.id).trim();
    const actAns = params.answers?.[act.id];
    const questionBlocks: string[] = [];

    if (act.activity_type === 'short_answer') {
      const payload = act.payload as ShortAnswerPayload;
      const saAns = (actAns as ShortAnswerStudentResponse | undefined) ?? {};
      const responses = saAns.responses ?? {};
      (payload.questions ?? []).forEach((q, qIdx) => {
        const qFb = getQuestionFeedback(params.teacherItemNotes, act.id, q.id, qIdx);
        if (!qFb) return;
        const rawOriginal = (responses[q.id] ?? '').trim();
        const blockLines: string[] = [];
        blockLines.push(`  - Câu ${qIdx + 1}: ${q.prompt}`);
        if (qFb.error_chips && qFb.error_chips.length > 0) {
          blockLines.push(`    🏷️ Điểm cần lưu ý: ${qFb.error_chips.join(', ')}`);
        }
        if (qFb.corrected_sentence?.trim()) {
          if (rawOriginal) {
            blockLines.push(`    ✏️ Câu em viết: "${rawOriginal}"`);
          }
          blockLines.push(`    ✅ Câu diễn đạt chuẩn: "${qFb.corrected_sentence.trim()}"`);
        }
        if (qFb.comment?.trim()) {
          blockLines.push(`    💬 Góp ý: ${qFb.comment.trim()}`);
        }
        for (const citation of qFb.source_citations ?? []) blockLines.push(`    📖 Dẫn chứng: “${citation.quote}”`);
        questionBlocks.push(blockLines.join('\n'));
      });
    } else if (act.activity_type === 'writing_project') {
      const wpAns = (actAns as WritingProjectStudentResponse | undefined) ?? { text: '' };
      const qFb = getQuestionFeedback(params.teacherItemNotes, act.id, 'project', 0);
      if (qFb) {
        const blockLines: string[] = [];
        if (qFb.error_chips && qFb.error_chips.length > 0) {
          blockLines.push(`    🏷️ Điểm cần lưu ý: ${qFb.error_chips.join(', ')}`);
        }
        if (qFb.corrected_sentence?.trim()) {
          if (wpAns.text?.trim()) {
            blockLines.push(`    ✏️ Bài em viết: "${wpAns.text.trim()}"`);
          }
          blockLines.push(`    ✅ Bản diễn đạt chuẩn: "${qFb.corrected_sentence.trim()}"`);
        }
        if (qFb.comment?.trim()) {
          blockLines.push(`    💬 Góp ý: ${qFb.comment.trim()}`);
        }
        for (const citation of qFb.source_citations ?? []) blockLines.push(`    📖 Dẫn chứng: “${citation.quote}”`);
        questionBlocks.push(blockLines.join('\n'));
      }
    }

    if (questionBlocks.length > 0 || exNote) {
      lines.push('');
      lines.push(`▸ ${exLabel}:`);
      if (questionBlocks.length > 0) {
        lines.push(...questionBlocks);
      }
      if (exNote) {
        lines.push(`  📌 Nhận xét ${exLabel}: ${exNote}`);
      }
    }
  }

  if (params.teacherFeedback.trim()) {
    lines.push('');
    lines.push(`✨ Nhận xét tổng kết của Thầy/Cô:\n${params.teacherFeedback.trim()}`);
  }

  return lines.join('\n');
}
