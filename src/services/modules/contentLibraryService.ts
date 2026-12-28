import { readAllPages } from '../pagedQuery';
import type {
  ContentDistributionInput,
  ContentDistributionRecord,
  ContentSourceKind,
} from '../../types/library';
import type { ClassMemberRecord, ReadingBookRecord } from '../../types';
import { getSupabaseClient } from '../supabaseClient';
import { normalizeTagList } from '../../utils/contentLibrary';
import { loadDemoStore, useLiveSupabase } from '../domains/sharedRpcHelpers';

function isMissingColumnOrTableError(msg: string | undefined | null): boolean {
  if (!msg) return false;
  return /schema cache|does not exist|could not find (?:the )?(?:table|column)/i.test(msg);
}

function makeDemoId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function fetchContentDistributionsSafe(
  sb: NonNullable<ReturnType<typeof getSupabaseClient>>
): Promise<{ data: ContentDistributionRecord[]; error: { message: string } | null }> {
  const res = await readAllPages(sb.from('content_distributions')
    .select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id'));
  return {
    data: (res.data ?? []) as ContentDistributionRecord[],
    error: res.error ? { message: res.error.message } : null,
  };
}

export const contentLibraryDomain = {
  async upsertContentDistribution(
    teacherId: string,
    input: ContentDistributionInput,
    _options?: {
      existingDistributions?: readonly ContentDistributionRecord[];
      classMembers?: readonly ClassMemberRecord[];
      readingBook?: ReadingBookRecord;
    }
  ): Promise<ContentDistributionRecord> {
    const nowIso = new Date().toISOString();
    const cleanPayload = {
      source_kind: input.source_kind,
      source_id: input.source_id,
      target_class_ids: [...new Set((input.target_class_ids ?? []).filter(Boolean))],
      assigned_student_ids: [...new Set((input.assigned_student_ids ?? []).filter(Boolean))],
      ...(!input.id || input.excluded_student_ids !== undefined
        ? { excluded_student_ids: [...new Set((input.excluded_student_ids ?? []).filter(Boolean))] }
        : {}),
      label: input.label.trim() || 'Lượt giao mới',
      ...(!input.id || input.publish_at !== undefined ? { publish_at: input.publish_at || null } : {}),
      due_at: input.due_at || null,
      status: input.status,
      ...(input.source_kind === 'assignment' && input.exam_rules ? { exam_rules: input.exam_rules } : {}),
      notes: input.notes?.trim() || null,
    };

    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const list = [...(snap.contentDistributions ?? [])];
      let saved: ContentDistributionRecord;
      if (input.id) {
        const idx = list.findIndex((d) => d.id === input.id);
        if (idx >= 0) {
          saved = { ...list[idx], ...cleanPayload, updated_at: nowIso };
          list[idx] = saved;
        } else {
          saved = {
            id: input.id,
            teacher_id: teacherId,
            ...cleanPayload,
            created_at: nowIso,
            updated_at: nowIso,
          };
          list.unshift(saved);
        }
      } else {
        saved = {
          id: makeDemoId('dist'),
          teacher_id: teacherId,
          ...cleanPayload,
          created_at: nowIso,
          updated_at: nowIso,
        };
        list.unshift(saved);
      }

      // The master keeps direct grants only. Scheduled and excluded recipients
      // are resolved when a student opens the hub or submits an attempt.
      const previous = snap.contentDistributions?.find(row => row.id === saved.id);
      if (saved.status === 'published' && (previous?.status !== 'published' ||
          previous.source_id !== saved.source_id || previous.source_kind !== saved.source_kind)) {
        if (saved.source_kind === 'assignment') {
          const a = snap.assignments.find(row => row.id === saved.source_id);
          if (a) {
            a.wave_only ||= !(a.student_id || a.assigned_student_ids?.length || a.target_class_ids?.length);
            a.status = 'published';
          }
        } else if (['worksheet', 'reading_book'].includes(saved.source_kind)) {
          const b = snap.readingBooks?.find(row => row.id === saved.source_id);
          if (b) {
            b.wave_only ||= !b.worksheet_class_id && !b.assigned_student_ids?.length;
            b.status = 'published';
          }
        }
      }
      snap.contentDistributions = list;
      saveDemoSnapshot(snap);
      return saved;
    }

    const sb = getSupabaseClient()!;
    const { data: authData } = await sb.auth.getUser().catch(() => ({ data: { user: null } }));
    const effectiveTeacherId = authData.user?.id || teacherId;
    const table = sb.from('content_distributions');
    const query = input.id
      ? table.update(cleanPayload).eq('id', input.id)
      : table.insert({ ...cleanPayload, teacher_id: effectiveTeacherId });
    const { data, error } = await query.select('*').single();
    if (error) throw new Error(error.message);
    return data as ContentDistributionRecord;
  },

  async deleteContentDistribution(
    distribution: ContentDistributionRecord,
    _options?: {
      existingDistributions?: readonly ContentDistributionRecord[];
      classMembers?: readonly ClassMemberRecord[];
      readingBook?: ReadingBookRecord;
    }
  ): Promise<void> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const next = (snap.contentDistributions ?? []).filter((d) => d.id !== distribution.id);
      snap.contentDistributions = next;

      saveDemoSnapshot(snap);
      return;
    }

    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('content_distributions')
      .delete()
      .eq('id', distribution.id);
    if (error) throw new Error(error.message);
  },

  async updateContentTags(
    kind: Extract<ContentSourceKind, 'assignment' | 'worksheet' | 'reading_book'>,
    id: string,
    tags: readonly string[]
  ): Promise<string[]> {
    const normalized = normalizeTagList(tags);
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      if (kind === 'assignment') {
        snap.assignments = snap.assignments.map((a) =>
          a.id === id ? { ...a, tags: normalized } : a
        );
      } else {
        snap.readingBooks = (snap.readingBooks ?? []).map((b) =>
          b.id === id ? { ...b, tags: normalized } : b
        );
      }
      saveDemoSnapshot(snap);
      return normalized;
    }

    const sb = getSupabaseClient()!;
    const table = kind === 'assignment' ? 'assignments' : 'reading_books';
    const { error } = await sb.from(table).update({ tags: normalized }).eq('id', id);
    if (error) {
      if (isMissingColumnOrTableError(error.message)) {
        throw new Error(
          'Database chưa có cột tags (migration 081). Vui lòng push nhánh main để CI áp dụng migration.'
        );
      }
      throw new Error(error.message);
    }
    return normalized;
  },

  async moveReadingBookToFolder(
    bookId: string,
    folderId: string | null
  ): Promise<void> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      snap.readingBooks = (snap.readingBooks ?? []).map((b) =>
        b.id === bookId ? { ...b, folder_id: folderId } : b
      );
      saveDemoSnapshot(snap);
      return;
    }

    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('reading_books')
      .update({ folder_id: folderId })
      .eq('id', bookId);
    if (error) {
      if (isMissingColumnOrTableError(error.message)) {
        throw new Error(
          'Database chưa có cột reading_books.folder_id (migration 081). Vui lòng push nhánh main để CI áp dụng migration.'
        );
      }
      throw new Error(error.message);
    }
  },

  async setAssignmentTemplateFlag(
    assignmentId: string,
    isTemplate: boolean
  ): Promise<void> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      snap.assignments = snap.assignments.map((a) =>
        a.id === assignmentId ? { ...a, is_template: isTemplate } : a
      );
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('assignments')
      .update({ is_template: isTemplate })
      .eq('id', assignmentId);
    if (error) {
      if (isMissingColumnOrTableError(error.message)) {
        throw new Error(
          'Database chưa có cột assignments.is_template (migration 081). Vui lòng push nhánh main để CI áp dụng migration.'
        );
      }
      throw new Error(error.message);
    }
  },
};
