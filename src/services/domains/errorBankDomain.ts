import { normalizeErrorTagList, normalizeLegacyTag } from '../../constants/errorTaxonomy';
import {
  ErrorBankRecord,
  ErrorReviewAttemptResult,
  ErrorTag,
  QuestionRecord,
  StudentWeaknessProfilePayload,
} from '../../types';
import { autoTagErrorQuestion } from '../../utils/errorAutoTagger';
import {
  ErrorMasteryThreshold,
  getErrorMasteryThreshold,
  normalizeMasteryThreshold,
  setErrorMasteryThreshold,
} from '../../utils/errorMasteryConfig';
import {
  buildWorkspaceQuestionLookup,
  resolveQuestionRealAudioAndScript,
} from '../../utils/questionAudioResolver';
import type {
  QuestionOutcomeSyncItem,
  SyncQuestionOutcomesResult,
} from '../demoStore';
import { getSupabaseClient } from '../supabaseClient';
import {
  isMissingColumnOrTableError,
  isMissingRpcError,
  loadDemoStore,
  resolveEffectiveStudentPin,
  useLiveSupabase,
} from './sharedRpcHelpers';

export const errorBankDomain = {
  // --------------------------------------------------------------------------
  // ERROR BANK CRUD & AUTO-TAGGING
  // --------------------------------------------------------------------------
  async addErrorBankItem(
    teacherId: string,
    item: Omit<ErrorBankRecord, 'id' | 'created_at'>
  ): Promise<ErrorBankRecord> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, makeId, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const nowIso = new Date().toISOString();
      if (item.question_id) {
        const idx = snap.errorBank.findIndex(
          (eb) =>
            eb.student_id === item.student_id &&
            eb.question_id === item.question_id
        );
        if (idx >= 0) {
          const updated: ErrorBankRecord = {
            ...snap.errorBank[idx],
            ...item,
            id: snap.errorBank[idx].id,
            created_at: snap.errorBank[idx].created_at,
            updated_at: nowIso,
          };
          snap.errorBank[idx] = updated;
          saveDemoSnapshot(snap);
          return updated;
        }
      }
      const created: ErrorBankRecord = {
        ...item,
        id: makeId('eb'),
        created_at: nowIso,
        updated_at: nowIso,
      };
      snap.errorBank.unshift(created);
      saveDemoSnapshot(snap);
      return created;
    }
    const sb = getSupabaseClient()!;
    if (item.question_id) {
      const { data: upserted, error: upsertErr } = await sb
        .from('error_bank')
        .upsert(
          { ...item, teacher_id: teacherId, updated_at: new Date().toISOString() },
          { onConflict: 'student_id,question_id' }
        )
        .select()
        .single();
      if (!upsertErr && upserted) {
        return upserted as ErrorBankRecord;
      }
      if (upsertErr && !/unique|constraint|on conflict/i.test(upsertErr.message)) {
        throw new Error(upsertErr.message);
      }
    }
    const { data, error } = await sb
      .from('error_bank')
      .insert({ ...item, teacher_id: teacherId })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ErrorBankRecord;
  },

  async updateErrorBankItem(
    id: string,
    patch: Partial<ErrorBankRecord>
  ): Promise<ErrorBankRecord> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      let updated: ErrorBankRecord | null = null;
      snap.errorBank = snap.errorBank.map((eb) => {
        if (eb.id === id) {
          updated = { ...eb, ...patch };
          return updated;
        }
        return eb;
      });
      saveDemoSnapshot(snap);
      if (!updated) throw new Error('Không tìm thấy mục trong Error Bank.');
      return updated;
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('error_bank')
      .update(patch)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ErrorBankRecord;
  },

  async deleteErrorBankItem(id: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      snap.errorBank = snap.errorBank.filter((e) => e.id !== id);
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('error_bank').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async verifyErrorBankItem(
    id: string,
    verified = true
  ): Promise<ErrorBankRecord> {
    if (!useLiveSupabase()) {
      const { demoVerifyErrorBankItem } = await loadDemoStore();
      return demoVerifyErrorBankItem(id, verified);
    }
    const sb = getSupabaseClient()!;
    const nowIso = new Date().toISOString();
    const { data, error } = await sb
      .from('error_bank')
      .update({
        tag_verified: verified,
        verified_at: verified ? nowIso : null,
        updated_at: nowIso,
      })
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ErrorBankRecord;
  },

  async updateErrorBankTags(
    id: string,
    payload: {
      error_tags: ErrorTag[];
      primary_tag?: ErrorTag | null;
      sub_skill?: string | null;
      teacher_note?: string;
    }
  ): Promise<ErrorBankRecord> {
    if (!useLiveSupabase()) {
      const { demoUpdateErrorBankTags } = await loadDemoStore();
      return demoUpdateErrorBankTags(id, payload);
    }
    const sb = getSupabaseClient()!;
    const nowIso = new Date().toISOString();
    const cleanTags = normalizeErrorTagList(payload.error_tags);
    const primary = payload.primary_tag
      ? normalizeLegacyTag(payload.primary_tag)
      : (cleanTags[0] ?? null);

    const updateBody: Record<string, unknown> = {
      error_tags: cleanTags,
      primary_tag: primary,
      tag_source: 'teacher',
      tag_verified: true,
      verified_at: nowIso,
      updated_at: nowIso,
    };
    if (payload.sub_skill !== undefined) updateBody.sub_skill = payload.sub_skill;
    if (payload.teacher_note !== undefined) updateBody.teacher_note = payload.teacher_note;

    let { data, error } = await sb
      .from('error_bank')
      .update(updateBody)
      .eq('id', id)
      .select()
      .single();
    if (error && isMissingColumnOrTableError(error.message)) {
      const retry = await sb
        .from('error_bank')
        .update({
          error_tags: cleanTags,
          ...(payload.teacher_note !== undefined
            ? { teacher_note: payload.teacher_note }
            : {}),
        })
        .eq('id', id)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw new Error(error.message);
    return data as ErrorBankRecord;
  },

  async bulkVerifyErrorBankItems(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    if (!useLiveSupabase()) {
      const { demoBulkVerifyErrorBankItems } = await loadDemoStore();
      return demoBulkVerifyErrorBankItems(ids);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('verify_or_edit_error_tags', {
      p_ids: ids,
      p_mark_as_teacher_edit: false,
    });
    if (!error && typeof data === 'number') {
      return data;
    }
    const nowIso = new Date().toISOString();
    const { error: updErr } = await sb
      .from('error_bank')
      .update({ tag_verified: true, verified_at: nowIso, updated_at: nowIso })
      .in('id', ids);
    if (updErr) throw new Error(updErr.message);
    return ids.length;
  },

  async backfillAutoTagsForStudent(studentId?: string): Promise<number> {
    if (!useLiveSupabase()) {
      const { demoBackfillAutoTagsForStudent } = await loadDemoStore();
      return demoBackfillAutoTagsForStudent(studentId);
    }
    const sb = getSupabaseClient()!;
    let errQuery = sb.from('error_bank').select('*');
    if (studentId) errQuery = errQuery.eq('student_id', studentId);

    const [errRes, qRes, libRes] = await Promise.all([
      errQuery,
      sb.from('questions').select('*'),
      sb.from('vocab_library').select('word'),
    ]);
    if (errRes.error) throw new Error(errRes.error.message);

    const allQuestions = (qRes.data ?? []) as QuestionRecord[];
    const qById = new Map(allQuestions.map((q) => [q.id, q]));
    const knownVocabWords = (
      (libRes.data ?? []) as Array<{ word: string }>
    ).map((l) => l.word);

    const nowIso = new Date().toISOString();
    let updatedCount = 0;

    for (const eb of (errRes.data ?? []) as ErrorBankRecord[]) {
      const needsTag =
        (eb.error_tags ?? []).length === 0 || !eb.tag_verified;
      if (!needsTag) continue;

      const q = eb.question_id ? qById.get(eb.question_id) : undefined;
      const groupMates = q
        ? allQuestions.filter(
            (m) =>
              m.assignment_id === q.assignment_id &&
              ((Boolean(q.group_id) && m.group_id === q.group_id) ||
                (Boolean(q.audio_url) && m.audio_url === q.audio_url))
          )
        : [];
      const orderInGroup = q ? groupMates.findIndex((m) => m.id === q.id) : -1;
      const tagged = autoTagErrorQuestion({
        part: q?.part ?? eb.part,
        group_id: q?.group_id ?? eb.group_id ?? null,
        audio_script: q?.audio_script ?? eb.audio_script ?? null,
        audio_url: q?.audio_url ?? eb.audio_url ?? null,
        question_text: q?.question_text || eb.question_text,
        passage_text: q?.passage_text ?? eb.passage_text,
        options: q?.options ?? eb.options,
        correct_option: q?.correct_option ?? eb.correct_option,
        explanation: q?.explanation || eb.explanation,
        evidence_sentence: q?.evidence_sentence ?? eb.evidence_sentence,
        source_label: q?.source_label || eb.source_label,
        order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
        groupQuestions: groupMates,
        selected_option: eb.last_selected_option ?? eb.selected_option ?? null,
        is_correct: false,
        is_lucky_guess: Boolean(eb.last_is_lucky_guess),
        time_spent_seconds: eb.last_time_spent_seconds ?? 0,
        knownVocabWords,
      });

      const updatePayload: Record<string, unknown> = {
        error_tags: tagged.error_tags,
        auto_tags: tagged.error_tags,
        primary_tag: tagged.primary_tag,
        auto_confidence: tagged.auto_confidence,
        auto_tag_reason: tagged.auto_tag_reason,
        diagnostic_evidence: tagged.diagnostic_evidence ?? null,
        sub_skill: tagged.sub_skill,
        tag_source: 'auto',
        tag_verified: false,
        updated_at: nowIso,
      };
      let { error: uErr } = await sb
        .from('error_bank')
        .update(updatePayload)
        .eq('id', eb.id);
      if (uErr && /diagnostic_evidence/i.test(uErr.message)) {
        const { diagnostic_evidence: _de, ...fallbackUpd } = updatePayload;
        const retry = await sb
          .from('error_bank')
          .update(fallbackUpd)
          .eq('id', eb.id);
        uErr = retry.error;
      }
      if (!uErr) updatedCount += 1;
    }

    return updatedCount;
  },

  async reanalyzeListeningErrorsFromScript(options?: {
    studentId?: string;
    includeLowConfidenceVerified?: boolean;
    forceUpgradeEngineV2?: boolean;
  }): Promise<number> {
    if (!useLiveSupabase()) {
      const { demoReanalyzeListeningErrorsFromScript } = await loadDemoStore();
      return demoReanalyzeListeningErrorsFromScript(options);
    }
    const sb = getSupabaseClient()!;
    let errQuery = sb.from('error_bank').select('*').lte('part', 4);
    if (options?.studentId) errQuery = errQuery.eq('student_id', options.studentId);

    const [errRes, qRes, libRes] = await Promise.all([
      errQuery,
      sb.from('questions').select('*'),
      sb.from('vocab_library').select('word'),
    ]);
    if (errRes.error) throw new Error(errRes.error.message);

    const allQuestions = (qRes.data ?? []) as QuestionRecord[];
    const lookup = buildWorkspaceQuestionLookup(allQuestions);
    const knownVocabWords = (
      (libRes.data ?? []) as Array<{ word: string }>
    ).map((l) => l.word);

    const nowIso = new Date().toISOString();
    let updatedCount = 0;

    for (const eb of (errRes.data ?? []) as ErrorBankRecord[]) {
      const q = eb.question_id ? lookup.byId.get(eb.question_id) : undefined;
      const part = q?.part ?? eb.part;
      if (part > 4) continue;

      const isLowConfOrV1 =
        !eb.diagnostic_evidence ||
        (eb.diagnostic_evidence.engine_version ?? 1) < 2 ||
        (eb.auto_confidence ?? 0) < 0.75;
      if (
        eb.tag_verified &&
        !options?.forceUpgradeEngineV2 &&
        !(options?.includeLowConfidenceVerified && isLowConfOrV1)
      ) {
        continue;
      }

      const crossResolved = resolveQuestionRealAudioAndScript(
        {
          id: eb.id,
          question_id: eb.question_id,
          part,
          source_label: q?.source_label || eb.source_label,
          question_text: q?.question_text || eb.question_text,
          audio_url: q?.audio_url ?? eb.audio_url ?? null,
          audio_script: q?.audio_script ?? eb.audio_script ?? null,
        },
        lookup
      );

      const effectiveAudioUrl =
        crossResolved.audioUrl ?? q?.audio_url ?? eb.audio_url ?? null;
      const effectiveAudioScript =
        q?.audio_script?.trim() ||
        crossResolved.inheritedScript ||
        eb.audio_script?.trim() ||
        null;

      const groupMates = q
        ? allQuestions.filter(
            (m) =>
              m.assignment_id === q.assignment_id &&
              ((Boolean(q.group_id) && m.group_id === q.group_id) ||
                (Boolean(q.audio_url) && m.audio_url === q.audio_url))
          )
        : [];
      const orderInGroup = q ? groupMates.findIndex((m) => m.id === q.id) : -1;

      const tagged = autoTagErrorQuestion({
        part,
        group_id: q?.group_id ?? eb.group_id ?? null,
        audio_script: effectiveAudioScript,
        audio_url: effectiveAudioUrl,
        question_text: q?.question_text || eb.question_text,
        passage_text: q?.passage_text ?? eb.passage_text,
        options: q?.options ?? eb.options,
        correct_option: q?.correct_option ?? eb.correct_option,
        explanation: q?.explanation || eb.explanation,
        evidence_sentence: q?.evidence_sentence ?? eb.evidence_sentence,
        source_label: q?.source_label || eb.source_label,
        order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
        groupQuestions: groupMates,
        selected_option: eb.last_selected_option ?? eb.selected_option ?? null,
        is_correct: false,
        is_lucky_guess: Boolean(eb.last_is_lucky_guess),
        time_spent_seconds: eb.last_time_spent_seconds ?? 0,
        knownVocabWords,
      });

      const updatePayload: Record<string, unknown> = eb.tag_verified
        ? {
            ...(effectiveAudioScript ? { audio_script: effectiveAudioScript } : {}),
            ...(effectiveAudioUrl ? { audio_url: effectiveAudioUrl } : {}),
            auto_tags: tagged.error_tags,
            auto_confidence: tagged.auto_confidence,
            auto_tag_reason: tagged.auto_tag_reason,
            diagnostic_evidence: tagged.diagnostic_evidence ?? null,
            updated_at: nowIso,
          }
        : {
            ...(effectiveAudioScript ? { audio_script: effectiveAudioScript } : {}),
            ...(effectiveAudioUrl ? { audio_url: effectiveAudioUrl } : {}),
            error_tags: tagged.error_tags,
            auto_tags: tagged.error_tags,
            primary_tag: tagged.primary_tag,
            auto_confidence: tagged.auto_confidence,
            auto_tag_reason: tagged.auto_tag_reason,
            diagnostic_evidence: tagged.diagnostic_evidence ?? null,
            sub_skill: tagged.sub_skill,
            tag_source: 'auto',
            tag_verified: false,
            updated_at: nowIso,
          };

      let { error: uErr } = await sb
        .from('error_bank')
        .update(updatePayload)
        .eq('id', eb.id);
      if (uErr && /diagnostic_evidence|audio_script|audio_url/i.test(uErr.message)) {
        const {
          diagnostic_evidence: _de,
          audio_script: _as,
          audio_url: _au,
          ...fallbackUpd
        } = updatePayload;
        const retry = await sb
          .from('error_bank')
          .update(fallbackUpd)
          .eq('id', eb.id);
        uErr = retry.error;
      }
      if (!uErr) updatedCount += 1;
    }

    return updatedCount;
  },

  // --------------------------------------------------------------------------
  // STUDENT ERROR SELF-PRACTICE, REVIEW LOCK & PEDAGOGY SETTINGS
  // --------------------------------------------------------------------------
  async getStudentWeaknessProfile(
    pin: string,
    options?: { studentId?: string | null }
  ): Promise<StudentWeaknessProfilePayload> {
    const effectivePin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      const { demoGetStudentWeaknessProfile } = await loadDemoStore();
      return demoGetStudentWeaknessProfile(effectivePin, options?.studentId);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_weakness_profile', {
      p_pin: effectivePin,
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        throw new Error(
          'Hàm RPC get_student_weakness_profile chưa được cài trên Supabase. Vui lòng chạy lại supabase/schema.sql trong SQL Editor.'
        );
      }
      throw new Error(error.message);
    }
    return data as unknown as StudentWeaknessProfilePayload;
  },

  async syncStudentQuestionOutcomes(
    studentId: string,
    outcomes: QuestionOutcomeSyncItem[],
    masteryThresholdInput?: number
  ): Promise<SyncQuestionOutcomesResult> {
    const threshold = Math.max(
      1,
      Math.min(5, masteryThresholdInput ?? getErrorMasteryThreshold())
    );
    if (!studentId || outcomes.length === 0) {
      return { syncedCount: 0, newlyMasteredIds: [], reopenedIds: [] };
    }
    if (!useLiveSupabase()) {
      const { demoSyncStudentQuestionOutcomes } = await loadDemoStore();
      return demoSyncStudentQuestionOutcomes(studentId, outcomes, threshold);
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('sync_student_question_outcomes', {
      p_student_id: studentId,
      p_outcomes: outcomes,
      p_mastery_threshold: threshold,
    });
    if (error) {
      console.warn('[dataService.syncStudentQuestionOutcomes]', error.message);
      return { syncedCount: 0, newlyMasteredIds: [], reopenedIds: [] };
    }

    const parsed = (data ?? {}) as {
      synced_count?: number;
      newly_mastered_ids?: string[];
      reopened_ids?: string[];
    };
    return {
      syncedCount: Number(parsed.synced_count ?? 0),
      newlyMasteredIds: Array.isArray(parsed.newly_mastered_ids)
        ? parsed.newly_mastered_ids
        : [],
      reopenedIds: Array.isArray(parsed.reopened_ids) ? parsed.reopened_ids : [],
    };
  },

  async recordErrorReviewAttempt(
    pin: string,
    errorBankId: string,
    isCorrect: boolean,
    verifiedReason: boolean,
    options?: { selectedOption?: string | null }
  ): Promise<ErrorReviewAttemptResult> {
    const effectivePin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      const { demoRecordErrorReviewAttempt } = await loadDemoStore();
      return demoRecordErrorReviewAttempt(
        effectivePin,
        errorBankId,
        isCorrect,
        verifiedReason,
        {
          selectedOption: options?.selectedOption,
        }
      );
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('record_error_review_attempt', {
      p_error_bank_id: errorBankId,
      p_selected_option: options?.selectedOption ?? null,
      p_verified_reason: verifiedReason,
      p_is_lucky_guess: false,
      p_pin: effectivePin || null,
    });
    if (error) {
      throw new Error(error.message);
    }
    return data as unknown as ErrorReviewAttemptResult;
  },

  async unlockErrorReviewEarly(errorBankId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoUnlockErrorReviewEarly } = await loadDemoStore();
      demoUnlockErrorReviewEarly(errorBankId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.rpc('unlock_error_review_early', {
      p_error_bank_id: errorBankId,
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        const nowIso = new Date().toISOString();
        const { error: updErr } = await sb
          .from('error_bank')
          .update({ unlock_review_at: nowIso, updated_at: nowIso })
          .eq('id', errorBankId);
        if (updErr) throw new Error(updErr.message);
        return;
      }
      throw new Error(error.message);
    }
  },

  async recordSelfPracticeAttempt(
    pin: string,
    errorBankId: string,
    isCorrect: boolean
  ): Promise<{
    id: string;
    status: ErrorBankRecord['status'];
    self_practice_correct_count: number;
    consecutive_correct_count?: number;
  }> {
    const effectivePin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      const { demoRecordSelfPracticeAttempt } = await loadDemoStore();
      return demoRecordSelfPracticeAttempt(effectivePin, errorBankId, isCorrect);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('record_self_practice_attempt', {
      p_pin: effectivePin,
      p_error_bank_id: errorBankId,
      p_is_correct: isCorrect,
    });
    if (error) throw new Error(error.message);
    return data as {
      id: string;
      status: ErrorBankRecord['status'];
      self_practice_correct_count: number;
      consecutive_correct_count?: number;
    };
  },

  async fetchTeacherPedagogySettings(): Promise<{
    mastery_streak_threshold: ErrorMasteryThreshold;
    has_cloud_row: boolean;
  }> {
    if (!useLiveSupabase()) {
      const { demoFetchTeacherPedagogySettings } = await loadDemoStore();
      return {
        ...demoFetchTeacherPedagogySettings(),
        has_cloud_row: true,
      };
    }
    const sb = getSupabaseClient()!;
    const { data: userData } = await sb.auth.getUser();
    const uid = userData?.user?.id;
    if (!uid) {
      return {
        mastery_streak_threshold: getErrorMasteryThreshold(),
        has_cloud_row: false,
      };
    }
    const { data, error } = await sb
      .from('teacher_pedagogy_settings')
      .select('mastery_streak_threshold')
      .eq('teacher_id', uid)
      .maybeSingle();

    if (error || !data) {
      return {
        mastery_streak_threshold: getErrorMasteryThreshold(),
        has_cloud_row: false,
      };
    }

    const threshold = normalizeMasteryThreshold(
      (data as { mastery_streak_threshold?: number }).mastery_streak_threshold
    );
    setErrorMasteryThreshold(threshold);
    return {
      mastery_streak_threshold: threshold,
      has_cloud_row: true,
    };
  },

  async saveTeacherPedagogySettings(
    threshold: ErrorMasteryThreshold
  ): Promise<{ mastery_streak_threshold: ErrorMasteryThreshold }> {
    const safe = normalizeMasteryThreshold(threshold);
    setErrorMasteryThreshold(safe);
    if (!useLiveSupabase()) {
      const { demoSaveTeacherPedagogySettings } = await loadDemoStore();
      return demoSaveTeacherPedagogySettings(safe);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('upsert_teacher_pedagogy_settings', {
      p_mastery_streak_threshold: safe,
    });
    if (error) throw new Error(error.message);
    const saved = normalizeMasteryThreshold(
      (data as { mastery_streak_threshold?: number } | null)?.mastery_streak_threshold ?? safe
    );
    setErrorMasteryThreshold(saved);
    return { mastery_streak_threshold: saved };
  },

  async fetchStudentPedagogySettings(
    pin?: string | null,
    studentId?: string | null
  ): Promise<{ mastery_streak_threshold: ErrorMasteryThreshold }> {
    if (!useLiveSupabase()) {
      const { demoFetchStudentPedagogySettings } = await loadDemoStore();
      return demoFetchStudentPedagogySettings();
    }
    const sb = getSupabaseClient()!;
    const effectivePin = resolveEffectiveStudentPin(pin ?? '');
    const { data, error } = await sb.rpc('get_student_pedagogy_settings', {
      p_pin: effectivePin || null,
      p_student_id: studentId ?? null,
    });
    if (error) {
      return { mastery_streak_threshold: getErrorMasteryThreshold() };
    }
    const threshold = normalizeMasteryThreshold(
      (data as { mastery_streak_threshold?: number } | null)?.mastery_streak_threshold
    );
    setErrorMasteryThreshold(threshold);
    return { mastery_streak_threshold: threshold };
  },
};
