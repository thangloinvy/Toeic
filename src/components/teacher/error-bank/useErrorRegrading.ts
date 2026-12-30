import React from 'react';
import { dataService } from '../../../services/dataService';
import { ErrorBankRecord, StudentRecord } from '../../../types';
import { autoTagErrorQuestion } from '../../../utils/errorAutoTagger';

interface Options {
  resolveRealQuestionId: (item: ErrorBankRecord) => string | null;
  students: StudentRecord[];
  setRemovedByRegradeIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  onQuestionAnswerKeyUpdated: ((payload: { updatedQuestionIds: string[]; newCorrectOption: string; acceptedAnswers?: string[] | undefined; canonicalCode?: string | null | undefined; removedErrorBankIds?: string[] | undefined; }) => void) | undefined;
  resolvedMediaById: Map<string, { audioUrl: string | null; rawScript: string | null; resolvedScript: string; }>;
  scriptOverrides: Record<string, string>;
  audioUrlOverrides: Record<string, string>;
  onUpdateErrorItem: (id: string, patch: Partial<ErrorBankRecord>) => Promise<void>;
  setOpenKeyEditorById: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  onReloadWorkspace: (() => Promise<void>) | undefined;
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
  onDeleteErrorItem: (id: string) => Promise<void>;
}

export function useErrorRegrading({ resolveRealQuestionId, students, setRemovedByRegradeIds, onQuestionAnswerKeyUpdated,
  resolvedMediaById, scriptOverrides, audioUrlOverrides, onUpdateErrorItem, setOpenKeyEditorById,
  onReloadWorkspace, onNotify, onDeleteErrorItem }: Options) {
  const handleChangeErrorCorrectOption = async (
    item: ErrorBankRecord,
    newKey: string,
    opts?: { isTextEntry?: boolean; acceptedAnswersInput?: string; editorStateKey?: string }
  ) => {
    try {
      const realQuestionId = resolveRealQuestionId(item);
      const isTextEntry = Boolean(opts?.isTextEntry);
      const parsedAccepted = isTextEntry
        ? (opts?.acceptedAnswersInput ?? newKey)
            .split('/')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      const effectiveNewKey = isTextEntry
        ? parsedAccepted[0] ?? newKey.trim()
        : newKey.trim().toUpperCase();

      const stuName =
        students.find((s) => s.id === item.student_id)?.name ?? 'Học sinh';
      const pickedRaw = String(item.last_selected_option ?? item.selected_option ?? '').trim();
      const studentNowCorrect = isTextEntry
        ? parsedAccepted.some((a) => a.toLowerCase() === pickedRaw.toLowerCase()) &&
          !item.last_is_lucky_guess
        : pickedRaw.toUpperCase() === effectiveNewKey && !item.last_is_lucky_guess;

      if (realQuestionId) {
        const regradeRes = await dataService.updateQuestionKeyAndRegrade(
          realQuestionId,
          effectiveNewKey,
          true,
          opts
        );

        const resolvedKey = regradeRes.newCorrectOption;
        const nextAccepted = regradeRes.acceptedAnswers;
        const removedSet = new Set(regradeRes.removedErrorBankIds ?? []);
        if (studentNowCorrect) removedSet.add(item.id);

        if (removedSet.size > 0) {
          setRemovedByRegradeIds((prev) => {
            const next = { ...prev };
            removedSet.forEach((id) => {
              next[id] = true;
            });
            return next;
          });
        }

        // Cập nhật ngay state toàn cục ở TeacherShell (không cần F5 trang)
        onQuestionAnswerKeyUpdated?.({
          updatedQuestionIds: regradeRes.updatedQuestionIds,
          newCorrectOption: resolvedKey,
          acceptedAnswers: nextAccepted,
          canonicalCode: regradeRes.canonicalCode,
          removedErrorBankIds: Array.from(removedSet),
        });

        // Nếu HS vẫn sai theo đáp án mới -> tự động phân tích lại lỗi ngay theo đáp án chuẩn mới
        if (!studentNowCorrect) {
          const mediaResolved = resolvedMediaById.get(item.id);
          const rawScript =
            mediaResolved?.rawScript ??
            (scriptOverrides[item.id] !== undefined
              ? scriptOverrides[item.id] || null
              : item.audio_script ?? null);
          const effectiveAudioUrl =
            mediaResolved?.audioUrl ??
            (audioUrlOverrides[item.id] !== undefined
              ? audioUrlOverrides[item.id] || null
              : item.audio_url ?? null);

          const reDiag = autoTagErrorQuestion({
            part: item.part,
            group_id: item.group_id,
            question_text: item.question_text,
            passage_text: item.passage_text,
            audio_script: rawScript,
            audio_url: effectiveAudioUrl,
            options: item.options,
            correct_option: resolvedKey,
            explanation: item.explanation,
            evidence_sentence: item.evidence_sentence,
            source_label: item.source_label,
            selected_option: item.last_selected_option ?? item.selected_option ?? null,
            is_correct: false,
            is_lucky_guess: Boolean(item.last_is_lucky_guess),
            time_spent_seconds: item.last_time_spent_seconds ?? 0,
          });

          await onUpdateErrorItem(item.id, {
            correct_option: resolvedKey,
            error_tags: reDiag.error_tags,
            auto_tags: reDiag.error_tags,
            primary_tag: reDiag.primary_tag,
            auto_confidence: reDiag.auto_confidence,
            auto_tag_reason: reDiag.auto_tag_reason,
            diagnostic_evidence: reDiag.diagnostic_evidence ?? null,
            sub_skill: reDiag.sub_skill,
          }).catch(() => undefined);
        }

        setOpenKeyEditorById((prev) => ({
          ...prev,
          [item.id]: false,
          ...(opts?.editorStateKey ? { [opts.editorStateKey]: false } : {}),
        }));

        await onReloadWorkspace?.();

        if (studentNowCorrect) {
          onNotify?.(
            `✓ Đã đổi đáp án chuẩn sang (${resolvedKey})! ${stuName} đã chọn đúng câu này — Hệ thống đã cộng trả lại điểm bài nộp và gỡ câu lỗi oan khỏi Kho câu yếu!`,
            'success'
          );
        } else {
          onNotify?.(
            `✓ Đã đổi đáp án chuẩn sang (${resolvedKey}) và phân tích lại nguyên nhân lỗi cho ${stuName}.`,
            'success'
          );
        }
        return;
      }

      // Fallback cho câu yếu nhập tay chưa gắn với bảng questions
      if (studentNowCorrect) {
        await onDeleteErrorItem(item.id);
        setRemovedByRegradeIds((prev) => ({ ...prev, [item.id]: true }));
        setOpenKeyEditorById((prev) => ({
          ...prev,
          [item.id]: false,
          ...(opts?.editorStateKey ? { [opts.editorStateKey]: false } : {}),
        }));
        onNotify?.(
          `✓ Đã đổi đáp án chuẩn sang (${effectiveNewKey})! ${stuName} đã chọn đúng câu này nên đã gỡ khỏi Kho câu yếu!`,
          'success'
        );
        return;
      }

      const reDiag = autoTagErrorQuestion({
        part: item.part,
        group_id: item.group_id,
        question_text: item.question_text,
        passage_text: item.passage_text,
        audio_script: scriptOverrides[item.id] ?? item.audio_script ?? null,
        audio_url: audioUrlOverrides[item.id] ?? item.audio_url ?? null,
        options: item.options,
        correct_option: effectiveNewKey,
        explanation: item.explanation,
        evidence_sentence: item.evidence_sentence,
        source_label: item.source_label,
        selected_option: item.last_selected_option ?? item.selected_option ?? null,
        is_correct: false,
        is_lucky_guess: Boolean(item.last_is_lucky_guess),
        time_spent_seconds: item.last_time_spent_seconds ?? 0,
      });

      await onUpdateErrorItem(item.id, {
        correct_option: effectiveNewKey,
        error_tags: reDiag.error_tags,
        auto_tags: reDiag.error_tags,
        primary_tag: reDiag.primary_tag,
        auto_confidence: reDiag.auto_confidence,
        auto_tag_reason: reDiag.auto_tag_reason,
        diagnostic_evidence: reDiag.diagnostic_evidence ?? null,
        sub_skill: reDiag.sub_skill,
      });
      setOpenKeyEditorById((prev) => ({
        ...prev,
        [item.id]: false,
        ...(opts?.editorStateKey ? { [opts.editorStateKey]: false } : {}),
      }));
      onNotify?.(`✓ Đã cập nhật đáp án chuẩn của câu yếu sang (${effectiveNewKey}).`, 'success');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Không thể cập nhật đáp án chuẩn.';
      onNotify?.(`Lỗi sửa đáp án đề: ${message}`, 'error');
      throw err;
    }
  };

  return { handleChangeErrorCorrectOption };
}
