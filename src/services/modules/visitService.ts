import { getSupabaseClient, isLiveSupabaseMode } from '../supabaseClient';
import { loadDemoStore } from '../domains/sharedRpcHelpers';
import { isTestStudentAccount } from '../../types';
import {
  detectVisitDevice,
  type VisitDevice,
  type VisitHeatmapCell,
  type VisitSummaryRow,
} from '../../utils/visitInsights';

export interface VisitRecentItem {
  visited_at: string;
  student_id: string;
  student_name: string;
  tab: string | null;
  device: VisitDevice | null;
  is_visit_start: boolean;
}

export interface VisitHeatmapResult {
  cells: VisitHeatmapCell[];
  recent: VisitRecentItem[];
}

const DEMO_VISIT_KEY = 'toeic_demo_visit_logs_v1';
const CLIENT_THROTTLE_MS = 10 * 60_000;
const lastSentAt = new Map<string, number>();

interface DemoVisitLog {
  student_id: string;
  visited_at: string;
  tab: string | null;
  device: VisitDevice | null;
  is_visit_start: boolean;
}

function readDemoLogs(): DemoVisitLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage?.getItem(DEMO_VISIT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as DemoVisitLog[]) : [];
  } catch {
    return [];
  }
}

function writeDemoLogs(logs: DemoVisitLog[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(DEMO_VISIT_KEY, JSON.stringify(logs.slice(-200)));
  } catch {
    // ignore storage quota
  }
}

function currentDevice(): VisitDevice {
  if (typeof window === 'undefined') return 'desktop';
  return detectVisitDevice(window.innerWidth);
}

export const visitService = {
  /**
   * Học sinh mở web / đổi tab → ghi 1 lượt vào (throttle 10 phút / tab ở client,
   * server throttle lần nữa). Không bao giờ throw: theo dõi truy cập không được
   * làm hỏng trải nghiệm học.
   */
  async recordStudentVisit(params: { tab: string; studentId: string }): Promise<void> {
    const key = `${params.studentId}:${params.tab}`;
    const now = Date.now();
    const prev = lastSentAt.get(key) ?? 0;
    if (now - prev < CLIENT_THROTTLE_MS) return;
    lastSentAt.set(key, now);
    try {
      if (!isLiveSupabaseMode()) {
        const logs = readDemoLogs();
        const lastForStudent = logs.filter((l) => l.student_id === params.studentId).pop();
        const isStart =
          !lastForStudent || now - Date.parse(lastForStudent.visited_at) > 30 * 60_000;
        logs.push({
          student_id: params.studentId,
          visited_at: new Date(now).toISOString(),
          tab: params.tab,
          device: currentDevice(),
          is_visit_start: isStart,
        });
        writeDemoLogs(logs);
        return;
      }
      const sb = getSupabaseClient();
      if (!sb) return;
      await sb.rpc('record_student_visit', {
        p_tab: params.tab,
        p_device: currentDevice(),
      });
    } catch {
      lastSentAt.delete(key);
    }
  },

  async fetchTeacherVisitSummary(days = 14): Promise<VisitSummaryRow[]> {
    if (!isLiveSupabaseMode()) {
      const { loadDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const now = Date.now();
      const since = now - days * 86_400_000;
      const logs = readDemoLogs();
      const members = snap.classMembers ?? [];
      const classes = snap.classes ?? [];
      return snap.students
        .filter((s) => !isTestStudentAccount(s))
        .map((stu, idx) => {
          const own = logs.filter((l) => l.student_id === stu.id);
          const ownRecent = own.filter((l) => Date.parse(l.visited_at) >= since);
          const subs = snap.submissions.filter((s) => s.student_id === stu.id);
          const studyTs = subs
            .map((s) => Date.parse(s.submitted_at))
            .filter(Number.isFinite)
            .sort((a, b) => b - a);
          const classIds = members.filter((m) => m.student_id === stu.id).map((m) => m.class_id);
          // Dữ liệu mẫu cố định cho Demo khi chưa có lượt vào thật trong trình duyệt này.
          const sample = idx % 3;
          const lastVisit = own.length
            ? own[own.length - 1].visited_at
            : sample === 0
              ? new Date(now - 2 * 3_600_000).toISOString()
              : sample === 1
                ? new Date(now - 4 * 86_400_000).toISOString()
                : null;
          const visitDays = own.length
            ? new Set(ownRecent.map((l) => l.visited_at.slice(0, 10))).size
            : sample === 0
              ? 9
              : sample === 1
                ? 4
                : 0;
          return {
            student_id: stu.id,
            student_name: stu.name,
            class_names: classes.filter((c) => classIds.includes(c.id)).map((c) => c.name),
            class_ids: classIds,
            last_visit_at: lastVisit,
            visit_days: visitDays,
            visit_count: own.length
              ? ownRecent.filter((l) => l.is_visit_start).length
              : visitDays,
            last_device: own.length ? own[own.length - 1].device : sample === 0 ? 'mobile' : null,
            top_tab: own.length ? own[own.length - 1].tab : sample === 0 ? 'assignments' : null,
            last_study_at: studyTs.length ? new Date(studyTs[0]).toISOString() : null,
            study_days: new Set(
              studyTs.filter((t) => t >= since).map((t) => new Date(t).toISOString().slice(0, 10))
            ).size,
          } satisfies VisitSummaryRow;
        });
    }

    const sb = getSupabaseClient();
    if (!sb) return [];
    const { data, error } = await sb.rpc('get_teacher_student_visit_summary', { p_days: days });
    if (error) throw new Error(error.message);
    const res = (data ?? {}) as { students?: VisitSummaryRow[] };
    return Array.isArray(res.students) ? res.students : [];
  },

  async fetchTeacherVisitHeatmap(
    studentId: string | null,
    days = 28
  ): Promise<VisitHeatmapResult> {
    if (!isLiveSupabaseMode()) {
      const { loadDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const names = new Map(snap.students.map((s) => [s.id, s.name]));
      const real = new Set(snap.students.filter((s) => !isTestStudentAccount(s)).map((s) => s.id));
      const since = Date.now() - days * 86_400_000;
      const logs = readDemoLogs().filter(
        (l) =>
          Date.parse(l.visited_at) >= since &&
          (studentId ? l.student_id === studentId : real.has(l.student_id))
      );
      const buckets = new Map<string, VisitHeatmapCell>();
      for (const l of logs.filter((x) => x.is_visit_start)) {
        const d = new Date(Date.parse(l.visited_at) + 7 * 3_600_000);
        const dow = d.getUTCDay();
        const hour = d.getUTCHours();
        const k = `${dow}-${hour}`;
        const cell = buckets.get(k) ?? { dow, hour, count: 0 };
        cell.count += 1;
        buckets.set(k, cell);
      }
      if (buckets.size === 0) {
        // Mẫu Demo: cao điểm buổi tối các ngày trong tuần.
        for (const dow of [1, 2, 3, 4, 5, 6, 0]) {
          for (const hour of [19, 20, 21]) {
            buckets.set(`${dow}-${hour}`, {
              dow,
              hour,
              count: hour === 20 ? 4 + (dow % 3) : 1 + (dow % 2),
            });
          }
        }
      }
      return {
        cells: Array.from(buckets.values()),
        recent: logs
          .slice(-30)
          .reverse()
          .map((l) => ({
            visited_at: l.visited_at,
            student_id: l.student_id,
            student_name: names.get(l.student_id) ?? 'Học viên',
            tab: l.tab,
            device: l.device,
            is_visit_start: l.is_visit_start,
          })),
      };
    }

    const sb = getSupabaseClient();
    if (!sb) return { cells: [], recent: [] };
    const { data, error } = await sb.rpc('get_teacher_student_visit_heatmap', {
      p_student_id: studentId,
      p_days: days,
    });
    if (error) throw new Error(error.message);
    const res = (data ?? {}) as Partial<VisitHeatmapResult>;
    return {
      cells: Array.isArray(res.cells) ? res.cells : [],
      recent: Array.isArray(res.recent) ? res.recent : [],
    };
  },
};
