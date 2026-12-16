import { getSupabaseClient, isLiveSupabaseMode } from '../supabaseClient';
import { loadDemoStore } from '../domains/sharedRpcHelpers';
import type { DailySessionPersistedProgress } from '../../utils/dailySessionPlanner';
import { isTestStudentAccount } from '../../types';

export interface EightModuleActivityCounts {
  exams: number;
  reading: number;
  video_worksheets: number;
  vocab: number;
  writing: number;
  structure_clinic: number;
  speaking: number;
  drills: number;
}

export interface StudentMomentumTelemetry {
  student_id: string;
  student_name: string;
  class_names: string[];
  class_ids: string[];
  active_tracks: string[];
  last_active_at: string | null;
  inactive_days: number;
  current_streak_days: number;
  active_days_last_14d: number;
  due_srs_cards_count: number;
  overdue_srs_3d_count: number;
  relapsed_tags_count: number;
  pending_redo_count: number;
  weekly_8module_counts: EightModuleActivityCounts;
  monthly_8module_counts: EightModuleActivityCounts;
}

export type MomentumAlertSeverity = 'critical' | 'warning';

export interface TeacherMomentumAlertItem {
  studentId: string;
  studentName: string;
  classNames: string[];
  severity: MomentumAlertSeverity;
  reasons: string[];
  telemetry: StudentMomentumTelemetry;
}

export interface StudentDailySessionCloudHistory {
  streak_days: number;
  sessions: Array<{
    date_key: string;
    budget_minutes: number;
    completed_today_total: number;
    remaining_today_total: number;
    is_all_clear: boolean;
    streak_days: number;
    payload: Record<string, unknown>;
    updated_at: string;
  }>;
}

const DEMO_CLOUD_DAILY_KEY = 'toeic_cloud_daily_sessions_demo_v1';

function readDemoCloudDailyMap(): Record<string, StudentDailySessionCloudHistory['sessions']> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage?.getItem(DEMO_CLOUD_DAILY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeDemoCloudDailyMap(map: Record<string, StudentDailySessionCloudHistory['sessions']>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(DEMO_CLOUD_DAILY_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota
  }
}

/**
 * Classifies per-student telemetry into prioritized Teacher Portal retention alerts.
 * Pure & deterministic so it can be unit-tested cleanly.
 */
export function classifyStudentMomentumAlerts(
  rows: ReadonlyArray<StudentMomentumTelemetry>,
  inactiveThresholdDays = 3
): TeacherMomentumAlertItem[] {
  const alerts: TeacherMomentumAlertItem[] = [];

  for (const row of rows) {
    const reasons: string[] = [];
    let severity: MomentumAlertSeverity = 'warning';

    if (row.inactive_days >= inactiveThresholdDays) {
      reasons.push(
        row.inactive_days >= 900
          ? 'Chưa có hoạt động học nào'
          : `Nghỉ học ${row.inactive_days} ngày liên tiếp`
      );
      if (row.inactive_days >= 5) severity = 'critical';
    }

    if (row.relapsed_tags_count > 0) {
      reasons.push(`Tái phạm ${row.relapsed_tags_count} kỹ năng đã Mastered`);
      severity = 'critical';
    }

    if (row.due_srs_cards_count >= 30 || row.overdue_srs_3d_count >= 15) {
      reasons.push(`Tồn ${row.due_srs_cards_count} thẻ từ vựng đến hạn`);
      if (row.due_srs_cards_count >= 50) severity = 'critical';
    }

    if (row.pending_redo_count > 0) {
      reasons.push(`Còn ${row.pending_redo_count} bài sửa/làm lại chưa hoàn thành`);
    }

    if (reasons.length > 0) {
      alerts.push({
        studentId: row.student_id,
        studentName: row.student_name,
        classNames: row.class_names ?? [],
        severity,
        reasons,
        telemetry: row,
      });
    }
  }

  return alerts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
    if (b.telemetry.inactive_days !== a.telemetry.inactive_days) {
      return b.telemetry.inactive_days - a.telemetry.inactive_days;
    }
    return b.telemetry.due_srs_cards_count - a.telemetry.due_srs_cards_count;
  });
}

export function buildTeacherZaloNudgeMessage(alert: TeacherMomentumAlertItem): string {
  const topReason = alert.reasons[0] ?? 'nhịp học tuần này đang chậm lại';
  return `Chào ${alert.studentName}, thầy/cô thấy ${topReason.toLowerCase()}. Hôm nay em dành 10–15 phút vào Cổng Tự Học Fluency Coach hoàn thành Phiên Hôm Nay để giữ nhịp nhé!`;
}

export const momentumService = {
  async syncStudentDailySession(params: {
    progress: DailySessionPersistedProgress;
    isAllClear: boolean;
    completedTotal: number;
    remainingTotal: number;
    budgetMinutes: number;
  }): Promise<{ streak_days: number }> {
    const { progress, isAllClear, completedTotal, remainingTotal, budgetMinutes } = params;
    if (!isLiveSupabaseMode()) {
      const map = readDemoCloudDailyMap();
      const list = map[progress.studentId] ?? [];
      const nextEntry = {
        date_key: progress.dateKey,
        budget_minutes: budgetMinutes,
        completed_today_total: completedTotal,
        remaining_today_total: remainingTotal,
        is_all_clear: isAllClear,
        streak_days: Math.max(1, list.length),
        payload: progress as unknown as Record<string, unknown>,
        updated_at: new Date().toISOString(),
      };
      const filtered = list.filter((x) => x.date_key !== progress.dateKey);
      const merged = [nextEntry, ...filtered].slice(0, 30);
      map[progress.studentId] = merged;
      writeDemoCloudDailyMap(map);
      return { streak_days: merged.filter((x) => x.completed_today_total > 0 || x.is_all_clear).length };
    }

    const sb = getSupabaseClient();
    if (!sb) return { streak_days: 0 };
    const { data, error } = await sb.rpc('sync_student_daily_session', {
      p_date_key: progress.dateKey,
      p_payload: progress as unknown as Record<string, unknown>,
      p_is_all_clear: isAllClear,
      p_completed_total: completedTotal,
      p_remaining_total: remainingTotal,
      p_budget_minutes: budgetMinutes,
    });
    if (error) return { streak_days: 0 };
    const res = (data ?? {}) as { streak_days?: number };
    return { streak_days: Number(res.streak_days ?? 0) };
  },

  async getStudentDailySessionHistory(
    studentId: string,
    days = 30
  ): Promise<StudentDailySessionCloudHistory> {
    if (!isLiveSupabaseMode()) {
      const map = readDemoCloudDailyMap();
      const sessions = (map[studentId] ?? []).slice(0, days);
      const streak = sessions.filter((s) => s.completed_today_total > 0 || s.is_all_clear).length;
      return { streak_days: streak, sessions };
    }

    const sb = getSupabaseClient();
    if (!sb) return { streak_days: 0, sessions: [] };
    const { data, error } = await sb.rpc('get_student_daily_session_history', {
      p_days: days,
    });
    if (error) return { streak_days: 0, sessions: [] };
    const res = (data ?? {}) as Partial<StudentDailySessionCloudHistory>;
    return {
      streak_days: Number(res.streak_days ?? 0),
      sessions: Array.isArray(res.sessions) ? res.sessions : [],
    };
  },

  async fetchTeacherMomentumAlerts(inactiveDays = 3): Promise<StudentMomentumTelemetry[]> {
    if (!isLiveSupabaseMode()) {
      const { loadDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const now = Date.now();
      const realStudents = snap.students.filter((s) => !isTestStudentAccount(s));
      return realStudents.map((stu) => {
        const subs = snap.submissions.filter((s) => s.student_id === stu.id);
        const cards = snap.vocabCards.filter(
          (c) => c.student_id === stu.id && (c.status ?? 'approved') === 'approved'
        );
        const dueCards = cards.filter((c) => Date.parse(c.next_review_at) <= now);
        const latestSubTs = subs
          .map((s) => Date.parse(s.submitted_at))
          .filter(Number.isFinite)
          .sort((a, b) => b - a)[0];
        const inactive = latestSubTs ? Math.max(0, Math.floor((now - latestSubTs) / 86_400_000)) : 7;
        const relapsed = (snap.studentTagMastery ?? []).filter(
          (m) => m.student_id === stu.id && m.status === 'relapsed'
        ).length;
        return {
          student_id: stu.id,
          student_name: stu.name,
          class_names: [],
          class_ids: [],
          active_tracks: stu.active_tracks ?? ['toeic'],
          last_active_at: latestSubTs ? new Date(latestSubTs).toISOString() : null,
          inactive_days: inactive,
          current_streak_days: inactive <= 1 ? 3 : 0,
          active_days_last_14d: inactive <= 1 ? 6 : 2,
          due_srs_cards_count: dueCards.length,
          overdue_srs_3d_count: dueCards.filter((c) => Date.parse(c.next_review_at) <= now - 3 * 86_400_000).length,
          relapsed_tags_count: relapsed,
          pending_redo_count: subs.filter((s) => s.status === 'needs_redo').length,
          weekly_8module_counts: {
            exams: subs.filter((s) => now - Date.parse(s.submitted_at) <= 7 * 86_400_000).length,
            reading: (snap.readingSubmissions ?? []).filter((r) => r.student_id === stu.id).length,
            video_worksheets: 0,
            vocab: cards.filter((c) => c.mastery_level >= 2).length,
            writing: 0,
            structure_clinic: 0,
            speaking: 0,
            drills: 0,
          },
          monthly_8module_counts: {
            exams: subs.length,
            reading: (snap.readingSubmissions ?? []).filter((r) => r.student_id === stu.id).length,
            video_worksheets: 0,
            vocab: cards.length,
            writing: 0,
            structure_clinic: 0,
            speaking: 0,
            drills: 0,
          },
        };
      });
    }

    const sb = getSupabaseClient();
    if (!sb) return [];
    const { data, error } = await sb.rpc('get_teacher_student_momentum_alerts', {
      p_inactive_days: inactiveDays,
    });
    if (error) return [];
    const res = (data ?? {}) as { students?: StudentMomentumTelemetry[] };
    return Array.isArray(res.students) ? res.students : [];
  },
};
