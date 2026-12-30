import { loadDemoSnapshot, makeId, saveDemoSnapshot } from './storage';
import { getErrorMasteryThreshold } from '../../utils/errorMasteryConfig';
import { ErrorBankRecord, ErrorTag, ToeicPart } from '../../types';
import { autoTagErrorQuestion } from '../../utils/errorAutoTagger';
import { SPACING_LOCK_MS } from '../../utils/transferMasteryEngine';

export interface QuestionOutcomeSyncItem {
  question_id?: string | null;
  error_bank_id?: string | null;
  assignment_id?: string | null;
  part?: ToeicPart;
  source_label?: string;
  question_text?: string;
  passage_text?: string | null;
  audio_script?: string | null;
  audio_url?: string | null;
  group_id?: string | null;
  options?: Record<string, string>;
  correct_option?: string;
  selected_option?: string | null;
  explanation?: string;
  evidence_sentence?: string | null;
  is_correct: boolean;
  is_lucky_guess?: boolean;
  error_tags?: ErrorTag[];
  primary_tag?: ErrorTag | null;
  auto_tags?: ErrorTag[];
  auto_confidence?: number;
  auto_tag_reason?: string | null;
  diagnostic_evidence?: ErrorBankRecord['diagnostic_evidence'];
  sub_skill?: string | null;
}

export interface SyncQuestionOutcomesResult {
  syncedCount: number;
  newlyMasteredIds: string[];
  reopenedIds: string[];
}

export function demoSyncStudentQuestionOutcomes(
  studentId: string,
  outcomes: QuestionOutcomeSyncItem[],
  masteryThresholdInput?: number
): SyncQuestionOutcomesResult {
  const snap = loadDemoSnapshot();
  const threshold = Math.max(
    1,
    Math.min(5, masteryThresholdInput ?? getErrorMasteryThreshold())
  );
  const nowIso = new Date().toISOString();
  let syncedCount = 0;
  const newlyMasteredIds: string[] = [];
  const reopenedIds: string[] = [];

  for (const item of outcomes) {
    const existingIdx = snap.errorBank.findIndex(
      (eb) =>
        eb.student_id === studentId &&
        ((item.error_bank_id && eb.id === item.error_bank_id) ||
          (item.question_id && eb.question_id === item.question_id))
    );

    const isLucky = Boolean(item.is_lucky_guess);
    if (!item.is_correct || isLucky) {
      const linkedQ = item.question_id
        ? snap.questions.find((q) => q.id === item.question_id)
        : undefined;
      const tagged =
        item.error_tags && item.error_tags.length > 0
          ? {
              error_tags: item.error_tags,
              primary_tag: item.primary_tag ?? item.error_tags[0] ?? null,
              sub_skill: item.sub_skill ?? '',
              auto_confidence: item.auto_confidence ?? 0.8,
              auto_tag_reason: item.auto_tag_reason ?? '',
              diagnostic_evidence: item.diagnostic_evidence ?? null,
            }
          : autoTagErrorQuestion({
              part: item.part ?? linkedQ?.part ?? 5,
              group_id: item.group_id ?? linkedQ?.group_id ?? null,
              audio_script: item.audio_script ?? linkedQ?.audio_script ?? null,
              audio_url: item.audio_url ?? linkedQ?.audio_url ?? null,
              question_text: item.question_text ?? linkedQ?.question_text ?? '',
              passage_text: item.passage_text ?? linkedQ?.passage_text ?? null,
              options: item.options ?? linkedQ?.options ?? {},
              correct_option: item.correct_option ?? linkedQ?.correct_option ?? 'A',
              explanation: item.explanation ?? linkedQ?.explanation ?? '',
              evidence_sentence: item.evidence_sentence ?? linkedQ?.evidence_sentence ?? null,
              source_label: item.source_label ?? linkedQ?.source_label ?? 'Bài tập',
              selected_option: item.selected_option ?? null,
              is_correct: item.is_correct,
              is_lucky_guess: isLucky,
            });

      if (existingIdx === -1) {
        const created: ErrorBankRecord = {
          id: makeId('eb'),
          student_id: studentId,
          question_id: item.question_id ?? null,
          assignment_id: item.assignment_id ?? linkedQ?.assignment_id ?? null,
          source_label: item.source_label ?? linkedQ?.source_label ?? 'Bài tập',
          part: item.part ?? linkedQ?.part ?? 5,
          question_text: item.question_text ?? linkedQ?.question_text ?? '',
          passage_text: item.passage_text ?? linkedQ?.passage_text ?? null,
          audio_script: item.audio_script ?? linkedQ?.audio_script ?? null,
          audio_url: item.audio_url ?? linkedQ?.audio_url ?? null,
          group_id: item.group_id ?? linkedQ?.group_id ?? null,
          options: (item.options ?? linkedQ?.options ?? {}) as ErrorBankRecord['options'],
          correct_option: item.correct_option ?? linkedQ?.correct_option ?? 'A',
          selected_option: item.selected_option ?? null,
          explanation: item.explanation ?? linkedQ?.explanation ?? '',
          evidence_sentence: item.evidence_sentence ?? linkedQ?.evidence_sentence ?? null,
          error_tags: tagged.error_tags,
          primary_tag: tagged.primary_tag,
          auto_tags: tagged.error_tags,
          tag_source: 'auto',
          tag_verified: false,
          auto_confidence: tagged.auto_confidence,
          auto_tag_reason: tagged.auto_tag_reason,
          diagnostic_evidence: tagged.diagnostic_evidence ?? null,
          sub_skill: tagged.sub_skill,
          last_selected_option: item.selected_option ?? null,
          last_is_lucky_guess: isLucky,
          wrong_count: 1,
          self_practice_correct_count: 0,
          consecutive_correct_count: 0,
          mastery_threshold: threshold,
          mastered_at: null,
          teacher_note:
            isLucky && item.is_correct
              ? 'Học sinh tự tích Khoanh đại — đã tự động đưa vào Kho câu yếu.'
              : '',
          status: 'new',
          visual_chunks: [],
          created_at: nowIso,
          updated_at: nowIso,
        };
        snap.errorBank.unshift(created);
      } else {
        const cur = snap.errorBank[existingIdx];
        if (cur.status === 'mastered') {
          reopenedIds.push(cur.id);
        }
        const lock24hIso = new Date(new Date(nowIso).getTime() + SPACING_LOCK_MS).toISOString();
        snap.errorBank[existingIdx] = {
          ...cur,
          selected_option: item.selected_option ?? cur.selected_option,
          last_selected_option: item.selected_option ?? cur.last_selected_option,
          last_is_lucky_guess: isLucky,
          wrong_count: (cur.wrong_count ?? 1) + 1,
          consecutive_correct_count: 0,
          mastered_at: null,
          unlock_review_at: lock24hIso,
          status: cur.status === 'mastered' ? 'relapsed' : cur.status,
          updated_at: nowIso,
        };
      }
      syncedCount += 1;
    } else if (existingIdx !== -1) {
      const cur = snap.errorBank[existingIdx];
      if (cur.status !== 'mastered') {
        const nextConsec = (cur.consecutive_correct_count ?? 0) + 1;
        // Làm đúng lại câu cũ chỉ nâng tối đa lên 'resolved' (Tầng 1), không tự phong 'mastered'
        const nextStatus: ErrorBankRecord['status'] = 'resolved';
        snap.errorBank[existingIdx] = {
          ...cur,
          consecutive_correct_count: nextConsec,
          self_practice_correct_count: (cur.self_practice_correct_count ?? 0) + 1,
          mastery_threshold: threshold,
          resolved_at: cur.resolved_at ?? nowIso,
          review_pass_count: (cur.review_pass_count ?? 0) + 1,
          last_review_verified_reason: true,
          status: nextStatus,
          last_selected_option: item.selected_option ?? cur.last_selected_option,
          last_is_lucky_guess: false,
          updated_at: nowIso,
        };
        syncedCount += 1;
      }
    }
  }

  if (syncedCount > 0) {
    saveDemoSnapshot(snap);
  }
  return { syncedCount, newlyMasteredIds, reopenedIds };
}
