import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient';
import { loadDemoSnapshot } from '../demoStore';
import type {
  FeedbackNotificationModuleType,
  NotifyStudentFeedbackInput,
  StudentFeedbackNotificationRecord,
  StudentFeedbackReaction,
} from '../../types';

export const DEMO_FEEDBACK_NOTIFS_KEY =
  'toeic_cbt_feedback_notifications_demo_v1';
export const FEEDBACK_RECEIPTS_EVENT = 'feedback-receipts-updated';

const memoryFallbackStore = new Map<string, StudentFeedbackNotificationRecord>();

function isLiveSupabase(): boolean {
  if (typeof window === 'undefined') return false;
  if (localStorage.getItem('toeic_cbt_force_demo') === 'true') return false;
  if (!isSupabaseConfigured() || getSupabaseClient() === null) return false;
  return true;
}

function makeId(prefix = 'sfn'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function emitReceiptEvent(record?: StudentFeedbackNotificationRecord): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(FEEDBACK_RECEIPTS_EVENT, { detail: record ?? null })
    );
  } catch {
    // ignore dispatch failure
  }
}

function seedDemoNotifications(): StudentFeedbackNotificationRecord[] {
  const seeds: StudentFeedbackNotificationRecord[] = [];
  try {
    const snap = loadDemoSnapshot();
    const secMap = new Map(
      (snap.readingSections ?? []).map((s) => [s.id, s])
    );
    const bookMap = new Map((snap.readingBooks ?? []).map((b) => [b.id, b]));
    for (const sub of snap.readingSubmissions ?? []) {
      const preview = extractReadingFeedbackPreview(
        sub.teacher_feedback,
        sub.teacher_item_notes as Record<string, unknown> | undefined
      );
      if (!preview) continue;
      const book = bookMap.get(sub.book_id);
      const sec = secMap.get(sub.section_id);
      const title =
        book && sec
          ? `${book.title} · ${sec.title}`
          : sec?.title || book?.title || 'Đọc mở rộng';
      const sentAt =
        sub.reviewed_at || sub.updated_at || new Date().toISOString();
      seeds.push({
        id: `sfn-seed-${sub.id}`,
        student_id: sub.student_id,
        module_type: 'reading',
        source_id: sub.id,
        container_id: sub.book_id,
        section_key: sub.section_id,
        title,
        summary_preview: preview,
        requires_redo: false,
        sent_at: sentAt,
        seen_at: null,
        acknowledged_at: null,
        student_reaction: null,
        student_followup_note: null,
        teacher_seen_followup_at: null,
        created_at: sentAt,
        updated_at: sentAt,
      });
    }
  } catch {
    // ignore seed errors in headless environments
  }
  return seeds;
}

function loadDemoStore(): StudentFeedbackNotificationRecord[] {
  if (typeof window === 'undefined') {
    return Array.from(memoryFallbackStore.values()).sort((a, b) =>
      b.sent_at.localeCompare(a.sent_at)
    );
  }
  try {
    const raw = localStorage.getItem(DEMO_FEEDBACK_NOTIFS_KEY);
    if (raw === null) {
      const seeded = seedDemoNotifications();
      localStorage.setItem(DEMO_FEEDBACK_NOTIFS_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed as StudentFeedbackNotificationRecord[])
      : [];
  } catch {
    return [];
  }
}

function saveDemoStore(list: StudentFeedbackNotificationRecord[]): void {
  if (typeof window === 'undefined') {
    memoryFallbackStore.clear();
    list.forEach((item) => {
      memoryFallbackStore.set(
        `${item.student_id}::${item.module_type}::${item.source_id}`,
        item
      );
    });
    return;
  }
  try {
    localStorage.setItem(DEMO_FEEDBACK_NOTIFS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Extracts a concise first-sentence preview from Reading feedback (`teacher_feedback`
 * or `teacher_item_notes`). Handles both plain string notes and structured question notes.
 */
export function extractReadingFeedbackPreview(
  teacherFeedback?: string | null,
  teacherItemNotes?: Record<string, unknown> | null
): string {
  const general = String(teacherFeedback ?? '').trim();
  if (general) {
    const firstSentence = general.split(/(?<=[.!?])\s+|\n+/)[0]?.trim() || general;
    return firstSentence.slice(0, 180);
  }

  if (teacherItemNotes && typeof teacherItemNotes === 'object') {
    for (const [key, val] of Object.entries(teacherItemNotes)) {
      if (key.startsWith('__meta') || key === '__reading_section_reviewed_at') {
        continue;
      }
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (!trimmed) continue;
        // Skip JSON-encoded metadata or raw ISO timestamps
        if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) continue;
        if (trimmed.startsWith('{')) {
          try {
            const parsed = JSON.parse(trimmed) as {
              comment?: string;
              corrected_sentence?: string;
            };
            const cmt =
              parsed.comment?.trim() ||
              (parsed.corrected_sentence?.trim()
                ? `Đã sửa câu mẫu: ${parsed.corrected_sentence.trim()}`
                : '');
            if (cmt) return cmt.slice(0, 180);
            continue;
          } catch {
            // fall through to use trimmed string
          }
        }
        return trimmed.slice(0, 180);
      }
      if (val && typeof val === 'object') {
        const obj = val as { comment?: unknown; corrected_sentence?: unknown };
        if (typeof obj.comment === 'string' && obj.comment.trim()) {
          return obj.comment.trim().slice(0, 180);
        }
        if (
          typeof obj.corrected_sentence === 'string' &&
          obj.corrected_sentence.trim()
        ) {
          return `Đã sửa câu mẫu: ${obj.corrected_sentence.trim()}`.slice(
            0,
            180
          );
        }
      }
    }
  }

  return '';
}

export const feedbackReceiptService = {
  /** Reset helper for unit tests */
  clearDemoStoreForTests(): void {
    memoryFallbackStore.clear();
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(DEMO_FEEDBACK_NOTIFS_KEY);
      } catch {
        // ignore
      }
    }
  },

  async notifyStudentOfTeacherFeedback(
    input: NotifyStudentFeedbackInput
  ): Promise<StudentFeedbackNotificationRecord | null> {
    if (!input.studentId || !input.sourceId) return null;
    const summary = (input.summaryPreview ?? '').trim().slice(0, 240);
    const title = input.title.trim() || 'Nhận xét từ Thầy/Cô';

    if (!isLiveSupabase()) {
      const now = new Date().toISOString();
      const store = loadDemoStore();
      const idx = store.findIndex(
        (r) =>
          r.student_id === input.studentId &&
          r.module_type === input.moduleType &&
          r.source_id === input.sourceId
      );
      const nextRec: StudentFeedbackNotificationRecord = {
        id: idx >= 0 ? store[idx].id : makeId('sfn'),
        student_id: input.studentId,
        module_type: input.moduleType,
        source_id: input.sourceId,
        container_id:
          input.containerId ?? (idx >= 0 ? store[idx].container_id : null) ?? null,
        section_key:
          input.sectionKey ?? (idx >= 0 ? store[idx].section_key : null) ?? null,
        title,
        summary_preview: summary,
        requires_redo: Boolean(input.requiresRedo),
        sent_at: now,
        seen_at: null,
        acknowledged_at: null,
        student_reaction: null,
        student_followup_note: null,
        teacher_seen_followup_at: null,
        created_at: idx >= 0 ? store[idx].created_at ?? now : now,
        updated_at: now,
      };
      const nextList =
        idx >= 0
          ? [nextRec, ...store.filter((_, i) => i !== idx)]
          : [nextRec, ...store];
      saveDemoStore(nextList);
      emitReceiptEvent(nextRec);
      return nextRec;
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc(
      'upsert_student_feedback_notification',
      {
        p_student_id: input.studentId,
        p_module_type: input.moduleType,
        p_source_id: input.sourceId,
        p_title: title,
        p_summary_preview: summary,
        p_container_id: input.containerId ?? null,
        p_section_key: input.sectionKey ?? null,
        p_requires_redo: Boolean(input.requiresRedo),
      }
    );

    if (error) {
      throw new Error(error.message);
    }
    const row = (data ?? null) as StudentFeedbackNotificationRecord | null;
    if (row) emitReceiptEvent(row);
    return row;
  },

  async fetchStudentFeedbackNotifications(
    studentId: string
  ): Promise<StudentFeedbackNotificationRecord[]> {
    if (!studentId) return [];

    if (!isLiveSupabase()) {
      return loadDemoStore()
        .filter((r) => r.student_id === studentId)
        .sort((a, b) => b.sent_at.localeCompare(a.sent_at));
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc(
      'get_student_feedback_notifications',
      { p_student_id: studentId }
    );
    if (error) {
      return [];
    }
    return (Array.isArray(data) ? data : []) as StudentFeedbackNotificationRecord[];
  },

  async fetchTeacherFeedbackReceipts(): Promise<
    StudentFeedbackNotificationRecord[]
  > {
    if (!isLiveSupabase()) {
      return loadDemoStore().sort((a, b) =>
        b.sent_at.localeCompare(a.sent_at)
      );
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('student_feedback_notifications')
      .select('*')
      .order('sent_at', { ascending: false });
    if (error) {
      return [];
    }
    return (Array.isArray(data) ? data : []) as StudentFeedbackNotificationRecord[];
  },

  async markFeedbackAsSeen(
    studentId: string,
    moduleType: FeedbackNotificationModuleType,
    sourceId: string
  ): Promise<StudentFeedbackNotificationRecord | null> {
    if (!studentId || !sourceId) return null;

    if (!isLiveSupabase()) {
      const now = new Date().toISOString();
      const store = loadDemoStore();
      let updated: StudentFeedbackNotificationRecord | null = null;
      const nextList = store.map((r) => {
        if (
          r.student_id === studentId &&
          r.module_type === moduleType &&
          r.source_id === sourceId
        ) {
          updated = {
            ...r,
            seen_at: r.seen_at ?? now,
            updated_at: now,
          };
          return updated;
        }
        return r;
      });
      if (updated) {
        saveDemoStore(nextList);
        emitReceiptEvent(updated);
      }
      return updated;
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('mark_student_feedback_seen', {
      p_student_id: studentId,
      p_module_type: moduleType,
      p_source_id: sourceId,
    });
    if (error) return null;
    const row = (data ?? null) as StudentFeedbackNotificationRecord | null;
    if (row) emitReceiptEvent(row);
    return row;
  },

  async acknowledgeFeedback(
    studentId: string,
    moduleType: FeedbackNotificationModuleType,
    sourceId: string,
    reaction: StudentFeedbackReaction,
    followupNote?: string | null
  ): Promise<StudentFeedbackNotificationRecord | null> {
    if (!studentId || !sourceId) return null;
    const cleanNote = reaction === 'has_question' ? followupNote?.trim() || null : null;

    if (!isLiveSupabase()) {
      const now = new Date().toISOString();
      const store = loadDemoStore();
      let updated: StudentFeedbackNotificationRecord | null = null;
      const nextList = store.map((r) => {
        if (
          r.student_id === studentId &&
          r.module_type === moduleType &&
          r.source_id === sourceId
        ) {
          updated = {
            ...r,
            seen_at: r.seen_at ?? now,
            acknowledged_at: now,
            student_reaction: reaction,
            student_followup_note:
              reaction === 'has_question'
                ? cleanNote
                : r.student_followup_note ?? null,
            teacher_seen_followup_at:
              reaction === 'has_question'
                ? null
                : r.teacher_seen_followup_at ?? null,
            updated_at: now,
          };
          return updated;
        }
        return r;
      });
      if (updated) {
        saveDemoStore(nextList);
        emitReceiptEvent(updated);
      }
      return updated;
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('acknowledge_student_feedback', {
      p_student_id: studentId,
      p_module_type: moduleType,
      p_source_id: sourceId,
      p_reaction: reaction,
      p_followup_note: cleanNote,
    });
    if (error) {
      throw new Error(error.message);
    }
    const row = (data ?? null) as StudentFeedbackNotificationRecord | null;
    if (row) emitReceiptEvent(row);
    return row;
  },

  async markTeacherSeenFollowup(
    notificationId: string
  ): Promise<StudentFeedbackNotificationRecord | null> {
    if (!notificationId) return null;
    const now = new Date().toISOString();

    if (!isLiveSupabase()) {
      const store = loadDemoStore();
      let updated: StudentFeedbackNotificationRecord | null = null;
      const nextList = store.map((r) => {
        if (r.id === notificationId) {
          updated = { ...r, teacher_seen_followup_at: now, updated_at: now };
          return updated;
        }
        return r;
      });
      if (updated) {
        saveDemoStore(nextList);
        emitReceiptEvent(updated);
      }
      return updated;
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('student_feedback_notifications')
      .update({ teacher_seen_followup_at: now, updated_at: now })
      .eq('id', notificationId)
      .select()
      .single();
    if (error) return null;
    const row = (data ?? null) as StudentFeedbackNotificationRecord | null;
    if (row) emitReceiptEvent(row);
    return row;
  },

  subscribeStudentNotifications(
    studentId: string,
    onChange: (payload?: {
      eventType?: string;
      row?: StudentFeedbackNotificationRecord | null;
    }) => void
  ): () => void {
    if (!studentId) return () => {};

    if (!isLiveSupabase()) {
      if (typeof window === 'undefined') return () => {};
      const onCustom = (ev: Event) => {
        const detail = (ev as CustomEvent<StudentFeedbackNotificationRecord | null>)
          .detail;
        if (!detail || detail.student_id === studentId) {
          onChange({ eventType: 'UPDATE', row: detail ?? null });
        }
      };
      const onStorage = (e: StorageEvent) => {
        if (e.key === DEMO_FEEDBACK_NOTIFS_KEY) {
          onChange({ eventType: 'UPDATE', row: null });
        }
      };
      window.addEventListener(FEEDBACK_RECEIPTS_EVENT, onCustom);
      window.addEventListener('storage', onStorage);
      return () => {
        window.removeEventListener(FEEDBACK_RECEIPTS_EVENT, onCustom);
        window.removeEventListener('storage', onStorage);
      };
    }

    const sb = getSupabaseClient();
    if (!sb) return () => {};

    const channel = sb.channel(`student-feedback-notifs-${studentId}`);
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'student_feedback_notifications',
        filter: `student_id=eq.${studentId}`,
      },
      (payload) => {
        onChange({
          eventType: payload.eventType,
          row:
            payload.new && typeof payload.new === 'object'
              ? (payload.new as StudentFeedbackNotificationRecord)
              : null,
        });
      }
    );
    channel.subscribe();

    return () => {
      void sb.removeChannel(channel);
    };
  },

  subscribeTeacherReceipts(onChange: () => void): () => void {
    if (!isLiveSupabase()) {
      if (typeof window === 'undefined') return () => {};
      const onCustom = () => onChange();
      const onStorage = (e: StorageEvent) => {
        if (e.key === DEMO_FEEDBACK_NOTIFS_KEY) onChange();
      };
      window.addEventListener(FEEDBACK_RECEIPTS_EVENT, onCustom);
      window.addEventListener('storage', onStorage);
      return () => {
        window.removeEventListener(FEEDBACK_RECEIPTS_EVENT, onCustom);
        window.removeEventListener('storage', onStorage);
      };
    }

    const sb = getSupabaseClient();
    if (!sb) return () => {};

    const channel = sb.channel('teacher-feedback-receipts-realtime');
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'student_feedback_notifications',
      },
      () => onChange()
    );
    channel.subscribe();

    return () => {
      void sb.removeChannel(channel);
    };
  },
};
