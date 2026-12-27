import { loadDemoStore, useLiveSupabase } from './domains/sharedRpcHelpers';
import { wordKey } from '../utils/studyCapture';
import { getSupabaseClient } from './supabaseClient';
import {
  stripAlignmentMarkers,
  type ParaphraseMapping,
  type ParaphrasePurposeMode,
  type TransformationType,
} from '../utils/paraphraseAlignmentEngine';

export type ParaphraseReviewGrade = 'again' | 'hard' | 'good' | 'easy';
export type ParaphraseDirection = 'source_to_target' | 'target_to_source';
export type ParaphraseSrsRow = {
  id: string;
  mapping_id: string;
  student_id: string;
  next_review_at: string;
  interval_days: number;
  wrong_attempts: number;
  srs_stage: number;
};
type MappingInput = Omit<ParaphraseMapping, 'id' | 'created_at' | 'teacher_id'> & { id?: string };

function client() {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Bản đồ Paraphrase cần kết nối Supabase.');
  return supabase;
}

export async function fetchParaphraseMappings(filters: {
  track?: 'all' | 'toeic' | 'ielts';
  purpose?: ParaphrasePurposeMode;
  transformation?: TransformationType;
  conceptGroup?: string;
  questionId?: string;
  keyword?: string;
  offset?: number;
} = {}): Promise<ParaphraseMapping[]> {
  const offset = Math.max(0, filters.offset ?? 0);
  if (!useLiveSupabase()) {
    const { loadDemoSnapshot } = await loadDemoStore();
    const rows = loadDemoSnapshot().paraphraseMappings ?? [];
    const keyword = wordKey(filters.keyword ?? '');
    return rows.filter(row =>
      (!filters.track || filters.track === 'all' || row.track === 'all' || row.track === filters.track) &&
      (!filters.purpose || row.purpose_mode === filters.purpose) &&
      (!filters.transformation || row.transformation_type === filters.transformation) &&
      (!filters.conceptGroup || row.concept_group === filters.conceptGroup) &&
      (!filters.questionId || row.source_question_id === filters.questionId) &&
      (!keyword || [row.source_phrase, row.target_phrase, row.concept_group, row.topic_tag]
        .some(text => wordKey(text ?? '').includes(keyword)))
    ).slice(offset, offset + 100);
  }
  let query = client().from('paraphrase_mappings').select('*')
    .order('created_at', { ascending: false }).order('id').range(offset, offset + 99);
  if (filters.track && filters.track !== 'all') query = query.in('track', [filters.track, 'all']);
  if (filters.purpose) query = query.eq('purpose_mode', filters.purpose);
  if (filters.transformation) query = query.eq('transformation_type', filters.transformation);
  if (filters.conceptGroup) query = query.eq('concept_group', filters.conceptGroup);
  if (filters.questionId) query = query.eq('source_question_id', filters.questionId);
  // PostgREST OR is a filter expression. Remove structural and wildcard characters from free text.
  const keyword = filters.keyword?.replace(/[\\%"*_,.():]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (keyword) query = query.or(['source_phrase', 'target_phrase', 'concept_group', 'topic_tag']
    .map(column => `${column}.ilike.%${keyword}%`).join(','));
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as ParaphraseMapping[];
}

export async function createOrUpdateParaphraseMapping(input: MappingInput): Promise<ParaphraseMapping> {
  const { id, ...fields } = input;
  const source_phrase = stripAlignmentMarkers(fields.source_phrase);
  const target_phrase = stripAlignmentMarkers(fields.target_phrase);
  if (!source_phrase || !target_phrase) throw new Error('Cần nhập đủ hai vế.');
  const payload = { ...fields, source_phrase, target_phrase };
  if (wordKey(source_phrase) === wordKey(target_phrase)) throw new Error('Hai cụm phải khác nhau.');
  if (!useLiveSupabase()) {
    const { loadDemoSnapshot, saveDemoSnapshot, makeId } = await loadDemoStore();
    const snapshot = loadDemoSnapshot();
    const rows = snapshot.paraphraseMappings ?? [];
    const previous = rows.find(row => row.id === id);
    if (id && !previous) throw new Error('Cặp Paraphrase này đã bị xóa.');
    const saved = { ...payload, id: id ?? makeId('pair'), created_at: previous?.created_at ?? new Date().toISOString() };
    snapshot.paraphraseMappings = id ? rows.map(row => row.id === id ? saved : row) : [saved, ...rows];
    saveDemoSnapshot(snapshot);
    return saved;
  }
  const db = client();
  const { data: userData, error: authError } = await db.auth.getUser();
  if (authError || !userData.user) throw new Error('Cần phiên giáo viên để lưu cặp Paraphrase.');
  const table = db.from('paraphrase_mappings');
  const result = await (id ? table.update(payload).eq('id', id)
    : table.insert({ ...payload, teacher_id: userData.user.id })).select('*').single();
  if (result.error) throw result.error;
  return result.data as ParaphraseMapping;
}

export async function deleteParaphraseMapping(id: string): Promise<void> {
  if (!useLiveSupabase()) {
    const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
    const snapshot = loadDemoSnapshot();
    snapshot.paraphraseMappings = snapshot.paraphraseMappings?.filter(row => row.id !== id);
    saveDemoSnapshot(snapshot);
    return;
  }
  const { error } = await client().from('paraphrase_mappings').delete().eq('id', id).select('id').single();
  if (error) throw error;
}

export async function fetchStudentParaphraseSrsMap(studentId: string): Promise<{
  byMappingId: Record<string, ParaphraseSrsRow>; dueCount: number;
}> {
  const db = client();
  const byMappingId: Record<string, ParaphraseSrsRow> = {};
  const now = new Date().toISOString();
  const [due, ...rows] = await Promise.all([
    db.from('student_paraphrase_srs').select('id', { count: 'exact', head: true })
      .eq('student_id', studentId).lte('next_review_at', now),
    db.from('student_paraphrase_srs').select('*').eq('student_id', studentId)
      .order('next_review_at').order('id').limit(250),
  ]);
  for (const result of rows) {
    if (result.error) throw result.error;
    for (const row of (result.data ?? []) as ParaphraseSrsRow[]) byMappingId[row.mapping_id] = row;
  }
  if (due.error) throw due.error;
  return { byMappingId, dueCount: due.count ?? 0 };
}

async function setPin(studentId: string, mappingId: string, pinned: boolean) {
  const { error } = await client().rpc('set_paraphrase_srs_pin', {
    p_student_id: studentId, p_mapping_id: mappingId, p_pinned: pinned,
  });
  if (error) throw error;
}

export const pinParaphraseToSrs = (studentId: string, mappingId: string) => setPin(studentId, mappingId, true);
export const unpinParaphraseFromSrs = (studentId: string, mappingId: string) => setPin(studentId, mappingId, false);

export async function submitParaphraseSrsReview(studentId: string, mappingId: string,
  grade: ParaphraseReviewGrade, hintsUsed: number, direction: ParaphraseDirection): Promise<ParaphraseSrsRow> {
  const { data, error } = await client().rpc('record_paraphrase_srs_review', {
    p_student_id: studentId, p_mapping_id: mappingId, p_grade: grade, p_hints_used: hintsUsed, p_direction: direction,
  });
  if (error || !data) throw error ?? new Error('Không thể lưu lượt ôn Paraphrase.');
  return data;
}

export async function fetchDueParaphraseCount(studentId: string): Promise<number> {
  const { count, error } = await client().from('student_paraphrase_srs')
    .select('id', { count: 'exact', head: true }).eq('student_id', studentId)
    .lte('next_review_at', new Date().toISOString());
  if (error) throw error;
  return count ?? 0;
}

export async function fetchDueParaphraseMappings(studentId: string): Promise<ParaphraseMapping[]> {
  const db = client();
  const { data, error } = await db.from('student_paraphrase_srs').select('mapping_id')
    .eq('student_id', studentId).lte('next_review_at', new Date().toISOString()).order('next_review_at').limit(100);
  if (error) throw error;
  const ids = (data ?? []).map(row => String(row.mapping_id));
  if (!ids.length) return [];
  const mappings = await db.from('paraphrase_mappings').select('*').in('id', ids);
  if (mappings.error) throw mappings.error;
  const byId = new Map(((mappings.data ?? []) as ParaphraseMapping[]).map(row => [row.id, row]));
  return ids.flatMap(id => byId.get(id) ?? []);
}
