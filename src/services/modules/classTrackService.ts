import { readAllPages } from '../pagedQuery';
import {
  AssignmentRecord,
  ClassMemberRecord,
  ClassRecord,
  ClassroomProgressStatus,
  ResetTestStudentResult,
  StudentRecord,
  StudentTrackId,
  SubmissionRecord,
  SubmissionStatus,
  TRACK_META,
  TrackTargets,
  isTestStudentAccount,
  normalizeStudentRecord,
  resolveNextTestStudentFlag,
} from '../../types';
import { buildStudentHubLink } from '../../utils/routing';
import { generateUniqueSixDigitStudentPin } from '../../utils/pinGenerator';
import { resolveExamProgressStatus } from '../../utils/progressStatusHelpers';
import { loadDemoStore } from '../domains/sharedRpcHelpers';
import { getSupabaseClient, isLiveSupabaseMode as isLiveSupabase } from '../supabaseClient';
import {
  formatPermissionError,
  resolveAuthenticatedTeacherId,
} from './teacherAuthGuard';

export interface UpsertClassInput {
  id?: string;
  name: string;
  description?: string | null;
  primary_track: ClassRecord['primary_track'];
  supported_tracks: StudentTrackId[];
  color: string;
  is_archived?: boolean;
  schedule_note?: string | null;
  default_target_label?: string | null;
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
  baseline_scores?: Partial<Record<StudentTrackId, number | null>>;
  current_scores?: Partial<Record<StudentTrackId, number | null>>;
  is_demo_account?: boolean;
  is_test_student?: boolean;
  isTestStudent?: boolean;
}

export const classTrackService = {
  async fetchClassesAndMembers(): Promise<{
    classes: ClassRecord[];
    classMembers: ClassMemberRecord[];
  }> {
    if (!isLiveSupabase()) {
      const { loadDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      return {
        classes: snap.classes ?? [],
        classMembers: snap.classMembers ?? [],
      };
    }
    const sb = getSupabaseClient()!;
    const [clsRes, memRes] = await Promise.all([
      readAllPages(sb.from('classes').select('*', { count: 'exact' }).order('created_at', { ascending: true }).order('id')),
      readAllPages(sb.from('class_members').select('*', { count: 'exact' }).order('joined_at', { ascending: true }).order('id')),
    ]);

    // Graceful fallback if migration 001 has not been applied yet
    const loadError = clsRes.error ?? memRes.error;
    if (loadError) {
      if (/relation .* does not exist|schema cache/i.test(loadError.message)) {
        return { classes: [], classMembers: [] };
      }
      throw new Error(loadError.message);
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
      const { loadDemoSnapshot, makeId, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const supported =
        input.supported_tracks.length > 0
          ? input.supported_tracks
          : (['toeic'] as StudentTrackId[]);
      if (input.id) {
        let updated: ClassRecord | null = null;
        snap.classes = (snap.classes ?? []).map((c) => {
          if (c.id === input.id) {
            updated = {
              ...c,
              name: input.name.trim(),
              description: input.description?.trim() || null,
              primary_track: input.primary_track,
              supported_tracks: supported,
              color: input.color || 'indigo',
              is_archived: Boolean(input.is_archived),
              schedule_note: input.schedule_note?.trim() || null,
              default_target_label: input.default_target_label?.trim() || null,
            };
            return updated;
          }
          return c;
        });
        saveDemoSnapshot(snap);
        if (!updated) throw new Error('Không tìm thấy lớp học cần cập nhật.');
        return updated;
      }
      const created: ClassRecord = {
        id: makeId('cls'),
        name: input.name.trim(),
        description: input.description?.trim() || null,
        primary_track: input.primary_track,
        supported_tracks: supported,
        color: input.color || 'indigo',
        is_archived: Boolean(input.is_archived),
        schedule_note: input.schedule_note?.trim() || null,
        default_target_label: input.default_target_label?.trim() || null,
        created_at: new Date().toISOString(),
      };
      snap.classes = [...(snap.classes ?? []), created];
      saveDemoSnapshot(snap);
      return created;
    }
    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    const fullPayload = {
      teacher_id: authTeacherId,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      primary_track: input.primary_track,
      supported_tracks:
        input.supported_tracks.length > 0 ? input.supported_tracks : (['toeic'] as StudentTrackId[]),
      color: input.color || 'indigo',
      is_archived: Boolean(input.is_archived),
      schedule_note: input.schedule_note?.trim() || null,
      default_target_label: input.default_target_label?.trim() || null,
    };

    const runSave = async (payload: Record<string, unknown>) => {
      if (input.id) {
        return sb
          .from('classes')
          .update(payload)
          .eq('id', input.id)
          .eq('teacher_id', authTeacherId)
          .select()
          .single();
      }
      return sb.from('classes').insert(payload).select().single();
    };

    let { data, error } = await runSave(fullPayload);
    if (error && /(schedule_note|default_target_label)/i.test(error.message)) {
      const {
        schedule_note: _sn,
        default_target_label: _dt,
        ...legacyPayload
      } = fullPayload;
      const retry = await runSave(legacyPayload);
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      throw new Error(
        formatPermissionError(
          error?.message,
          input.id ? 'Không thể cập nhật lớp học.' : 'Không thể tạo lớp học.'
        )
      );
    }
    return data as ClassRecord;
  },

  async deleteClass(classId: string): Promise<void> {
    if (!isLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      snap.classes = (snap.classes ?? []).filter((c) => c.id !== classId);
      snap.classMembers = (snap.classMembers ?? []).filter(
        (m) => m.class_id !== classId
      );
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb);
    const { error } = await sb
      .from('classes')
      .delete()
      .eq('id', classId)
      .eq('teacher_id', authTeacherId);
    if (error) {
      throw new Error(formatPermissionError(error.message, 'Không thể xóa lớp học.'));
    }
  },

  async bulkCreateStudentsForClass(
    teacherId: string,
    params: {
      classRecord: ClassRecord;
      rawNames: string[];
      existingPinCodes: string[];
    }
  ): Promise<{
    createdStudents: StudentRecord[];
    createdMembers: ClassMemberRecord[];
  }> {
    const cleanNames = params.rawNames
      .map((s) => s.trim())
      .filter(Boolean);
    if (cleanNames.length === 0) {
      return { createdStudents: [], createdMembers: [] };
    }

    const usedPins = new Set(
      params.existingPinCodes.map((p) => p.trim().toUpperCase()).filter(Boolean)
    );
    const defaultTracks: StudentTrackId[] =
      params.classRecord.supported_tracks.length > 0
        ? params.classRecord.supported_tracks
        : params.classRecord.primary_track === 'general'
          ? ['toeic']
          : [params.classRecord.primary_track as StudentTrackId];

    const trackTargets: TrackTargets = {};
    if (defaultTracks.includes('toeic')) {
      trackTargets.toeic = { target: 600 };
    }
    if (defaultTracks.includes('ielts')) {
      trackTargets.ielts = { target_overall: 6.5 };
    }
    if (defaultTracks.includes('thptqg')) {
      trackTargets.thptqg = { target_score: 8.5 };
    }
    if (defaultTracks.includes('communication')) {
      trackTargets.communication = {
        current_level: 'A2/B1',
        target_goal: 'Phản xạ giao tiếp tự tin',
      };
    }

    if (!isLiveSupabase()) {
      const { loadDemoSnapshot, makeId, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const nowIso = new Date().toISOString();
      const createdStudents: StudentRecord[] = cleanNames.map((name) => {
        const pin = generateUniquePin(usedPins);
        usedPins.add(pin);
        return normalizeStudentRecord<StudentRecord>({
          id: makeId('stu'),
          name,
          pin_code: pin,
          current_listening: 0,
          current_reading: 0,
          target_score: 600,
          active_tracks: defaultTracks,
          track_targets: trackTargets,
          baseline_scores: {},
          current_scores: {},
          is_demo_account: false,
          is_test_student: false,
          isTestStudent: false,
          created_at: nowIso,
        });
      });
      const createdMembers: ClassMemberRecord[] = createdStudents.map((stu) => ({
        id: makeId('cm'),
        class_id: params.classRecord.id,
        student_id: stu.id,
        joined_at: nowIso,
      }));
      snap.students = [...snap.students, ...createdStudents];
      snap.classMembers = [...(snap.classMembers ?? []), ...createdMembers];
      saveDemoSnapshot(snap);
      return { createdStudents, createdMembers };
    }

    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);

    const fullRows = cleanNames.map((name) => {
      const pin = generateUniquePin(usedPins);
      usedPins.add(pin);
      return {
        teacher_id: authTeacherId,
        name,
        pin_code: pin,
        current_listening: 0,
        current_reading: 0,
        target_score: 600,
        active_tracks: defaultTracks,
        track_targets: trackTargets,
        baseline_scores: {},
        current_scores: {},
        is_demo_account: false,
        is_test_student: false,
      };
    });

    let { data: insertedStu, error: stuErr } = await sb
      .from('students')
      .insert(fullRows)
      .select();

    if (
      stuErr &&
      /(active_tracks|track_targets|is_demo_account|is_test_student|baseline_scores|current_scores)/i.test(
        stuErr.message
      )
    ) {
      const legacyRows = fullRows.map(
        ({
          active_tracks: _at,
          track_targets: _tt,
          baseline_scores: _bs,
          current_scores: _cs,
          is_demo_account: _id,
          is_test_student: _it,
          ...rest
        }) => rest
      );
      const retry = await sb.from('students').insert(legacyRows).select();
      insertedStu = retry.data;
      stuErr = retry.error;
    }

    if (stuErr || !insertedStu) {
      throw new Error(
        formatPermissionError(stuErr?.message, 'Không thể tạo danh sách học sinh mới.')
      );
    }

    const createdStudents = insertedStu as StudentRecord[];
    const memberRows = createdStudents.map((stu) => ({
      class_id: params.classRecord.id,
      student_id: stu.id,
    }));

    const { data: insertedMem, error: memErr } = await sb
      .from('class_members')
      .insert(memberRows)
      .select();

    if (memErr) {
      throw new Error(
        formatPermissionError(
          memErr.message,
          'Đã tạo học sinh nhưng chưa xếp được vào lớp.'
        )
      );
    }

    return {
      createdStudents,
      createdMembers: (insertedMem ?? []) as ClassMemberRecord[],
    };
  },

  async archiveClass(classId: string, archived: boolean): Promise<void> {
    if (!isLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      snap.classes = (snap.classes ?? []).map((c) =>
        c.id === classId ? { ...c, is_archived: archived } : c
      );
      saveDemoSnapshot(snap);
      return;
    }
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
    if (!isLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const nowIso = new Date().toISOString();
      const uniqueIds = Array.from(new Set(studentIds.filter(Boolean)));
      snap.classMembers = [
        ...(snap.classMembers ?? []).filter((m) => m.class_id !== classId),
        ...uniqueIds.map((studentId) => ({
          id: `cm-${classId}-${studentId}`,
          class_id: classId,
          student_id: studentId,
          joined_at: nowIso,
        })),
      ];
      saveDemoSnapshot(snap);
      return;
    }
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
    if (!isLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const nowIso = new Date().toISOString();
      const uniqueIds = Array.from(new Set(classIds.filter(Boolean)));
      snap.classMembers = [
        ...(snap.classMembers ?? []).filter((m) => m.student_id !== studentId),
        ...uniqueIds.map((classId) => ({
          id: `cm-${classId}-${studentId}`,
          class_id: classId,
          student_id: studentId,
          joined_at: nowIso,
        })),
      ];
      saveDemoSnapshot(snap);
      return;
    }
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
    const resolvedTestFlag = isTestStudentAccount(student);
    const activeTracks =
      student.active_tracks && student.active_tracks.length > 0
        ? student.active_tracks
        : (['toeic'] as StudentTrackId[]);

    if (!isLiveSupabase()) {
      const { loadDemoSnapshot, makeId, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      if (student.id) {
        let updated: StudentRecord | null = null;
        snap.students = snap.students.map((s) => {
          if (s.id === student.id) {
            const nextFlag = resolveNextTestStudentFlag(student, s);
            updated = normalizeStudentRecord<StudentRecord>({
              ...s,
              name: student.name.trim(),
              pin_code: student.pin_code.trim().toUpperCase(),
              current_listening: Math.max(0, Math.round(student.current_listening)),
              current_reading: Math.max(0, Math.round(student.current_reading)),
              target_score: Math.max(0, Math.round(student.target_score)),
              active_tracks: activeTracks,
              track_targets: student.track_targets ?? {},
              baseline_scores: student.baseline_scores ?? {},
              current_scores: student.current_scores ?? {},
              is_demo_account: nextFlag,
              is_test_student: nextFlag,
              isTestStudent: nextFlag,
            });
            return updated;
          }
          return s;
        });
        saveDemoSnapshot(snap);
        if (!updated) throw new Error('Không tìm thấy hồ sơ học sinh.');
        return updated;
      }
      const created = normalizeStudentRecord<StudentRecord>({
        id: makeId('stu'),
        name: student.name.trim(),
        pin_code: student.pin_code.trim().toUpperCase(),
        current_listening: Math.max(0, Math.round(student.current_listening)),
        current_reading: Math.max(0, Math.round(student.current_reading)),
        target_score: Math.max(0, Math.round(student.target_score)),
        active_tracks: activeTracks,
        track_targets: student.track_targets ?? {},
        baseline_scores: student.baseline_scores ?? {},
        current_scores: student.current_scores ?? {},
        is_demo_account: resolvedTestFlag,
        is_test_student: resolvedTestFlag,
        isTestStudent: resolvedTestFlag,
        created_at: new Date().toISOString(),
      });
      snap.students = [...snap.students, created];
      saveDemoSnapshot(snap);
      return created;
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
      active_tracks: activeTracks,
      track_targets: student.track_targets ?? {},
      baseline_scores: student.baseline_scores ?? {},
      current_scores: student.current_scores ?? {},
      is_demo_account: resolvedTestFlag,
      is_test_student: resolvedTestFlag,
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
    if (
      error &&
      /(active_tracks|track_targets|is_demo_account|is_test_student|baseline_scores|current_scores)/i.test(
        error.message
      )
    ) {
      const {
        active_tracks: _at,
        track_targets: _tt,
        baseline_scores: _bs,
        current_scores: _cs,
        is_demo_account: _id,
        is_test_student: _it,
        ...legacyPayload
      } = fullPayload;
      const retry = await runSave(legacyPayload);
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      throw new Error(error?.message || 'Không thể lưu hồ sơ học sinh.');
    }
    return normalizeStudentRecord(data as StudentRecord);
  },

  async createQuickTestStudent(
    teacherId?: string,
    options?: { name?: string }
  ): Promise<StudentRecord> {
    if (!isLiveSupabase()) {
      const { demoCreateQuickTestStudent } = await loadDemoStore();
      return demoCreateQuickTestStudent(options);
    }
    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);

    const { data: existingRows, error: pinsErr } = await sb
      .from('students')
      .select('pin_code')
      .eq('teacher_id', authTeacherId);
    if (pinsErr) {
      throw new Error(pinsErr.message);
    }

    const usedPins = new Set(
      (existingRows ?? []).map((r) => String(r.pin_code ?? '').trim().toUpperCase())
    );
    const pinCode = generateUniqueSixDigitStudentPin(usedPins);

    return this.updateStudentTracksAndProfile(authTeacherId, {
      name: options?.name?.trim() || 'Học sinh Kiểm thử',
      pin_code: pinCode,
      current_listening: 0,
      current_reading: 0,
      target_score: 650,
      active_tracks: ['toeic', 'ielts', 'thptqg', 'communication'],
      track_targets: {
        toeic: { target: 650 },
        ielts: { target_overall: 6.5 },
        thptqg: { target_score: 8.5 },
      },
      is_demo_account: true,
      is_test_student: true,
      isTestStudent: true,
    });
  },

  async createOrGetDemoStudent(teacherId: string): Promise<StudentRecord> {
    if (!isLiveSupabase()) {
      const { loadDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const existing = snap.students.find((s) => isTestStudentAccount(s));
      if (existing) return normalizeStudentRecord(existing);
      return this.createQuickTestStudent(teacherId);
    }
    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    let { data: existingList, error: findErr } = await sb
      .from('students')
      .select('*')
      .eq('teacher_id', authTeacherId)
      .or('is_test_student.eq.true,is_demo_account.eq.true')
      .order('created_at', { ascending: true })
      .limit(1);

    if (findErr && /is_test_student/i.test(findErr.message)) {
      const retry = await sb
        .from('students')
        .select('*')
        .eq('teacher_id', authTeacherId)
        .eq('is_demo_account', true)
        .order('created_at', { ascending: true })
        .limit(1);
      existingList = retry.data;
      findErr = retry.error;
    }

    if (findErr && /is_demo_account/i.test(findErr.message)) {
      throw new Error(
        'Vui lòng chạy file migration 024 / 026 trên Supabase trước khi tạo Tài khoản Học sinh Test.'
      );
    }
    if (findErr) throw new Error(findErr.message);

    if (existingList && existingList.length > 0) {
      const found = existingList[0] as StudentRecord;
      if (!found.is_test_student) {
        const { data: promoted } = await sb
          .from('students')
          .update({ is_test_student: true })
          .eq('id', found.id)
          .eq('teacher_id', authTeacherId)
          .select()
          .single();
        if (promoted) return normalizeStudentRecord(promoted as StudentRecord);
      }
      return normalizeStudentRecord(found);
    }

    return this.createQuickTestStudent(authTeacherId);
  },

  async resetTestStudentData(studentId: string): Promise<ResetTestStudentResult> {
    if (!isLiveSupabase()) {
      const { demoResetTestStudentData } = await loadDemoStore();
      return demoResetTestStudentData(studentId);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('reset_test_student_data', {
      p_student_id: studentId,
    });

    if (error) {
      throw new Error(error.message);
    }

    const res = (data ?? {}) as Record<string, unknown>;
    return {
      student_id: String(res.student_id ?? studentId),
      total_deleted: Number(res.total_deleted ?? 0),
      deleted_submissions: Number(res.deleted_submissions ?? 0),
      deleted_submission_answers: Number(res.deleted_submission_answers ?? 0),
      deleted_error_bank: Number(res.deleted_error_bank ?? 0),
      deleted_games: Number(res.deleted_games ?? 0),
      deleted_reading: Number(res.deleted_reading ?? 0),
      deleted_vocab_cards: Number(res.deleted_vocab_cards ?? 0),
    };
  },

  async resetDemoStudentHistory(studentId: string): Promise<{
    deleted_submissions: number;
    deleted_error_bank: number;
    deleted_games: number;
    deleted_reading: number;
  }> {
    const res = await this.resetTestStudentData(studentId);
    return {
      deleted_submissions: res.deleted_submissions,
      deleted_error_bank: res.deleted_error_bank,
      deleted_games: res.deleted_games,
      deleted_reading: res.deleted_reading,
    };
  },

  async updateSubmissionProgressStatus(
    submissionId: string,
    status: SubmissionStatus,
    redoNote?: string | null
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    const cleanRedoNote = status === 'needs_redo' ? (redoNote?.trim() || null) : null;
    if (!isLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      snap.submissions = snap.submissions.map((s) =>
        s.id === submissionId
          ? {
              ...s,
              status,
              redo_note: cleanRedoNote,
              teacher_reviewed_at: status === 'reviewed' ? nowIso : status === 'needs_redo' ? null : s.teacher_reviewed_at,
            }
          : s
      );
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const payload: Record<string, unknown> = {
      status,
      redo_note: cleanRedoNote,
    };
    if (status === 'reviewed') {
      payload.teacher_reviewed_at = nowIso;
    } else if (status === 'needs_redo') {
      payload.teacher_reviewed_at = null;
    }

    let { error } = await sb
      .from('submissions')
      .update(payload)
      .eq('id', submissionId);

    if (error && (/redo_note/i.test(error.message) || /teacher_reviewed_at/i.test(error.message))) {
      const retryPayload: Record<string, unknown> = { status };
      if (!/redo_note/i.test(error.message)) retryPayload.redo_note = cleanRedoNote;
      if (!/teacher_reviewed_at/i.test(error.message) && 'teacher_reviewed_at' in payload) {
        retryPayload.teacher_reviewed_at = payload.teacher_reviewed_at;
      }
      const retry = await sb
        .from('submissions')
        .update(retryPayload)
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

export function generateUniquePin(existingPins: ReadonlySet<string>): string {
  return generateUniqueSixDigitStudentPin(existingPins);
}

export function buildClassRosterZaloMessage(params: {
  className: string;
  scheduleNote?: string | null;
  students: readonly Pick<StudentRecord, 'name'>[];
}): string {
  const hubUrl = buildStudentHubLink();
  const lines: string[] = [
    `🎓 DANH SÁCH LỚP ${params.className.toUpperCase()}`,
  ];
  if (params.scheduleNote?.trim()) {
    lines.push(`🗓️ Lịch học: ${params.scheduleNote.trim()}`);
  }
  lines.push(`🔗 Link Cổng Học sinh: ${hubUrl}`);
  lines.push('');
  lines.push('Danh sách học sinh:');
  params.students.forEach((stu, idx) => {
    lines.push(`${idx + 1}. ${stu.name}`);
  });
  lines.push('');
  lines.push('Hãy dùng mã đăng nhập giáo viên gửi riêng cho từng bạn.');
  return lines.join('\n');
}

export function resolveTargetStudentsForAssignment(
  assignment: Pick<AssignmentRecord, 'student_id' | 'target_class_ids' | 'assigned_student_ids'>,
  students: readonly StudentRecord[],
  classMembers: readonly ClassMemberRecord[],
  options?: { includeDemoAccounts?: boolean }
): StudentRecord[] {
  const includeDemo = Boolean(options?.includeDemoAccounts);
  const pool = includeDemo ? students : students.filter((s) => !isTestStudentAccount(s));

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
  nowMs: number = Date.now(),
  deadlines?: ReadonlyMap<string, string | null>
): {
  status: ClassroomProgressStatus;
  latestSubmission: SubmissionRecord | null;
  isOverdue: boolean;
} {
  const matching = submissions
    .filter((s) => s.assignment_id === assignment.id && s.student_id === studentId)
    .sort((a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at));

  const latest = matching[0] ?? null;

  const status: ClassroomProgressStatus = resolveExamProgressStatus(latest);

  const due = deadlines?.has(studentId) ? deadlines.get(studentId) : assignment.due_at;
  const dueMs = due ? Date.parse(due) : NaN;
  const isOverdue =
    !Number.isNaN(dueMs) &&
    nowMs > dueMs &&
    (status === 'not_started' || status === 'needs_redo');

  return { status, latestSubmission: latest, isOverdue };
}

export function buildZaloClassReminderText(params: {
  deadlines?: ReadonlyMap<string, string | null>;
  className?: string | null;
  assignment: Pick<AssignmentRecord, 'id' | 'code' | 'title' | 'track' | 'due_at'>;
  students: readonly StudentRecord[];
  classMembers: readonly ClassMemberRecord[];
  submissions: readonly SubmissionRecord[];
}): string {
  const targetStudents = params.deadlines
    ? params.students.filter(s => !isTestStudentAccount(s) && params.deadlines?.has(s.id))
    : resolveTargetStudentsForAssignment(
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
  const dates = new Set(targetStudents.map(s => params.deadlines ? params.deadlines.get(s.id) : params.assignment.due_at));
  const [due] = dates;
  const dueText = dates.size > 1 ? 'Xem hạn của em trong Cổng học sinh' : due
    ? new Date(due).toLocaleString('vi-VN', {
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

export interface ClassMatrixTaskScopeResult {
  includeInMatrix: boolean;
  assignedToWholeClass: boolean;
  assignedStudentIds: Set<string>;
}

/**
 * Strictly determines whether a task (exam, writing, structure clinic, speaking,
 * speed reading, or reading) belongs in a specific class's Progress Matrix and
 * which students in that class were actually assigned the task.
 *
 * Legacy/open-link items (no target_class_ids, no assigned_student_ids, no student_id)
 * are NEVER included in class matrices.
 */
export function evaluateTaskForClassMatrix(params: {
  matrixClass: Pick<ClassRecord, 'id' | 'primary_track'> & {
    supported_tracks?: readonly StudentTrackId[];
  };
  classMembers: readonly Pick<StudentRecord, 'id' | 'active_tracks'>[];
  task: {
    targetClassIds?: readonly string[] | null;
    assignedStudentIds?: readonly string[] | null;
    legacyStudentId?: string | null;
    track?: string | null;
  };
  includeIndividualTasks: boolean;
}): ClassMatrixTaskScopeResult {
  const targetClasses = params.task.targetClassIds ?? [];
  const directIds = new Set<string>(params.task.assignedStudentIds ?? []);
  if (params.task.legacyStudentId) {
    directIds.add(params.task.legacyStudentId);
  }

  // Legacy/open link (no class AND no specific student) -> never belongs in a class matrix
  if (targetClasses.length === 0 && directIds.size === 0) {
    return {
      includeInMatrix: false,
      assignedToWholeClass: false,
      assignedStudentIds: new Set(),
    };
  }

  // Explicitly assigned to this class -> applies to all class members
  if (targetClasses.includes(params.matrixClass.id)) {
    return {
      includeInMatrix: true,
      assignedToWholeClass: true,
      assignedStudentIds: new Set(params.classMembers.map((m) => m.id)),
    };
  }

  // Otherwise check individual student targeting inside this class
  if (!params.includeIndividualTasks || directIds.size === 0) {
    return {
      includeInMatrix: false,
      assignedToWholeClass: false,
      assignedStudentIds: new Set(),
    };
  }

  const overlapping = params.classMembers.filter((m) => directIds.has(m.id));
  if (overlapping.length === 0) {
    return {
      includeInMatrix: false,
      assignedToWholeClass: false,
      assignedStudentIds: new Set(),
    };
  }

  const taskTrack = params.task.track ?? null;
  const classSupportedTracks = new Set<string>([
    params.matrixClass.primary_track,
    ...(params.matrixClass.supported_tracks ?? []),
  ]);
  const trackCompatible =
    !taskTrack ||
    taskTrack === 'general' ||
    taskTrack === 'speed_reading' ||
    params.matrixClass.primary_track === 'general' ||
    classSupportedTracks.has(taskTrack) ||
    overlapping.some((stu) => {
      const tracks =
        stu.active_tracks && stu.active_tracks.length > 0
          ? stu.active_tracks
          : (['toeic'] as StudentTrackId[]);
      return tracks.includes(taskTrack as StudentTrackId);
    });

  if (!trackCompatible) {
    return {
      includeInMatrix: false,
      assignedToWholeClass: false,
      assignedStudentIds: new Set(),
    };
  }

  return {
    includeInMatrix: true,
    assignedToWholeClass: false,
    assignedStudentIds: new Set(overlapping.map((s) => s.id)),
  };
}
