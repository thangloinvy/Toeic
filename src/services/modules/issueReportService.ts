import {
  QuestionIssueModuleType,
  QuestionIssueReportRecord,
  QuestionIssueStatus,
  SubmitQuestionIssueInput,
} from '../../types';
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient';

const DEMO_ISSUE_REPORTS_KEY = 'toeic_cbt_question_issue_reports_demo_v1';

function isLiveSupabase(): boolean {
  if (!isSupabaseConfigured()) return false;
  if (typeof window !== 'undefined') {
    if (localStorage.getItem('toeic_cbt_force_demo') === 'true') return false;
  }
  return true;
}

function loadDemoReports(): QuestionIssueReportRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DEMO_ISSUE_REPORTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QuestionIssueReportRecord[]) : [];
  } catch {
    return [];
  }
}

function saveDemoReports(rows: QuestionIssueReportRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEMO_ISSUE_REPORTS_KEY, JSON.stringify(rows));
  } catch {
    // ignore storage quota
  }
}

function makeReportId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `qir-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const issueReportService = {
  async submitReport(
    input: SubmitQuestionIssueInput
  ): Promise<QuestionIssueReportRecord> {
    const cleanMsg = input.message.trim();
    if (!cleanMsg) {
      throw new Error('Vui lòng nhập ngắn gọn nội dung cần báo lỗi hoặc góp ý.');
    }

    if (!isLiveSupabase()) {
      const existing = loadDemoReports();
      const created: QuestionIssueReportRecord = {
        id: makeReportId(),
        teacher_id: null,
        student_id: input.studentId ?? null,
        student_name: input.studentName?.trim() || 'Học sinh',
        module_type: input.moduleType,
        container_id: input.containerId ?? null,
        container_title: input.containerTitle,
        item_id: input.itemId ?? null,
        item_label: input.itemLabel,
        issue_category: input.issueCategory,
        message: cleanMsg,
        context_snapshot: input.contextSnapshot ?? {},
        status: 'open',
        teacher_reply: null,
        created_at: new Date().toISOString(),
        resolved_at: null,
      };
      saveDemoReports([created, ...existing]);
      return created;
    }

    const sb = getSupabaseClient()!;
    const pStudentUuid =
      input.studentId && UUID_RE.test(input.studentId) ? input.studentId : null;

    const { data, error } = await sb.rpc('submit_question_issue_report', {
      p_student_id: pStudentUuid,
      p_student_name: input.studentName?.trim() || 'Học sinh',
      p_module_type: input.moduleType,
      p_container_id: input.containerId ?? null,
      p_container_title: input.containerTitle ?? '',
      p_item_id: input.itemId ?? null,
      p_item_label: input.itemLabel ?? '',
      p_issue_category: input.issueCategory,
      p_message: cleanMsg,
      p_context_snapshot: input.contextSnapshot ?? {},
    });

    if (error) {
      throw new Error(error.message || 'Không thể gửi báo lỗi.');
    }

    return data as QuestionIssueReportRecord;
  },

  async listTeacherReports(options?: {
    moduleFilter?: QuestionIssueModuleType | 'all';
    statusFilter?: QuestionIssueStatus | 'all';
  }): Promise<QuestionIssueReportRecord[]> {
    if (!isLiveSupabase()) {
      let rows = loadDemoReports();
      if (options?.moduleFilter && options.moduleFilter !== 'all') {
        rows = rows.filter((r) => r.module_type === options.moduleFilter);
      }
      if (options?.statusFilter && options.statusFilter !== 'all') {
        rows = rows.filter((r) => r.status === options.statusFilter);
      }
      return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    }

    const sb = getSupabaseClient()!;
    let query = sb
      .from('question_issue_reports')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (options?.moduleFilter && options.moduleFilter !== 'all') {
      query = query.eq('module_type', options.moduleFilter);
    }
    if (options?.statusFilter && options.statusFilter !== 'all') {
      query = query.eq('status', options.statusFilter);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(error.message);
    }
    return (data ?? []) as QuestionIssueReportRecord[];
  },

  async getOpenCount(): Promise<number> {
    if (!isLiveSupabase()) {
      return loadDemoReports().filter((r) => r.status === 'open').length;
    }
    const sb = getSupabaseClient()!;
    const { count, error } = await sb
      .from('question_issue_reports')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'open');
    if (error) return 0;
    return Number(count ?? 0);
  },

  async resolveReport(
    reportId: string,
    payload: { status: QuestionIssueStatus; teacherReply?: string }
  ): Promise<QuestionIssueReportRecord> {
    const cleanReply = payload.teacherReply?.trim() || null;
    const nowIso = new Date().toISOString();
    const resolvedAt = payload.status === 'open' ? null : nowIso;

    if (!isLiveSupabase()) {
      const existing = loadDemoReports();
      let updated: QuestionIssueReportRecord | null = null;
      const next = existing.map((r) => {
        if (r.id !== reportId) return r;
        updated = {
          ...r,
          status: payload.status,
          teacher_reply: cleanReply,
          resolved_at: resolvedAt,
        };
        return updated;
      });
      saveDemoReports(next);
      if (!updated) throw new Error('Không tìm thấy báo lỗi.');
      return updated;
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('question_issue_reports')
      .update({
        status: payload.status,
        teacher_reply: cleanReply,
        resolved_at: resolvedAt,
      })
      .eq('id', reportId)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return data as QuestionIssueReportRecord;
  },

  async listStudentReports(
    studentId: string
  ): Promise<QuestionIssueReportRecord[]> {
    if (!studentId) return [];
    if (!isLiveSupabase()) {
      return loadDemoReports()
        .filter((r) => r.student_id === studentId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
    if (!UUID_RE.test(studentId)) return [];
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_question_issue_reports', {
      p_student_id: studentId,
    });
    if (error) return [];
    return (data ?? []) as QuestionIssueReportRecord[];
  },
};
