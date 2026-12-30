import React, { useEffect, useMemo } from 'react';
import { type GitHubReleaseAsset } from '../../../services/audioUrlService';
import { dataService } from '../../../services/dataService';
import { extractCanonicalQuestionCode, formatCanonicalCodeLabel, resolveQuestionRealAudioAndScript, type ParsedBulkScriptEntry } from '../../../utils/questionAudioResolver';
import { AssignmentRecord, ErrorBankRecord, QuestionRecord, SavedAnswerLoopRange } from '../../../types';
import { resolveQuestionAudioUrl } from '../../../utils/audioSourceResolver';
import { mergeAnswerLoopRangeIntoDiagnosticEvidence, preserveTaughtOnEvidence } from '../../../utils/errorTaughtStore';
import { AutoTagOutput, autoTagErrorQuestion, shouldAutoRefreshListeningDiagnosis } from '../../../utils/errorAutoTagger';
import { extractExplicitAnswerKeyFromScript, resolveListeningScript } from '../../../utils/listeningScriptParser';
import type { WorkspaceQuestionLookup } from '../../../utils/questionAudioResolver';

interface Options {
  setLoopRangeOverrides: React.Dispatch<React.SetStateAction<Record<string, SavedAnswerLoopRange | null>>>;
  onUpdateErrorItem: (id: string, patch: Partial<ErrorBankRecord>) => Promise<void>;
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
  pagedErrors: ErrorBankRecord[];
  scriptOverrides: Record<string, string>;
  audioUrlOverrides: Record<string, string>;
  workspaceQuestionLookup: WorkspaceQuestionLookup;
  githubAssets: GitHubReleaseAsset[];
  assignments: AssignmentRecord[];
  questions: QuestionRecord[];
  autoSyncedIdsRef: React.RefObject<Set<string>>;
  setScriptOverrides: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  errorBank: ErrorBankRecord[];
  onQuestionsScriptsUpdated: ((patchByQuestionId: Record<string, string>) => void) | undefined;
  setRemovedByRegradeIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  onReloadWorkspace: (() => Promise<void>) | undefined;
}

export function useErrorAudioScripts({ setLoopRangeOverrides, onUpdateErrorItem, onNotify, pagedErrors, scriptOverrides,
  audioUrlOverrides, workspaceQuestionLookup, githubAssets, assignments, questions, autoSyncedIdsRef,
  setScriptOverrides, errorBank, onQuestionsScriptsUpdated, setRemovedByRegradeIds,
  onReloadWorkspace }: Options) {
  const handleSaveAnswerLoopRange = async (
    item: ErrorBankRecord,
    range: SavedAnswerLoopRange | null
  ) => {
    setLoopRangeOverrides((prev) => ({ ...prev, [item.id]: range }));
    const nextEvidence = mergeAnswerLoopRangeIntoDiagnosticEvidence(
      item.diagnostic_evidence,
      range
    );
    try {
      await onUpdateErrorItem(item.id, { diagnostic_evidence: nextEvidence });
    } catch {
      // Đã lưu an toàn vào localStorage (audio_loop_segments_v1)
    }
    if (range) {
      onNotify?.('✓ Đã nhớ mốc câu đáp án cho câu nghe này.', 'info');
    }
  };
  // Auto-refresh stale Listening auto_tag_reason using latest parser/script & Tier 1-4 cross-lookup
  const resolvedMediaById = useMemo(() => {
    const map = new Map<
      string,
      { audioUrl: string | null; rawScript: string | null; resolvedScript: string }
    >();
    for (const item of pagedErrors) {
      if (item.part > 4) continue;
      const directOverrideScript =
        scriptOverrides[item.id] !== undefined
          ? scriptOverrides[item.id] || null
          : item.audio_script ?? null;
      const directOverrideAudio =
        audioUrlOverrides[item.id] !== undefined
          ? audioUrlOverrides[item.id] || null
          : item.audio_url ?? null;

      const crossMedia = resolveQuestionRealAudioAndScript(
        {
          id: item.id,
          question_id: item.question_id,
          part: item.part,
          source_label: item.source_label,
          question_text: item.question_text,
          audio_url: directOverrideAudio,
          audio_script: directOverrideScript,
        },
        workspaceQuestionLookup,
        githubAssets
      );

      const resolvedTier4Audio = resolveQuestionAudioUrl(
        {
          id: item.id,
          question_id: item.question_id,
          assignment_id: item.assignment_id,
          group_id: item.group_id,
          part: item.part,
          source_label: item.source_label,
          question_text: item.question_text,
          audio_url: directOverrideAudio ?? crossMedia.audioUrl,
          audio_script: directOverrideScript,
        },
        assignments,
        {
          allQuestions: questions,
          workspaceLookup: workspaceQuestionLookup,
          githubAssets,
        }
      );

      const rawScript =
        directOverrideScript?.trim() || crossMedia.inheritedScript || null;
      const effectiveAudioUrl =
        resolvedTier4Audio ?? crossMedia.audioUrl ?? directOverrideAudio ?? null;

      const resolved = resolveListeningScript({
        part: item.part,
        group_id: item.group_id,
        question_text: item.question_text,
        passage_text: item.passage_text,
        audio_script: rawScript,
        audio_url: effectiveAudioUrl,
        explanation: item.explanation,
        options: item.options,
      });
      map.set(item.id, {
        audioUrl: effectiveAudioUrl,
        rawScript,
        resolvedScript: resolved.script,
      });
    }
    return map;
  }, [
    pagedErrors,
    scriptOverrides,
    audioUrlOverrides,
    assignments,
    questions,
    workspaceQuestionLookup,
    githubAssets,
  ]);

  const refreshedListeningMap = useMemo(() => {
    const map = new Map<
      string,
      { resolvedScript: string; rawScript: string | null; audioUrl: string | null; diag: AutoTagOutput }
    >();
    for (const item of pagedErrors) {
      if (item.part > 4) continue;
      const media = resolvedMediaById.get(item.id);
      const rawScript = media?.rawScript ?? item.audio_script ?? null;
      const effectiveAudioUrl = media?.audioUrl ?? item.audio_url ?? null;
      const resolvedScript = media?.resolvedScript ?? '';

      if (
        !shouldAutoRefreshListeningDiagnosis(
          item.part,
          item.auto_tag_reason,
          item.diagnostic_evidence,
          resolvedScript
        )
      ) {
        continue;
      }

      const diag = autoTagErrorQuestion({
        part: item.part,
        group_id: item.group_id,
        question_text: item.question_text,
        passage_text: item.passage_text,
        audio_script: rawScript,
        audio_url: effectiveAudioUrl,
        options: item.options,
        correct_option: item.correct_option,
        explanation: item.explanation,
        evidence_sentence: item.evidence_sentence,
        source_label: item.source_label,
        selected_option: item.last_selected_option ?? item.selected_option ?? null,
        is_correct: false,
        is_lucky_guess: Boolean(item.last_is_lucky_guess),
        time_spent_seconds: item.last_time_spent_seconds ?? 0,
      });
      map.set(item.id, {
        resolvedScript,
        rawScript,
        audioUrl: effectiveAudioUrl,
        diag,
      });
    }
    return map;
  }, [pagedErrors, resolvedMediaById]);

  useEffect(() => {
    for (const item of pagedErrors) {
      if (item.part > 4) continue;
      const refreshed = refreshedListeningMap.get(item.id);
      if (!refreshed) continue;

      const { diag, resolvedScript, rawScript } = refreshed;
      const changedReason = diag.auto_tag_reason !== (item.auto_tag_reason ?? '');
      const changedMode =
        (diag.diagnostic_evidence?.script_mode ?? null) !==
        (item.diagnostic_evidence?.script_mode ?? null);
      const improvedConfidence =
        diag.auto_confidence > (item.auto_confidence ?? 0);

      if (!changedReason && !changedMode && !improvedConfidence) continue;

      const syncKey = `${item.id}::${resolvedScript}::${diag.auto_tag_reason}`;
      if (autoSyncedIdsRef.current.has(syncKey)) continue;
      autoSyncedIdsRef.current.add(syncKey);

      const preservedEv = preserveTaughtOnEvidence(
        diag.diagnostic_evidence ?? null,
        item.diagnostic_evidence
      );
      const patch: Partial<ErrorBankRecord> = item.tag_verified
        ? {
            audio_script: rawScript,
            auto_tags: diag.error_tags,
            auto_confidence: diag.auto_confidence,
            auto_tag_reason: diag.auto_tag_reason,
            diagnostic_evidence: preservedEv,
          }
        : {
            audio_script: rawScript,
            error_tags: diag.error_tags,
            auto_tags: diag.error_tags,
            primary_tag: diag.primary_tag,
            auto_confidence: diag.auto_confidence,
            auto_tag_reason: diag.auto_tag_reason,
            diagnostic_evidence: preservedEv,
            sub_skill: diag.sub_skill,
          };
      void onUpdateErrorItem(item.id, patch).catch(() => undefined);
    }
  }, [pagedErrors, refreshedListeningMap, onUpdateErrorItem]);

  const handleSaveErrorQuickScript = async (
    item: ErrorBankRecord,
    nextScript: string
  ) => {
    const cleanScript = nextScript.trim();
    const canonical = extractCanonicalQuestionCode(
      item.source_label,
      item.question_text,
      item.audio_url
    );
    const codeLabel = canonical ? formatCanonicalCodeLabel(canonical) : null;

    let syncedIds: string[] = [];
    if (item.question_id) {
      const saveResult = await dataService.updateQuestionAudioScript(
        item.question_id,
        cleanScript || null,
        codeLabel
      );
      syncedIds = saveResult.syncedQuestionIds;
    } else if (codeLabel && cleanScript) {
      const bulkRes = await dataService.bulkSyncAudioScriptsByCode([
        { code: codeLabel, audio_script: cleanScript },
      ]);
      syncedIds = Object.keys(bulkRes.syncedByQuestionId);
    }

    // Chỉ cập nhật UI sau khi đã lưu DB thành công (giữ nguyên bản nháp nếu lưu lỗi)
    const syncedSet = new Set(syncedIds);
    if (item.question_id) syncedSet.add(item.question_id);

    setScriptOverrides((prev) => {
      const next = { ...prev, [item.id]: cleanScript };
      errorBank.forEach((eb) => {
        if (eb.question_id && syncedSet.has(eb.question_id)) {
          next[eb.id] = cleanScript;
        }
      });
      return next;
    });

    if (syncedSet.size > 0) {
      const patchByQId: Record<string, string> = {};
      syncedSet.forEach((qid) => {
        patchByQId[qid] = cleanScript;
      });
      onQuestionsScriptsUpdated?.(patchByQId);
    }

    let activeCorrectOpt = item.correct_option;
    let autoKeyMsg = '';
    const explicitKey = cleanScript ? extractExplicitAnswerKeyFromScript(cleanScript) : null;
    if (
      explicitKey &&
      !(item.part === 2 && explicitKey === 'D') &&
      explicitKey !== String(item.correct_option ?? '').trim().toUpperCase()
    ) {
      if (item.question_id) {
        const regradeRes = await dataService.updateQuestionKeyAndRegrade(
          item.question_id,
          explicitKey,
          true
        );
        activeCorrectOpt = regradeRes.newCorrectOption;
        autoKeyMsg = ` · Tự động đổi key sang (${regradeRes.newCorrectOption}) & chấm lại điểm!`;
        const picked = String(item.last_selected_option ?? item.selected_option ?? '')
          .trim()
          .toUpperCase();
        if (picked === regradeRes.newCorrectOption && !item.last_is_lucky_guess) {
          setRemovedByRegradeIds((prev) => ({ ...prev, [item.id]: true }));
          await onReloadWorkspace?.();
          onNotify?.(
            `✓ Đã lưu Script, đổi đáp án chuẩn sang (${regradeRes.newCorrectOption}) và gỡ lỗi oan khỏi Kho câu yếu!`
          );
          return;
        }
      }
    }

    const diag = autoTagErrorQuestion({
      part: item.part,
      group_id: item.group_id,
      question_text: item.question_text,
      passage_text: item.passage_text,
      audio_script: cleanScript || null,
      audio_url: item.audio_url,
      options: item.options,
      correct_option: activeCorrectOpt,
      explanation: item.explanation,
      evidence_sentence: item.evidence_sentence,
      source_label: item.source_label,
      selected_option: item.last_selected_option ?? item.selected_option ?? null,
      is_correct: false,
      is_lucky_guess: Boolean(item.last_is_lucky_guess),
      time_spent_seconds: item.part <= 4 ? 0 : item.last_time_spent_seconds ?? 0,
    });

    // BẮT BUỘC ghi đè làm sạch nhãn lỗi theo kết quả phân tích Script mới nhất (kể cả câu từng chốt/sửa trước khi có Script)
    const mergedEvidence = preserveTaughtOnEvidence(
      diag.diagnostic_evidence ?? null,
      item.diagnostic_evidence
    );
    const patch: Partial<ErrorBankRecord> = {
      audio_script: cleanScript || null,
      correct_option: activeCorrectOpt,
      error_tags: diag.error_tags,
      auto_tags: diag.error_tags,
      primary_tag: diag.primary_tag,
      auto_confidence: diag.auto_confidence,
      auto_tag_reason: diag.auto_tag_reason,
      diagnostic_evidence: mergedEvidence,
      sub_skill: diag.sub_skill,
      tag_source: 'auto',
      tag_verified: false,
    };

    await onUpdateErrorItem(item.id, patch);
    if (autoKeyMsg) {
      await onReloadWorkspace?.();
    }
    onNotify?.(
      (syncedSet.size > 1
        ? `Đã lưu & đồng bộ Audio Script cho ${syncedSet.size} câu cùng mã!`
        : 'Đã lưu Audio Script và phân tích lại lỗi câu này!') + autoKeyMsg
    );
  };  const handleBulkSyncDetectedScripts = async (
    entries: ParsedBulkScriptEntry[]
  ) => {
    if (entries.length === 0) return;
    const payload = entries.map((e) => ({
      code: e.canonicalCode || `Q${e.qKey}`,
      audio_script: e.script,
    }));
    const res = await dataService.bulkSyncAudioScriptsByCode(payload);
    if (Object.keys(res.syncedByQuestionId).length > 0) {
      onQuestionsScriptsUpdated?.(res.syncedByQuestionId);
      setScriptOverrides((prev) => {
        const next = { ...prev };
        errorBank.forEach((eb) => {
          if (eb.question_id && res.syncedByQuestionId[eb.question_id] !== undefined) {
            next[eb.id] = res.syncedByQuestionId[eb.question_id];
          }
        });
        return next;
      });
    }
    await onReloadWorkspace?.();
    onNotify?.(
      `Đã tách & đồng bộ Audio Script cho ${res.updatedQuestions} câu (${res.updatedErrorBank} câu yếu)!`
    );
  };

  return { resolvedMediaById, refreshedListeningMap, handleSaveAnswerLoopRange, handleSaveErrorQuickScript,
    handleBulkSyncDetectedScripts };
}
