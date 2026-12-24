import type {
  ContentDistributionInput,
  ContentDistributionRecord,
  ContentSourceKind,
} from '../../types/library';
import type { ClassMemberRecord, ReadingBookRecord } from '../../types';
import { getSupabaseClient } from '../supabaseClient';
import {
  computeActiveRecipientsFromDistributions,
  normalizeTagList,
} from '../../utils/contentLibrary';
import { loadDemoStore, useLiveSupabase } from '../domains/sharedRpcHelpers';

function isMissingColumnOrTableError(msg: string | undefined | null): boolean {
  if (!msg) return false;
  return /content_distributions|folder_id|tags|is_template|schema cache|does not exist/i.test(msg);
}

function makeDemoId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function syncMasterRecipientsLive(
  sourceKind: ContentSourceKind,
  sourceId: string,
  allDistributions: readonly ContentDistributionRecord[],
  classMembers: readonly ClassMemberRecord[],
  readingBook?: ReadingBookRecord
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  const { targetClassIds, assignedStudentIds, hasPublishedWave } =
    computeActiveRecipientsFromDistributions(
      allDistributions,
      sourceKind,
      sourceId,
      classMembers
    );

  if (sourceKind === 'assignment') {
    const { error } = await sb
      .from('assignments')
      .update({
        target_class_ids: targetClassIds,
        assigned_student_ids: assignedStudentIds,
        ...(hasPublishedWave ? { status: 'published' } : {}),
      })
      .eq('id', sourceId);
    if (error) {
      throw new Error(`Không thể đồng bộ người nhận cho đề: ${error.message}`);
    }
    return;
  }

  // Unified sync:
  // - Extensive reading books AND library worksheets (worksheet_class_id is NULL) accept the deduplicated union directly.
  // - Legacy single-class worksheets (worksheet_class_id is NOT NULL) keep trigger-protected scope intact;
  //   real multi-class access is enforced directly via `content_distributions` in migration 082 + 083.
  if (
    (sourceKind === 'reading_book' || sourceKind === 'worksheet') &&
    !readingBook?.worksheet_class_id
  ) {
    const { error } = await sb
      .from('reading_books')
      .update({
        assigned_student_ids: assignedStudentIds,
        ...(hasPublishedWave ? { status: 'published' } : {}),
      })
      .eq('id', sourceId);
    if (error) {
      throw new Error(`Không thể đồng bộ quyền truy cập phiếu: ${error.message}`);
    }
  }
}

export async function fetchContentDistributionsSafe(
  sb: NonNullable<ReturnType<typeof getSupabaseClient>>
): Promise<{ data: ContentDistributionRecord[]; error: { message: string } | null }> {
  const res = await sb
    .from('content_distributions')
    .select('*')
    .order('created_at', { ascending: false });
  if (
    res.error &&
    /content_distributions|does not exist|schema cache/i.test(res.error.message)
  ) {
    return { data: [], error: null };
  }
  return {
    data: (res.data ?? []) as ContentDistributionRecord[],
    error: res.error ? { message: res.error.message } : null,
  };
}

export const contentLibraryDomain = {
  async upsertContentDistribution(
    teacherId: string,
    input: ContentDistributionInput,
    options?: {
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
      excluded_student_ids: [...new Set((input.excluded_student_ids ?? []).filter(Boolean))],
      label: input.label.trim() || 'Lượt giao mới',
      publish_at: input.publish_at || null,
      due_at: input.due_at || null,
      status: input.status,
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
      snap.contentDistributions = list;

      const { targetClassIds, assignedStudentIds, hasPublishedWave } =
        computeActiveRecipientsFromDistributions(
          list,
          input.source_kind,
          input.source_id,
          snap.classMembers ?? options?.classMembers ?? []
        );

      if (input.source_kind === 'assignment') {
        snap.assignments = snap.assignments.map((a) =>
          a.id === input.source_id
            ? {
                ...a,
                target_class_ids: targetClassIds,
                assigned_student_ids: assignedStudentIds,
                ...(hasPublishedWave ? { status: 'published' as const } : {}),
              }
            : a
        );
      } else if (input.source_kind === 'reading_book' || input.source_kind === 'worksheet') {
        snap.readingBooks = (snap.readingBooks ?? []).map((b) =>
          b.id === input.source_id
            ? {
                ...b,
                ...(!b.worksheet_class_id ? { assigned_student_ids: assignedStudentIds } : {}),
                ...(hasPublishedWave ? { status: 'published' as const } : {}),
              }
            : b
        );
      }

      saveDemoSnapshot(snap);
      return saved;
    }

    const sb = getSupabaseClient()!;
    const { data: authData } = await sb.auth.getUser().catch(() => ({ data: { user: null } }));
    const effectiveTeacherId = authData.user?.id || teacherId;
    const basePayload = {
      source_kind: cleanPayload.source_kind,
      source_id: cleanPayload.source_id,
      target_class_ids: cleanPayload.target_class_ids,
      assigned_student_ids: cleanPayload.assigned_student_ids,
      label: cleanPayload.label,
      due_at: cleanPayload.due_at,
      status: cleanPayload.status,
      notes: cleanPayload.notes,
    };

    let saved: ContentDistributionRecord;
    if (input.id) {
      let { data, error } = await sb
        .from('content_distributions')
        .update(cleanPayload)
        .eq('id', input.id)
        .eq('teacher_id', effectiveTeacherId)
        .select()
        .single();
      if (error && /publish_at|excluded_student_ids/i.test(error.message)) {
        const retry = await sb
          .from('content_distributions')
          .update(basePayload)
          .eq('id', input.id)
          .eq('teacher_id', effectiveTeacherId)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error || !data) {
        if (isMissingColumnOrTableError(error?.message)) {
          throw new Error(
            `Không thể cập nhật lượt giao bài (database chưa đồng bộ schema mới): ${error?.message ?? ''}`
          );
        }
        throw new Error(error?.message || 'Không thể cập nhật lượt giao bài.');
      }
      saved = data as ContentDistributionRecord;
    } else {
      let { data, error } = await sb
        .from('content_distributions')
        .insert({ ...cleanPayload, teacher_id: effectiveTeacherId })
        .select()
        .single();
      if (error && /publish_at|excluded_student_ids/i.test(error.message)) {
        const retry = await sb
          .from('content_distributions')
          .insert({ ...basePayload, teacher_id: effectiveTeacherId })
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error || !data) {
        if (isMissingColumnOrTableError(error?.message)) {
          throw new Error(
            `Không thể tạo lượt giao bài (database chưa đồng bộ schema mới): ${error?.message ?? ''}`
          );
        }
        throw new Error(error?.message || 'Không thể tạo lượt giao bài mới.');
      }
      saved = data as ContentDistributionRecord;
    }

    const mergedList = [
      saved,
      ...(options?.existingDistributions ?? []).filter((d) => d.id !== saved.id),
    ];
    await syncMasterRecipientsLive(
      saved.source_kind,
      saved.source_id,
      mergedList,
      options?.classMembers ?? [],
      options?.readingBook
    );
    return saved;
  },

  async deleteContentDistribution(
    distribution: ContentDistributionRecord,
    options?: {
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

      // Only overwrite master recipient union if there are still waves or it was wave-managed
      const remaining = next.filter(
        (d) =>
          d.source_kind === distribution.source_kind && d.source_id === distribution.source_id
      );
      if (remaining.length > 0) {
        const { targetClassIds, assignedStudentIds } = computeActiveRecipientsFromDistributions(
          next,
          distribution.source_kind,
          distribution.source_id,
          snap.classMembers ?? options?.classMembers ?? []
        );
        if (distribution.source_kind === 'assignment') {
          snap.assignments = snap.assignments.map((a) =>
            a.id === distribution.source_id
              ? { ...a, target_class_ids: targetClassIds, assigned_student_ids: assignedStudentIds }
              : a
          );
        } else if (distribution.source_kind === 'reading_book') {
          snap.readingBooks = (snap.readingBooks ?? []).map((b) =>
            b.id === distribution.source_id && !b.worksheet_class_id
              ? { ...b, assigned_student_ids: assignedStudentIds }
              : b
          );
        }
      }
      saveDemoSnapshot(snap);
      return;
    }

    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('content_distributions')
      .delete()
      .eq('id', distribution.id);
    if (error) throw new Error(error.message);

    const remaining = (options?.existingDistributions ?? []).filter(
      (d) => d.id !== distribution.id
    );
    const stillHasWave = remaining.some(
      (d) =>
        d.source_kind === distribution.source_kind && d.source_id === distribution.source_id
    );
    if (stillHasWave) {
      await syncMasterRecipientsLive(
        distribution.source_kind,
        distribution.source_id,
        remaining,
        options?.classMembers ?? [],
        options?.readingBook
      );
    }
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
