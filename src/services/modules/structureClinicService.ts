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
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient';
import {
  formatPermissionError,
  resolveAuthenticatedTeacherId,
} from './teacherAuthGuard';

function isLiveSupabase(): boolean {
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

export const SAMPLE_STRUCTURE_CLINICS: StructureClinicRecord[] = [
  {
    id: 'sample-clinic-1',
    ...SEED_IN_THE_BEST_INTERESTS_OF,
    created_at: new Date().toISOString(),
  },
];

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
        clinics: SAMPLE_STRUCTURE_CLINICS,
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
      return {
        id: input.id || `local-clinic-${Date.now()}`,
        teacher_id: teacherId,
        ...input,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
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
      due_at: input.due_at || null,
      updated_at: new Date().toISOString(),
    };

    if (input.id) {
      const { data, error } = await sb
        .from('structure_clinics')
        .update(payload)
        .eq('id', input.id)
        .eq('teacher_id', authTeacherId)
        .select()
        .single();

      if (error || !data) {
        throw new Error(
          formatClinicError(error?.message, 'Không thể cập nhật Phiếu Cấu trúc.')
        );
      }
      return data as StructureClinicRecord;
    }

    const { data, error } = await sb
      .from('structure_clinics')
      .insert(payload)
      .select()
      .single();

    if (error || !data) {
      throw new Error(
        formatClinicError(error?.message, 'Không thể tạo Phiếu Cấu trúc mới.')
      );
    }
    return data as StructureClinicRecord;
  },

  async deleteClinic(clinicId: string): Promise<void> {
    if (!isLiveSupabase()) return;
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
    if (!isLiveSupabase()) {
      return {
        student: {
          id: options?.studentId ?? 'demo-student',
          name: 'Học sinh Demo',
          is_demo_account: true,
        },
        clinics: SAMPLE_STRUCTURE_CLINICS.map((c) => ({ ...c, submission: null })),
      };
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_structure_clinics', {
      p_pin_code: pinCode.trim().toUpperCase(),
    });

    if (error) {
      if (
        /does not exist|schema cache|not find the function/i.test(error.message) ||
        options?.isPreview
      ) {
        return {
          student: {
            id: options?.studentId ?? 'preview-student',
            name: 'Học sinh Xem thử',
            is_demo_account: true,
          },
          clinics: options?.isPreview
            ? SAMPLE_STRUCTURE_CLINICS.map((c) => ({ ...c, submission: null }))
            : [],
        };
      }
      throw new Error(
        formatClinicError(error.message, 'Không thể tải danh sách Phiếu Cấu trúc.')
      );
    }

    const payload = data as StudentStructureClinicHubPayload;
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
    if (!isLiveSupabase()) {
      const found =
        SAMPLE_STRUCTURE_CLINICS.find((c) => c.id === clinicId) ??
        SAMPLE_STRUCTURE_CLINICS[0];
      return { clinic: found, submission: null };
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_structure_clinic_detail', {
      p_pin_code: pinCode.trim().toUpperCase(),
      p_clinic_id: clinicId,
    });

    if (error || !data) {
      if (options?.isPreview) {
        const found =
          SAMPLE_STRUCTURE_CLINICS.find((c) => c.id === clinicId) ??
          SAMPLE_STRUCTURE_CLINICS[0];
        return { clinic: found, submission: null };
      }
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
    const { data, error } = await sb.rpc('submit_student_structure_clinic', {
      p_pin_code: pinCode.trim().toUpperCase(),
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
