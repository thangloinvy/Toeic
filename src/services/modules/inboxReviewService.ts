import { getSupabaseClient, isLiveSupabaseMode as isLiveSupabase } from '../supabaseClient';
import { loadDemoStore } from '../domains/sharedRpcHelpers';
import { HOMEWORK_REVIEWED_FALLBACK_NOTE } from '../../utils/pendingGradingAuditor';
import type { ErrorRedoTaskRecord, ListeningRedoWithSubmission } from '../../types';

export type ReviewableInboxModule =
  | 'exam'
  | 'reading'
  | 'speed_reading'
  | 'listening_redo'
  | 'error_redo';

export const TEACHER_REVIEWED_IDS_KEY = 'teacher_reviewed_ids_v1';
export const TEACHER_INBOX_REVIEW_EVENT = 'teacher-inbox-review-updated';
const DEMO_LISTENING_REDO_KEY = 'toeic_cbt_listening_redo_demo_v1';
const DEMO_ERROR_REDO_KEY = 'toeic_cbt_error_redo_demo_v1';
const DEMO_STORE_KEY = 'toeic_cbt_platform_demo_v1';
const DEMO_CLINICS_KEY = 'toeic_cbt_structure_clinics_demo_v1';

export function getReviewStorageKey(
  module: ReviewableInboxModule,
  submissionId: string
): string {
  return `${module}:${submissionId}`;
}

export function getLocalReviewedMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TEACHER_REVIEWED_IDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

// React uses this snapshot as a dependency of the grading queue request.
export function reconcileReviewedMap(previous: Record<string, string>, next: Record<string, string>) {
  const keys = Object.keys(next);
  return keys.length === Object.keys(previous).length &&
    keys.every(key => Object.hasOwn(previous, key) && previous[key] === next[key])
    ? previous
    : next;
}

export function getLocalReviewedAt(
  module: ReviewableInboxModule,
  submissionId: string
): string | null {
  const map = getLocalReviewedMap();
  return map[getReviewStorageKey(module, submissionId)] ?? null;
}

export function setLocalReviewedAt(
  module: ReviewableInboxModule,
  submissionId: string,
  iso: string = new Date().toISOString()
): Record<string, string> {
  const next = {
    ...getLocalReviewedMap(),
    [getReviewStorageKey(module, submissionId)]: iso,
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(TEACHER_REVIEWED_IDS_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(TEACHER_INBOX_REVIEW_EVENT));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

async function patchDemoModuleReviewed(
  module: ReviewableInboxModule,
  submissionId: string,
  nowIso: string,
  teacherFeedback?: string
): Promise<void> {
  const cleanFb = teacherFeedback?.trim();
  if (module === 'exam') {
    const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
    const snap = loadDemoSnapshot();
    snap.submissions = snap.submissions.map((s) =>
      s.id === submissionId
        ? {
            ...s,
            status: s.status === 'submitted' ? 'reviewed' : s.status,
            teacher_reviewed_at: nowIso,
            ...(cleanFb ? { teacher_feedback: cleanFb } : {}),
          }
        : s
    );
    saveDemoSnapshot(snap);
    return;
  }

  if (module === 'reading') {
    const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
    const snap = loadDemoSnapshot();
    snap.readingSubmissions = (snap.readingSubmissions ?? []).map((rs) =>
      rs.id === submissionId
        ? {
            ...rs,
            status: rs.status === 'submitted' ? 'reviewed' : rs.status,
            reviewed_at: rs.reviewed_at || nowIso,
            teacher_reviewed_at: nowIso,
            updated_at: nowIso,
          }
        : rs
    );
    saveDemoSnapshot(snap);
    return;
  }

  if (module === 'listening_redo' && typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(DEMO_LISTENING_REDO_KEY);
      if (!raw) return;
      const list = JSON.parse(raw) as ListeningRedoWithSubmission[];
      if (!Array.isArray(list)) return;
      const updated = list.map((item) => {
        if (
          item.submission?.id === submissionId ||
          item.task.id === submissionId
        ) {
          return {
            ...item,
            submission: item.submission
              ? { ...item.submission, teacher_reviewed_at: nowIso }
              : item.submission,
          };
        }
        return item;
      });
      localStorage.setItem(DEMO_LISTENING_REDO_KEY, JSON.stringify(updated));
    } catch {
      // ignore demo storage error
    }
    return;
  }

  if (module === 'error_redo' && typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(DEMO_ERROR_REDO_KEY);
      if (!raw) return;
      const list = JSON.parse(raw) as ErrorRedoTaskRecord[];
      if (!Array.isArray(list)) return;
      const updated = list.map((item) =>
        item.id === submissionId
          ? { ...item, teacher_reviewed_at: nowIso }
          : item
      );
      localStorage.setItem(DEMO_ERROR_REDO_KEY, JSON.stringify(updated));
    } catch {
      // ignore demo storage error
    }
  }
}

export const inboxReviewService = {
  getLocalReviewedMap,
  setLocalReviewedAt,

  async markSubmissionTeacherReviewed(
    module: ReviewableInboxModule,
    submissionId: string,
    teacherFeedback?: string
  ): Promise<string> {
    const nowIso = new Date().toISOString();
    const cleanFb = teacherFeedback?.trim();
    // 1. Optimistic localStorage mirror guarantees UI works even before SQL 013 runs
    setLocalReviewedAt(module, submissionId, nowIso);

    if (!isLiveSupabase()) {
      await patchDemoModuleReviewed(module, submissionId, nowIso, cleanFb);
      return nowIso;
    }

    const sb = getSupabaseClient()!;

    // 2. Primary path: SECURITY DEFINER RPC added in migration 013 (unless teacherFeedback needs saving too)
    if (!cleanFb) {
      const { data, error: rpcErr } = await sb.rpc(
        'mark_submission_teacher_reviewed',
        {
          p_module: module,
          p_submission_id: submissionId,
        }
      );

      if (!rpcErr && data) {
        return typeof (data as { reviewed_at?: string }).reviewed_at === 'string'
          ? (data as { reviewed_at: string }).reviewed_at
          : nowIso;
      }
    }

    // 3. Graceful fallback if migration 013 hasn't been executed or saving optional feedback
    if (module === 'exam') {
      const patchPayload: Record<string, unknown> = {
        status: 'reviewed',
        teacher_reviewed_at: nowIso,
      };
      if (cleanFb) patchPayload.teacher_feedback = cleanFb;
      const { error: upErr } = await sb
        .from('submissions')
        .update(patchPayload)
        .eq('id', submissionId);
      if (upErr && /teacher_reviewed_at/i.test(upErr.message)) {
        await sb
          .from('submissions')
          .update({
            status: 'reviewed',
            teacher_feedback: cleanFb || HOMEWORK_REVIEWED_FALLBACK_NOTE,
          })
          .eq('id', submissionId);
      }
    } else if (module === 'reading') {
      const { error: upErr } = await sb
        .from('reading_submissions')
        .update({
          status: 'reviewed',
          reviewed_at: nowIso,
          teacher_reviewed_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', submissionId);
      if (upErr && /teacher_reviewed_at/i.test(upErr.message)) {
        await sb
          .from('reading_submissions')
          .update({
            status: 'reviewed',
            reviewed_at: nowIso,
            updated_at: nowIso,
          })
          .eq('id', submissionId);
      }
    } else if (module === 'speed_reading') {
      await sb
        .from('speed_reading_attempts')
        .update({ teacher_reviewed_at: nowIso })
        .eq('id', submissionId);
    } else if (module === 'listening_redo') {
      await sb
        .from('listening_redo_submissions')
        .update({ teacher_reviewed_at: nowIso })
        .or(`id.eq.${submissionId},redo_task_id.eq.${submissionId}`);
    } else if (module === 'error_redo') {
      await sb
        .from('error_redo_tasks')
        .update({ teacher_reviewed_at: nowIso })
        .eq('id', submissionId);
    }

    return nowIso;
  },

  async batchMarkTeacherReviewed(
    items: Array<{ module: ReviewableInboxModule; submissionId: string }>
  ): Promise<string> {
    const nowIso = new Date().toISOString();
    if (items.length === 0) return nowIso;
    for (const item of items) {
      setLocalReviewedAt(item.module, item.submissionId, nowIso);
      if (!isLiveSupabase()) {
        patchDemoModuleReviewed(item.module, item.submissionId, nowIso);
      }
    }
    if (isLiveSupabase()) {
      await Promise.allSettled(
        items.map((item) =>
          inboxReviewService.markSubmissionTeacherReviewed(
            item.module,
            item.submissionId
          )
        )
      );
    }
    return nowIso;
  },

  subscribeToAllTeacherSubmissions(
    onEvent: (ev: {
      table: string;
      eventType: string;
      row: Record<string, unknown> | null;
    }) => void
  ): () => void {
    if (!isLiveSupabase()) {
      const onStorage = (e: StorageEvent) => {
        if (
          e.key === DEMO_STORE_KEY ||
          e.key === DEMO_CLINICS_KEY ||
          e.key === DEMO_LISTENING_REDO_KEY ||
          e.key === DEMO_ERROR_REDO_KEY
        ) {
          onEvent({
            table: e.key || 'demo',
            eventType: 'UPDATE',
            row: null,
          });
        }
      };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    }

    const sb = getSupabaseClient();
    if (!sb) return () => {};

    const tables = [
      'submissions',
      'reading_submissions',
      'writing_submissions',
      'structure_clinic_submissions',
      'speaking_submissions',
      'speed_reading_attempts',
      'listening_redo_submissions',
      'error_redo_tasks',
      'video_response_submissions',
    ] as const;

    const channel = sb.channel('teacher-unified-inbox-realtime');
    for (const tbl of tables) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: tbl },
        (payload) => {
          onEvent({
            table: tbl,
            eventType: payload.eventType,
            row:
              payload.new && typeof payload.new === 'object'
                ? (payload.new as Record<string, unknown>)
                : null,
          });
        }
      );
    }
    channel.subscribe();

    return () => {
      void sb.removeChannel(channel);
    };
  },
};
