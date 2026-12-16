import { readAllPages } from '../pagedQuery';
import type {
  CreateListeningRedoInput,
  ListeningRedoItemProgress,
  ListeningRedoSubmissionRecord,
  ListeningRedoSummaryStats,
  ListeningRedoTaskRecord,
  ListeningRedoWithSubmission,
} from '../../types';
import { getSupabaseClient, isLiveSupabaseMode as isLiveSupabase } from '../supabaseClient';
import { loadDemoStore as loadDemoStoreModule } from '../domains/sharedRpcHelpers';
import { getErrorMasteryThreshold } from '../../utils/errorMasteryConfig';

const DEMO_LISTENING_REDO_KEY = 'toeic_cbt_listening_redo_demo_v1';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function loadDemoStore(): ListeningRedoWithSubmission[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DEMO_LISTENING_REDO_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ListeningRedoWithSubmission[]) : [];
  } catch {
    return [];
  }
}

function saveDemoStore(list: ListeningRedoWithSubmission[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEMO_LISTENING_REDO_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota
  }
}

async function creditDemoErrorBank(studentId: string, questionId: string): Promise<void> {
  try {
    const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStoreModule();
    const snap = loadDemoSnapshot();
    const threshold = getErrorMasteryThreshold();
    const nowIso = new Date().toISOString();
    let changed = false;
    const nextErrorBank = snap.errorBank.map((eb) => {
      if (eb.student_id === studentId && eb.question_id === questionId) {
        changed = true;
        const nextConsec = (eb.consecutive_correct_count ?? 0) + 1;
        const nextStatus = nextConsec >= threshold ? ('mastered' as const) : ('reviewing' as const);
        return {
          ...eb,
          self_practice_correct_count: (eb.self_practice_correct_count ?? 0) + 1,
          consecutive_correct_count: nextConsec,
          mastery_threshold: threshold,
          mastered_at: nextStatus === 'mastered' ? nowIso : eb.mastered_at ?? null,
          status: nextStatus,
          updated_at: nowIso,
        };
      }
      return eb;
    });
    if (changed) {
      saveDemoSnapshot({ ...snap, errorBank: nextErrorBank });
    }
  } catch {
    // ignore demo sync error
  }
}

export function summarizeListeningRedoStats(
  row: ListeningRedoWithSubmission
): ListeningRedoSummaryStats {
  const items = Array.isArray(row.task.items) ? row.task.items : [];
  const totalCount = row.submission?.total_count || items.length;
  const progressMap = row.submission?.item_progress ?? {};
  const entries = Object.values(progressMap);

  const completedEntries = entries.filter(
    (p) => p?.step1_passed && p?.step2_passed
  );
  const completedCount =
    row.submission?.completed_count ?? completedEntries.length;

  const avgAudioReplays =
    entries.length > 0
      ? Number(
          (
            entries.reduce((sum, p) => sum + (Number(p?.audio_replay_count) || 0), 0) /
            entries.length
          ).toFixed(1)
        )
      : 0;

  const cleanRetryItemCount = entries.filter(
    (p) => (Number(p?.clean_retry_count) || 0) > 0
  ).length;

  const firstTryCorrectCount = completedEntries.filter(
    (p) => Boolean(p?.step2_first_try_correct)
  ).length;

  return {
    completedCount,
    totalCount,
    avgAudioReplays,
    cleanRetryItemCount,
    firstTryCorrectCount,
  };
}

export const listeningRedoService = {
  async createTask(
    input: CreateListeningRedoInput
  ): Promise<ListeningRedoWithSubmission> {
    if (!input.studentId) {
      throw new Error('Thiếu studentId để giao bài làm lại Listening.');
    }
    if (!input.items || input.items.length === 0) {
      throw new Error('Vui lòng chọn ít nhất 1 câu Listening để giao.');
    }

    const cleanTitle = input.title.trim() || 'Làm lại Listening (2 Bước)';
    const maxHintRatio =
      typeof input.maxHintRatio === 'number' && input.maxHintRatio > 0
        ? input.maxHintRatio
        : 0.25;

    if (!isLiveSupabase()) {
      const { makeId } = await loadDemoStoreModule();
      const now = new Date().toISOString();
      const task: ListeningRedoTaskRecord = {
        id: makeId('lrdo'),
        teacher_id: input.teacherId ?? null,
        student_id: input.studentId,
        source_submission_id: input.sourceSubmissionId ?? null,
        source_assignment_id: input.sourceAssignmentId ?? null,
        title: cleanTitle,
        track: input.track ?? 'toeic',
        teacher_note: input.teacherNote?.trim() || null,
        max_hint_ratio: maxHintRatio,
        listening_mask_mode: input.listeningMaskMode ?? 'exam_standard',
        allow_student_toggle_mask: input.allowStudentToggleMask ?? true,
        items: input.items,
        workflow_status: 'assigned',
        due_at: input.dueAt || null,
        created_at: now,
        completed_at: null,
      };
      const record: ListeningRedoWithSubmission = { task, submission: null };
      const existing = loadDemoStore();
      saveDemoStore([record, ...existing]);
      return record;
    }

    const sb = getSupabaseClient()!;
    const payload = {
      teacher_id: input.teacherId ?? undefined,
      student_id: input.studentId,
      source_submission_id:
        input.sourceSubmissionId && UUID_RE.test(input.sourceSubmissionId)
          ? input.sourceSubmissionId
          : null,
      source_assignment_id:
        input.sourceAssignmentId && UUID_RE.test(input.sourceAssignmentId)
          ? input.sourceAssignmentId
          : null,
      title: cleanTitle,
      track: input.track ?? 'toeic',
      teacher_note: input.teacherNote?.trim() || null,
      max_hint_ratio: maxHintRatio,
      listening_mask_mode: input.listeningMaskMode ?? 'exam_standard',
      allow_student_toggle_mask: input.allowStudentToggleMask ?? true,
      items: input.items,
      workflow_status: 'assigned',
      due_at: input.dueAt || null,
    };

    let { data, error } = await sb
      .from('listening_redo_tasks')
      .insert(payload)
      .select('*')
      .single();

    if (error && /(listening_mask_mode|allow_student_toggle_mask)/i.test(error.message)) {
      const {
        listening_mask_mode: _lm,
        allow_student_toggle_mask: _at,
        ...fallbackPayload
      } = payload;
      const retry = await sb
        .from('listening_redo_tasks')
        .insert(fallbackPayload)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw new Error(error.message || 'Không thể tạo yêu cầu làm lại Listening.');
    }

    return {
      task: data as ListeningRedoTaskRecord,
      submission: null,
    };
  },

  async fetchTeacherTasks(
    teacherId?: string | null
  ): Promise<ListeningRedoWithSubmission[]> {
    if (!isLiveSupabase()) {
      return loadDemoStore().sort((a, b) =>
        b.task.created_at.localeCompare(a.task.created_at)
      );
    }

    const sb = getSupabaseClient()!;
    let taskQuery = sb
      .from('listening_redo_tasks')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .order('id');

    if (teacherId && UUID_RE.test(teacherId)) {
      taskQuery = taskQuery.eq('teacher_id', teacherId);
    }

    const { data: tasksData, error: taskErr } = await readAllPages(taskQuery);
    if (taskErr) {
      throw new Error(
        taskErr.message || 'Không thể tải danh sách Yêu cầu Làm lại Listening.'
      );
    }

    const tasks = (tasksData ?? []) as ListeningRedoTaskRecord[];
    if (tasks.length === 0) return [];

    const subsData: ListeningRedoSubmissionRecord[] = [];
    for (let i = 0; i < tasks.length; i += 100) {
      const result = await readAllPages(sb.from('listening_redo_submissions').select('*', { count: 'exact' })
        .in('redo_task_id', tasks.slice(i, i + 100).map(task => task.id)).order('id'));
      if (result.error) throw new Error(result.error.message);
      subsData.push(...result.data as ListeningRedoSubmissionRecord[]);
    }

    const subByTaskId = new Map<string, ListeningRedoSubmissionRecord>();
    for (const s of (subsData ?? []) as ListeningRedoSubmissionRecord[]) {
      subByTaskId.set(s.redo_task_id, s);
    }

    return tasks.map((task) => ({
      task,
      submission: subByTaskId.get(task.id) ?? null,
    }));
  },

  async fetchStudentRedos(
    studentId: string
  ): Promise<ListeningRedoWithSubmission[]> {
    if (!studentId) return [];

    if (!isLiveSupabase()) {
      return loadDemoStore()
        .filter((r) => r.task.student_id === studentId)
        .sort((a, b) => {
          const aDone = a.task.workflow_status === 'completed' ? 1 : 0;
          const bDone = b.task.workflow_status === 'completed' ? 1 : 0;
          if (aDone !== bDone) return aDone - bDone;
          return b.task.created_at.localeCompare(a.task.created_at);
        });
    }

    if (!UUID_RE.test(studentId)) return [];
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_listening_redos', {
      p_student_id: studentId,
    });

    if (error) {
      throw new Error(
        error.message || 'Không thể tải danh sách Làm lại Listening.'
      );
    }

    return Array.isArray(data) ? (data as unknown as ListeningRedoWithSubmission[]) : [];
  },

  async fetchStudentRedoDetail(
    redoTaskId: string,
    studentId: string
  ): Promise<ListeningRedoWithSubmission | null> {
    if (!redoTaskId || !studentId) return null;

    if (!isLiveSupabase()) {
      return (
        loadDemoStore().find(
          (r) => r.task.id === redoTaskId && r.task.student_id === studentId
        ) ?? null
      );
    }

    if (!UUID_RE.test(redoTaskId) || !UUID_RE.test(studentId)) return null;
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_listening_redo_detail', {
      p_redo_task_id: redoTaskId,
      p_student_id: studentId,
    });

    if (error) {
      throw new Error(
        error.message || 'Không thể tải chi tiết bài Làm lại Listening.'
      );
    }

    return (data as ListeningRedoWithSubmission | null) ?? null;
  },

  async saveStudentItemProgress(
    redoTaskId: string,
    studentId: string,
    questionId: string,
    itemProgress: ListeningRedoItemProgress
  ): Promise<ListeningRedoWithSubmission> {
    if (!isLiveSupabase()) {
      const store = loadDemoStore();
      const idx = store.findIndex(
        (r) => r.task.id === redoTaskId && r.task.student_id === studentId
      );
      if (idx < 0) {
        throw new Error('Không tìm thấy phiếu Làm lại Listening.');
      }

      const existing = store[idx];
      const prevMap = existing.submission?.item_progress ?? {};
      const wasPassed = Boolean(prevMap[questionId]?.step2_passed);
      const nextMap: Record<string, ListeningRedoItemProgress> = {
        ...prevMap,
        [questionId]: itemProgress,
      };
      const totalCount = existing.task.items.length;
      const completedCount = existing.task.items.filter(
        (it) =>
          Boolean(nextMap[it.question_id]?.step1_passed) &&
          Boolean(nextMap[it.question_id]?.step2_passed)
      ).length;
      const now = new Date().toISOString();
      const nextStatus =
        totalCount > 0 && completedCount >= totalCount ? 'completed' : 'in_progress';

      const nextTask: ListeningRedoTaskRecord = {
        ...existing.task,
        workflow_status: nextStatus,
        completed_at:
          nextStatus === 'completed' ? existing.task.completed_at ?? now : null,
      };
      const { makeId } = await loadDemoStoreModule();
      const nextSub: ListeningRedoSubmissionRecord = {
        id: existing.submission?.id ?? makeId('lrsub'),
        redo_task_id: existing.task.id,
        student_id: studentId,
        item_progress: nextMap,
        completed_count: completedCount,
        total_count: totalCount,
        updated_at: now,
        submitted_at:
          nextStatus === 'completed'
            ? existing.submission?.submitted_at ?? now
            : existing.submission?.submitted_at ?? null,
      };

      const updatedRecord: ListeningRedoWithSubmission = {
        task: nextTask,
        submission: nextSub,
      };
      const nextStore = [...store];
      nextStore[idx] = updatedRecord;
      saveDemoStore(nextStore);

      if (
        itemProgress.step1_passed &&
        itemProgress.step2_passed &&
        !wasPassed
      ) {
        await creditDemoErrorBank(studentId, questionId);
      }

      return updatedRecord;
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('save_student_listening_redo_item', {
      p_redo_task_id: redoTaskId,
      p_student_id: studentId,
      p_question_id: questionId,
      p_item_progress: itemProgress,
    });

    if (error) {
      throw new Error(
        error.message || 'Không thể lưu tiến độ Làm lại Listening.'
      );
    }

    return data as unknown as ListeningRedoWithSubmission;
  },

  async deleteTask(redoTaskId: string): Promise<void> {
    if (!isLiveSupabase()) {
      saveDemoStore(loadDemoStore().filter((r) => r.task.id !== redoTaskId));
      return;
    }

    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('listening_redo_tasks')
      .delete()
      .eq('id', redoTaskId);

    if (error) {
      throw new Error(error.message || 'Không thể xóa phiếu Làm lại Listening.');
    }
  },
};
