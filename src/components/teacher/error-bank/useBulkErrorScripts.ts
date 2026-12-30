import React, { useMemo } from 'react';
import { dataService } from '../../../services/dataService';
import { extractCanonicalQuestionCode, parseBulkListeningScriptsByQuestionNumber } from '../../../utils/questionAudioResolver';
import { ErrorBankRecord, QuestionRecord, StudentRecord } from '../../../types';

interface Options {
  bulkScriptRawText: string;
  bulkScriptExamCode: string;
  activeStudentErrors: ErrorBankRecord[];
  questions: QuestionRecord[];
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
  setSavingBulkScripts: React.Dispatch<React.SetStateAction<boolean>>;
  onUpdateErrorItem: (id: string, patch: Partial<ErrorBankRecord>) => Promise<void>;
  setScriptOverrides: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  activeStudent: StudentRecord | null;
  onReloadWorkspace: (() => Promise<void>) | undefined;
  setBulkScriptModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setBulkScriptRawText: React.Dispatch<React.SetStateAction<string>>;
}

export function useBulkErrorScripts({ bulkScriptRawText, bulkScriptExamCode, activeStudentErrors, questions, onNotify,
  setSavingBulkScripts, onUpdateErrorItem, setScriptOverrides, activeStudent, onReloadWorkspace,
  setBulkScriptModalOpen, setBulkScriptRawText }: Options) {
  const bulkMatchPreview = useMemo(() => {
    const parsed = parseBulkListeningScriptsByQuestionNumber(bulkScriptRawText);
    if (parsed.length === 0) return [];
    const examFilter = bulkScriptExamCode.trim().toLowerCase();
    const examCanonical = examFilter
      ? extractCanonicalQuestionCode(`${examFilter}-Q1`, '', '')
      : null;

    const targetPool = activeStudentErrors.filter((eb) => eb.part <= 4);
    const matchesCode = (sourceLabel?: string | null, questionText?: string | null) => {
      if (!examFilter) return true;
      const hay = `${sourceLabel ?? ''} ${questionText ?? ''}`.toLowerCase();
      if (hay.includes(examFilter)) return true;
      if (examCanonical?.year && examCanonical?.testNum) {
        const c = extractCanonicalQuestionCode(sourceLabel, questionText);
        return c.year === examCanonical.year && c.testNum === examCanonical.testNum;
      }
      return false;
    };

    return parsed.map((entry) => {
      const matchedErrors = targetPool.filter((eb) => {
        if (!matchesCode(eb.source_label, eb.question_text)) return false;
        const c = extractCanonicalQuestionCode(
          eb.source_label,
          eb.question_text,
          eb.audio_url
        );
        return c.qKey === entry.qKey;
      });
      const matchedQuestions = questions.filter((q) => {
        if (q.part > 4) return false;
        if (!matchesCode(q.source_label, q.question_text)) return false;
        const c = extractCanonicalQuestionCode(q.source_label, q.question_text, q.audio_url);
        return c.qKey === entry.qKey;
      });
      return {
        ...entry,
        matchedErrors,
        matchedQuestions,
      };
    });
  }, [bulkScriptRawText, bulkScriptExamCode, activeStudentErrors, questions]);

  const handleSaveBulkScripts = async () => {
    const actionable = bulkMatchPreview.filter(
      (m) => m.matchedErrors.length > 0 || m.matchedQuestions.length > 0
    );
    if (actionable.length === 0) {
      onNotify?.(
        'Chưa khớp được câu hỏi nào trong danh sách Listening. Hãy kiểm tra lại mã đề hoặc đánh số câu (Q7, 7., Question 7...).',
        'error'
      );
      return;
    }

    setSavingBulkScripts(true);
    try {
      const updatedQIds = new Set<string>();
      const nextOverrides: Record<string, string> = {};

      for (const match of actionable) {
        for (const q of match.matchedQuestions) {
          if (!updatedQIds.has(q.id)) {
            await dataService.updateQuestionAudioScript(q.id, match.script);
            updatedQIds.add(q.id);
          }
        }
        for (const eb of match.matchedErrors) {
          nextOverrides[eb.id] = match.script;
          if (eb.question_id && !updatedQIds.has(eb.question_id)) {
            await dataService.updateQuestionAudioScript(eb.question_id, match.script);
            updatedQIds.add(eb.question_id);
          } else {
            await onUpdateErrorItem(eb.id, { audio_script: match.script });
          }
        }
      }

      setScriptOverrides((prev) => ({ ...prev, ...nextOverrides }));
      const reanalyzedCount = await dataService.reanalyzeListeningErrorsFromScript({
        studentId: activeStudent?.id,
        includeLowConfidenceVerified: true,
        forceUpgradeEngineV2: true,
      });
      if (onReloadWorkspace) await onReloadWorkspace();

      setBulkScriptModalOpen(false);
      setBulkScriptRawText('');
      onNotify?.(
        `Đã gắn Script cho ${actionable.length} câu hỏi và tự động chẩn đoán lại ${reanalyzedCount} câu yếu!`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể lưu Script hàng loạt.',
        'error'
      );
    } finally {
      setSavingBulkScripts(false);
    }
  };

  return { bulkMatchPreview, handleSaveBulkScripts };
}
