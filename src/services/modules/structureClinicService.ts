import type {
  ClinicAntiCheatTelemetry,
  ClinicSentenceCorrection,
  ClinicSubmissionWorkflowStatus,
  StructureClinicRecord,
  StructureClinicSubmissionRecord,
  StudentClinicSentenceEntry,
  StudentStructureClinicHubPayload,
  StudentStructureClinicItem,
  UpsertStructureClinicInput,
} from '../../types';
import { SEED_IN_THE_BEST_INTERESTS_OF } from '../../data/structureClinicSeeds';
import { buildStudentHubLink } from '../../utils/routing';
import { getSavedStudentSessionSync } from '../../utils/studentSessionStorage';
import { loadDemoSnapshot } from '../demoStore';
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient';
import {
  formatPermissionError,
  resolveAuthenticatedTeacherId,
} from './teacherAuthGuard';

const DEMO_STRUCTURE_CLINICS_KEY = 'toeic_cbt_structure_clinics_demo_v1';

function isLiveSupabase(): boolean {
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

export const SAMPLE_STRUCTURE_CLINICS: StructureClinicRecord[] = [
  {
    id: 'sample-clinic-1',
    ...SEED_IN_THE_BEST_INTERESTS_OF,
    status: 'draft',
    target_class_ids: [],
    assigned_student_ids: [],
    student_personal_notes: {},
    created_at: new Date().toISOString(),
  },
];

function loadDemoClinics(): StructureClinicRecord[] {
  if (typeof window === 'undefined') return SAMPLE_STRUCTURE_CLINICS;
  try {
    const raw = window.localStorage.getItem(DEMO_STRUCTURE_CLINICS_KEY);
    if (!raw) return SAMPLE_STRUCTURE_CLINICS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StructureClinicRecord[]) : SAMPLE_STRUCTURE_CLINICS;
  } catch {
    return SAMPLE_STRUCTURE_CLINICS;
  }
}

function saveDemoClinics(list: StructureClinicRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEMO_STRUCTURE_CLINICS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota
  }
}

function resolveClinicPersonalNoteForStudent(
  clinic: StructureClinicRecord,
  studentId: string
): StructureClinicRecord {
  const perStudentMap = clinic.student_personal_notes ?? {};
  let note: string | null = null;
  if (Object.prototype.hasOwnProperty.call(perStudentMap, studentId)) {
    note = perStudentMap[studentId]?.trim() || null;
  } else if (
    (clinic.assigned_student_ids?.length ?? 0) <= 1 &&
    (clinic.target_class_ids?.length ?? 0) === 0
  ) {
    note = clinic.teacher_personal_note?.trim() || null;
  }

  return {
    ...clinic,
    teacher_personal_note: note,
    student_personal_notes: perStudentMap[studentId]
      ? { [studentId]: perStudentMap[studentId] }
      : {},
  };
}

function formatClinicError(errMessage: string | undefined | null, fallback: string): string {
  const raw = (errMessage ?? '').trim();
  if (!raw) return fallback;
  if (/relation .*structure_clinic|function .*structure_clinic|schema cache/i.test(raw)) {
    return `${raw} — Vui lòng chạy file supabase/migrations/008_sentence_structure_clinic.sql trong Supabase SQL Editor.`;
  }
  return formatPermissionError(raw, fallback);
}

export const structureClinicService = {
  async fetchTeacherClinicsWorkspace(teacherId: string): Promise<{
    clinics: StructureClinicRecord[];
    submissions: StructureClinicSubmissionRecord[];
  }> {
    if (!isLiveSupabase()) {
      return {
        clinics: loadDemoClinics(),
        submissions: [],
      };
    }

    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);

    const [clinicsRes, subsRes] = await Promise.all([
      sb
        .from('structure_clinics')
        .select('*')
        .eq('teacher_id', authTeacherId)
        .order('created_at', { ascending: false }),
      sb
        .from('structure_clinic_submissions')
        .select('*')
        .order('updated_at', { ascending: false }),
    ]);

    if (
      clinicsRes.error &&
      /relation .* does not exist|schema cache/i.test(clinicsRes.error.message)
    ) {
      return { clinics: [], submissions: [] };
    }

    const firstErr = clinicsRes.error ?? subsRes.error;
    if (firstErr) {
      throw new Error(
        formatClinicError(firstErr.message, 'Không thể tải Phòng khám Cấu trúc.')
      );
    }

    return {
      clinics: (clinicsRes.data ?? []) as StructureClinicRecord[],
      submissions: (subsRes.data ?? []) as StructureClinicSubmissionRecord[],
    };
  },

  async upsertClinic(
    teacherId: string,
    input: UpsertStructureClinicInput
  ): Promise<StructureClinicRecord> {
    if (!isLiveSupabase()) {
      const existing = loadDemoClinics();
      const nowIso = new Date().toISOString();
      const nextRecord: StructureClinicRecord = {
        id: input.id || `local-clinic-${Date.now()}`,
        teacher_id: teacherId,
        ...input,
        student_personal_notes: input.student_personal_notes ?? {},
        created_at:
          existing.find((c) => c.id === input.id)?.created_at ?? nowIso,
        updated_at: nowIso,
      };
      const idx = existing.findIndex((c) => c.id === nextRecord.id);
      const nextList =
        idx >= 0
          ? existing.map((c) => (c.id === nextRecord.id ? nextRecord : c))
          : [nextRecord, ...existing];
      saveDemoClinics(nextList);
      return nextRecord;
    }

    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);

    const payload = {
      teacher_id: authTeacherId,
      title: input.title.trim(),
      target_structure: input.target_structure.trim(),
      track: input.track,
      cefr_or_band: input.cefr_or_band.trim() || 'Band 6.0 - 7.5+',
      status: input.status,
      theory_guide: input.theory_guide,
      practice_steps: input.practice_steps,
      trap_rules: input.trap_rules,
      target_class_ids: input.target_class_ids,
      assigned_student_ids: input.assigned_student_ids,
      teacher_personal_note: input.teacher_personal_note?.trim() || null,
      student_personal_notes: input.student_personal_notes ?? {},
      due_at: input.due_at || null,
      updated_at: new Date().toISOString(),
    };

    const runUpsert = async (body: Record<string, unknown>) => {
      if (input.id) {
        return sb
          .from('structure_clinics')
          .update(body)
          .eq('id', input.id)
          .eq('teacher_id', authTeacherId)
          .select()
          .single();
      }
      return sb.from('structure_clinics').insert(body).select().single();
    };

    let { data, error } = await runUpsert(payload);
    if (error && /student_personal_notes/i.test(error.message)) {
      const { student_personal_notes: _spn, ...legacyPayload } = payload;
      const retry = await runUpsert(legacyPayload);
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      throw new Error(
        formatClinicError(
          error?.message,
          input.id
            ? 'Không thể cập nhật Phiếu Cấu trúc.'
            : 'Không thể tạo Phiếu Cấu trúc mới.'
        )
      );
    }
    return data as StructureClinicRecord;
  },

  async deleteClinic(clinicId: string): Promise<void> {
    if (!isLiveSupabase()) {
      saveDemoClinics(loadDemoClinics().filter((c) => c.id !== clinicId));
      return;
    }
    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb);
    const { error } = await sb
      .from('structure_clinics')
      .delete()
      .eq('id', clinicId)
      .eq('teacher_id', authTeacherId);

    if (error) {
      throw new Error(formatClinicError(error.message, 'Không thể xóa Phiếu Cấu trúc.'));
    }
  },

  async gradeSubmission(
    submissionId: string,
    params: {
      workflowStatus: ClinicSubmissionWorkflowStatus;
      teacherFeedback: string;
      sentenceCorrections: ClinicSentenceCorrection[];
    }
  ): Promise<StructureClinicSubmissionRecord> {
    if (!isLiveSupabase()) {
      throw new Error('Cần kết nối Supabase Live để lưu kết quả chấm Phiếu Cấu trúc.');
    }

    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const { data, error } = await sb
      .from('structure_clinic_submissions')
      .update({
        workflow_status: params.workflowStatus,
        teacher_feedback: params.teacherFeedback.trim() || null,
        sentence_corrections: params.sentenceCorrections,
        graded_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', submissionId)
      .select()
      .single();

    if (error || !data) {
      throw new Error(
        formatClinicError(error?.message, 'Không thể lưu nhận xét Phiếu Cấu trúc.')
      );
    }
    return data as StructureClinicSubmissionRecord;
  },

  async getStudentStructureClinics(
    pinCode: string,
    options?: { isPreview?: boolean; studentId?: string }
  ): Promise<StudentStructureClinicHubPayload> {
    const effectivePin = options?.isPreview
      ? pinCode.trim()
      : pinCode.trim() || getSavedStudentSessionSync()?.pin || '';
    if (!isLiveSupabase()) {
      const snap = loadDemoSnapshot();
      const cleanPin = effectivePin.toUpperCase();
      const matchedStudent =
        (options?.studentId
          ? snap.students.find((s) => s.id === options.studentId)
          : undefined) ??
        snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin) ??
        snap.students[0];

      const stuId = matchedStudent?.id ?? options?.studentId ?? '';
      const stuClassIds = new Set(
        (snap.classMembers ?? [])
          .filter((cm) => cm.student_id === stuId)
          .map((cm) => cm.class_id)
      );

      // STRICT isolation: NEVER show unassigned clinics or cross-class clinics
      const visibleClinics = loadDemoClinics()
        .filter((c) => {
          if (c.status !== 'published') return false;
          const explicitStu = c.assigned_student_ids ?? [];
          const explicitCls = c.target_class_ids ?? [];
          return (
            explicitStu.includes(stuId) ||
            explicitCls.some((cid) => stuClassIds.has(cid))
          );
        })
        .map((c) => ({
          ...resolveClinicPersonalNoteForStudent(c, stuId),
          submission: null,
        }));

      return {
        student: {
          id: stuId || 'demo-student',
          name: matchedStudent?.name ?? 'Học sinh Demo',
          is_demo_account: matchedStudent?.is_demo_account ?? true,
        },
        clinics: visibleClinics,
      };
    }

    const sb = getSupabaseClient()!;
    let res =
      options?.isPreview && options.studentId
        ? await sb.rpc('get_teacher_structure_clinics_preview', {
            p_student_id: options.studentId,
          })
        : await sb.rpc('get_student_structure_clinics', {
            p_pin_code: effectivePin.toUpperCase(),
          });

    // If preview RPC isn't migrated yet, fall back cleanly only with valid PIN
    if (
      res.error &&
      options?.isPreview &&
      effectivePin &&
      /does not exist|not find the function/i.test(res.error.message)
    ) {
      res = await sb.rpc('get_student_structure_clinics', {
        p_pin_code: effectivePin.toUpperCase(),
      });
    }

    if (res.error) {
      if (
        /does not exist|schema cache|not find the function/i.test(
          res.error.message
        ) ||
        options?.isPreview
      ) {
        return {
          student: {
            id: options?.studentId ?? '',
            name: '',
            is_demo_account: false,
          },
          clinics: [],
        };
      }
      throw new Error(
        formatClinicError(res.error.message, 'Không thể tải danh sách Phiếu Cấu trúc.')
      );
    }

    const payload = res.data as StudentStructureClinicHubPayload;
    return {
      student: payload.student,
      clinics: (payload.clinics ?? []) as StudentStructureClinicItem[],
    };
  },

  async getStudentStructureClinicDetail(
    pinCode: string,
    clinicId: string,
    options?: { isPreview?: boolean; studentId?: string }
  ): Promise<{
    clinic: StructureClinicRecord;
    submission: StructureClinicSubmissionRecord | null;
  }> {
    const effectivePin = options?.isPreview
      ? pinCode.trim()
      : pinCode.trim() || getSavedStudentSessionSync()?.pin || '';
    if (!isLiveSupabase()) {
      const snap = loadDemoSnapshot();
      const stu =
        (options?.studentId
          ? snap.students.find((s) => s.id === options.studentId)
          : undefined) ??
        snap.students.find(
          (s) => s.pin_code.trim().toUpperCase() === effectivePin.toUpperCase()
        );
      const stuId = stu?.id ?? options?.studentId ?? '';
      const stuClassIds = new Set(
        (snap.classMembers ?? [])
          .filter((cm) => cm.student_id === stuId)
          .map((cm) => cm.class_id)
      );
      const found = loadDemoClinics().find((c) => {
        if (c.id !== clinicId || c.status !== 'published') return false;
        return (
          (c.assigned_student_ids ?? []).includes(stuId) ||
          (c.target_class_ids ?? []).some((cid) => stuClassIds.has(cid))
        );
      });
      if (!found) {
        throw new Error('Không tìm thấy Phiếu Cấu trúc phù hợp cho học sinh này.');
      }
      return {
        clinic: resolveClinicPersonalNoteForStudent(found, stuId),
        submission: null,
      };
    }

    const sb = getSupabaseClient()!;
    if (options?.isPreview && options.studentId) {
      const hub = await this.getStudentStructureClinics(effectivePin, {
        isPreview: true,
        studentId: options.studentId,
      });
      const found = hub.clinics.find((c) => c.id === clinicId);
      if (found) {
        return {
          clinic: found,
          submission: found.submission ?? null,
        };
      }
    }

    const { data, error } = await sb.rpc('get_student_structure_clinic_detail', {
      p_pin_code: effectivePin.toUpperCase(),
      p_clinic_id: clinicId,
    });

    if (error || !data) {
      throw new Error(
        formatClinicError(error?.message, 'Không thể mở chi tiết Phiếu Cấu trúc.')
      );
    }

    const parsed = data as {
      clinic: StructureClinicRecord;
      submission: StructureClinicSubmissionRecord | null;
    };
    return parsed;
  },

  async submitStudentStructureClinic(
    pinCode: string,
    clinicId: string,
    payload: {
      conceptCheckPassed: boolean;
      guidedAnswers: Record<string, unknown>;
      guidedScoreCorrect: number;
      guidedScoreTotal: number;
      studentSentences: StudentClinicSentenceEntry[];
      antiCheatTelemetry: ClinicAntiCheatTelemetry;
    },
    options?: { isPreview?: boolean; studentId?: string }
  ): Promise<StructureClinicSubmissionRecord> {
    if (options?.isPreview || !isLiveSupabase()) {
      return {
        id: `preview-clinic-sub-${Date.now()}`,
        clinic_id: clinicId,
        student_id: options?.studentId ?? 'preview-student',
        workflow_status: 'submitted_pending',
        concept_check_passed: payload.conceptCheckPassed,
        guided_answers: payload.guidedAnswers,
        guided_score_correct: payload.guidedScoreCorrect,
        guided_score_total: payload.guidedScoreTotal,
        student_sentences: payload.studentSentences,
        anti_cheat_telemetry: payload.antiCheatTelemetry,
        submitted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }

    const sb = getSupabaseClient()!;
    const effectivePin =
      pinCode.trim() || getSavedStudentSessionSync()?.pin || '';
    const { data, error } = await sb.rpc('submit_student_structure_clinic', {
      p_pin_code: effectivePin.toUpperCase(),
      p_clinic_id: clinicId,
      p_concept_check_passed: payload.conceptCheckPassed,
      p_guided_answers: payload.guidedAnswers,
      p_guided_score_correct: payload.guidedScoreCorrect,
      p_guided_score_total: payload.guidedScoreTotal,
      p_student_sentences: payload.studentSentences,
      p_anti_cheat_telemetry: payload.antiCheatTelemetry,
    });

    if (error || !data) {
      throw new Error(
        formatClinicError(error?.message, 'Không thể nộp bài Phòng khám Cấu trúc.')
      );
    }
    return data as StructureClinicSubmissionRecord;
  },
};

export function buildClinicZaloInviteMessage(params: {
  clinicTitle: string;
  targetStructure: string;
  recipientLabel: string;
  personalNote?: string | null;
  dueAt?: string | null;
}): string {
  const hubUrl = buildStudentHubLink();
  const lines: string[] = [
    `🩺 PHIẾU CỦNG CỐ CẤU TRÚC: ${params.targetStructure.toUpperCase()}`,
    `👤 Gửi: ${params.recipientLabel}`,
    `📘 Bài học 4 chặng: ${params.clinicTitle}`,
  ];
  if (params.dueAt) {
    lines.push(
      `⏰ Hạn hoàn thành: ${new Date(params.dueAt).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })}`
    );
  }
  if (params.personalNote?.trim()) {
    lines.push(`💬 Lời nhắn của thầy/cô: "${params.personalNote.trim()}"`);
  }
  lines.push(`🔗 Mở Cổng Học sinh -> Tab Writing -> Phòng khám Cấu trúc: ${hubUrl}`);
  return lines.join('\n');
}
