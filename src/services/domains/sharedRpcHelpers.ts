import {
  clearStudentSessionSync,
  getSavedStudentSessionSync,
  saveStudentSessionSync,
} from '../../utils/studentSessionStorage';
import {
  getSupabaseClient,
  isLiveSupabaseMode,
  revokeStudentSessionOnServerBestEffort,
} from '../supabaseClient';
import {
  examDraftStore,
  FALLBACK_LS_DRAFT_PREFIX,
} from '../../utils/examDraftStore';
import type { VocabLibraryRecord, VocabMediaType } from '../../types';

export const DEMO_STORE_STORAGE_KEY = 'toeic_cbt_coach_demo_v2';

export const loadDemoStore = () => import('../demoStore');

export function getExamDraftStorageKey(code: string): string {
  return `toeic_exam_draft_${code.trim().toUpperCase()}`;
}

export function resolveEffectiveStudentPin(pin?: string | null): string {
  const direct = String(pin ?? '').trim();
  if (direct) return direct;
  return getSavedStudentSessionSync()?.pin ?? '';
}

export function saveStudentSession(
  studentId: string,
  pin: string,
  meta?: { name?: string | null; teacherId?: string | null }
): void {
  saveStudentSessionSync({
    studentId,
    pin,
    name: meta?.name,
    teacherId: meta?.teacherId,
  });
}

export function loadStudentSession(): {
  studentId: string;
  pin: string;
  name?: string | null;
  teacherId?: string | null;
} | null {
  return getSavedStudentSessionSync();
}

export function clearStudentSession(): void {
  const existingToken = getSavedStudentSessionSync()?.sessionToken ?? null;
  clearStudentSessionSync();
  void revokeStudentSessionOnServerBestEffort(existingToken);
}

export function clearAssignmentBrowserDraft(code: string): boolean {
  if (typeof window === 'undefined' || !code.trim()) return false;
  const cleanCode = code.trim().toUpperCase();
  const key = getExamDraftStorageKey(cleanCode);
  let existed = false;
  try {
    existed = localStorage.getItem(key) !== null;
    localStorage.removeItem(key);
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const lsKey = localStorage.key(i);
      if (lsKey && lsKey.startsWith(FALLBACK_LS_DRAFT_PREFIX) && lsKey.endsWith(`:${cleanCode}`)) {
        existed = true;
        localStorage.removeItem(lsKey);
      }
    }
  } catch {
    // ignore storage limits
  }
  void examDraftStore.deleteExamDraftsByAssignmentCode(cleanCode);
  return existed;
}

export function useLiveSupabase(): boolean {
  return isLiveSupabaseMode();
}

export function isMissingRpcError(message: string): boolean {
  return /could not find the function|schema cache|does not exist/i.test(message);
}

export function isMissingColumnOrTableError(message: string): boolean {
  return /column .* does not exist|could not find the .* column|relation .* does not exist|schema cache/i.test(
    message
  );
}

export async function syncWordToSupabaseLibrary(entry: {
  preserveExisting?: boolean;
  word: string;
  part_of_speech?: string;
  toeic_meaning: string;
  common_trap_meaning?: string;
  example_sentence?: string;
  media_url?: string | null;
  media_type?: VocabMediaType | null;
  source_tag?: string;
}): Promise<VocabLibraryRecord | null> {
  const sb = getSupabaseClient();
  const cleanWord = entry.word.trim();
  const cleanMeaning = entry.toeic_meaning.trim();
  if (!sb || !cleanWord || !cleanMeaning) return null;

  const norm = cleanWord.toLowerCase();
  const nowIso = new Date().toISOString();

  try {
    const { data: existing, error: selErr } = await sb
      .from('vocab_library')
      .select('*')
      .eq('word_normalized', norm)
      .maybeSingle();

    if (selErr) {
      return null;
    }

    if (existing) {
      const prev = existing as VocabLibraryRecord;
      // Adding a personal example or an English synonym must not replace the shared definition.
      if (entry.preserveExisting) return prev;
      const mergedTags = Array.from(
        new Set([
          ...(Array.isArray(prev.tags) ? prev.tags : []),
          ...(entry.source_tag?.trim() ? [entry.source_tag.trim()] : []),
        ])
      );
      const { data: updated, error: updErr } = await sb
        .from('vocab_library')
        .update({
          word: cleanWord,
          part_of_speech: entry.part_of_speech?.trim() || prev.part_of_speech || '',
          toeic_meaning: cleanMeaning,
          common_trap_meaning:
            entry.common_trap_meaning?.trim() || prev.common_trap_meaning || '',
          example_sentence:
            entry.example_sentence?.trim() || prev.example_sentence || '',
          media_url: entry.media_url ?? prev.media_url ?? null,
          media_type: entry.media_type ?? prev.media_type ?? null,
          tags: mergedTags,
          updated_at: nowIso,
        })
        .eq('id', prev.id)
        .select()
        .single();
      if (updErr || !updated) return prev;
      return updated as VocabLibraryRecord;
    }

    const { data: inserted, error: insErr } = await sb
      .from('vocab_library')
      .insert({
        word: cleanWord,
        part_of_speech: entry.part_of_speech?.trim() || '',
        toeic_meaning: cleanMeaning,
        common_trap_meaning: entry.common_trap_meaning?.trim() || '',
        example_sentence: entry.example_sentence?.trim() || '',
        media_url: entry.media_url ?? null,
        media_type: entry.media_type ?? null,
        tags: entry.source_tag?.trim() ? [entry.source_tag.trim()] : [],
        updated_at: nowIso,
      })
      .select()
      .single();
    if (insErr || !inserted) return null;
    return inserted as VocabLibraryRecord;
  } catch {
    return null;
  }
}
