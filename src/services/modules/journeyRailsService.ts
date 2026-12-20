import type {
  JourneyActionType,
  JourneyGateNumber,
  StudentJourneyRailRecord,
  StudentTrackId,
} from '../../types';
import { getSupabaseClient, isLiveSupabaseMode } from '../supabaseClient';

export const DEMO_JOURNEY_RAILS_KEY = 'fluencycoach_journey_rails_demo_v1';

// Safe in-memory fallback for Node unit tests or restricted storage environments
let memoryDemoRows: StudentJourneyRailRecord[] = [];

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; details?: string };
  const code = String(e.code ?? '');
  const msg = `${e.message ?? ''} ${e.details ?? ''}`.toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('student_journey_rails') && (msg.includes('does not exist') || msg.includes('could not find the table'))
  );
}

function clampGate(val: number): JourneyGateNumber {
  if (!Number.isFinite(val)) return 1;
  return Math.max(1, Math.min(5, Math.round(val))) as JourneyGateNumber;
}

function normalizeMicroGoals(raw: unknown): [boolean, boolean, boolean] {
  if (!Array.isArray(raw)) return [false, false, false];
  return [Boolean(raw[0]), Boolean(raw[1]), Boolean(raw[2])];
}

function normalizeDismissedRules(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

function normalizeRow(row: Record<string, unknown>): StudentJourneyRailRecord {
  return {
    id: String(row.id ?? ''),
    student_id: String(row.student_id ?? ''),
    track: (row.track as StudentTrackId) ?? 'toeic',
    rail_key: String(row.rail_key ?? ''),
    current_gate: clampGate(Number(row.current_gate ?? 1)),
    micro_goals: normalizeMicroGoals(row.micro_goals),
    gate_check_1_passed_at: row.gate_check_1_passed_at ? String(row.gate_check_1_passed_at) : null,
    gate_check_2_passed_at: row.gate_check_2_passed_at ? String(row.gate_check_2_passed_at) : null,
    gate_check_2_failed_at: row.gate_check_2_failed_at ? String(row.gate_check_2_failed_at) : null,
    pinned_weekly_goal: row.pinned_weekly_goal ? String(row.pinned_weekly_goal) : null,
    pinned_action_type: row.pinned_action_type ? (String(row.pinned_action_type) as JourneyActionType) : null,
    pinned_action_id: row.pinned_action_id ? String(row.pinned_action_id) : null,
    pinned_action_label: row.pinned_action_label ? String(row.pinned_action_label) : null,
    pinned_updated_at: row.pinned_updated_at ? String(row.pinned_updated_at) : null,
    dismissed_rules: normalizeDismissedRules(row.dismissed_rules),
    teacher_note: row.teacher_note ? String(row.teacher_note) : null,
    updated_by: row.updated_by ? String(row.updated_by) : null,
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: String(row.updated_at ?? new Date().toISOString()),
  };
}

function readDemoStore(): StudentJourneyRailRecord[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(DEMO_JOURNEY_RAILS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map((r) => normalizeRow(r as Record<string, unknown>));
        }
      }
      return [];
    }
  } catch {
    // Fall through to in-memory store
  }
  return memoryDemoRows.map((r) => ({ ...r }));
}

function writeDemoStore(rows: StudentJourneyRailRecord[]): void {
  memoryDemoRows = rows.map((r) => ({ ...r }));
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DEMO_JOURNEY_RAILS_KEY, JSON.stringify(rows));
    }
  } catch {
    // Keep memory store
  }
}

export interface UpsertJourneyRailInput {
  studentId: string;
  track: StudentTrackId;
  railKey: string;
  currentGate?: JourneyGateNumber;
  microGoals?: [boolean, boolean, boolean];
  gateCheck1PassedAt?: string | null;
  gateCheck2PassedAt?: string | null;
  gateCheck2FailedAt?: string | null;
  pinnedWeeklyGoal?: string | null;
  pinnedActionType?: JourneyActionType | null;
  pinnedActionId?: string | null;
  pinnedActionLabel?: string | null;
  pinnedUpdatedAt?: string | null;
  dismissedRules?: Record<string, string>;
  teacherNote?: string | null;
  updatedBy?: string | null;
}

export const journeyRailsService = {
  /** Reset in-memory demo store (used by unit tests). */
  resetDemoStore(): void {
    memoryDemoRows = [];
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(DEMO_JOURNEY_RAILS_KEY);
      }
    } catch {
      // ignore
    }
  },

  async fetchStudentRails(studentId: string): Promise<StudentJourneyRailRecord[]> {
    if (!studentId) return [];
    if (!isLiveSupabaseMode()) {
      return readDemoStore().filter((r) => r.student_id === studentId);
    }
    const sb = getSupabaseClient();
    if (!sb) return [];
    const { data, error } = await sb
      .from('student_journey_rails')
      .select('*')
      .eq('student_id', studentId);
    if (error) {
      if (isMissingTableError(error)) {
        return [];
      }
      throw new Error(error.message || 'Không thể tải bản đồ hành trình học sinh.');
    }
    return Array.isArray(data) ? data.map((r) => normalizeRow(r as Record<string, unknown>)) : [];
  },

  async upsertRail(input: UpsertJourneyRailInput): Promise<StudentJourneyRailRecord> {
    const nowIso = new Date().toISOString();
    if (!isLiveSupabaseMode()) {
      const all = readDemoStore();
      const idx = all.findIndex(
        (r) =>
          r.student_id === input.studentId &&
          r.track === input.track &&
          r.rail_key === input.railKey
      );
      const existing = idx >= 0 ? all[idx] : null;
      const next: StudentJourneyRailRecord = {
        id: existing?.id ?? `jr-${input.studentId}-${input.track}-${input.railKey}`,
        student_id: input.studentId,
        track: input.track,
        rail_key: input.railKey,
        current_gate: input.currentGate ?? existing?.current_gate ?? 1,
        micro_goals: input.microGoals ?? existing?.micro_goals ?? [false, false, false],
        gate_check_1_passed_at:
          input.gateCheck1PassedAt !== undefined
            ? input.gateCheck1PassedAt
            : existing?.gate_check_1_passed_at ?? null,
        gate_check_2_passed_at:
          input.gateCheck2PassedAt !== undefined
            ? input.gateCheck2PassedAt
            : existing?.gate_check_2_passed_at ?? null,
        gate_check_2_failed_at:
          input.gateCheck2FailedAt !== undefined
            ? input.gateCheck2FailedAt
            : existing?.gate_check_2_failed_at ?? null,
        pinned_weekly_goal:
          input.pinnedWeeklyGoal !== undefined
            ? input.pinnedWeeklyGoal
            : existing?.pinned_weekly_goal ?? null,
        pinned_action_type:
          input.pinnedActionType !== undefined
            ? input.pinnedActionType
            : existing?.pinned_action_type ?? null,
        pinned_action_id:
          input.pinnedActionId !== undefined
            ? input.pinnedActionId
            : existing?.pinned_action_id ?? null,
        pinned_action_label:
          input.pinnedActionLabel !== undefined
            ? input.pinnedActionLabel
            : existing?.pinned_action_label ?? null,
        pinned_updated_at:
          input.pinnedUpdatedAt !== undefined
            ? input.pinnedUpdatedAt
            : existing?.pinned_updated_at ?? null,
        dismissed_rules: input.dismissedRules ?? existing?.dismissed_rules ?? {},
        teacher_note:
          input.teacherNote !== undefined ? input.teacherNote : existing?.teacher_note ?? null,
        updated_by: input.updatedBy !== undefined ? input.updatedBy : existing?.updated_by ?? null,
        created_at: existing?.created_at ?? nowIso,
        updated_at: nowIso,
      };
      if (idx >= 0) all[idx] = next;
      else all.push(next);
      writeDemoStore(all);
      return next;
    }

    const sb = getSupabaseClient();
    if (!sb) {
      throw new Error('Không tìm thấy kết nối Supabase để lưu cập nhật hành trình.');
    }
    const payload: Record<string, unknown> = {
      student_id: input.studentId,
      track: input.track,
      rail_key: input.railKey,
      updated_at: nowIso,
    };
    if (input.currentGate !== undefined) payload.current_gate = clampGate(input.currentGate);
    if (input.microGoals !== undefined) payload.micro_goals = input.microGoals;
    if (input.gateCheck1PassedAt !== undefined) payload.gate_check_1_passed_at = input.gateCheck1PassedAt;
    if (input.gateCheck2PassedAt !== undefined) payload.gate_check_2_passed_at = input.gateCheck2PassedAt;
    if (input.gateCheck2FailedAt !== undefined) payload.gate_check_2_failed_at = input.gateCheck2FailedAt;
    if (input.pinnedWeeklyGoal !== undefined) payload.pinned_weekly_goal = input.pinnedWeeklyGoal;
    if (input.pinnedActionType !== undefined) payload.pinned_action_type = input.pinnedActionType;
    if (input.pinnedActionId !== undefined) payload.pinned_action_id = input.pinnedActionId;
    if (input.pinnedActionLabel !== undefined) payload.pinned_action_label = input.pinnedActionLabel;
    if (input.pinnedUpdatedAt !== undefined) payload.pinned_updated_at = input.pinnedUpdatedAt;
    if (input.dismissedRules !== undefined) payload.dismissed_rules = input.dismissedRules;
    if (input.teacherNote !== undefined) payload.teacher_note = input.teacherNote;
    if (input.updatedBy !== undefined) payload.updated_by = input.updatedBy;

    const { data, error } = await sb
      .from('student_journey_rails')
      .upsert(payload, { onConflict: 'student_id,track,rail_key' })
      .select('*')
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Bảng student_journey_rails chưa sẵn sàng trên Supabase. Vui lòng chạy migration 074_student_journey_rails.sql.'
        );
      }
      throw new Error(error.message || 'Không thể lưu cập nhật hành trình.');
    }
    return normalizeRow(data as Record<string, unknown>);
  },

  async pinWeeklyGoal(params: {
    studentId: string;
    track: StudentTrackId;
    railKey: string;
    goalText: string;
    actionType?: JourneyActionType | null;
    actionId?: string | null;
    actionLabel?: string | null;
    currentGate?: JourneyGateNumber;
    updatedBy?: string | null;
  }): Promise<StudentJourneyRailRecord[]> {
    const cleanGoal = params.goalText.trim();
    const nowIso = new Date().toISOString();

    if (!isLiveSupabaseMode()) {
      const all = readDemoStore();
      const updated = all.map((r) =>
        r.student_id === params.studentId && r.track === params.track
          ? {
              ...r,
              pinned_weekly_goal: null,
              pinned_action_type: null,
              pinned_action_id: null,
              pinned_action_label: null,
            }
          : r
      );
      writeDemoStore(updated);
      await this.upsertRail({
        studentId: params.studentId,
        track: params.track,
        railKey: params.railKey,
        currentGate: params.currentGate,
        pinnedWeeklyGoal: cleanGoal,
        pinnedActionType: params.actionType ?? null,
        pinnedActionId: params.actionId ?? null,
        pinnedActionLabel: params.actionLabel ?? null,
        pinnedUpdatedAt: nowIso,
        updatedBy: params.updatedBy ?? null,
      });
      return this.fetchStudentRails(params.studentId);
    }

    const sb = getSupabaseClient();
    if (!sb) {
      throw new Error('Không tìm thấy kết nối Supabase để ghim mốc tuần này.');
    }
    const { error: clearErr } = await sb
      .from('student_journey_rails')
      .update({
        pinned_weekly_goal: null,
        pinned_action_type: null,
        pinned_action_id: null,
        pinned_action_label: null,
        updated_at: nowIso,
      })
      .eq('student_id', params.studentId)
      .eq('track', params.track);
    if (clearErr && !isMissingTableError(clearErr)) {
      throw new Error(clearErr.message || 'Không thể gỡ mốc tuần cũ.');
    }

    await this.upsertRail({
      studentId: params.studentId,
      track: params.track,
      railKey: params.railKey,
      currentGate: params.currentGate,
      pinnedWeeklyGoal: cleanGoal,
      pinnedActionType: params.actionType ?? null,
      pinnedActionId: params.actionId ?? null,
      pinnedActionLabel: params.actionLabel ?? null,
      pinnedUpdatedAt: nowIso,
      updatedBy: params.updatedBy ?? null,
    });
    return this.fetchStudentRails(params.studentId);
  },

  async clearWeeklyGoal(
    studentId: string,
    track: StudentTrackId
  ): Promise<StudentJourneyRailRecord[]> {
    const nowIso = new Date().toISOString();
    if (!isLiveSupabaseMode()) {
      const updated = readDemoStore().map((r) =>
        r.student_id === studentId && r.track === track
          ? {
              ...r,
              pinned_weekly_goal: null,
              pinned_action_type: null,
              pinned_action_id: null,
              pinned_action_label: null,
              pinned_updated_at: nowIso,
              updated_at: nowIso,
            }
          : r
      );
      writeDemoStore(updated);
      return updated.filter((r) => r.student_id === studentId);
    }

    const sb = getSupabaseClient();
    if (!sb) {
      throw new Error('Không tìm thấy kết nối Supabase để gỡ mốc tuần này.');
    }
    const { error } = await sb
      .from('student_journey_rails')
      .update({
        pinned_weekly_goal: null,
        pinned_action_type: null,
        pinned_action_id: null,
        pinned_action_label: null,
        pinned_updated_at: nowIso,
        updated_at: nowIso,
      })
      .eq('student_id', studentId)
      .eq('track', track);
    if (error && !isMissingTableError(error)) {
      throw new Error(error.message || 'Không thể gỡ mốc tuần này.');
    }
    return this.fetchStudentRails(studentId);
  },

  async advanceGate(params: {
    studentId: string;
    track: StudentTrackId;
    railKey: string;
    nextGate: number;
    updatedBy?: string | null;
  }): Promise<StudentJourneyRailRecord> {
    const clamped = clampGate(params.nextGate);
    return this.upsertRail({
      studentId: params.studentId,
      track: params.track,
      railKey: params.railKey,
      currentGate: clamped,
      microGoals: [false, false, false],
      gateCheck1PassedAt: null,
      gateCheck2PassedAt: null,
      gateCheck2FailedAt: null,
      updatedBy: params.updatedBy ?? null,
    });
  },

  async recordGateCheck(params: {
    studentId: string;
    track: StudentTrackId;
    railKey: string;
    checkNumber: 1 | 2;
    passed: boolean;
    currentGate: JourneyGateNumber;
    autoAdvanceOnCheck2?: boolean;
    updatedBy?: string | null;
  }): Promise<StudentJourneyRailRecord> {
    const nowIso = new Date().toISOString();
    if (params.checkNumber === 1) {
      return this.upsertRail({
        studentId: params.studentId,
        track: params.track,
        railKey: params.railKey,
        currentGate: params.currentGate,
        gateCheck1PassedAt: params.passed ? nowIso : null,
        gateCheck2FailedAt: null,
        updatedBy: params.updatedBy ?? null,
      });
    }
    if (params.passed) {
      if (params.autoAdvanceOnCheck2 !== false && params.currentGate < 5) {
        return this.upsertRail({
          studentId: params.studentId,
          track: params.track,
          railKey: params.railKey,
          currentGate: clampGate(params.currentGate + 1),
          microGoals: [false, false, false],
          gateCheck1PassedAt: null,
          gateCheck2PassedAt: null,
          gateCheck2FailedAt: null,
          updatedBy: params.updatedBy ?? null,
        });
      }
      return this.upsertRail({
        studentId: params.studentId,
        track: params.track,
        railKey: params.railKey,
        currentGate: params.currentGate,
        gateCheck2PassedAt: nowIso,
        gateCheck2FailedAt: null,
        updatedBy: params.updatedBy ?? null,
      });
    }
    return this.upsertRail({
      studentId: params.studentId,
      track: params.track,
      railKey: params.railKey,
      currentGate: params.currentGate,
      gateCheck2FailedAt: nowIso,
      updatedBy: params.updatedBy ?? null,
    });
  },

  async dismissRule(params: {
    studentId: string;
    track: StudentTrackId;
    railKey: string;
    ruleKey: string;
    days?: number;
    existingDismissed?: Record<string, string>;
    currentGate?: JourneyGateNumber;
    updatedBy?: string | null;
  }): Promise<StudentJourneyRailRecord> {
    const days = params.days ?? 7;
    const expiresIso = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    const nextDismissed = {
      ...(params.existingDismissed ?? {}),
      [params.ruleKey]: expiresIso,
    };
    return this.upsertRail({
      studentId: params.studentId,
      track: params.track,
      railKey: params.railKey,
      currentGate: params.currentGate,
      dismissedRules: nextDismissed,
      updatedBy: params.updatedBy ?? null,
    });
  },
};
