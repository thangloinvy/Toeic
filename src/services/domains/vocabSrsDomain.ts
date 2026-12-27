import {
  StudentVocabDeckPayload,
  StudentVocabRequestResult,
  VocabBulkImportItem,
  VocabBulkImportMode,
  VocabBulkImportResult,
  VocabCardDirectionalTelemetryInput,
  VocabCardRecord,
  VocabGameSessionRecord,
  VocabGameType,
  VocabMediaType,
} from '../../types';
import {
  clearStudentSessionSync,
  getSavedStudentSessionSync,
  isInvalidStudentPinError,
  saveStudentSessionSync,
  unwrapPinAuthRpcPayload,
} from '../../utils/studentSessionStorage';
import { saveStudyDirection, VocabStudyDirection } from '../../utils/vocabStudy';
import { getSupabaseClient } from '../supabaseClient';
import {
  isMissingRpcError,
  loadDemoStore,
  resolveEffectiveStudentPin,
  syncWordToSupabaseLibrary,
  useLiveSupabase,
} from './sharedRpcHelpers';

export const vocabSrsDomain = {
  // --------------------------------------------------------------------------
  // VOCAB CARDS (SRS)
  // --------------------------------------------------------------------------
  async upsertVocabCard(
    teacherId: string,
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string },
    options: { preserveLibrary?: boolean } = {}
  ): Promise<VocabCardRecord> {
    if (!useLiveSupabase()) {
      const {
        loadDemoSnapshot,
        makeId,
        saveDemoSnapshot,
        upsertDemoLibraryEntryInSnap,
      } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const existing = options.preserveLibrary && snap.vocabLibrary?.find(
        entry => entry.word_normalized === card.word.trim().toLowerCase()
      );
      const libEntry = existing || upsertDemoLibraryEntryInSnap(snap, {
        word: card.word,
        part_of_speech: card.part_of_speech,
        toeic_meaning: card.toeic_meaning,
        common_trap_meaning: card.common_trap_meaning,
        example_sentence: card.example_sentence,
        media_url: card.media_url ?? null,
        media_type: card.media_type ?? null,
        source_tag: card.source_label,
      });
      if (card.id) {
        let updated: VocabCardRecord | null = null;
        snap.vocabCards = snap.vocabCards.map((c) => {
          if (c.id === card.id) {
            updated = {
              ...c,
              ...card,
              library_id: libEntry?.id ?? card.library_id ?? c.library_id ?? null,
              status: card.status ?? 'approved',
              requested_by: card.requested_by ?? c.requested_by ?? 'teacher',
            };
            return updated;
          }
          return c;
        });
        saveDemoSnapshot(snap);
        return updated!;
      }
      const created: VocabCardRecord = {
        ...card,
        id: makeId('vc'),
        library_id: libEntry?.id ?? card.library_id ?? null,
        status: card.status ?? 'approved',
        requested_by: card.requested_by ?? 'teacher',
        created_at: new Date().toISOString(),
      };
      snap.vocabCards.unshift(created);
      saveDemoSnapshot(snap);
      return created;
    }

    const sb = getSupabaseClient()!;
    const libEntry = await syncWordToSupabaseLibrary({
      preserveExisting: options.preserveLibrary,
      word: card.word,
      part_of_speech: card.part_of_speech,
      toeic_meaning: card.toeic_meaning,
      common_trap_meaning: card.common_trap_meaning,
      example_sentence: card.example_sentence,
      media_url: card.media_url ?? null,
      media_type: card.media_type ?? null,
      source_tag: card.source_label,
    });

    if (card.id) {
      const { id, ...rest } = card;
      const updatePayload = {
        ...rest,
        library_id: libEntry?.id ?? rest.library_id ?? null,
        status: rest.status ?? 'approved',
      };
      let { data, error } = await sb
        .from('vocab_cards')
        .update(updatePayload)
        .eq('id', id)
        .select()
        .single();
      if (
        error &&
        /(part_of_speech|media_url|media_type|library_id|status|requested_by|student_note)/i.test(
          error.message
        )
      ) {
        const {
          part_of_speech: _pos,
          media_url: _mu,
          media_type: _mt,
          library_id: _lid,
          status: _st,
          requested_by: _rb,
          student_note: _sn,
          ...fallbackRest
        } = updatePayload;
        const retry = await sb
          .from('vocab_cards')
          .update(fallbackRest)
          .eq('id', id)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error) throw new Error(error.message);
      return {
        ...(data as VocabCardRecord),
        status: (data as VocabCardRecord).status ?? 'approved',
      };
    }

    const insertPayload = {
      ...card,
      teacher_id: teacherId,
      library_id: libEntry?.id ?? card.library_id ?? null,
      status: card.status ?? 'approved',
      requested_by: card.requested_by ?? 'teacher',
    };
    let { data, error } = await sb
      .from('vocab_cards')
      .insert(insertPayload)
      .select()
      .single();
    if (
      error &&
      /(part_of_speech|media_url|media_type|library_id|status|requested_by|student_note)/i.test(
        error.message
      )
    ) {
      const {
        part_of_speech: _pos,
        media_url: _mu,
        media_type: _mt,
        library_id: _lid,
        status: _st,
        requested_by: _rb,
        student_note: _sn,
        ...fallbackInsert
      } = insertPayload;
      const retry = await sb
        .from('vocab_cards')
        .insert(fallbackInsert)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw new Error(error.message);
    return {
      ...(data as VocabCardRecord),
      status: (data as VocabCardRecord).status ?? 'approved',
    };
  },

  async deleteVocabCard(id: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      snap.vocabCards = snap.vocabCards.filter((c) => c.id !== id);
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('vocab_cards').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async bulkAddVocabCards(
    teacherId: string,
    studentId: string,
    cards: VocabBulkImportItem[],
    mode: VocabBulkImportMode
  ): Promise<VocabBulkImportResult> {
    const nowIso = new Date().toISOString();
    const cleanedCards = cards
      .map((c) => ({
        ...c,
        word: c.word.trim(),
        toeic_meaning: c.toeic_meaning.trim(),
        common_trap_meaning: c.common_trap_meaning.trim(),
        example_sentence: c.example_sentence.trim(),
      }))
      .filter((c) => c.word && c.toeic_meaning);

    if (!useLiveSupabase()) {
      const {
        loadDemoSnapshot,
        makeId,
        saveDemoSnapshot,
        upsertDemoLibraryEntryInSnap,
      } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const existingByLower = new Map<string, VocabCardRecord>();
      for (const c of snap.vocabCards) {
        if (c.student_id === studentId) {
          existingByLower.set(c.word.trim().toLowerCase(), c);
        }
      }

      let added = 0;
      let updated = 0;
      let skipped = 0;
      const resultCards: VocabCardRecord[] = [];
      const seenBatch = new Set<string>();

      for (const item of cleanedCards) {
        const key = item.word.toLowerCase();
        if (seenBatch.has(key)) {
          skipped += 1;
          continue;
        }
        seenBatch.add(key);

        const libEntry = upsertDemoLibraryEntryInSnap(snap, {
          word: item.word,
          part_of_speech: item.part_of_speech,
          toeic_meaning: item.toeic_meaning,
          common_trap_meaning: item.common_trap_meaning,
          example_sentence: item.example_sentence,
          media_url: item.media_url ?? null,
          media_type: item.media_type ?? null,
          source_tag: item.source_label,
        });

        const existing = existingByLower.get(key);
        if (existing) {
          if (mode === 'skip' && (existing.status ?? 'approved') === 'approved') {
            skipped += 1;
            continue;
          }
          const patched: VocabCardRecord = {
            ...existing,
            library_id: libEntry?.id ?? existing.library_id ?? null,
            word: item.word,
            part_of_speech: item.part_of_speech ?? existing.part_of_speech ?? '',
            common_trap_meaning:
              item.common_trap_meaning || existing.common_trap_meaning,
            toeic_meaning: item.toeic_meaning,
            example_sentence: item.example_sentence || existing.example_sentence,
            media_url: item.media_url ?? existing.media_url ?? null,
            media_type: item.media_type ?? existing.media_type ?? null,
            source_label: item.source_label ?? existing.source_label,
            status: 'approved',
          };
          snap.vocabCards = snap.vocabCards.map((c) =>
            c.id === existing.id ? patched : c
          );
          existingByLower.set(key, patched);
          resultCards.push(patched);
          updated += 1;
        } else {
          const created: VocabCardRecord = {
            id: makeId('vc'),
            student_id: studentId,
            library_id: libEntry?.id ?? null,
            word: item.word,
            part_of_speech: item.part_of_speech ?? '',
            common_trap_meaning: item.common_trap_meaning,
            toeic_meaning: item.toeic_meaning,
            example_sentence: item.example_sentence,
            media_url: item.media_url ?? null,
            media_type: item.media_type ?? null,
            source_label: item.source_label ?? 'Bulk Import',
            cohort: item.cohort ?? 'recent',
            next_review_at: nowIso,
            mastery_level: 0,
            status: 'approved',
            requested_by: 'teacher',
            created_at: nowIso,
          };
          snap.vocabCards.unshift(created);
          existingByLower.set(key, created);
          resultCards.push(created);
          added += 1;
        }
      }

      saveDemoSnapshot(snap);
      return { added, updated, skipped, cards: resultCards };
    }

    const sb = getSupabaseClient()!;
    const { data: existingRows, error: fetchErr } = await sb
      .from('vocab_cards')
      .select('*')
      .eq('student_id', studentId);
    if (fetchErr) throw new Error(fetchErr.message);

    const existingByLower = new Map<string, VocabCardRecord>();
    for (const row of (existingRows ?? []) as VocabCardRecord[]) {
      existingByLower.set(row.word.trim().toLowerCase(), row);
    }

    const toInsert: Array<Record<string, unknown>> = [];
    const toUpdate: Array<{ id: string; patch: Record<string, unknown> }> = [];
    let skipped = 0;
    const seenBatch = new Set<string>();

    for (const item of cleanedCards) {
      const key = item.word.toLowerCase();
      if (seenBatch.has(key)) {
        skipped += 1;
        continue;
      }
      seenBatch.add(key);

      const libEntry = await syncWordToSupabaseLibrary({
        word: item.word,
        part_of_speech: item.part_of_speech,
        toeic_meaning: item.toeic_meaning,
        common_trap_meaning: item.common_trap_meaning,
        example_sentence: item.example_sentence,
        media_url: item.media_url ?? null,
        media_type: item.media_type ?? null,
        source_tag: item.source_label,
      });

      const existing = existingByLower.get(key);
      if (existing) {
        if (mode === 'skip' && (existing.status ?? 'approved') === 'approved') {
          skipped += 1;
          continue;
        }
        toUpdate.push({
          id: existing.id,
          patch: {
            library_id: libEntry?.id ?? existing.library_id ?? null,
            word: item.word,
            part_of_speech: item.part_of_speech ?? existing.part_of_speech ?? '',
            common_trap_meaning:
              item.common_trap_meaning || existing.common_trap_meaning,
            toeic_meaning: item.toeic_meaning,
            example_sentence: item.example_sentence || existing.example_sentence,
            media_url: item.media_url ?? existing.media_url ?? null,
            media_type: item.media_type ?? existing.media_type ?? null,
            source_label: item.source_label ?? existing.source_label,
            status: 'approved',
          },
        });
      } else {
        toInsert.push({
          teacher_id: teacherId,
          student_id: studentId,
          library_id: libEntry?.id ?? null,
          word: item.word,
          part_of_speech: item.part_of_speech ?? '',
          common_trap_meaning: item.common_trap_meaning,
          toeic_meaning: item.toeic_meaning,
          example_sentence: item.example_sentence,
          media_url: item.media_url ?? null,
          media_type: item.media_type ?? null,
          source_label: item.source_label ?? 'Bulk Import',
          cohort: item.cohort ?? 'recent',
          next_review_at: nowIso,
          mastery_level: 0,
          status: 'approved',
          requested_by: 'teacher',
        });
      }
    }

    const savedCards: VocabCardRecord[] = [];
    if (toInsert.length > 0) {
      let { data: inserted, error: insErr } = await sb
        .from('vocab_cards')
        .insert(toInsert)
        .select();
      if (
        insErr &&
        /(part_of_speech|media_url|media_type|library_id|status|requested_by)/i.test(
          insErr.message
        )
      ) {
        const fallbackRows = toInsert.map(
          ({
            part_of_speech: _pos,
            media_url: _mu,
            media_type: _mt,
            library_id: _lid,
            status: _st,
            requested_by: _rb,
            ...r
          }) => r
        );
        const retry = await sb.from('vocab_cards').insert(fallbackRows).select();
        inserted = retry.data;
        insErr = retry.error;
      }
      if (insErr) throw new Error(insErr.message);
      savedCards.push(...((inserted ?? []) as VocabCardRecord[]));
    }

    for (const upd of toUpdate) {
      let { data: updatedRow, error: updErr } = await sb
        .from('vocab_cards')
        .update(upd.patch)
        .eq('id', upd.id)
        .select()
        .single();
      if (
        updErr &&
        /(part_of_speech|media_url|media_type|library_id|status)/i.test(updErr.message)
      ) {
        const {
          part_of_speech: _pos,
          media_url: _mu,
          media_type: _mt,
          library_id: _lid,
          status: _st,
          ...fallbackPatch
        } = upd.patch;
        const retry = await sb
          .from('vocab_cards')
          .update(fallbackPatch)
          .eq('id', upd.id)
          .select()
          .single();
        updatedRow = retry.data;
        updErr = retry.error;
      }
      if (updErr) throw new Error(updErr.message);
      if (updatedRow) savedCards.push(updatedRow as VocabCardRecord);
    }

    return {
      added: toInsert.length,
      updated: toUpdate.length,
      skipped,
      cards: savedCards,
    };
  },

  async studentRequestVocabCard(params: {
    pin: string;
    word: string;
    exampleSentence?: string;
    studentNote?: string;
    sourceLabel?: string;
  }): Promise<StudentVocabRequestResult> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      const { demoStudentRequestVocabCard } = await loadDemoStore();
      return demoStudentRequestVocabCard({ ...params, pin: effectivePin });
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('student_add_vocab_card', {
      p_pin: effectivePin,
      p_word: params.word.trim(),
      p_example_sentence: params.exampleSentence?.trim() ?? '',
      p_student_note: params.studentNote?.trim() ?? '',
      p_source_label: params.sourceLabel?.trim() ?? 'Học sinh đề xuất',
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        throw new Error(
          'Hàm RPC student_add_vocab_card chưa được cài đặt trên Supabase. Vui lòng chạy lại file supabase/schema.sql trong SQL Editor.'
        );
      }
      throw new Error(error.message);
    }
    return data as unknown as StudentVocabRequestResult;
  },

  async getStudentVocabDeck(
    pin: string,
    studentId?: string | null
  ): Promise<StudentVocabDeckPayload> {
    const effectivePin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      const { demoGetStudentVocabDeck } = await loadDemoStore();
      return demoGetStudentVocabDeck(effectivePin, studentId);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_vocab_deck', {
      p_pin: effectivePin,
      p_student_id: studentId ?? null,
    });
    if (error) {
      if (
        isInvalidStudentPinError(error.message) &&
        effectivePin &&
        getSavedStudentSessionSync()?.pin?.trim().toUpperCase() ===
          effectivePin.trim().toUpperCase()
      ) {
        clearStudentSessionSync();
      }
      throw new Error(error.message);
    }
    let payload: StudentVocabDeckPayload;
    try {
      payload = unwrapPinAuthRpcPayload(data as unknown as StudentVocabDeckPayload);
    } catch (rpcErr) {
      const msg = rpcErr instanceof Error ? rpcErr.message : String(rpcErr ?? '');
      if (
        isInvalidStudentPinError(msg) &&
        effectivePin &&
        getSavedStudentSessionSync()?.pin?.trim().toUpperCase() ===
          effectivePin.trim().toUpperCase()
      ) {
        clearStudentSessionSync();
      }
      throw rpcErr instanceof Error ? rpcErr : new Error(msg);
    }
    if (payload?.student?.vocab_study_direction) {
      saveStudyDirection(payload.student.vocab_study_direction);
    }
    if (payload?.student?.id && payload.session_token) {
      saveStudentSessionSync({
        studentId: payload.student.id,
        pin: '',
        name: payload.student.name,
        teacherId: payload.student.teacher_id ?? null,
        sessionToken: payload.session_token,
        sessionExpiresAt: payload.session_expires_at ?? null,
      });
    }
    return payload;
  },

  async gradeStudentVocabCard(
    cardId: string,
    pin: string,
    masteryLevel: number,
    nextReviewAt: string,
    telemetry?: VocabCardDirectionalTelemetryInput
  ): Promise<VocabCardRecord> {
    const effectivePin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      const { demoGradeStudentVocabCard } = await loadDemoStore();
      return demoGradeStudentVocabCard(
        cardId,
        effectivePin,
        masteryLevel,
        nextReviewAt,
        telemetry
      );
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('grade_student_vocab_card', {
      p_card_id: cardId,
      p_pin: effectivePin || null,
      p_mastery_level: masteryLevel,
      p_next_review_at: nextReviewAt,
      p_direction: telemetry?.direction ?? null,
      p_is_correct:
        typeof telemetry?.isCorrect === 'boolean' ? telemetry.isCorrect : null,
      p_grade_choice: telemetry?.gradeChoice ?? null,
    });
    if (error) throw new Error(error.message);
    return data as unknown as VocabCardRecord;
  },

  async gradeVocabCardAsTeacher(
    cardId: string,
    masteryLevel: number,
    nextReviewAt: string
  ): Promise<VocabCardRecord> {
    if (!useLiveSupabase()) {
      const { demoGradeVocabCardAsTeacher } = await loadDemoStore();
      return demoGradeVocabCardAsTeacher(cardId, masteryLevel, nextReviewAt);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('vocab_cards')
      .update({
        mastery_level: Math.max(0, Math.min(5, masteryLevel)),
        next_review_at: nextReviewAt,
      })
      .eq('id', cardId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as unknown as VocabCardRecord;
  },

  async saveVocabGameSession(params: {
    pin: string;
    gameType: VocabGameType;
    score: number;
    durationSeconds: number;
    accuracy: number | null;
    missedWords: string[];
  }): Promise<VocabGameSessionRecord> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      const { demoSaveVocabGameSession } = await loadDemoStore();
      return demoSaveVocabGameSession({ ...params, pin: effectivePin });
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('save_vocab_game_session', {
      p_pin: effectivePin,
      p_game_type: params.gameType,
      p_score: Math.max(0, Math.round(params.score)),
      p_duration_seconds: Math.max(0, Math.round(params.durationSeconds)),
      p_accuracy:
        params.accuracy === null || Number.isNaN(params.accuracy)
          ? null
          : Number(params.accuracy.toFixed(2)),
      p_missed_words: Array.from(new Set(params.missedWords.filter(Boolean))),
    });
    if (error) throw new Error(error.message);
    const raw = data as unknown as VocabGameSessionRecord;
    return {
      ...raw,
      accuracy: raw.accuracy !== null && raw.accuracy !== undefined ? Number(raw.accuracy) : null,
      missed_words: Array.isArray(raw.missed_words) ? raw.missed_words : [],
    };
  },

  async persistOptimizedVocabMedia(
    cardId: string,
    mediaUrl: string,
    mediaType: VocabMediaType
  ): Promise<void> {
    if (!cardId || !mediaUrl.trim()) return;
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      snap.vocabCards = snap.vocabCards.map((c) =>
        c.id === cardId
          ? { ...c, media_url: mediaUrl.trim(), media_type: mediaType }
          : c
      );
      saveDemoSnapshot(snap);
      return;
    }
    try {
      const sb = getSupabaseClient()!;
      await sb.rpc('persist_optimized_vocab_media', {
        p_card_id: cardId,
        p_media_url: mediaUrl.trim(),
        p_media_type: mediaType,
      });
    } catch {
      // Silent background optimization — ignore if viewer lacks auth
    }
  },

  async resolveMediaUrl(
    url: string
  ): Promise<{ resolvedUrl: string; mediaType: VocabMediaType } | null> {
    const clean = url.trim();
    if (!clean || !/^https?:\/\//i.test(clean)) return null;

    if (useLiveSupabase()) {
      try {
        const sb = getSupabaseClient()!;
        const { data, error } = await sb.functions.invoke('resolve-media-url', {
          body: { url: clean },
        });
        if (!error && data && typeof (data as { resolvedUrl?: string }).resolvedUrl === 'string') {
          const d = data as { resolvedUrl: string; mediaType?: VocabMediaType };
          return {
            resolvedUrl: d.resolvedUrl,
            mediaType: d.mediaType ?? 'image',
          };
        }
      } catch {
        // Fallback sang client oEmbed bên dưới
      }
    }

    if (/^https?:\/\/(?:www\.)?tenor\.com\//i.test(clean)) {
      try {
        const res = await fetch(
          `https://tenor.com/oembed?url=${encodeURIComponent(clean)}`
        );
        if (res.ok) {
          const data = (await res.json()) as {
            url?: string;
            thumbnail_url?: string;
          };
          const direct = data.url || data.thumbnail_url;
          if (direct) {
            return {
              resolvedUrl: direct,
              mediaType: /\.mp4/i.test(direct)
                ? 'video'
                : /\.gif/i.test(direct)
                  ? 'gif'
                  : 'image',
            };
          }
        }
      } catch {
        // ignore CORS/network errors
      }
    }

    return null;
  },

  async saveStudentVocabStudyDirection(
    direction: VocabStudyDirection,
    pin?: string | null
  ): Promise<void> {
    saveStudyDirection(direction);
    if (!useLiveSupabase()) {
      const { demoSaveStudentVocabStudyDirection } = await loadDemoStore();
      demoSaveStudentVocabStudyDirection(direction);
      return;
    }
    const sb = getSupabaseClient();
    if (!sb) return;
    const effectivePin = resolveEffectiveStudentPin(pin ?? '');
    const { error } = await sb.rpc('save_student_vocab_study_direction', {
      p_direction: direction,
      p_pin: effectivePin || null,
    });
    if (error) {
      console.warn('[saveStudentVocabStudyDirection] cloud sync warning:', error.message);
    }
  },
};
