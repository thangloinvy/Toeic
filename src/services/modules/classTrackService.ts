import {
  AssignmentRecord,
  ClassMemberRecord,
  ClassRecord,
  ClassroomProgressStatus,
  StudentRecord,
  StudentTrackId,
  SubmissionRecord,
  SubmissionStatus,
  TRACK_META,
  TrackTargets,
} from '../../types';
import { buildStudentHubLink } from '../../utils/routing';
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient';
import {
  formatPermissionError,
  resolveAuthenticatedTeacherId,
} from './teacherAuthGuard';

function isLiveSupabase(): boolean {
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

export interface UpsertClassInput {
  id?: string;
  name: string;
  description?: string | null;
  primary_track: ClassRecord['primary_track'];
  supported_tracks: StudentTrackId[];
  color: string;
  is_archived?: boolean;
}

export interface UpdateStudentProfileInput {
  id?: string;
  name: string;
  pin_code: string;
  current_listening: number;
  current_reading: number;
  target_score: number;
  active_tracks?: StudentTrackId[];
  track_targets?: TrackTargets;
  is_demo_account?: boolean;
}

export const classTrackService = {
  async fetchClassesAndMembers(): Promise<{
    classes: ClassRecord[];
    classMembers: ClassMemberRecord[];
  }> {
    if (!isLiveSupabase()) {
      return { classes: [], classMembers: [] };
    }
    const sb = getSupabaseClient()!;
    const [clsRes, memRes] = await Promise.all([
      sb.from('classes').select('*').order('created_at', { ascending: true }),
      sb.from('class_members').select('*').order('joined_at', { ascending: true }),
    ]);

    // Graceful fallback if migration 001 has not been applied yet
    if (clsRes.error || memRes.error) {
      return { classes: [], classMembers: [] };
    }

    const classes = ((clsRes.data ?? []) as ClassRecord[]).map((c) => ({
      ...c,
      supported_tracks: Array.isArray(c.supported_tracks)
        ? c.supported_tracks
        : (['toeic'] as StudentTrackId[]),
      color: c.color || 'indigo',
      is_archived: Boolean(c.is_archived),
    }));

    return {
      classes,
      classMembers: (memRes.data ?? []) as ClassMemberRecord[],
    };
  },

  async upsertClass(teacherId: string, input: UpsertClassInput): Promise<ClassRecord> {
    if (!isLiveSupabase()) {
      throw new Error(
        'Quản lý Lớp học & Đa mục tiêu yêu cầu kết nối Supabase Live và chạy migration 001_multi_class_multi_track.sql.'
      );
    }
    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    const payload = {
      teacher_id: authTeacherId,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      primary_track: input.primary_track,
      supported_tracks:
        input.supported_tracks.length > 0 ? input.supported_tracks : (['toeic'] as StudentTrackId[]),
      color: input.color || 'indigo',
      is_archived: Boolean(input.is_archived),
    };

    if (input.id) {
      const { data, error } = await sb
        .from('classes')
        .update(payload)
        .eq('id', input.id)
        .eq('teacher_id', authTeacherId)
        .select()
        .single();
      if (error || !data) {
        throw new Error(formatPermissionError(error?.message, 'Không thể cập nhật lớp học.'));
      }
      return data as ClassRecord;
    }

    const { data, error } = await sb.from('classes').insert(payload).select().single();
    if (error || !data) {
      throw new Error(formatPermissionError(error?.message, 'Không thể tạo lớp học.'));
    }
    return data as ClassRecord;
  },

  async archiveClass(classId: string, archived: boolean): Promise<void> {
    if (!isLiveSupabase()) return;
    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const { error } = await sb
      .from('classes')
      .update({ is_archived: archived })
      .eq('id', classId);
    if (error) {
      throw new Error(formatPermissionError(error.message, 'Không thể lưu trữ lớp học.'));
    }
  },

  async setClassMembers(classId: string, studentIds: string[]): Promise<void> {
    if (!isLiveSupabase()) return;
    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const { error: delErr } = await sb
      .from('class_members')
      .delete()
      .eq('class_id', classId);
    if (delErr) {
      throw new Error(formatPermissionError(delErr.message, 'Không thể cập nhật danh sách lớp.'));
    }

    const uniqueIds = Array.from(new Set(studentIds.filter(Boolean)));
    if (uniqueIds.length === 0) return;

    const { error: insErr } = await sb.from('class_members').insert(
      uniqueIds.map((studentId) => ({
        class_id: classId,
        student_id: studentId,
      }))
    );
    if (insErr) {
      throw new Error(formatPermissionError(insErr.message, 'Không thể thêm học sinh vào lớp.'));
    }
  },

  async setStudentClasses(studentId: string, classIds: string[]): Promise<void> {
    if (!isLiveSupabase()) return;
    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const { error: delErr } = await sb
      .from('class_members')
      .delete()
      .eq('student_id', studentId);
    if (delErr) {
      throw new Error(formatPermissionError(delErr.message, 'Không thể cập nhật lớp của học sinh.'));
    }

    const uniqueIds = Array.from(new Set(classIds.filter(Boolean)));
    if (uniqueIds.length === 0) return;

    const { error: insErr } = await sb.from('class_members').insert(
      uniqueIds.map((classId) => ({
        class_id: classId,
        student_id: studentId,
      }))
    );
    if (insErr) {
      throw new Error(formatPermissionError(insErr.message, 'Không thể gán học sinh vào lớp.'));
    }
  },

  async updateStudentTracksAndProfile(
    teacherId: string,
    student: UpdateStudentProfileInput
  ): Promise<StudentRecord> {
    if (!isLiveSupabase()) {
      throw new Error('Cập nhật hồ sơ học sinh đa mục tiêu yêu cầu kết nối Supabase Live.');
    }
    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    const fullPayload = {
      teacher_id: authTeacherId,
      name: student.name.trim(),
      pin_code: student.pin_code.trim().toUpperCase(),
      current_listening: Math.max(0, Math.round(student.current_listening)),
      current_reading: Math.max(0, Math.round(student.current_reading)),
      target_score: Math.max(0, Math.round(student.target_score)),
      active_tracks:
        student.active_tracks && student.active_tracks.length > 0
          ? student.active_tracks
          : (['toeic'] as StudentTrackId[]),
      track_targets: student.track_targets ?? {},
      is_demo_account: Boolean(student.is_demo_account),
    };

    const runSave = async (payload: Record<string, unknown>) => {
      if (student.id) {
        return sb
          .from('students')
          .update(payload)
          .eq('id', student.id)
          .eq('teacher_id', authTeacherId)
          .select()
          .single();
      }
      return sb.from('students').insert(payload).select().single();
    };

    let { data, error } = await runSave(fullPayload);
    if (error && /(active_tracks|track_targets|is_demo_account)/i.test(error.message)) {
      const {
        active_tracks: _at,
        track_targets: _tt,
        is_demo_account: _id,
        ...legacyPayload
      } = fullPayload;
      const retry = await runSave(legacyPayload);
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      throw new Error(error?.message || 'Không thể lưu hồ sơ học sinh.');
    }
    return data as StudentRecord;
  },

  async createOrGetDemoStudent(teacherId: string): Promise<StudentRecord> {
    if (!isLiveSupabase()) {
      throw new Error('Tài khoản Học sinh Thử nghiệm trên DB thật yêu cầu kết nối Supabase Live.');
    }
    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    const { data: existingList, error: findErr } = await sb
      .from('students')
      .select('*')
      .eq('teacher_id', authTeacherId)
      .eq('is_demo_account', true)
      .order('created_at', { ascending: true })
      .limit(1);

    if (findErr && /is_demo_account/i.test(findErr.message)) {
      throw new Error(
        'Vui lòng chạy file migration 001_multi_class_multi_track.sql trên Supabase trước khi tạo Tài khoản Học sinh Thử nghiệm.'
      );
    }
    if (findErr) throw new Error(findErr.message);

    if (existingList && existingList.length > 0) {
      return existingList[0] as StudentRecord;
    }

    return this.updateStudentTracksAndProfile(authTeacherId, {
      name: 'Học sinh Thử nghiệm (Demo)',
      pin_code: '9999',
      current_listening: 300,
      current_reading: 200,
      target_score: 650,
      active_tracks: ['toeic', 'ielts'],
      track_targets: {
        toeic: { current_l: 300, current_r: 200, target: 650 },
        ielts: { current_overall: 5.0, target_overall: 6.5 },
      },
      is_demo_account: true,
    });
  },

  async resetDemoStudentHistory(studentId: string): Promise<{
    deleted_submissions: number;
    deleted_error_bank: number;
    deleted_games: number;
    deleted_reading: number;
  }> {
    if (!isLiveSupabase()) {
      return {
        deleted_submissions: 0,
        deleted_error_bank: 0,
        deleted_games: 0,
        deleted_reading: 0,
      };
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('reset_demo_student_history', {
      p_student_id: studentId,
    });

    if (!error && data) {
      return data as {
        deleted_submissions: number;
        deleted_error_bank: number;
        deleted_games: number;
        deleted_reading: number;
      };
    }

    if (error && !/function .* does not exist|schema cache/i.test(error.message)) {
      throw new Error(error.message);
    }

    // Fallback direct deletes (with teacher RLS) if RPC hasn't been deployed yet
    const { data: stu } = await sb
      .from('students')
      .select('id, is_demo_account')
      .eq('id', studentId)
      .single();
    if (!stu?.is_demo_account) {
      throw new Error('Chỉ được xóa sạch lịch sử của Tài khoản Học sinh Thử nghiệm.');
    }

    const [sRes, eRes, gRes, rRes] = await Promise.all([
      sb.from('submissions').delete().eq('student_id', studentId).select('id'),
      sb.from('error_bank').delete().eq('student_id', studentId).select('id'),
      sb.from('vocab_game_sessions').delete().eq('student_id', studentId).select('id'),
      sb.from('reading_submissions').delete().eq('student_id', studentId).select('id'),
    ]);

    return {
      deleted_submissions: sRes.data?.length ?? 0,
      deleted_error_bank: eRes.data?.length ?? 0,
      deleted_games: gRes.data?.length ?? 0,
      deleted_reading: rRes.data?.length ?? 0,
    };
  },

  async updateSubmissionProgressStatus(
    submissionId: string,
    status: SubmissionStatus,
    redoNote?: string | null
  ): Promise<void> {
    if (!isLiveSupabase()) return;
    const sb = getSupabaseClient()!;
    const payload: Record<string, unknown> = {
      status,
      redo_note: status === 'needs_redo' ? (redoNote?.trim() || null) : null,
    };

    let { error } = await sb
      .from('submissions')
      .update(payload)
      .eq('id', submissionId);

    if (error && /redo_note/i.test(error.message)) {
      const retry = await sb
        .from('submissions')
        .update({ status })
        .eq('id', submissionId);
      error = retry.error;
    }

    if (error) {
      if (/submissions_status_check|violates check constraint/i.test(error.message)) {
        throw new Error(
          'Vui lòng chạy file migration 001_multi_class_multi_track.sql để mở khóa trạng thái "Cần sửa (Redo)".'
        );
      }
      throw new Error(error.message);
    }
  },
};

// ============================================================================
// Pure Domain Helpers (Testable, Zero Side-Effects)
// ============================================================================

export function resolveTargetStudentsForAssignment(
  assignment: Pick<AssignmentRecord, 'student_id' | 'target_class_ids' | 'assigned_student_ids'>,
  students: readonly StudentRecord[],
  classMembers: readonly ClassMemberRecord[],
  options?: { includeDemoAccounts?: boolean }
): StudentRecord[] {
  const includeDemo = Boolean(options?.includeDemoAccounts);
  const pool = includeDemo ? students : students.filter((s) => !s.is_demo_account);

  const classIds = new Set(assignment.target_class_ids ?? []);
  const directIds = new Set(assignment.assigned_student_ids ?? []);
  if (assignment.student_id) directIds.add(assignment.student_id);

  // If no explicit class or student target is set, applies to all real students
  if (classIds.size === 0 && directIds.size === 0) {
    return [...pool];
  }

  const classMemberStudentIds = new Set(
    classMembers
      .filter((m) => classIds.has(m.class_id))
      .map((m) => m.student_id)
  );

  return pool.filter(
    (s) => directIds.has(s.id) || classMemberStudentIds.has(s.id)
  );
}

export function computeAssignmentStudentProgress(
  assignment: Pick<AssignmentRecord, 'id' | 'due_at'>,
  studentId: string,
  submissions: readonly SubmissionRecord[],
  nowMs: number = Date.now()
): {
  status: ClassroomProgressStatus;
  latestSubmission: SubmissionRecord | null;
  isOverdue: boolean;
} {
  const matching = submissions
    .filter((s) => s.assignment_id === assignment.id && s.student_id === studentId)
    .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));

  const latest = matching[0] ?? null;

  let status: ClassroomProgressStatus = 'not_started';
  if (latest) {
    if (latest.status === 'needs_redo') status = 'needs_redo';
    else if (latest.status === 'reviewed') status = 'completed';
    else status = 'submitted_pending';
  }

  const dueMs = assignment.due_at ? new Date(assignment.due_at).getTime() : NaN;
  const isOverdue =
    !Number.isNaN(dueMs) &&
    nowMs > dueMs &&
    (status === 'not_started' || status === 'needs_redo');

  return { status, latestSubmission: latest, isOverdue };
}

export function buildZaloClassReminderText(params: {
  className?: string | null;
  assignment: Pick<AssignmentRecord, 'id' | 'code' | 'title' | 'track' | 'due_at'>;
  students: readonly StudentRecord[];
  classMembers: readonly ClassMemberRecord[];
  submissions: readonly SubmissionRecord[];
}): string {
  const targetStudents = resolveTargetStudentsForAssignment(
    {
      student_id: null,
      ...params.assignment,
    } as Pick<AssignmentRecord, 'student_id' | 'target_class_ids' | 'assigned_student_ids'>,
    params.students,
    params.classMembers,
    { includeDemoAccounts: false }
  );

  const notStarted: string[] = [];
  const needsRedo: string[] = [];

  for (const stu of targetStudents) {
    const { status } = computeAssignmentStudentProgress(
      params.assignment,
      stu.id,
      params.submissions
    );
    if (status === 'not_started') notStarted.push(stu.name);
    else if (status === 'needs_redo') needsRedo.push(stu.name);
  }

  const trackLabel =
    TRACK_META[params.assignment.track ?? 'toeic']?.label ?? 'TOEIC';
  const dueText = params.assignment.due_at
    ? new Date(params.assignment.due_at).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : 'Chưa đặt hạn cố định';

  const hubUrl = buildStudentHubLink();
  const lines: string[] = [
    `📌 NHẮC BÀI TẬP ${params.className ? `LỚP ${params.className.toUpperCase()} ` : ''}[${trackLabel}]`,
    `• Bài: ${params.assignment.title} (Mã: ${params.assignment.code})`,
    `• Hạn nộp: ${dueText}`,
    '',
  ];

  if (notStarted.length === 0 && needsRedo.length === 0) {
    lines.push('✅ Tuyệt vời! Tất cả học sinh đã nộp đầy đủ bài này rồi nhé!');
  } else {
    if (notStarted.length > 0) {
      lines.push(`⏳ Các bạn chưa nộp (${notStarted.length}): ${notStarted.join(', ')}`);
    }
    if (needsRedo.length > 0) {
      lines.push(`🔁 Các bạn cần sửa/làm lại Redo (${needsRedo.length}): ${needsRedo.join(', ')}`);
    }
  }

  lines.push('');
  lines.push(`👉 Vào Cổng Học sinh để làm/nộp bài bằng mã PIN: ${hubUrl}`);
  return lines.join('\n');
}
