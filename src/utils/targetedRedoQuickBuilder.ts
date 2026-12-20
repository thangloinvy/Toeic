import type {
  AssignmentRecord,
  ErrorBankRecord,
  QuestionRecord,
  TargetedRedoItemPayload,
} from '../types';
import { canShuffleQuestion } from './optionShuffler';
import {
  extractQuestionNumber,
  resolveQuestionSharedContext,
} from './passageContextResolver';

export function buildTargetedRedoItemsFromErrors(params: {
  selectedErrors: readonly ErrorBankRecord[];
  allAssignments: readonly AssignmentRecord[];
  allQuestions: readonly QuestionRecord[];
}): TargetedRedoItemPayload[] {
  const { selectedErrors, allAssignments, allQuestions } = params;
  const questionsById = new Map(allQuestions.map((q) => [q.id, q]));
  const selectedQuestionIdSet = new Set<string>(
    selectedErrors.map((eb) => eb.question_id || eb.id)
  );

  return selectedErrors.map((eb, idx) => {
    const linkedQ = eb.question_id ? questionsById.get(eb.question_id) : undefined;
    const mergedTarget = {
      ...eb,
      id: eb.question_id || eb.id,
      assignment_id: eb.assignment_id ?? linkedQ?.assignment_id ?? undefined,
      group_id: eb.group_id ?? linkedQ?.group_id ?? null,
      passage_text: eb.passage_text?.trim()
        ? eb.passage_text
        : linkedQ?.passage_text ?? null,
      audio_url: eb.audio_url?.trim() ? eb.audio_url : linkedQ?.audio_url ?? null,
      audio_script: eb.audio_script?.trim()
        ? eb.audio_script
        : linkedQ?.audio_script ?? null,
      question_text: eb.question_text || linkedQ?.question_text || '',
      options: (eb.options &&
      Object.values(eb.options).some((v) => String(v ?? '').trim())
        ? eb.options
        : linkedQ?.options ?? {}) as Record<string, string>,
      correct_option: eb.correct_option || linkedQ?.correct_option || 'A',
      question_format: linkedQ?.question_format,
      accepted_answers: linkedQ?.accepted_answers,
      order_index: linkedQ?.order_index ?? idx + 1,
    };

    const ctx = resolveQuestionSharedContext(
      mergedTarget,
      allAssignments as AssignmentRecord[],
      allQuestions as QuestionRecord[],
      selectedQuestionIdSet
    );

    const shuffleCheck = canShuffleQuestion({
      part: eb.part,
      questionFormat: linkedQ?.question_format,
      questionText: mergedTarget.question_text,
      options: mergedTarget.options,
    });

    const qNum =
      ctx.question_number ??
      extractQuestionNumber(eb.source_label, mergedTarget.question_text, idx + 1);

    return {
      error_bank_id: eb.id,
      question_id: eb.question_id ?? linkedQ?.id ?? null,
      assignment_id: ctx.source_assignment_id,
      part: eb.part,
      question_format: linkedQ?.question_format,
      source_label: eb.source_label,
      question_number: qNum,
      passage_group_key: ctx.passage_group_key,
      group_range_label: ctx.group_range_label,
      sibling_total_count: ctx.sibling_total_count,
      has_shared_context: ctx.has_shared_context,
      passage_text: ctx.passage_text,
      passage_html: ctx.passage_html,
      image_url: ctx.image_url,
      audio_url: ctx.audio_url,
      audio_script: ctx.audio_script,
      non_target_blanks: ctx.non_target_blanks,
      question_text: mergedTarget.question_text,
      options: mergedTarget.options,
      correct_option: mergedTarget.correct_option,
      accepted_answers: linkedQ?.accepted_answers,
      original_wrong_option:
        eb.last_selected_option ?? eb.selected_option ?? null,
      explanation: eb.explanation || linkedQ?.explanation || '',
      evidence_sentence: eb.evidence_sentence ?? linkedQ?.evidence_sentence ?? null,
      can_shuffle: shuffleCheck.canShuffle,
      shuffle_lock_reason: shuffleCheck.reason,
    };
  });
}

export function buildQuickRedoZaloMessage(params: {
  studentName: string;
  studentPin?: string;
  assignmentTitle: string;
  redoTaskTitle: string;
  itemCount: number;
  scoreCorrect?: number;
  scoreTotal?: number;
  dueAt?: string | null;
  hubUrl: string;
  shuffleOptions?: boolean;
}): string {
  const lines: string[] = [
    `Chào ${params.studentName}, thầy/cô đã chấm xong bài "${params.assignmentTitle}".`,
  ];
  if (
    typeof params.scoreCorrect === 'number' &&
    typeof params.scoreTotal === 'number' &&
    params.scoreTotal > 0
  ) {
    const pct = Math.round((params.scoreCorrect / params.scoreTotal) * 100);
    lines.push(`• Kết quả: ${params.scoreCorrect}/${params.scoreTotal} câu đúng (${pct}%)`);
  }
  lines.push(
    `• Nhiệm vụ sửa lỗi: ${params.redoTaskTitle} (${params.itemCount} câu${
      params.shuffleOptions ? ', đã đảo thứ tự A-D' : ''
    })`
  );
  if (params.dueAt) {
    const d = new Date(params.dueAt);
    if (Number.isFinite(d.getTime())) {
      lines.push(`• Hạn hoàn thành: ${d.toLocaleString('vi-VN')}`);
    }
  }
  const pinPart = params.studentPin ? ` (PIN: ${params.studentPin})` : '';
  lines.push(`• Em vào làm lại tại: ${params.hubUrl}${pinPart}`);
  return lines.join('\n');
}

export function buildReadingRedoZaloMessage(params: {
  studentName: string;
  studentPin?: string;
  bookTitle: string;
  sectionTitle: string;
  feedback?: string;
  hubUrl: string;
}): string {
  const lines: string[] = [
    `Chào ${params.studentName}, thầy/cô đã xem bài đọc "${params.bookTitle} · ${params.sectionTitle}" và có góp ý để em sửa lại.`,
  ];
  const note = (params.feedback ?? '').trim();
  if (note) {
    lines.push(`• Nhận xét: ${note.length > 220 ? `${note.slice(0, 217)}...` : note}`);
  }
  const pinPart = params.studentPin ? ` (PIN: ${params.studentPin})` : '';
  lines.push(`• Em vào xem chi tiết & sửa lại tại: ${params.hubUrl}${pinPart}`);
  return lines.join('\n');
}
