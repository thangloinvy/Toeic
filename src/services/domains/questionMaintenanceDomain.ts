import {
  AnswerOption,
  ErrorBankRecord,
  QuestionChunkHighlight,
} from '../../types';
import {
  extractCanonicalQuestionCode,
  formatCanonicalCodeLabel,
} from '../../utils/questionAudioResolver';
import { assertNoBase64MediaUrl } from '../audioUrlService';
import { getSupabaseClient } from '../supabaseClient';
import {
  isMissingRpcError,
  loadDemoStore,
  useLiveSupabase,
} from './sharedRpcHelpers';

export const questionMaintenanceDomain = {
  async updateQuestionChunks(
    questionId: string,
    chunks: QuestionChunkHighlight[]
  ): Promise<void> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      snap.questions = snap.questions.map((q) =>
        q.id === questionId ? { ...q, chunk_highlights: chunks } : q
      );
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('questions')
      .update({ chunk_highlights: chunks })
      .eq('id', questionId);
    if (error && !isMissingRpcError(error.message)) {
      throw new Error(error.message);
    }
  },

  async updateQuestionAudioScript(
    questionId: string,
    audioScript: string | null,
    questionCode?: string | null
  ): Promise<{
    updatedCount: number;
    syncedQuestionIds: string[];
    canonicalCode: string | null;
    audioScript: string | null;
  }> {
    const clean = audioScript && audioScript.trim() ? audioScript.trim() : null;

    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const targetQ = snap.questions.find((q) => q.id === questionId);
      const codeObj = extractCanonicalQuestionCode(
        questionCode || targetQ?.source_label,
        targetQ?.question_text,
        targetQ?.audio_url
      );
      const targetCanonical = formatCanonicalCodeLabel(codeObj)?.toLowerCase() ?? null;
      const syncedIds = new Set<string>([questionId]);

      snap.questions = snap.questions.map((q) => {
        if (q.id === questionId) {
          return { ...q, audio_script: clean ?? '', audioScript: clean ?? '' };
        }
        if (targetCanonical) {
          const mateCode = formatCanonicalCodeLabel(
            extractCanonicalQuestionCode(q.source_label, q.question_text, q.audio_url)
          )?.toLowerCase();
          if (mateCode && mateCode === targetCanonical) {
            syncedIds.add(q.id);
            return { ...q, audio_script: clean ?? '', audioScript: clean ?? '' };
          }
        }
        return q;
      });

      snap.errorBank = snap.errorBank.map((eb) => {
        if (eb.question_id && syncedIds.has(eb.question_id)) {
          return { ...eb, audio_script: clean };
        }
        if (targetCanonical) {
          const ebCode = formatCanonicalCodeLabel(
            extractCanonicalQuestionCode(eb.source_label, eb.question_text, eb.audio_url)
          )?.toLowerCase();
          if (ebCode && ebCode === targetCanonical) {
            return { ...eb, audio_script: clean };
          }
        }
        return eb;
      });

      saveDemoSnapshot(snap);
      return {
        updatedCount: syncedIds.size,
        syncedQuestionIds: Array.from(syncedIds),
        canonicalCode: targetCanonical,
        audioScript: clean,
      };
    }

    const sb = getSupabaseClient()!;
    const rpcRes = await sb.rpc('save_and_sync_question_audio_script', {
      p_question_id: questionId,
      p_audio_script: clean ?? '',
      p_question_code: questionCode ?? null,
    });

    if (!rpcRes.error && rpcRes.data) {
      const payload = rpcRes.data as {
        updated_count?: number;
        synced_question_ids?: string[];
        canonical_code?: string | null;
        audio_script?: string | null;
      };
      const syncedIds = Array.isArray(payload.synced_question_ids)
        ? payload.synced_question_ids
        : [questionId];
      return {
        updatedCount: Math.max(1, Number(payload.updated_count ?? syncedIds.length)),
        syncedQuestionIds: syncedIds,
        canonicalCode: payload.canonical_code ?? null,
        audioScript: payload.audio_script ?? clean,
      };
    }

    if (rpcRes.error && !isMissingRpcError(rpcRes.error.message)) {
      throw new Error(rpcRes.error.message);
    }

    // Fallback khi DB chưa chạy migration 014: ép .select() để phát hiện lỗi 0-row do RLS
    const { data: updatedRows, error } = await sb
      .from('questions')
      .update({ audio_script: clean })
      .eq('id', questionId)
      .select('id, audio_script');
    if (error) {
      throw new Error(`Không thể lưu Audio Script vào Database: ${error.message}`);
    }
    if (!updatedRows || updatedRows.length === 0) {
      throw new Error(
        'Database chặn quyền cập nhật bảng questions (0 dòng được lưu do thiếu RLS FOR UPDATE). Vui lòng chạy migration 014_fix_audio_script_persistence_and_sync.sql trong Supabase SQL Editor.'
      );
    }

    // Đồng bộ chéo best-effort sang bản sao cùng mã câu & error_bank
    const syncedSet = new Set<string>([questionId]);
    if (questionCode) {
      const { data: qList } = await sb
        .from('questions')
        .select('id, source_label, question_text, audio_url');
      const targetNorm = questionCode.trim().toLowerCase();
      const extraIds = (
        (qList ?? []) as Array<{
          id: string;
          source_label?: string;
          question_text?: string;
          audio_url?: string;
        }>
      )
        .filter((q) => {
          if (q.id === questionId) return false;
          const lbl = formatCanonicalCodeLabel(
            extractCanonicalQuestionCode(q.source_label, q.question_text, q.audio_url)
          )?.toLowerCase();
          return lbl === targetNorm;
        })
        .map((q) => q.id);
      if (extraIds.length > 0) {
        await sb
          .from('questions')
          .update({ audio_script: clean })
          .in('id', extraIds);
        extraIds.forEach((id) => syncedSet.add(id));
      }
    }

    const { error: ebErr } = await sb
      .from('error_bank')
      .update({ audio_script: clean })
      .in('question_id', Array.from(syncedSet));
    if (ebErr && !/audio_script|column/i.test(ebErr.message)) {
      console.warn('[dataService] error_bank audio_script sync skipped:', ebErr.message);
    }

    return {
      updatedCount: syncedSet.size,
      syncedQuestionIds: Array.from(syncedSet),
      canonicalCode: questionCode ?? null,
      audioScript: clean,
    };
  },

  async updateQuestionKeyAndRegrade(
    questionId: string,
    newCorrectOption: string,
    syncSameCode = true,
    options?: { isTextEntry?: boolean; acceptedAnswersInput?: string }
  ): Promise<{
    questionId: string;
    newCorrectOption: string;
    acceptedAnswers?: string[];
    canonicalCode: string | null;
    updatedQuestionIds: string[];
    updatedQuestions: number;
    regradedAnswers: number;
    updatedSubmissions: number;
    deletedFalseErrors: number;
    updatedErrorBank: number;
    removedErrorBankIds?: string[];
    usedFallback?: boolean;
  }> {
    const cleanId = String(questionId ?? '').trim();
    if (!cleanId) {
      throw new Error('Thiếu mã ID câu hỏi gốc (question_id) để cập nhật đáp án.');
    }

    const isTextEntry = Boolean(options?.isTextEntry);
    const parsedAccepted = (options?.acceptedAnswersInput ?? newCorrectOption)
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    const newOptUpper = String(newCorrectOption ?? '').trim().toUpperCase();
    const isMcqKey = !isTextEntry && ['A', 'B', 'C', 'D'].includes(newOptUpper);

    if (!isTextEntry && !isMcqKey) {
      throw new Error('Đáp án chuẩn mới không hợp lệ (chỉ chấp nhận A, B, C hoặc D).');
    }
    if (isTextEntry && parsedAccepted.length === 0) {
      throw new Error('Vui lòng nhập ít nhất 1 đáp án đúng cho câu điền từ.');
    }

    const effectiveKeyValue = isTextEntry ? parsedAccepted[0] : newOptUpper;
    const isStudentTextCorrect = (pickedRaw: string | null | undefined, textRaw?: string | null) => {
      const candidate = String(textRaw ?? pickedRaw ?? '').trim().toLowerCase();
      if (!candidate) return false;
      return parsedAccepted.some((acc) => acc.trim().toLowerCase() === candidate);
    };

    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const targetQ = snap.questions.find((q) => q.id === cleanId);
      if (!targetQ) {
        throw new Error('Không tìm thấy câu hỏi gốc trong đề để đổi đáp án.');
      }
      if (!isTextEntry && targetQ.part === 2 && newOptUpper === 'D') {
        throw new Error('Listening Part 2 chỉ có 3 lựa chọn A, B, C.');
      }

      const codeObj = extractCanonicalQuestionCode(
        targetQ.source_label,
        targetQ.question_text,
        targetQ.audio_url
      );
      const canonicalCode = formatCanonicalCodeLabel(codeObj)?.toLowerCase() ?? null;
      const targetIds = new Set<string>([cleanId]);

      if (syncSameCode && canonicalCode) {
        for (const q of snap.questions) {
          const mateCode = formatCanonicalCodeLabel(
            extractCanonicalQuestionCode(q.source_label, q.question_text, q.audio_url)
          )?.toLowerCase();
          if (mateCode && mateCode === canonicalCode) {
            targetIds.add(q.id);
          }
        }
      }

      let updatedQuestions = 0;
      snap.questions = snap.questions.map((q) => {
        if (!targetIds.has(q.id)) return q;
        updatedQuestions += 1;
        return isTextEntry
          ? {
              ...q,
              correct_option: effectiveKeyValue,
              accepted_answers: parsedAccepted,
            }
          : { ...q, correct_option: newOptUpper as AnswerOption };
      });

      let regradedAnswers = 0;
      const affectedSubIds = new Set<string>();
      snap.submissionAnswers = snap.submissionAnswers.map((sa) => {
        if (!targetIds.has(sa.question_id)) return sa;
        regradedAnswers += 1;
        affectedSubIds.add(sa.submission_id);
        const nowCorrect = isTextEntry
          ? isStudentTextCorrect(sa.selected_option, sa.text_answer)
          : String(sa.selected_option ?? '').trim().toUpperCase() === newOptUpper;
        return {
          ...sa,
          is_correct: nowCorrect,
        };
      });

      let updatedSubmissions = 0;
      if (affectedSubIds.size > 0) {
        const correctCountBySub = new Map<string, number>();
        for (const sa of snap.submissionAnswers) {
          if (affectedSubIds.has(sa.submission_id) && sa.is_correct) {
            correctCountBySub.set(
              sa.submission_id,
              (correctCountBySub.get(sa.submission_id) ?? 0) + 1
            );
          }
        }
        snap.submissions = snap.submissions.map((sub) => {
          if (!affectedSubIds.has(sub.id)) return sub;
          updatedSubmissions += 1;
          return {
            ...sub,
            score_correct: correctCountBySub.get(sub.id) ?? 0,
          };
        });
      }

      let deletedFalseErrors = 0;
      let updatedErrorBank = 0;
      const removedErrorBankIds: string[] = [];
      const nextErrorBank: ErrorBankRecord[] = [];
      for (const eb of snap.errorBank) {
        const matchesQuestion = eb.question_id ? targetIds.has(eb.question_id) : false;
        const ebCode = formatCanonicalCodeLabel(
          extractCanonicalQuestionCode(eb.source_label, eb.question_text, eb.audio_url)
        )?.toLowerCase();
        const matchesCode = Boolean(syncSameCode && canonicalCode && ebCode === canonicalCode);
        if (matchesQuestion || matchesCode) {
          const isMatched = isTextEntry
            ? isStudentTextCorrect(eb.last_selected_option ?? eb.selected_option)
            : String(eb.last_selected_option ?? eb.selected_option ?? '')
                .trim()
                .toUpperCase() === newOptUpper;
          if (isMatched && !eb.last_is_lucky_guess) {
            deletedFalseErrors += 1;
            removedErrorBankIds.push(eb.id);
            continue;
          }
          updatedErrorBank += 1;
          nextErrorBank.push({
            ...eb,
            correct_option: effectiveKeyValue,
            updated_at: new Date().toISOString(),
          });
        } else {
          nextErrorBank.push(eb);
        }
      }
      snap.errorBank = nextErrorBank;
      saveDemoSnapshot(snap);

      return {
        questionId: cleanId,
        newCorrectOption: effectiveKeyValue,
        acceptedAnswers: isTextEntry ? parsedAccepted : undefined,
        canonicalCode,
        updatedQuestionIds: Array.from(targetIds),
        updatedQuestions,
        regradedAnswers,
        updatedSubmissions,
        deletedFalseErrors,
        updatedErrorBank,
        removedErrorBankIds,
      };
    }

    const sb = getSupabaseClient()!;

    // Lớp 1: Thử RPC chuẩn update_question_key_and_regrade (khi là câu MCQ A/B/C/D)
    let rpcErrorMessage: string | null = null;
    if (isMcqKey) {
      const { data, error } = await sb.rpc('update_question_key_and_regrade', {
        p_question_id: cleanId,
        p_new_correct_option: newOptUpper,
        p_sync_same_code: syncSameCode,
      });

      if (!error && data) {
        const payload = data as {
          question_id?: string;
          new_correct_option?: string;
          canonical_code?: string | null;
          updated_question_ids?: string[];
          updated_questions?: number;
          regraded_answers?: number;
          updated_submissions?: number;
          deleted_false_errors?: number;
          updated_error_bank?: number;
        };

        return {
          questionId: payload.question_id ?? cleanId,
          newCorrectOption: (payload.new_correct_option ?? newOptUpper) as AnswerOption,
          canonicalCode: payload.canonical_code ?? null,
          updatedQuestionIds: Array.isArray(payload.updated_question_ids)
            ? payload.updated_question_ids
            : [cleanId],
          updatedQuestions: Number(payload.updated_questions ?? 1),
          regradedAnswers: Number(payload.regraded_answers ?? 0),
          updatedSubmissions: Number(payload.updated_submissions ?? 0),
          deletedFalseErrors: Number(payload.deleted_false_errors ?? 0),
          updatedErrorBank: Number(payload.updated_error_bank ?? 0),
          usedFallback: false,
        };
      }
      rpcErrorMessage = error?.message ?? 'RPC không trả kết quả';
    }

    // Lớp 2: Fallback trực tiếp bằng Supabase Client
    const { data: qRow, error: qFetchErr } = await sb
      .from('questions')
      .select('id, assignment_id, part, source_label, question_text, audio_url')
      .eq('id', cleanId)
      .maybeSingle();

    if (qFetchErr) {
      throw new Error(
        `Không thể đọc câu hỏi để đổi đáp án: ${qFetchErr.message}${rpcErrorMessage ? ` (RPC: ${rpcErrorMessage})` : ''}`
      );
    }
    if (!qRow) {
      throw new Error(
        `Không tìm thấy câu hỏi #${cleanId} trong bảng questions.${rpcErrorMessage ? ` (RPC: ${rpcErrorMessage})` : ''}`
      );
    }
    if (!isTextEntry && Number(qRow.part) === 2 && newOptUpper === 'D') {
      throw new Error('Listening Part 2 chỉ có 3 lựa chọn A, B, C.');
    }

    const codeObj = extractCanonicalQuestionCode(
      String(qRow.source_label ?? ''),
      String(qRow.question_text ?? ''),
      qRow.audio_url ? String(qRow.audio_url) : null
    );
    const canonicalCode = formatCanonicalCodeLabel(codeObj)?.toLowerCase() ?? null;
    const targetIds = new Set<string>([cleanId]);

    if (syncSameCode && canonicalCode) {
      const { data: candidateQs } = await sb
        .from('questions')
        .select('id, source_label, question_text, audio_url');
      for (const mate of candidateQs ?? []) {
        const mateCode = formatCanonicalCodeLabel(
          extractCanonicalQuestionCode(
            String(mate.source_label ?? ''),
            String(mate.question_text ?? ''),
            mate.audio_url ? String(mate.audio_url) : null
          )
        )?.toLowerCase();
        if (mateCode && mateCode === canonicalCode) {
          targetIds.add(String(mate.id));
        }
      }
    }

    const targetIdList = Array.from(targetIds);

    const qPatch = isTextEntry
      ? {
          correct_option: effectiveKeyValue,
          accepted_answers: parsedAccepted,
        }
      : { correct_option: newOptUpper };

    const { error: qUpdErr } = await sb
      .from('questions')
      .update(qPatch)
      .in('id', targetIdList);
    if (qUpdErr) {
      throw new Error(
        `Không thể cập nhật đáp án trên bảng questions: ${qUpdErr.message}`
      );
    }

    const { data: affectedAnsRows, error: ansFetchErr } = await sb
      .from('submission_answers')
      .select('id, submission_id, question_id, selected_option, text_answer, is_correct')
      .in('question_id', targetIdList);
    if (ansFetchErr) {
      throw new Error(`Lỗi đọc submission_answers để chấm lại: ${ansFetchErr.message}`);
    }

    let regradedAnswers = 0;
    const affectedSubIds = new Set<string>();
    for (const ans of affectedAnsRows ?? []) {
      const shouldBeCorrect = isTextEntry
        ? isStudentTextCorrect(ans.selected_option, ans.text_answer)
        : String(ans.selected_option ?? '').trim().toUpperCase() === newOptUpper;
      affectedSubIds.add(String(ans.submission_id));
      if (Boolean(ans.is_correct) !== shouldBeCorrect) {
        const { error: ansUpdErr } = await sb
          .from('submission_answers')
          .update({ is_correct: shouldBeCorrect })
          .eq('id', ans.id);
        if (ansUpdErr) {
          throw new Error(`Lỗi chấm lại câu trả lời ${ans.id}: ${ansUpdErr.message}`);
        }
      }
      regradedAnswers += 1;
    }

    let updatedSubmissions = 0;
    for (const subId of affectedSubIds) {
      const { data: subAns, error: subAnsErr } = await sb
        .from('submission_answers')
        .select('is_correct')
        .eq('submission_id', subId);
      if (subAnsErr) {
        throw new Error(`Lỗi đọc đáp án bài nộp ${subId}: ${subAnsErr.message}`);
      }
      const nextScore = (subAns ?? []).filter((r) => Boolean(r.is_correct)).length;
      const { error: subUpdErr } = await sb
        .from('submissions')
        .update({ score_correct: nextScore })
        .eq('id', subId);
      if (subUpdErr) {
        throw new Error(`Lỗi cập nhật tổng điểm bài nộp ${subId}: ${subUpdErr.message}`);
      }
      updatedSubmissions += 1;
    }

    const { data: allEbRows, error: ebFetchErr } = await sb
      .from('error_bank')
      .select(
        'id, question_id, source_label, question_text, audio_url, selected_option, last_selected_option, last_is_lucky_guess'
      );
    if (ebFetchErr) {
      throw new Error(`Lỗi đọc Kho câu yếu khi chấm lại: ${ebFetchErr.message}`);
    }

    const removeIds: string[] = [];
    const updateIds: string[] = [];
    for (const eb of allEbRows ?? []) {
      const matchesQ = eb.question_id ? targetIds.has(String(eb.question_id)) : false;
      const ebCode = formatCanonicalCodeLabel(
        extractCanonicalQuestionCode(
          String(eb.source_label ?? ''),
          String(eb.question_text ?? ''),
          eb.audio_url ? String(eb.audio_url) : null
        )
      )?.toLowerCase();
      const matchesCode = Boolean(syncSameCode && canonicalCode && ebCode === canonicalCode);
      if (!matchesQ && !matchesCode) continue;

      const isMatched = isTextEntry
        ? isStudentTextCorrect(eb.last_selected_option ?? eb.selected_option)
        : String(eb.last_selected_option ?? eb.selected_option ?? '')
            .trim()
            .toUpperCase() === newOptUpper;

      if (isMatched && !eb.last_is_lucky_guess) {
        removeIds.push(String(eb.id));
      } else {
        updateIds.push(String(eb.id));
      }
    }

    if (removeIds.length > 0) {
      const { error: delErr } = await sb
        .from('error_bank')
        .delete()
        .in('id', removeIds);
      if (delErr) {
        throw new Error(`Lỗi xóa câu bị chấm oan khỏi Kho câu yếu: ${delErr.message}`);
      }
    }

    if (updateIds.length > 0) {
      const { error: ebUpdErr } = await sb
        .from('error_bank')
        .update({
          correct_option: effectiveKeyValue,
          updated_at: new Date().toISOString(),
        })
        .in('id', updateIds);
      if (ebUpdErr) {
        throw new Error(`Lỗi cập nhật đáp án trong Kho câu yếu: ${ebUpdErr.message}`);
      }
    }

    return {
      questionId: cleanId,
      newCorrectOption: effectiveKeyValue,
      acceptedAnswers: isTextEntry ? parsedAccepted : undefined,
      canonicalCode,
      updatedQuestionIds: targetIdList,
      updatedQuestions: targetIdList.length,
      regradedAnswers,
      updatedSubmissions,
      deletedFalseErrors: removeIds.length,
      updatedErrorBank: updateIds.length,
      removedErrorBankIds: removeIds,
      usedFallback: true,
    };
  },

  async updateQuestionAnswerKeyAndRegrade(
    questionId: string,
    newKey: string,
    syncSameCode = true,
    options?: { isTextEntry?: boolean; acceptedAnswersInput?: string }
  ) {
    return questionMaintenanceDomain.updateQuestionKeyAndRegrade(
      questionId,
      newKey,
      syncSameCode,
      options
    );
  },

  async bulkUpdateQuestionKeysAndRegrade(
    updates: Array<{
      questionId: string;
      newCorrectOption: AnswerOption;
      syncSameCode?: boolean;
    }>
  ): Promise<{
    updatedQuestionsCount: number;
    regradedAnswersTotal: number;
    deletedFalseErrorsTotal: number;
    updatedMap: Record<string, AnswerOption>;
  }> {
    let updatedQuestionsCount = 0;
    let regradedAnswersTotal = 0;
    let deletedFalseErrorsTotal = 0;
    const updatedMap: Record<string, AnswerOption> = {};

    for (const u of updates) {
      const res = await questionMaintenanceDomain.updateQuestionKeyAndRegrade(
        u.questionId,
        u.newCorrectOption,
        u.syncSameCode ?? true
      );
      updatedQuestionsCount += res.updatedQuestions;
      regradedAnswersTotal += res.regradedAnswers;
      deletedFalseErrorsTotal += res.deletedFalseErrors;
      for (const qid of res.updatedQuestionIds) {
        updatedMap[qid] = res.newCorrectOption as AnswerOption;
      }
    }

    return {
      updatedQuestionsCount,
      regradedAnswersTotal,
      deletedFalseErrorsTotal,
      updatedMap,
    };
  },

  async bulkSyncAudioScriptsByCode(
    entries: Array<{
      code: string;
      audio_script: string;
      question_id?: string | null;
    }>
  ): Promise<{
    updatedQuestions: number;
    updatedErrorBank: number;
    syncedByQuestionId: Record<string, string>;
  }> {
    const cleanEntries = entries
      .map((e) => ({
        code: (e.code ?? '').trim(),
        audio_script: (e.audio_script ?? '').trim(),
        question_id: e.question_id ?? null,
      }))
      .filter((e) => Boolean(e.audio_script) && (Boolean(e.code) || Boolean(e.question_id)));

    if (cleanEntries.length === 0) {
      return { updatedQuestions: 0, updatedErrorBank: 0, syncedByQuestionId: {} };
    }

    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const syncedByQuestionId: Record<string, string> = {};
      let updatedQuestions = 0;
      let updatedErrorBank = 0;

      for (const entry of cleanEntries) {
        const entryCode = formatCanonicalCodeLabel(
          extractCanonicalQuestionCode(entry.code, '', '')
        )?.toLowerCase();
        const entryQNum = entry.code.replace(/^q/i, '').replace(/^0+/, '').trim();

        snap.questions = snap.questions.map((q) => {
          const qCodeObj = extractCanonicalQuestionCode(
            q.source_label,
            q.question_text,
            q.audio_url
          );
          const qCanonical = formatCanonicalCodeLabel(qCodeObj)?.toLowerCase();
          const matched =
            (entry.question_id && q.id === entry.question_id) ||
            (entryCode && qCanonical === entryCode) ||
            (!entryCode && entryQNum && qCodeObj.qKey === entryQNum);
          if (!matched) return q;
          updatedQuestions += 1;
          syncedByQuestionId[q.id] = entry.audio_script;
          return {
            ...q,
            audio_script: entry.audio_script,
            audioScript: entry.audio_script,
          };
        });

        snap.errorBank = snap.errorBank.map((eb) => {
          const ebCodeObj = extractCanonicalQuestionCode(
            eb.source_label,
            eb.question_text,
            eb.audio_url
          );
          const ebCanonical = formatCanonicalCodeLabel(ebCodeObj)?.toLowerCase();
          const matched =
            (eb.question_id && Boolean(syncedByQuestionId[eb.question_id])) ||
            (entryCode && ebCanonical === entryCode) ||
            (!entryCode && entryQNum && ebCodeObj.qKey === entryQNum);
          if (!matched) return eb;
          updatedErrorBank += 1;
          return { ...eb, audio_script: entry.audio_script };
        });
      }

      saveDemoSnapshot(snap);
      return { updatedQuestions, updatedErrorBank, syncedByQuestionId };
    }

    const sb = getSupabaseClient()!;
    const rpcRes = await sb.rpc('bulk_sync_audio_scripts_by_code', {
      p_scripts: cleanEntries,
    });

    if (!rpcRes.error && rpcRes.data) {
      const payload = rpcRes.data as {
        updated_questions?: number;
        updated_error_bank?: number;
        synced_by_question_id?: Record<string, string>;
      };
      return {
        updatedQuestions: Number(payload.updated_questions ?? 0),
        updatedErrorBank: Number(payload.updated_error_bank ?? 0),
        syncedByQuestionId: payload.synced_by_question_id ?? {},
      };
    }

    if (rpcRes.error && !isMissingRpcError(rpcRes.error.message)) {
      throw new Error(rpcRes.error.message);
    }

    const syncedByQuestionId: Record<string, string> = {};
    let updatedQuestions = 0;
    let updatedErrorBank = 0;
    for (const entry of cleanEntries) {
      if (!entry.question_id) continue;
      const res = await questionMaintenanceDomain.updateQuestionAudioScript(
        entry.question_id,
        entry.audio_script,
        entry.code
      );
      updatedQuestions += res.updatedCount;
      for (const qId of res.syncedQuestionIds) {
        syncedByQuestionId[qId] = entry.audio_script;
      }
      updatedErrorBank += res.syncedQuestionIds.length;
    }

    return { updatedQuestions, updatedErrorBank, syncedByQuestionId };
  },

  async updateQuestionAudioUrl(
    questionId: string | null | undefined,
    audioUrl: string | null,
    errorBankId?: string | null
  ): Promise<void> {
    const clean = audioUrl && audioUrl.trim() ? audioUrl.trim() : null;
    if (clean) {
      assertNoBase64MediaUrl(clean);
      if (clean.startsWith('tts://')) {
        throw new Error(
          'Không dùng link tts:// giọng AI cho câu Listening. Hãy gắn link MP3 gốc (https://...).'
        );
      }
    }
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      if (questionId) {
        snap.questions = snap.questions.map((q) =>
          q.id === questionId ? { ...q, audio_url: clean } : q
        );
      }
      snap.errorBank = snap.errorBank.map((eb) =>
        (questionId && eb.question_id === questionId) ||
        (errorBankId && eb.id === errorBankId)
          ? { ...eb, audio_url: clean }
          : eb
      );
      saveDemoSnapshot(snap);
      return;
    }

    const sb = getSupabaseClient()!;
    if (questionId) {
      const { error } = await sb
        .from('questions')
        .update({ audio_url: clean })
        .eq('id', questionId);
      if (error) {
        throw new Error(error.message);
      }
      await sb
        .from('error_bank')
        .update({ audio_url: clean })
        .eq('question_id', questionId);
    }
    if (errorBankId) {
      const { error: ebErr } = await sb
        .from('error_bank')
        .update({ audio_url: clean })
        .eq('id', errorBankId);
      if (ebErr && !/audio_url|column/i.test(ebErr.message)) {
        console.warn('[dataService] error_bank audio_url update skipped:', ebErr.message);
      }
    }
  },
};
