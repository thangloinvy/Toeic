import {
  StudentBulkAddVocabItem,
  StudentBulkAddVocabResult,
  StudentVocabRequestResult,
  VocabBulkImportMode,
  VocabCardRecord,
  VocabLibraryRecord,
  VocabMediaType,
} from '../../types';
import { MAX_STUDENT_BULK_VOCAB_ITEMS } from '../../utils/vocabBulkParser';
import { getTodayDateString } from '../../utils/srs';
import {
  clearStudentSessionSync,
  getSavedStudentSessionSync,
  isInvalidStudentPinError,
} from '../../utils/studentSessionStorage';
import { getSupabaseClient } from '../supabaseClient';
import {
  isMissingColumnOrTableError,
  loadDemoStore,
  resolveEffectiveStudentPin,
  syncWordToSupabaseLibrary,
  useLiveSupabase,
} from './sharedRpcHelpers';

export const vocabLibraryDomain = {
  // --------------------------------------------------------------------------
  // SHARED VOCAB LIBRARY & PENDING CARD APPROVAL
  // --------------------------------------------------------------------------
  async studentAddSharedVocabWord(params: {
    pin: string;
    studentId?: string | null;
    word: string;
    partOfSpeech?: string;
    toeicMeaning: string;
    commonTrapMeaning?: string;
    exampleSentence?: string;
    mediaUrl?: string | null;
    mediaType?: VocabMediaType | null;
    sourceLabel?: string;
  }): Promise<StudentVocabRequestResult> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      const { demoStudentAddSharedVocabWord } = await loadDemoStore();
      return demoStudentAddSharedVocabWord({ ...params, pin: effectivePin });
    }

    const sb = getSupabaseClient()!;
    const cleanWord = params.word.trim();
    const cleanMeaning = params.toeicMeaning.trim();
    const normWord = cleanWord.toLowerCase();
    if (!normWord || !cleanMeaning) {
      throw new Error('Vui lòng nhập đầy đủ Từ tiếng Anh và Nghĩa tiếng Việt.');
    }

    const UUID_RE =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const safeStudentId =
      params.studentId && UUID_RE.test(params.studentId) ? params.studentId : null;

    const { data, error } = await sb.rpc('student_add_shared_vocab_word', {
      p_pin: effectivePin || null,
      p_student_id: safeStudentId,
      p_word: cleanWord,
      p_part_of_speech: params.partOfSpeech?.trim() ?? '',
      p_toeic_meaning: cleanMeaning,
      p_common_trap_meaning: params.commonTrapMeaning?.trim() ?? '',
      p_example_sentence: params.exampleSentence?.trim() ?? '',
      p_media_url: params.mediaUrl || null,
      p_media_type: params.mediaUrl ? (params.mediaType ?? 'image') : null,
      p_source_label: params.sourceLabel?.trim() || null,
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
    return data as unknown as StudentVocabRequestResult;
  },

  async studentBulkAddSharedVocabWords(params: {
    pin: string;
    studentId?: string | null;
    items: StudentBulkAddVocabItem[];
    existingWords?: string[];
    duplicateMode?: VocabBulkImportMode;
    onProgress?: (done: number, total: number) => void;
  }): Promise<StudentBulkAddVocabResult> {
    if (params.items.length > MAX_STUDENT_BULK_VOCAB_ITEMS) {
      throw new Error(
        `Mỗi lần chỉ nhập tối đa ${MAX_STUDENT_BULK_VOCAB_ITEMS} từ vựng. Em hãy tách thành nhiều đợt nhỏ hơn nhé.`
      );
    }

    const effectivePin = resolveEffectiveStudentPin(params.pin);
    const duplicateMode = params.duplicateMode ?? 'skip';
    const existingSet = new Set(
      (params.existingWords ?? [])
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean)
    );

    const seenInBatch = new Set<string>();
    const queue: StudentBulkAddVocabItem[] = [];
    let skipped = 0;

    for (const raw of params.items) {
      const cleanWord = raw.word.trim();
      const cleanMeaning = raw.toeicMeaning.trim();
      const norm = cleanWord.toLowerCase();
      if (!norm || !cleanMeaning) {
        skipped += 1;
        continue;
      }
      if (seenInBatch.has(norm)) {
        skipped += 1;
        continue;
      }
      seenInBatch.add(norm);
      if (duplicateMode === 'skip' && existingSet.has(norm)) {
        skipped += 1;
        continue;
      }
      queue.push({
        ...raw,
        word: cleanWord,
        toeicMeaning: cleanMeaning,
      });
    }

    if (queue.length === 0) {
      params.onProgress?.(0, 0);
      return {
        added: 0,
        alreadyShared: 0,
        skipped,
        failed: 0,
        failedWords: [],
        cards: [],
      };
    }

    let added = 0;
    let alreadyShared = 0;
    let failed = 0;
    const failedWords: string[] = [];
    const cards: VocabCardRecord[] = [];
    let done = 0;

    const recordOutcome = (res: StudentVocabRequestResult) => {
      if (res.outcome === 'added_shared') {
        added += 1;
      } else {
        alreadyShared += 1;
      }
      if (res.card) {
        cards.push(res.card);
      }
    };

    if (!useLiveSupabase()) {
      const { demoStudentAddSharedVocabWord } = await loadDemoStore();
      for (const item of queue) {
        try {
          const res = demoStudentAddSharedVocabWord({
            ...item,
            pin: effectivePin,
            studentId: params.studentId,
          });
          recordOutcome(res);
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (
            isInvalidStudentPinError(msg) ||
            /Không tìm thấy hồ sơ học sinh/i.test(msg)
          ) {
            throw err;
          }
          failed += 1;
          failedWords.push(item.word);
        } finally {
          done += 1;
          params.onProgress?.(done, queue.length);
        }
      }
      return { added, alreadyShared, skipped, failed, failedWords, cards };
    }

    const CONCURRENCY = 4;
    let cursor = 0;
    let fatalAuthErr: unknown = null;

    const runWorker = async () => {
      while (!fatalAuthErr) {
        const idx = cursor;
        cursor += 1;
        if (idx >= queue.length) break;
        const item = queue[idx];
        try {
          const res = await vocabLibraryDomain.studentAddSharedVocabWord({
            ...item,
            pin: effectivePin,
            studentId: params.studentId,
          });
          recordOutcome(res);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err ?? '');
          if (
            isInvalidStudentPinError(msg) ||
            /UNAUTHORIZED_STUDENT_ACCESS/i.test(msg)
          ) {
            fatalAuthErr = err;
            break;
          }
          failed += 1;
          failedWords.push(item.word);
        } finally {
          done += 1;
          params.onProgress?.(done, queue.length);
        }
      }
    };

    const workerCount = Math.min(CONCURRENCY, queue.length);
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    if (fatalAuthErr) {
      throw fatalAuthErr;
    }

    return { added, alreadyShared, skipped, failed, failedWords, cards };
  },

  async approvePendingVocabCard(
    _teacherId: string,
    cardId: string,
    patch?: {
      word?: string;
      part_of_speech?: string;
      toeic_meaning?: string;
      common_trap_meaning?: string;
      example_sentence?: string;
      media_url?: string | null;
      media_type?: VocabCardRecord['media_type'];
    }
  ): Promise<{ card: VocabCardRecord; libraryItem: VocabLibraryRecord | null }> {
    if (!useLiveSupabase()) {
      const { demoApprovePendingVocabCard } = await loadDemoStore();
      return demoApprovePendingVocabCard(cardId, patch);
    }
    const sb = getSupabaseClient()!;
    const { data: currentRow, error: curErr } = await sb
      .from('vocab_cards')
      .select('*')
      .eq('id', cardId)
      .single();
    if (curErr || !currentRow) {
      throw new Error(curErr?.message || 'Không tìm thấy thẻ từ đề xuất.');
    }
    const current = currentRow as VocabCardRecord;
    const finalWord = (patch?.word ?? current.word).trim();
    const finalMeaning = (patch?.toeic_meaning ?? current.toeic_meaning ?? '').trim();
    if (!finalWord || !finalMeaning) {
      throw new Error('Vui lòng nhập Nghĩa TOEIC chuẩn trước khi duyệt từ vựng này.');
    }
    const finalPos = (patch?.part_of_speech ?? current.part_of_speech ?? '').trim();
    const finalTrap = (patch?.common_trap_meaning ?? current.common_trap_meaning ?? '').trim();
    const finalEx = (patch?.example_sentence ?? current.example_sentence ?? '').trim();
    const finalMediaUrl =
      patch?.media_url !== undefined ? patch.media_url : (current.media_url ?? null);
    const finalMediaType =
      patch?.media_type !== undefined ? patch.media_type : (current.media_type ?? null);

    const libItem = await syncWordToSupabaseLibrary({
      word: finalWord,
      part_of_speech: finalPos,
      toeic_meaning: finalMeaning,
      common_trap_meaning: finalTrap,
      example_sentence: finalEx,
      media_url: finalMediaUrl,
      media_type: finalMediaType,
      source_tag: current.source_label,
    });

    const { data: updated, error: updErr } = await sb
      .from('vocab_cards')
      .update({
        library_id: libItem?.id ?? current.library_id ?? null,
        word: finalWord,
        part_of_speech: finalPos,
        toeic_meaning: finalMeaning,
        common_trap_meaning: finalTrap,
        example_sentence: finalEx,
        media_url: finalMediaUrl,
        media_type: finalMediaType,
        status: 'approved',
        mastery_level: 0,
        next_review_at: getTodayDateString(),
      })
      .eq('id', cardId)
      .select()
      .single();
    if (updErr || !updated) {
      throw new Error(updErr?.message || 'Không thể duyệt thẻ từ vựng.');
    }
    return {
      card: updated as VocabCardRecord,
      libraryItem: libItem,
    };
  },

  async bulkApproveMatchedPendingCards(
    _teacherId: string,
    studentId?: string | null,
    cardIds?: readonly string[]
  ): Promise<{ approvedCount: number; cards: VocabCardRecord[] }> {
    if (cardIds && !cardIds.length) return {approvedCount:0,cards:[]};
    if (!useLiveSupabase()) {
      const { demoBulkApproveMatchedPendingCards } = await loadDemoStore();
      return demoBulkApproveMatchedPendingCards(studentId,cardIds);
    }
    const sb = getSupabaseClient()!;
    let pendingQuery = sb.from('vocab_cards').select('*').eq('status', 'pending');
    if(cardIds) pendingQuery=pendingQuery.in('id',[...new Set(cardIds)]);
    if (studentId) {
      pendingQuery = pendingQuery.eq('student_id', studentId);
    }
    const [pendingRes, libRes] = await Promise.all([
      pendingQuery,
      sb.from('vocab_library').select('*'),
    ]);
    if (pendingRes.error) throw new Error(pendingRes.error.message);

    const libByNorm = new Map<string, VocabLibraryRecord>();
    const libById = new Map<string, VocabLibraryRecord>();
    for (const l of (libRes.data ?? []) as VocabLibraryRecord[]) {
      libByNorm.set(l.word.trim().toLowerCase(), l);
      libById.set(l.id, l);
    }

    const today = getTodayDateString();
    const approvedCards: VocabCardRecord[] = [];
    for (const raw of (pendingRes.data ?? []) as VocabCardRecord[]) {
      const lib =
        (raw.library_id ? libById.get(raw.library_id) : undefined) ??
        libByNorm.get(raw.word.trim().toLowerCase());
      const meaning = (lib?.toeic_meaning || raw.toeic_meaning || '').trim();
      if (!lib || !meaning) continue;

      const { data: upd, error: uErr } = await sb
        .from('vocab_cards')
        .update({
          library_id: lib.id,
          word: lib.word,
          part_of_speech: lib.part_of_speech || raw.part_of_speech || '',
          toeic_meaning: meaning,
          common_trap_meaning: lib.common_trap_meaning || raw.common_trap_meaning || '',
          example_sentence: raw.example_sentence || lib.example_sentence || '',
          media_url: lib.media_url ?? raw.media_url ?? null,
          media_type: lib.media_type ?? raw.media_type ?? null,
          status: 'approved',
          mastery_level: 0,
          next_review_at: today,
        })
        .eq('id', raw.id)
        .eq('status','pending')
        .select()
        .single();
      if (!uErr && upd) {
        approvedCards.push(upd as VocabCardRecord);
      }
    }
    return { approvedCount: approvedCards.length, cards: approvedCards };
  },

  async rejectPendingVocabCard(cardId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoRejectPendingVocabCard } = await loadDemoStore();
      demoRejectPendingVocabCard(cardId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('vocab_cards')
      .update({ status: 'rejected' })
      .eq('id', cardId);
    if (error) throw new Error(error.message);
  },

  async upsertVocabLibraryItem(
    item: {
      id?: string;
      word: string;
      part_of_speech?: string;
      toeic_meaning: string;
      common_trap_meaning?: string;
      example_sentence?: string;
      media_url?: string | null;
      media_type?: VocabLibraryRecord['media_type'];
      tags?: string[];
    },
    syncToStudents: boolean
  ): Promise<VocabLibraryRecord> {
    if (!useLiveSupabase()) {
      const { demoUpsertVocabLibraryItem } = await loadDemoStore();
      return demoUpsertVocabLibraryItem(item, syncToStudents);
    }
    const sb = getSupabaseClient()!;
    const cleanWord = item.word.trim();
    const cleanMeaning = item.toeic_meaning.trim();
    if (!cleanWord || !cleanMeaning) {
      throw new Error('Từ vựng và Nghĩa TOEIC không được để trống.');
    }
    const norm = cleanWord.toLowerCase();
    const nowIso = new Date().toISOString();

    let targetId = item.id;
    if (!targetId || targetId.startsWith('derived-')) {
      const { data: existing } = await sb
        .from('vocab_library')
        .select('id')
        .eq('word_normalized', norm)
        .maybeSingle();
      if (existing) targetId = (existing as { id: string }).id;
      else targetId = undefined;
    }

    const payload = {
      word: cleanWord,
      part_of_speech: item.part_of_speech?.trim() ?? '',
      toeic_meaning: cleanMeaning,
      common_trap_meaning: item.common_trap_meaning?.trim() ?? '',
      example_sentence: item.example_sentence?.trim() ?? '',
      media_url: item.media_url ?? null,
      media_type: item.media_type ?? null,
      tags: item.tags ?? [],
      updated_at: nowIso,
    };

    let saved: VocabLibraryRecord;
    if (targetId) {
      const { data, error } = await sb
        .from('vocab_library')
        .update(payload)
        .eq('id', targetId)
        .select()
        .single();
      if (error) {
        if (isMissingColumnOrTableError(error.message)) {
          throw new Error(
            'Bảng vocab_library chưa được tạo trên Supabase. Vui lòng chạy file supabase/schema.sql trong SQL Editor.'
          );
        }
        throw new Error(error.message);
      }
      saved = data as VocabLibraryRecord;
    } else {
      const { data, error } = await sb
        .from('vocab_library')
        .insert(payload)
        .select()
        .single();
      if (error) {
        if (isMissingColumnOrTableError(error.message)) {
          throw new Error(
            'Bảng vocab_library chưa được tạo trên Supabase. Vui lòng chạy file supabase/schema.sql trong SQL Editor.'
          );
        }
        throw new Error(error.message);
      }
      saved = data as VocabLibraryRecord;
    }

    if (syncToStudents) {
      const cardPatch: Record<string, unknown> = {
        library_id: saved.id,
        word: saved.word,
        part_of_speech: saved.part_of_speech ?? '',
        toeic_meaning: saved.toeic_meaning,
        common_trap_meaning: saved.common_trap_meaning ?? '',
        media_url: saved.media_url ?? null,
        media_type: saved.media_type ?? null,
      };
      if (saved.example_sentence?.trim()) {
        cardPatch.example_sentence = saved.example_sentence.trim();
      }
      await sb.from('vocab_cards').update(cardPatch).eq('library_id', saved.id);
      await sb.from('vocab_cards').update(cardPatch).ilike('word', saved.word);
    }

    return saved;
  },

  async deleteVocabLibraryItem(libraryId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoDeleteVocabLibraryItem } = await loadDemoStore();
      demoDeleteVocabLibraryItem(libraryId);
      return;
    }
    if (libraryId.startsWith('derived-')) return;
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('vocab_library').delete().eq('id', libraryId);
    if (error) throw new Error(error.message);
  },

  async assignLibraryItemsToStudents(
    teacherId: string,
    libraryIds: string[],
    studentIds: string[]
  ): Promise<{ assigned: number; skipped: number; cards: VocabCardRecord[] }> {
    if (!useLiveSupabase()) {
      const { demoAssignLibraryItemsToStudents } = await loadDemoStore();
      return demoAssignLibraryItemsToStudents(libraryIds, studentIds);
    }
    const sb = getSupabaseClient()!;
    const { data: libRows, error: libErr } = await sb
      .from('vocab_library')
      .select('*')
      .in('id', libraryIds);
    if (libErr) throw new Error(libErr.message);

    const { data: existingCards, error: exErr } = await sb
      .from('vocab_cards')
      .select('*')
      .in('student_id', studentIds);
    if (exErr) throw new Error(exErr.message);

    const existingMap = new Map<string, VocabCardRecord>();
    for (const c of (existingCards ?? []) as VocabCardRecord[]) {
      existingMap.set(`${c.student_id}::${c.word.trim().toLowerCase()}`, c);
    }

    const toInsert: Array<Record<string, unknown>> = [];
    const toUpgrade: Array<{ id: string; patch: Record<string, unknown> }> = [];
    let skipped = 0;
    const today = getTodayDateString();

    for (const stuId of studentIds) {
      for (const lib of (libRows ?? []) as VocabLibraryRecord[]) {
        const key = `${stuId}::${lib.word.trim().toLowerCase()}`;
        const existing = existingMap.get(key);
        if (existing) {
          if ((existing.status ?? 'approved') === 'approved') {
            skipped += 1;
            continue;
          }
          toUpgrade.push({
            id: existing.id,
            patch: {
              library_id: lib.id,
              word: lib.word,
              part_of_speech: lib.part_of_speech || existing.part_of_speech || '',
              toeic_meaning: lib.toeic_meaning,
              common_trap_meaning:
                lib.common_trap_meaning || existing.common_trap_meaning || '',
              example_sentence: existing.example_sentence || lib.example_sentence || '',
              media_url: lib.media_url ?? existing.media_url ?? null,
              media_type: lib.media_type ?? existing.media_type ?? null,
              status: 'approved',
              mastery_level: 0,
              next_review_at: today,
            },
          });
        } else {
          toInsert.push({
            teacher_id: teacherId,
            student_id: stuId,
            library_id: lib.id,
            word: lib.word,
            part_of_speech: lib.part_of_speech ?? '',
            toeic_meaning: lib.toeic_meaning,
            common_trap_meaning: lib.common_trap_meaning ?? '',
            example_sentence: lib.example_sentence ?? '',
            media_url: lib.media_url ?? null,
            media_type: lib.media_type ?? null,
            source_label: 'Kho từ vựng chung',
            cohort: 'recent',
            next_review_at: today,
            mastery_level: 0,
            status: 'approved',
            requested_by: 'teacher',
          });
        }
      }
    }

    const resultCards: VocabCardRecord[] = [];
    if (toInsert.length > 0) {
      const { data: inserted, error: insErr } = await sb
        .from('vocab_cards')
        .insert(toInsert)
        .select();
      if (insErr) throw new Error(insErr.message);
      resultCards.push(...((inserted ?? []) as VocabCardRecord[]));
    }
    for (const u of toUpgrade) {
      const { data: upd, error: uErr } = await sb
        .from('vocab_cards')
        .update(u.patch)
        .eq('id', u.id)
        .select()
        .single();
      if (!uErr && upd) resultCards.push(upd as VocabCardRecord);
    }

    return {
      assigned: toInsert.length + toUpgrade.length,
      skipped,
      cards: resultCards,
    };
  },
};
