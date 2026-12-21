import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AssignmentTrack,
  ClassMemberRecord,
  ClassRecord,
  ClinicErrorFixItem,
  ClinicErrorOptionKey,
  ClinicFormulaCard,
  ClinicPrefillDraft,
  ClinicProductionPrompt,
  ClinicSentenceCorrection,
  ClinicSentenceReviewVerdict,
  ClinicSubmissionWorkflowStatus,
  ClinicXrayInkStyleSetting,
  ClinicXrayMistake,
  ConceptGateTelemetry,
  PROGRESS_STATUS_META,
  StructureClinicRecord,
  StructureClinicSubmissionRecord,
  StructureClinicTrack,
  StudentRecord,
  TRACK_META,
  UpsertStructureClinicInput,
  isTestStudentAccount,
} from '../../../types';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Edit3,
  FileJson,
  MessageSquareHeart,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Trash2,
  Users,
} from 'lucide-react';
import {
  CLINIC_AI_PROMPT_TEMPLATE,
  SEED_IN_THE_BEST_INTERESTS_OF,
  findMatchingSeedForClinic,
} from '../../../data/structureClinicSeeds';
import {
  buildClinicZaloInviteMessage,
  structureClinicService,
} from '../../../services/modules/structureClinicService';
import { CopyStudentLinkButton } from '../../teacher/shared/CopyStudentLinkButton';
import { feedbackReceiptService } from '../../../services/modules/feedbackReceiptService';
import {
  DUE_DATE_PRESETS,
  computeDueDateLocalValue,
  isoToDateTimeLocalInput,
  toIsoFromLocalInput,
} from '../../../utils/dueDatePresets';
import {
  buildReconstructedErrorFixSentence,
  parseMarkedErrorSentence,
  parseQuickClinicInput,
  serializeErrorSentenceParts,
  stripErrorSentenceMarkup,
} from '../../../utils/sentenceTrapValidator';
import { formatDateVi } from '../../../utils/srs';
import { ConfirmModal } from '../../ui/ConfirmModal';
import { Modal } from '../../ui/Modal';

interface TeacherStructureClinicTabProps {
  teacherId: string;
  classes: ClassRecord[];
  classMembers: ClassMemberRecord[];
  students: StudentRecord[];
  selectedClassId?: string | 'all';
  selectedTrack?: AssignmentTrack | 'all';
  prefillDraft?: ClinicPrefillDraft | null;
  onPrefillConsumed?: () => void;
  initialSubmissionId?: string | null;
  onInitialSubmissionConsumed?: () => void;
  onGradingChanged?: () => void;
  onPendingCountChange?: (count: number) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type ClinicSubView = 'library' | 'grading';

function createEmptyClinicDraft(prefill?: ClinicPrefillDraft | null): UpsertStructureClinicInput {
  const target =
    prefill?.suggestedStructure?.trim() ||
    (prefill?.wrongExcerpt ? prefill.wrongExcerpt.slice(0, 60) : '');
  return {
    title: target
      ? `Phòng khám Cấu trúc · ${target}`
      : 'Phòng khám Cấu trúc mới',
    target_structure: target,
    track: 'ielts',
    cefr_or_band: 'IELTS Band 6.0 - 7.5+',
    status: prefill?.studentId ? 'published' : 'draft',
    target_class_ids: [],
    assigned_student_ids: prefill?.studentId ? [prefill.studentId] : [],
    teacher_personal_note: '',
    student_personal_notes:
      prefill?.studentId && prefill?.studentName
        ? {
            [prefill.studentId]: `Thầy gửi riêng cho ${prefill.studentName}: Em luyện kỹ 4 chặng để sửa dứt điểm lỗi "${
              prefill.wrongExcerpt ?? ''
            }" hôm trước nhé!`,
          }
        : {},
    due_at: null,
    theory_guide: {
      core_meaning_vi: prefill?.teacherComment || '',
      core_register_note_vi: '',
      formulas: [
        {
          id: `f-${Date.now()}`,
          label: 'Mẫu 1 · Công thức chuẩn',
          formula_pattern: target || 'S + V + ...',
          usage_note_vi: 'Giải thích ngắn gọn cách dùng & đối tượng đi kèm.',
          good_example_en: prefill?.betterSuggestion || '',
          good_example_vi: '',
        },
      ],
      xray_mistakes: prefill?.wrongExcerpt
        ? [
            {
              id: `x-${Date.now()}`,
              wrong_sentence: prefill.wrongExcerpt,
              highlight_trap: prefill.wrongExcerpt,
              why_wrong_vi:
                prefill.teacherComment ||
                'Câu mắc lỗi diễn đạt/cấu trúc do dịch word-by-word.',
              fixed_sentence: prefill.betterSuggestion || '',
            },
          ]
        : [],
      concept_check_questions: [
        {
          id: `cc-${Date.now()}-1`,
          question_vi: `Cấu trúc "${target || 'này'}" cần lưu ý tránh lỗi nào nhất?`,
          options: [
            'Tránh lặp nghĩa và giữ đúng trật tự động từ theo công thức',
            'Ghép thẳng 2 động từ to be cạnh nhau',
          ],
          correct_index: 0,
          explanation_vi: 'Luôn kiểm tra động từ chính duy nhất trong mệnh đề.',
        },
      ],
    },
    practice_steps: {
      inline_choices: [],
      chunk_orderings: [],
      error_fixes: [],
      production_prompts: [
        {
          id: `prod-${Date.now()}`,
          topic_label: 'Tự đặt câu áp dụng vào IELTS/Bài viết',
          context_vi: `Em tự viết 1 câu tiếng Anh hoàn chỉnh có sử dụng "${target || 'cấu trúc vừa học'}".`,
          required_hint_en: prefill?.betterSuggestion
            ? `Tham khảo hướng sửa: ${prefill.betterSuggestion}`
            : '',
          must_include_any: target ? [target] : [],
          sample_answer_en: prefill?.betterSuggestion || '',
        },
      ],
    },
    trap_rules: {
      must_include_any: target ? [target] : [],
      forbidden_words_or_phrases: [],
      forbid_double_be_verb: true,
      forbid_passive_infinitive: false,
      min_words: 8,
    },
  };
}

export const TeacherStructureClinicTab: React.FC<TeacherStructureClinicTabProps> = ({
  teacherId,
  classes,
  classMembers,
  students,
  selectedClassId = 'all',
  selectedTrack = 'all',
  prefillDraft,
  onPrefillConsumed,
  initialSubmissionId,
  onInitialSubmissionConsumed,
  onGradingChanged,
  onPendingCountChange,
  onNotify,
}) => {
  const [subView, setSubView] = useState<ClinicSubView>('library');
  const [loading, setLoading] = useState(true);
  const [clinics, setClinics] = useState<StructureClinicRecord[]>([]);
  const [submissions, setSubmissions] = useState<StructureClinicSubmissionRecord[]>([]);
  const [seeding, setSeeding] = useState(false);
  const [syncingClinicId, setSyncingClinicId] = useState<string | null>(null);

  // Builder Modal State
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<UpsertStructureClinicInput>(() =>
    createEmptyClinicDraft()
  );
  const [dueLocalInput, setDueLocalInput] = useState('');
  const [forbiddenWordsText, setForbiddenWordsText] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);

  // Quick Import Markdown/JSON Modal
  const [quickImportOpen, setQuickImportOpen] = useState(false);
  const [quickImportRaw, setQuickImportRaw] = useState('');
  const [quickImportError, setQuickImportError] = useState<string | null>(null);

  // Delete Confirm Modal
  const [deleteTarget, setDeleteTarget] = useState<StructureClinicRecord | null>(null);

  // Grading State
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [teacherFeedback, setTeacherFeedback] = useState('');
  const [sentenceCorrections, setSentenceCorrections] = useState<
    ClinicSentenceCorrection[]
  >([]);
  const [savingGrade, setSavingGrade] = useState(false);

  useEffect(() => {
    if (!initialSubmissionId) return;
    setSubView('grading');
    setSelectedSubId(initialSubmissionId);
    onInitialSubmissionConsumed?.();
  }, [initialSubmissionId, onInitialSubmissionConsumed]);

  const realStudents = useMemo(
    () => students.filter((s) => !isTestStudentAccount(s)),
    [students]
  );
  const studentMap = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );
  const clinicMap = useMemo(
    () => new Map(clinics.map((c) => [c.id, c])),
    [clinics]
  );
  const activeClasses = useMemo(
    () => classes.filter((c) => !c.is_archived),
    [classes]
  );
  const studentPrimaryClassMap = useMemo(() => {
    const classNameById = new Map(activeClasses.map((c) => [c.id, c.name]));
    const map = new Map<string, string>();
    for (const cm of classMembers) {
      if (map.has(cm.student_id)) continue;
      const clsName = classNameById.get(cm.class_id);
      if (clsName) map.set(cm.student_id, clsName);
    }
    return map;
  }, [activeClasses, classMembers]);

  const draftRecipientSummary = useMemo(() => {
    const clsNames = (draft.target_class_ids ?? [])
      .map((id) => activeClasses.find((c) => c.id === id)?.name)
      .filter((n): n is string => Boolean(n));
    const stuLabels = (draft.assigned_student_ids ?? [])
      .map((id) => {
        const stu = studentMap.get(id);
        if (!stu) return null;
        const clsName = studentPrimaryClassMap.get(id);
        return clsName ? `${stu.name} (Lớp ${clsName})` : stu.name;
      })
      .filter((n): n is string => Boolean(n));
    const hasRecipients = clsNames.length > 0 || stuLabels.length > 0;
    if (!hasRecipients) {
      return {
        hasRecipients: false,
        text: 'Chưa chọn học sinh hoặc lớp nào · Không học sinh nào nhìn thấy bài này.',
      };
    }
    if (clsNames.length === 0 && stuLabels.length === 1) {
      return {
        hasRecipients: true,
        text: `Chỉ mình ${stuLabels[0]}`,
      };
    }
    return {
      hasRecipients: true,
      text: [
        ...clsNames.map((n) => `Lớp ${n}`),
        ...stuLabels,
      ].join(', '),
    };
  }, [
    draft.target_class_ids,
    draft.assigned_student_ids,
    activeClasses,
    studentMap,
    studentPrimaryClassMap,
  ]);

  const loadClinics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await structureClinicService.fetchTeacherClinicsWorkspace(teacherId);
      setClinics(res.clinics);
      setSubmissions(res.submissions);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không tải được Phòng khám Cấu trúc.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [teacherId, onNotify]);

  useEffect(() => {
    void loadClinics();
  }, [loadClinics]);

  const pendingSubmissions = useMemo(
    () => submissions.filter((s) => s.workflow_status === 'submitted_pending'),
    [submissions]
  );

  useEffect(() => {
    onPendingCountChange?.(pendingSubmissions.length);
  }, [pendingSubmissions.length, onPendingCountChange]);

  // Open prefill editor automatically when triggered from Writing Grading Popover
  useEffect(() => {
    if (!prefillDraft) return;
    const pre = createEmptyClinicDraft(prefillDraft);
    setDraft(pre);
    setDueLocalInput('');
    setForbiddenWordsText('');
    setEditorOpen(true);
    onPrefillConsumed?.();
  }, [prefillDraft, onPrefillConsumed]);

  const filteredClinics = useMemo(() => {
    const classStudentIds =
      selectedClassId === 'all'
        ? null
        : new Set(
            classMembers
              .filter((m) => m.class_id === selectedClassId)
              .map((m) => m.student_id)
          );

    return clinics.filter((c) => {
      if (
        selectedTrack !== 'all' &&
        selectedTrack !== 'speed_reading' &&
        c.track !== 'general' &&
        c.track !== selectedTrack
      ) {
        return false;
      }
      if (selectedClassId !== 'all') {
        const tc = c.target_class_ids ?? [];
        const as = c.assigned_student_ids ?? [];
        if (tc.includes(selectedClassId)) return true;
        if (classStudentIds && as.some((sid) => classStudentIds.has(sid))) {
          return true;
        }
        return false;
      }
      return true;
    });
  }, [clinics, selectedTrack, selectedClassId, classMembers]);

  const activeSub = useMemo(
    () => submissions.find((s) => s.id === selectedSubId) ?? submissions[0] ?? null,
    [submissions, selectedSubId]
  );

  useEffect(() => {
    if (!activeSub) {
      setTeacherFeedback('');
      setSentenceCorrections([]);
      return;
    }
    setTeacherFeedback(activeSub.teacher_feedback ?? '');
    if (
      activeSub.sentence_corrections &&
      activeSub.sentence_corrections.length > 0
    ) {
      setSentenceCorrections(activeSub.sentence_corrections);
    } else {
      setSentenceCorrections(
        (activeSub.student_sentences ?? []).map((st) => ({
          prompt_id: st.prompt_id,
          verdict: st.passed_local_validator ? 'great' : 'needs_polish',
          comment_vi: '',
          upgraded_sentence: '',
        }))
      );
    }
  }, [activeSub]);

  const openEditorWithInput = (
    input: UpsertStructureClinicInput,
    existingId?: string
  ) => {
    const initialClasses =
      input.target_class_ids.length === 0 &&
      input.assigned_student_ids.length === 0 &&
      selectedClassId !== 'all'
        ? [selectedClassId]
        : input.target_class_ids;
    setDraft({
      ...input,
      id: existingId,
      target_class_ids: initialClasses,
      student_personal_notes: { ...(input.student_personal_notes ?? {}) },
    });
    setDueLocalInput(isoToDateTimeLocalInput(input.due_at));
    setForbiddenWordsText(
      (input.trap_rules.forbidden_words_or_phrases ?? [])
        .map((r) => `${r.pattern} :: ${r.reason_vi}`)
        .join('\n')
    );
    setEditorOpen(true);
  };

  const handleSeedOneClick = async () => {
    setSeeding(true);
    try {
      const payload: UpsertStructureClinicInput = {
        ...SEED_IN_THE_BEST_INTERESTS_OF,
        status: 'draft',
        target_class_ids: [],
        assigned_student_ids: [],
        teacher_personal_note: '',
        student_personal_notes: {},
      };
      const saved = await structureClinicService.upsertClinic(teacherId, payload);
      setClinics((prev) => [saved, ...prev]);
      onNotify(
        'Đã nạp Phiếu mẫu ở trạng thái Nháp (chưa giao cho học sinh nào). Bấm "Sửa & Giao bài" để chọn lớp/học viên trước khi Công bố!',
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể nạp bài mẫu.',
        'error'
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleSyncLatestSeed = async (clinic: StructureClinicRecord) => {
    const seed = findMatchingSeedForClinic(clinic.target_structure);
    if (!seed) return;
    setSyncingClinicId(clinic.id);
    try {
      const updated = await structureClinicService.upsertClinic(teacherId, {
        id: clinic.id,
        title: clinic.title,
        target_structure: clinic.target_structure,
        track: clinic.track,
        cefr_or_band: seed.cefr_or_band,
        status: clinic.status,
        theory_guide: seed.theory_guide,
        practice_steps: seed.practice_steps,
        trap_rules: seed.trap_rules,
        target_class_ids: clinic.target_class_ids,
        assigned_student_ids: clinic.assigned_student_ids,
        teacher_personal_note: clinic.teacher_personal_note,
        student_personal_notes: clinic.student_personal_notes ?? {},
        due_at: clinic.due_at,
      });
      setClinics((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      onNotify(
        `Đã đồng bộ "${clinic.target_structure}" lên bản chuẩn mới nhất (gồm Ngân hàng 12 câu Kiểm định Validity)!`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể đồng bộ bản chuẩn mới nhất.',
        'error'
      );
    } finally {
      setSyncingClinicId(null);
    }
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim() || !draft.target_structure.trim()) {
      onNotify('Vui lòng nhập Tiêu đề và Cụm cấu trúc mục tiêu.', 'error');
      return;
    }

    const hasRecipients =
      (draft.target_class_ids ?? []).length > 0 ||
      (draft.assigned_student_ids ?? []).length > 0;
    if (draft.status === 'published' && !hasRecipients) {
      onNotify(
        'Vui lòng chọn ít nhất 1 Lớp hoặc 1 Học viên cụ thể trước khi Công bố! Nếu chưa muốn giao cho ai, hãy chọn Trạng thái "Bản nháp".',
        'error'
      );
      return;
    }

    const sanitizedPersonalNotes: Record<string, string> = {};
    for (const [sid, note] of Object.entries(draft.student_personal_notes ?? {})) {
      const trimmed = note.trim();
      if (trimmed) sanitizedPersonalNotes[sid] = trimmed;
    }

    const parsedForbidden = forbiddenWordsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [pattern, ...rest] = line.split('::');
        return {
          pattern: (pattern ?? '').trim(),
          reason_vi:
            rest.join('::').trim() ||
            `Không dùng "${(pattern ?? '').trim()}" để tránh lặp nghĩa với cấu trúc mục tiêu.`,
        };
      })
      .filter((x) => x.pattern.length > 0);

    setSavingDraft(true);
    try {
      const saved = await structureClinicService.upsertClinic(teacherId, {
        ...draft,
        student_personal_notes: sanitizedPersonalNotes,
        due_at: toIsoFromLocalInput(dueLocalInput),
        trap_rules: {
          ...draft.trap_rules,
          must_include_any:
            draft.trap_rules.must_include_any.length > 0
              ? draft.trap_rules.must_include_any
              : [draft.target_structure.trim()],
          forbidden_words_or_phrases: parsedForbidden,
        },
      });
      setClinics((prev) => {
        const exists = prev.some((c) => c.id === saved.id);
        return exists
          ? prev.map((c) => (c.id === saved.id ? saved : c))
          : [saved, ...prev];
      });
      setEditorOpen(false);
      onNotify('Đã lưu Phiếu Củng Cố Cấu Trúc!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi lưu phiếu.', 'error');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleQuickImportParseAndSave = async () => {
    const parsed = parseQuickClinicInput(quickImportRaw);
    if (!parsed.ok) {
      setQuickImportError(parsed.error);
      return;
    }
    setQuickImportError(null);
    setSavingDraft(true);
    try {
      const hasClassScope = selectedClassId !== 'all';
      const saved = await structureClinicService.upsertClinic(teacherId, {
        ...parsed.draft,
        status: hasClassScope ? parsed.draft.status : 'draft',
        target_class_ids: hasClassScope ? [selectedClassId] : [],
        assigned_student_ids: hasClassScope ? parsed.draft.assigned_student_ids : [],
      });
      setClinics((prev) => [saved, ...prev]);
      setQuickImportOpen(false);
      setQuickImportRaw('');
      onNotify(
        hasClassScope
          ? 'Đã nhập nhanh và xuất bản Phiếu Cấu trúc cho lớp đang chọn!'
          : 'Đã nhập nhanh thành Bản nháp (chưa giao cho ai). Hãy chọn lớp/học viên trước khi Công bố!',
        'success'
      );
    } catch (err) {
      setQuickImportError(
        err instanceof Error ? err.message : 'Không thể lưu phiếu vừa nhập.'
      );
    } finally {
      setSavingDraft(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await structureClinicService.deleteClinic(deleteTarget.id);
      setClinics((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      onNotify('Đã xóa Phiếu Cấu trúc.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi khi xóa.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleCopyZaloInvite = async (clinic: StructureClinicRecord) => {
    const recipientParts: string[] = [];
    for (const cid of clinic.target_class_ids ?? []) {
      const cls = activeClasses.find((c) => c.id === cid);
      if (cls) recipientParts.push(`Lớp ${cls.name}`);
    }
    for (const sid of clinic.assigned_student_ids ?? []) {
      const stu = studentMap.get(sid);
      if (stu) recipientParts.push(stu.name);
    }
    const text = buildClinicZaloInviteMessage({
      clinicId: clinic.id,
      clinicTitle: clinic.title,
      targetStructure: clinic.target_structure,
      recipientLabel:
        recipientParts.length > 0 ? recipientParts.join(', ') : 'Chưa chỉ định học viên/lớp',
      personalNote: clinic.teacher_personal_note,
      dueAt: clinic.due_at,
    });
    try {
      await navigator.clipboard.writeText(text);
      onNotify('Đã copy Link & Lời dặn gửi Zalo!', 'success');
    } catch {
      onNotify('Trình duyệt không cho phép copy tự động.', 'error');
    }
  };

  const handleGradeSubmit = async (status: ClinicSubmissionWorkflowStatus) => {
    if (!activeSub) return;
    setSavingGrade(true);
    try {
      const updated = await structureClinicService.gradeSubmission(activeSub.id, {
        workflowStatus: status,
        teacherFeedback,
        sentenceCorrections,
      });
      setSubmissions((prev) =>
        prev.map((s) => (s.id === updated.id ? updated : s))
      );
      const clinicObj = clinics.find((c) => c.id === updated.clinic_id);
      const clinicSummary =
        teacherFeedback.trim() ||
        (status === 'needs_redo'
          ? 'Thầy/cô đã chấm & yêu cầu em sửa lại câu Chặng 4.'
          : 'Thầy/cô đã chấm & duyệt Phiếu Khám Cấu Trúc.');
      void feedbackReceiptService
        .notifyStudentOfTeacherFeedback({
          studentId: updated.student_id,
          moduleType: 'structure_clinic',
          sourceId: updated.clinic_id,
          containerId: updated.clinic_id,
          sectionKey: updated.id,
          title: clinicObj
            ? `${clinicObj.target_structure} (${clinicObj.title})`
            : 'Phòng khám Cấu trúc',
          summaryPreview: clinicSummary,
          requiresRedo: status === 'needs_redo',
        })
        .catch(() => {});
      onGradingChanged?.();
      onNotify(
        status === 'needs_redo'
          ? 'Đã gửi yêu cầu sửa lại câu Chặng 4 cho học sinh.'
          : 'Đã duyệt hoàn thành Phiếu Cấu trúc!',
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không lưu được nhận xét.',
        'error'
      );
    } finally {
      setSavingGrade(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Banner & Actions */}
      <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-fc-success text-white flex items-center justify-center shadow-xs">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[var(--fc-ui-text)]">
              Phòng khám Cấu trúc &amp; Đặt câu (Sentence &amp; Structure Clinic)
            </h2>
            <p className="text-xs text-fc-muted">
              Giải thích trực quan X-Ray → Lắp khung câu → Sửa câu bẫy → Tự đặt câu thực chiến 0đ AI.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedOneClick()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-fc-success hover:bg-fc-success-ink text-white text-xs font-bold shadow-xs disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {seeding ? 'Đang nạp...' : 'Nạp bài mẫu: be in the (best) interests of'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setQuickImportError(null);
              setQuickImportOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-fc-workspace hover:bg-fc-divider text-fc-text text-xs font-bold"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>Nhập nhanh Markdown/JSON</span>
          </button>

          <button
            type="button"
            onClick={() => openEditorWithInput(createEmptyClinicDraft())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Tạo Phiếu mới</span>
          </button>
        </div>
      </div>

      {/* Sub-view switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSubView('library')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
            subView === 'library'
              ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
              : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
          }`}
        >
          <Stethoscope className="w-3.5 h-3.5" />
          <span>Thư viện Phiếu &amp; Giao bài ({filteredClinics.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubView('grading')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
            subView === 'grading'
              ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
              : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          <span>Chấm bài Học sinh nộp ({submissions.length})</span>
          {pendingSubmissions.length > 0 ? (
            <span className="px-1.5 py-0.5 rounded-full bg-fc-mark text-fc-text text-[10px] font-extrabold">
              {pendingSubmissions.length}
            </span>
          ) : null}
        </button>
      </div>

      {loading ? (
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-xs text-fc-muted">
          Đang tải danh sách Phiếu Cấu trúc...
        </div>
      ) : subView === 'library' ? (
        filteredClinics.length === 0 ? (
          <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center space-y-3">
            <Stethoscope className="w-9 h-9 text-fc-success mx-auto" />
            <div className="text-sm font-bold text-fc-text">
              Chưa có Phiếu Củng Cố Cấu Trúc nào
            </div>
            <p className="text-xs text-fc-muted max-w-md mx-auto">
              Bấm nút <b>&quot;Nạp bài mẫu: be in the (best) interests of&quot;</b> ngay phía trên để có sẵn trọn bộ giáo án 4 chặng chất lượng cao chỉ với 1 click!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredClinics.map((clinic) => {
              const subsForClinic = submissions.filter((s) => s.clinic_id === clinic.id);
              const pendingForClinic = subsForClinic.filter(
                (s) => s.workflow_status === 'submitted_pending'
              ).length;
              const targetNames: string[] = [];
              for (const cid of clinic.target_class_ids ?? []) {
                const cls = activeClasses.find((c) => c.id === cid);
                if (cls) targetNames.push(`Lớp ${cls.name}`);
              }
              for (const sid of clinic.assigned_student_ids ?? []) {
                const stu = studentMap.get(sid);
                if (stu) targetNames.push(stu.name);
              }
              const trackMeta = TRACK_META[clinic.track] ?? TRACK_META.general;

              return (
                <div
                  key={clinic.id}
                  className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-2xs"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${trackMeta.badgeClass}`}
                        >
                          {trackMeta.shortLabel}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-fc-success-bg text-fc-success-ink border border-fc-success/30 text-[11px] font-bold">
                          {clinic.cefr_or_band}
                        </span>
                      </div>
                      {pendingForClinic > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] text-[11px] font-bold">
                          {pendingForClinic} bài chờ duyệt
                        </span>
                      ) : null}
                    </div>

                    <div>
                      <h3 className="text-sm sm:text-base font-extrabold text-[var(--fc-ui-text)]">
                        {clinic.title}
                      </h3>
                      <div className="text-xs font-mono font-bold text-[var(--fc-study-primary)] mt-0.5">
                        Cụm trọng tâm: {clinic.target_structure}
                      </div>
                    </div>

                    <p className="text-xs text-fc-muted line-clamp-2">
                      {clinic.theory_guide.core_meaning_vi}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-fc-muted">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-fc-workspace font-semibold">
                        <Users className="w-3 h-3" />
                        {targetNames.length > 0
                          ? targetNames.join(', ')
                          : 'Chưa giao (Không HS nào thấy)'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-fc-workspace">
                        {clinic.theory_guide.formulas.length} công thức ·{' '}
                        {clinic.practice_steps.production_prompts.length} câu tự viết
                      </span>
                      {clinic.due_at ? (
                        <span className="px-2 py-0.5 rounded bg-fc-workspace">
                          Hạn: {formatDateVi(clinic.due_at)}
                        </span>
                      ) : null}
                    </div>

                    {clinic.teacher_personal_note ? (
                      <div className="p-2.5 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 text-[11px] text-[var(--fc-study-pending)] flex items-start gap-1.5">
                        <MessageSquareHeart className="w-3.5 h-3.5 text-[var(--fc-study-pending)] shrink-0 mt-0.5" />
                        <span className="line-clamp-2">
                          {clinic.teacher_personal_note}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-fc-divider">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CopyStudentLinkButton
                        target={{ kind: 'structure_clinic', clinicId: clinic.id }}
                        title={clinic.title}
                        dueAt={clinic.due_at}
                        isDraft={clinic.status !== 'published'}
                        variant="compact"
                        testId={`copy-clinic-link-${clinic.id}`}
                        onNotify={onNotify}
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopyZaloInvite(clinic)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--fc-study-success-bg)] hover:bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/25 text-xs font-bold"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy link &amp; lời dặn gửi Zalo</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {findMatchingSeedForClinic(clinic.target_structure) ? (
                        <button
                          type="button"
                          disabled={syncingClinicId === clinic.id}
                          onClick={() => void handleSyncLatestSeed(clinic)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-fc-success-bg hover:bg-fc-success/15 text-fc-success-ink border border-fc-success/30 text-xs font-bold disabled:opacity-50"
                          title="Cập nhật bộ 12 câu Kiểm định Validity & quy tắc bắt bẫy mới nhất lên Supabase"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              syncingClinicId === clinic.id ? 'animate-spin' : ''
                            }`}
                          />
                          <span>Đồng bộ Bản chuẩn mới nhất</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => openEditorWithInput(clinic, clinic.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-fc-workspace hover:bg-fc-divider text-fc-text text-xs font-bold"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Sửa &amp; Giao HS</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(clinic)}
                        className="p-1.5 rounded-xl bg-[var(--fc-study-error-bg)] hover:bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]"
                        title="Xóa phiếu"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* ===================== GRADING SUBVIEW ===================== */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-4 bg-white border border-[var(--fc-ui-divider)] rounded-2xl overflow-hidden shadow-2xs">
            <div className="p-3 bg-[var(--fc-study-workspace)] border-b border-[var(--fc-ui-divider)] text-xs font-bold text-fc-text">
              Danh sách bài nộp ({submissions.length})
            </div>
            <div className="divide-y divide-fc-divider max-h-[68vh] overflow-y-auto clean-scroll">
              {submissions.length === 0 ? (
                <div className="p-6 text-center text-xs text-fc-muted">
                  Chưa có học sinh nào nộp Phiếu Cấu trúc.
                </div>
              ) : (
                submissions.map((sub) => {
                  const stu = studentMap.get(sub.student_id);
                  const cl = clinicMap.get(sub.clinic_id);
                  const stMeta = PROGRESS_STATUS_META[sub.workflow_status];
                  const active = activeSub?.id === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setSelectedSubId(sub.id)}
                      className={`w-full text-left p-3.5 transition-colors ${
                        active ? 'bg-[var(--fc-study-selected)]/70' : 'hover:bg-[var(--fc-study-workspace)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--fc-ui-text)] truncate">
                            {stu?.name ?? 'Học sinh'}
                          </div>
                          <div className="text-[11px] text-fc-muted truncate">
                            {cl?.target_structure ?? 'Phiếu Cấu trúc'}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${stMeta.badgeClass}`}
                        >
                          {stMeta.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-1.5 text-[10px] text-fc-muted">
                        <span>
                          Bài tập: {sub.guided_score_correct}/{sub.guided_score_total}
                        </span>
                        <span>•</span>
                        <span>{sub.student_sentences?.length ?? 0} câu tự viết</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-8">
            {!activeSub ? (
              <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-xs text-fc-muted">
                Chọn 1 bài nộp ở cột bên trái để duyệt các câu học sinh tự đặt.
              </div>
            ) : (
              <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fc-divider pb-3">
                  <div>
                    <div className="text-sm font-extrabold text-[var(--fc-ui-text)]">
                      {studentMap.get(activeSub.student_id)?.name ?? 'Học sinh'} ·{' '}
                      {clinicMap.get(activeSub.clinic_id)?.target_structure ?? ''}
                    </div>
                    <div className="text-xs text-fc-muted mt-0.5">
                      Concept Check: {activeSub.concept_check_passed ? 'Đạt' : 'Chưa'} · Bài tập Chặng 2-3:{' '}
                      {activeSub.guided_score_correct}/{activeSub.guided_score_total}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    <span className="px-2 py-1 rounded-lg bg-fc-workspace text-fc-text inline-flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Chặn Paste: {activeSub.anti_cheat_telemetry?.blocked_paste_count ?? 0} · Rời tab:{' '}
                      {activeSub.anti_cheat_telemetry?.tab_switch_count ?? 0} · Gõ:{' '}
                      {activeSub.anti_cheat_telemetry?.typing_seconds ?? 0}s
                    </span>
                  </div>
                </div>

                {/* Adaptive Concept Gate Telemetry (Stage 1) */}
                {(() => {
                  const gateStats = (
                    activeSub.guided_answers as Record<string, unknown> | undefined
                  )?.concept_gate_telemetry as ConceptGateTelemetry | undefined;
                  if (!gateStats) return null;
                  return (
                    <div className="rounded-xl bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] p-3 text-xs space-y-1.5">
                      <div className="font-bold text-[var(--fc-ui-text)] flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Chẩn đoán Cổng Kiểm định Chặng 1: {gateStats.total_attempts} lượt trả lời ·{' '}
                          {gateStats.total_mistakes} lỗi
                        </span>
                        {gateStats.failed_constructs.length > 0 ? (
                          <span className="px-2 py-0.5 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] text-[11px]">
                            Vướng: {gateStats.failed_constructs.join(', ')}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] text-[11px]">
                            Pass 100% ngay lần đầu
                          </span>
                        )}
                      </div>
                      {gateStats.mistakes_log.length > 0 ? (
                        <details className="text-[11px] text-fc-text">
                          <summary className="cursor-pointer font-semibold text-[var(--fc-study-primary)]">
                            Xem {gateStats.mistakes_log.length} phương án sai học sinh đã chọn
                          </summary>
                          <ul className="mt-1.5 space-y-1 pl-4 list-disc">
                            {gateStats.mistakes_log.map((m, mIdx) => (
                              <li key={`${m.question_id}-${mIdx}`}>
                                <b>[{m.construct_id}]</b> &quot;{m.chosen_option_text}&quot; —{' '}
                                {m.diagnostic_vi}
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                    </div>
                  );
                })()}

                {/* Student Production Sentences */}
                <div className="space-y-3">
                  {(activeSub.student_sentences ?? []).map((entry, idx) => {
                    const corr = sentenceCorrections[idx] ?? {
                      prompt_id: entry.prompt_id,
                      verdict: 'great' as ClinicSentenceReviewVerdict,
                      comment_vi: '',
                      upgraded_sentence: '',
                    };
                    return (
                      <div
                        key={entry.prompt_id}
                        className="rounded-xl border border-[var(--fc-ui-divider)] p-3.5 space-y-2.5 bg-[var(--fc-study-workspace)]/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-[var(--fc-study-primary)]">
                            Câu #{idx + 1} · {entry.prompt_label || entry.prompt_id}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                            {(entry.revealed_scaffold_hints?.length ?? 0) === 0 ? (
                              <span
                                title="Học sinh không mở gợi ý tiếng Anh nào cho đề này"
                                className="px-2 py-0.5 rounded bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/25"
                              >
                                Tự nhớ 100% từ vựng (0 gợi ý)
                              </span>
                            ) : (
                              <span
                                title={`Đã mở xem: ${(entry.revealed_scaffold_hints ?? []).join(', ')}`}
                                className="px-2 py-0.5 rounded bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)]"
                              >
                                Đã xem {entry.revealed_scaffold_hints?.length ?? 0} gợi ý:{' '}
                                {(entry.revealed_scaffold_hints ?? []).join(', ')}
                              </span>
                            )}
                            {entry.trap_warnings_triggered > 0 ? (
                              <span className="px-2 py-0.5 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]">
                                Máy nhắc bẫy {entry.trap_warnings_triggered} lần · Tự sửa:{' '}
                                {entry.self_fixed_traps}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]">
                                Sạch bẫy từ lần đầu
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="p-3 rounded-xl bg-white border border-[var(--fc-ui-divider)] text-sm font-semibold text-[var(--fc-ui-text)]">
                          {entry.sentence}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-fc-muted mb-1">
                              Đánh giá ý &amp; độ tự nhiên
                            </label>
                            <select
                              value={corr.verdict}
                              onChange={(e) => {
                                const nextVerdict = e.target
                                  .value as ClinicSentenceReviewVerdict;
                                setSentenceCorrections((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, verdict: nextVerdict } : c
                                  )
                                );
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-xs bg-white font-semibold"
                            >
                              <option value="great">✅ Chuẩn &amp; tự nhiên</option>
                              <option value="needs_polish">💡 Cần chỉnh tự nhiên hơn</option>
                              <option value="wrong">❌ Lỗi nghĩa / Sai logic</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-fc-muted mb-1">
                              Góp ý riêng cho câu này
                            </label>
                            <input
                              type="text"
                              value={corr.comment_vi}
                              onChange={(e) => {
                                const v = e.target.value;
                                setSentenceCorrections((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, comment_vi: v } : c
                                  )
                                );
                              }}
                              placeholder="VD: Ý hay, đổi chữ staff thành employees..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-xs bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-fc-muted mb-1">
                              Câu gợi ý Band cao hơn
                            </label>
                            <input
                              type="text"
                              value={corr.upgraded_sentence ?? ''}
                              onChange={(e) => {
                                const v = e.target.value;
                                setSentenceCorrections((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, upgraded_sentence: v } : c
                                  )
                                );
                              }}
                              placeholder="Tùy chọn..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-xs bg-white"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div>
                  <label className="block text-xs font-bold text-fc-text mb-1">
                    Nhận xét tổng kết cho học sinh
                  </label>
                  <textarea
                    rows={2}
                    value={teacherFeedback}
                    onChange={(e) => setTeacherFeedback(e.target.value)}
                    placeholder="Khen ngợi sự tiến bộ hoặc dặn dò thêm..."
                    className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
                  />
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-fc-divider">
                  <button
                    type="button"
                    disabled={savingGrade}
                    onClick={() => void handleGradeSubmit('needs_redo')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-pending-bg)] hover:bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/30 text-xs font-bold disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Yêu cầu sửa lại (Redo)</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingGrade}
                    onClick={() => void handleGradeSubmit('completed')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs font-bold disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Duyệt hoàn thành</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== MODAL: VISUAL EDITOR & ASSIGN ===================== */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={draft.id ? 'Chỉnh sửa & Giao Phiếu Cấu trúc' : 'Tạo Phiếu Củng Cố Cấu Trúc mới'}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={(e) => void handleSaveDraft(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Tiêu đề Phiếu *
              </label>
              <input
                type="text"
                required
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Cấu trúc / Cụm từ trọng tâm *
              </label>
              <input
                type="text"
                required
                value={draft.target_structure}
                onChange={(e) =>
                  setDraft({ ...draft, target_structure: e.target.value })
                }
                placeholder="VD: be in the (best) interests of"
                className="w-full px-3 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Hệ đào tạo
              </label>
              <select
                value={draft.track}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    track: e.target.value as StructureClinicTrack,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs bg-white"
              >
                <option value="ielts">IELTS</option>
                <option value="toeic">TOEIC</option>
                <option value="thptqg">THPT Quốc gia</option>
                <option value="communication">Giao tiếp</option>
                <option value="general">Tổng quát</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Trình độ / Band
              </label>
              <input
                type="text"
                value={draft.cefr_or_band}
                onChange={(e) =>
                  setDraft({ ...draft, cefr_or_band: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Trạng thái
              </label>
              <select
                value={draft.status}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    status: e.target.value as UpsertStructureClinicInput['status'],
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs bg-white"
              >
                <option value="published">Công bố giao ngay</option>
                <option value="draft">Bản nháp</option>
                <option value="archived">Lưu trữ</option>
              </select>
            </div>
          </div>

          {/* Theory Core */}
          <div className="rounded-2xl bg-[var(--fc-study-selected)]/50 border border-[var(--fc-study-selected-border)] p-3.5 space-y-2.5">
            <div className="text-xs font-extrabold text-[var(--fc-study-primary)]">
              Chặng 1 · Phương trình Nghĩa &amp; Công thức
            </div>
            <div>
              <label className="block text-[11px] font-bold text-fc-text mb-1">
                Phương trình Nghĩa cốt lõi (Tiếng Việt)
              </label>
              <input
                type="text"
                value={draft.theory_guide.core_meaning_vi}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    theory_guide: {
                      ...draft.theory_guide,
                      core_meaning_vi: e.target.value,
                    },
                  })
                }
                placeholder="VD: be in the (best) interests of [Ai đó] = mang lại lợi ích tốt nhất cho ai..."
                className="w-full px-3 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs bg-white"
              />
            </div>

            {draft.theory_guide.formulas[0] ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-fc-text mb-1">
                    Công thức chính
                  </label>
                  <input
                    type="text"
                    value={draft.theory_guide.formulas[0].formula_pattern}
                    onChange={(e) => {
                      const nextFormulas: ClinicFormulaCard[] =
                        draft.theory_guide.formulas.map((f, i) =>
                          i === 0 ? { ...f, formula_pattern: e.target.value } : f
                        );
                      setDraft({
                        ...draft,
                        theory_guide: {
                          ...draft.theory_guide,
                          formulas: nextFormulas,
                        },
                      });
                    }}
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-xs font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-fc-text mb-1">
                    Ví dụ tiếng Anh chuẩn
                  </label>
                  <input
                    type="text"
                    value={draft.theory_guide.formulas[0].good_example_en}
                    onChange={(e) => {
                      const nextFormulas: ClinicFormulaCard[] =
                        draft.theory_guide.formulas.map((f, i) =>
                          i === 0 ? { ...f, good_example_en: e.target.value } : f
                        );
                      setDraft({
                        ...draft,
                        theory_guide: {
                          ...draft.theory_guide,
                          formulas: nextFormulas,
                        },
                      });
                    }}
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-xs bg-white"
                  />
                </div>
              </div>
            ) : null}

            {/* X-Ray mistakes editable + Teacher Ink Style Config */}
            {draft.theory_guide.xray_mistakes.length > 0 ? (
              <div className="space-y-2.5 pt-2 border-t border-[var(--fc-study-selected-border)]/70">
                {draft.theory_guide.xray_mistakes.map((xItem, xIdx) => (
                  <div
                    key={xItem.id || `xray-edit-${xIdx}`}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 rounded-xl bg-white/75 border border-fc-selected-border p-2.5"
                  >
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-bold text-[var(--fc-study-error)] mb-1">
                        Câu mắc lỗi X-Ray #{xIdx + 1} (Sai)
                      </label>
                      <input
                        type="text"
                        value={xItem.wrong_sentence}
                        onChange={(e) => {
                          const nextX: ClinicXrayMistake[] =
                            draft.theory_guide.xray_mistakes.map((x, i) =>
                              i === xIdx ? { ...x, wrong_sentence: e.target.value } : x
                            );
                          setDraft({
                            ...draft,
                            theory_guide: {
                              ...draft.theory_guide,
                              xray_mistakes: nextX,
                            },
                          });
                        }}
                        className="w-full px-3 py-1.5 rounded-lg border border-[var(--fc-study-error)]/25 text-xs bg-white"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-bold text-[var(--fc-study-success-ink)] mb-1">
                        Câu sửa chuẩn #{xIdx + 1} (Đúng)
                      </label>
                      <input
                        type="text"
                        value={xItem.fixed_sentence}
                        onChange={(e) => {
                          const nextX: ClinicXrayMistake[] =
                            draft.theory_guide.xray_mistakes.map((x, i) =>
                              i === xIdx ? { ...x, fixed_sentence: e.target.value } : x
                            );
                          setDraft({
                            ...draft,
                            theory_guide: {
                              ...draft.theory_guide,
                              xray_mistakes: nextX,
                            },
                          });
                        }}
                        className="w-full px-3 py-1.5 rounded-lg border border-[var(--fc-study-success)]/25 text-xs bg-white"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-bold text-[var(--fc-study-primary)] mb-1">
                        Kiểu nét mực X-Ray
                      </label>
                      <select
                        value={xItem.ink_style ?? 'auto'}
                        onChange={(e) => {
                          const val = e.target.value as ClinicXrayInkStyleSetting;
                          const nextX: ClinicXrayMistake[] =
                            draft.theory_guide.xray_mistakes.map((x, i) =>
                              i === xIdx ? { ...x, ink_style: val } : x
                            );
                          setDraft({
                            ...draft,
                            theory_guide: {
                              ...draft.theory_guide,
                              xray_mistakes: nextX,
                            },
                          });
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--fc-study-selected-border)] text-xs bg-white font-semibold text-fc-text"
                      >
                        <option value="auto">Tự động thông minh theo loại lỗi (Mặc định)</option>
                        <option value="strike">Gạch xóa — Từ thừa / Lặp nghĩa</option>
                        <option value="circle">Khoanh tròn — Sai từ / Dạng từ</option>
                        <option value="wavy">Gạch lượn sóng — Sai cấu trúc / Bị động</option>
                        <option value="box">Đóng khung — Nhấn trọng tâm</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {/* Stage 3: A/B/C/D Error Doctor Editor */}
          <div className="rounded-2xl bg-[var(--fc-study-error-bg)]/45 border border-[var(--fc-study-error)]/25 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-[var(--fc-study-error)]">
                  Chặng 3 · Bác sĩ Bắt bệnh (Chọn lỗi A/B/C/D &amp; Gõ cụm sửa)
                </div>
                <p className="text-[11px] text-[var(--fc-study-error)] mt-0.5">
                  Đánh dấu 4 vị trí ngay trong câu bằng cú pháp <code>[A: ...]</code> <code>[B: ...]</code> <code>[C: ...]</code> <code>[D: ...]</code> và nhập các cụm sửa đúng cách nhau bởi dấu <code>/</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const newItem: ClinicErrorFixItem = {
                    id: `ef-${Date.now().toString(36)}`,
                    wrong_sentence: '',
                    marked_sentence: '[A: ...] [B: ...] [C: ...] [D: ...].',
                    sentence_parts: parseMarkedErrorSentence(
                      '[A: ...] [B: ...] [C: ...] [D: ...].'
                    ),
                    error_option: 'C',
                    accepted_replacements: [],
                    subtle_hint_vi: '',
                    trap_hint_vi: '',
                    reference_answers: [],
                    explanation_vi: '',
                  };
                  setDraft({
                    ...draft,
                    practice_steps: {
                      ...draft.practice_steps,
                      error_fixes: [...draft.practice_steps.error_fixes, newItem],
                    },
                  });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[var(--fc-study-error)]/25 text-[11px] font-bold text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm câu bệnh</span>
              </button>
            </div>

            {draft.practice_steps.error_fixes.length === 0 ? (
              <div className="text-xs text-fc-muted bg-white/80 rounded-xl border border-fc-error/30 p-3">
                Chưa có câu bệnh nào cho Chặng 3. Bấm <b>+ Thêm câu bệnh</b> hoặc dùng mẫu A/B/C/D bên trên.
              </div>
            ) : (
              <div className="space-y-2.5">
                {draft.practice_steps.error_fixes.map((ef, efIdx) => {
                  const markupVal =
                    ef.marked_sentence ??
                    (ef.sentence_parts?.length
                      ? serializeErrorSentenceParts(ef.sentence_parts)
                      : ef.wrong_sentence);
                  const parsedPreview = parseMarkedErrorSentence(markupVal).filter(
                    (p) => Boolean(p.option)
                  );

                  const updateEf = (patch: Partial<ClinicErrorFixItem>) => {
                    const nextFixes = draft.practice_steps.error_fixes.map((item, i) =>
                      i === efIdx ? { ...item, ...patch } : item
                    );
                    setDraft({
                      ...draft,
                      practice_steps: {
                        ...draft.practice_steps,
                        error_fixes: nextFixes,
                      },
                    });
                  };

                  return (
                    <div
                      key={ef.id || `ef-edit-${efIdx}`}
                      className="rounded-xl bg-white border border-[var(--fc-study-error)]/25 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-[var(--fc-study-error)]">
                          Câu bệnh #{efIdx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextFixes = draft.practice_steps.error_fixes.filter(
                              (_, i) => i !== efIdx
                            );
                            setDraft({
                              ...draft,
                              practice_steps: {
                                ...draft.practice_steps,
                                error_fixes: nextFixes,
                              },
                            });
                          }}
                          className="p-1 text-fc-muted hover:text-[var(--fc-study-error)] rounded"
                          title="Xóa câu này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-fc-text mb-1">
                          Câu có đánh dấu [A: ...] [B: ...] [C: ...] [D: ...]
                        </label>
                        <input
                          type="text"
                          value={markupVal}
                          onChange={(e) => {
                            const nextMarkup = e.target.value;
                            const nextParts = parseMarkedErrorSentence(nextMarkup);
                            const nextWrong = stripErrorSentenceMarkup(nextMarkup);
                            const firstAccepted = ef.accepted_replacements?.[0] ?? '';
                            const errOpt = ef.error_option ?? 'C';
                            updateEf({
                              marked_sentence: nextMarkup,
                              sentence_parts: nextParts,
                              wrong_sentence: nextWrong,
                              reference_answers:
                                nextParts.length > 0 && firstAccepted
                                  ? [
                                      buildReconstructedErrorFixSentence(
                                        nextParts,
                                        errOpt,
                                        firstAccepted
                                      ),
                                    ]
                                  : ef.reference_answers,
                            });
                          }}
                          placeholder="[A: It is] in [B: the best interests] of [C: students to be given] more [D: career advice]."
                          className="w-full px-3 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-xs bg-white font-mono"
                        />
                        {parsedPreview.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {parsedPreview.map((p) => (
                              <span
                                key={`${ef.id}-pv-${p.option}`}
                                className={`px-2 py-0.5 rounded text-[10.5px] font-semibold border ${
                                  ef.error_option === p.option
                                    ? 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/35 text-[var(--fc-study-error)]'
                                    : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)] text-fc-text'
                                }`}
                              >
                                <b>{p.option}:</b> {p.text}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-bold text-[var(--fc-study-error)] mb-1">
                            Vị trí chứa lỗi *
                          </label>
                          <select
                            value={ef.error_option ?? 'C'}
                            onChange={(e) => {
                              const nextOpt = e.target.value as ClinicErrorOptionKey;
                              const nextParts = parseMarkedErrorSentence(markupVal);
                              const firstAccepted = ef.accepted_replacements?.[0] ?? '';
                              updateEf({
                                error_option: nextOpt,
                                reference_answers:
                                  nextParts.length > 0 && firstAccepted
                                    ? [
                                        buildReconstructedErrorFixSentence(
                                          nextParts,
                                          nextOpt,
                                          firstAccepted
                                        ),
                                      ]
                                    : ef.reference_answers,
                              });
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--fc-study-error)]/25 text-xs bg-white font-bold text-[var(--fc-ui-text)]"
                          >
                            <option value="A">Đáp án lỗi: A</option>
                            <option value="B">Đáp án lỗi: B</option>
                            <option value="C">Đáp án lỗi: C</option>
                            <option value="D">Đáp án lỗi: D</option>
                          </select>
                        </div>

                        <div className="sm:col-span-9">
                          <label className="block text-[11px] font-bold text-[var(--fc-study-success-ink)] mb-1">
                            Các cụm sửa được chấp nhận (cách nhau bằng dấu <code>/</code>)
                          </label>
                          <input
                            type="text"
                            value={(ef.accepted_replacements ?? []).join(' / ')}
                            onChange={(e) => {
                              const list = e.target.value
                                .split('/')
                                .map((s) => s.trim())
                                .filter(Boolean);
                              const nextParts = parseMarkedErrorSentence(markupVal);
                              const errOpt = ef.error_option ?? 'C';
                              updateEf({
                                accepted_replacements: list,
                                reference_answers:
                                  nextParts.length > 0 && list[0]
                                    ? [
                                        buildReconstructedErrorFixSentence(
                                          nextParts,
                                          errOpt,
                                          list[0]
                                        ),
                                      ]
                                    : ef.reference_answers,
                              });
                            }}
                            placeholder="schools to give / schools to give students / universities to provide"
                            className="w-full px-3 py-1.5 rounded-lg border border-[var(--fc-study-success)]/25 text-xs bg-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-bold text-[var(--fc-study-pending)] mb-1">
                            Gợi ý tư duy ẩn (Không lộ vị trí A–D hay đáp án)
                          </label>
                          <input
                            type="text"
                            value={ef.subtle_hint_vi ?? ef.trap_hint_vi ?? ''}
                            onChange={(e) =>
                              updateEf({
                                subtle_hint_vi: e.target.value,
                                trap_hint_vi: e.target.value,
                              })
                            }
                            placeholder="Hãy kiểm tra chủ thể sau 'of' đang ở thể chủ động hay bị động..."
                            className="w-full px-3 py-1.5 rounded-lg border border-[var(--fc-study-pending)]/25 text-xs bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-fc-text mb-1">
                            Giải thích sau khi HS làm xong
                          </label>
                          <input
                            type="text"
                            value={ef.explanation_vi}
                            onChange={(e) =>
                              updateEf({ explanation_vi: e.target.value })
                            }
                            placeholder="Giải thích ngắn gọn bản chất lỗi..."
                            className="w-full px-3 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-xs bg-white"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Stage 4 first production prompt + Trap rules */}
          <div className="rounded-2xl bg-[var(--fc-study-pending-bg)]/50 border border-[var(--fc-study-pending)]/25 p-3.5 space-y-2.5">
            <div className="text-xs font-extrabold text-[var(--fc-study-pending)]">
              Chặng 4 · Đề Tự đặt câu &amp; Quy tắc bắt bẫy tự động (0đ AI)
            </div>
            {draft.practice_steps.production_prompts[0] ? (
              <div>
                <label className="block text-[11px] font-bold text-fc-text mb-1">
                  Đề bài tự đặt câu #1 (Tiếng Việt)
                </label>
                <input
                  type="text"
                  value={draft.practice_steps.production_prompts[0].context_vi}
                  onChange={(e) => {
                    const nextP: ClinicProductionPrompt[] =
                      draft.practice_steps.production_prompts.map((p, i) =>
                        i === 0 ? { ...p, context_vi: e.target.value } : p
                      );
                    setDraft({
                      ...draft,
                      practice_steps: {
                        ...draft.practice_steps,
                        production_prompts: nextP,
                      },
                    });
                  }}
                  className="w-full px-3 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-xs bg-white"
                />
              </div>
            ) : null}

            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 font-semibold text-fc-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.trap_rules.forbid_double_be_verb}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      trap_rules: {
                        ...draft.trap_rules,
                        forbid_double_be_verb: e.target.checked,
                      },
                    })
                  }
                />
                <span>Chặn lỗi thừa 2 động từ to be (is ... is)</span>
              </label>

              <label className="inline-flex items-center gap-1.5 font-semibold text-fc-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.trap_rules.forbid_passive_infinitive}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      trap_rules: {
                        ...draft.trap_rules,
                        forbid_passive_infinitive: e.target.checked,
                      },
                    })
                  }
                />
                <span>Nhắc tránh bị động gượng (to be + V3/ed)</span>
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-fc-text mb-1">
                Từ/Cụm cấm lặp nghĩa (mỗi dòng 1 mục dạng: <code>cụm từ :: lời nhắc</code>)
              </label>
              <textarea
                rows={2}
                value={forbiddenWordsText}
                onChange={(e) => setForbiddenWordsText(e.target.value)}
                placeholder="beneficial :: Cụm này đã có nghĩa có lợi rồi, bỏ 'beneficial' đi nhé!"
                className="w-full px-3 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-xs bg-white font-mono"
              />
            </div>
          </div>

          {/* Target Classes & Individual Students + Personal Note + Due Date */}
          <div className="rounded-2xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-fc-text">
                Giao bài &amp; Lời nhắn động viên cá nhân hóa
              </div>
              <div
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                  draftRecipientSummary.hasRecipients
                    ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25'
                    : draft.status === 'published'
                    ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25'
                    : 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/25'
                }`}
              >
                {draftRecipientSummary.hasRecipients
                  ? `Sẽ giao cho: ${draftRecipientSummary.text}`
                  : draftRecipientSummary.text}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-fc-text mb-1">
                Lời nhắn chung cho bài (dùng cho cả lớp hoặc khi không nhập lời nhắn riêng từng HS)
              </label>
              <textarea
                rows={2}
                value={draft.teacher_personal_note ?? ''}
                onChange={(e) =>
                  setDraft({ ...draft, teacher_personal_note: e.target.value })
                }
                placeholder="VD: Cả lớp luyện kỹ 4 chặng và chú ý phần X-Ray trước khi viết câu..."
                className="w-full px-3 py-1.5 rounded-xl border border-[var(--fc-ui-divider)] text-xs bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] font-bold text-fc-text mb-1">
                  Giao theo Lớp (bắt buộc chọn Lớp hoặc Học viên trước khi Công bố)
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {activeClasses.map((cls) => {
                    const checked = draft.target_class_ids.includes(cls.id);
                    return (
                      <button
                        key={cls.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            target_class_ids: checked
                              ? prev.target_class_ids.filter((id) => id !== cls.id)
                              : [...prev.target_class_ids, cls.id],
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                          checked
                            ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                            : 'bg-white text-fc-text border-[var(--fc-ui-divider)]'
                        }`}
                      >
                        {cls.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold text-fc-text mb-1">
                  Giao đích danh 1 hoặc nhiều Học viên
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {realStudents.map((stu) => {
                    const checked = draft.assigned_student_ids.includes(stu.id);
                    const clsName = studentPrimaryClassMap.get(stu.id);
                    return (
                      <button
                        key={stu.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            assigned_student_ids: checked
                              ? prev.assigned_student_ids.filter((id) => id !== stu.id)
                              : [...prev.assigned_student_ids, stu.id],
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                          checked
                            ? 'bg-fc-success text-white border-fc-success'
                            : 'bg-white text-fc-text border-[var(--fc-ui-divider)]'
                        }`}
                      >
                        {stu.name}
                        {clsName ? ` (${clsName})` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {(draft.assigned_student_ids ?? []).length > 0 ? (
              <div className="space-y-2 pt-2 border-t border-[var(--fc-ui-divider)]">
                <div className="text-[11px] font-extrabold text-fc-success-ink">
                  Lời nhắn riêng theo từng Học viên (chỉ học sinh đó nhìn thấy, không lộ sang bạn khác)
                </div>
                <div className="space-y-2">
                  {draft.assigned_student_ids.map((sid) => {
                    const stu = studentMap.get(sid);
                    if (!stu) return null;
                    return (
                      <div key={`pnote-${sid}`} className="bg-white rounded-xl border border-fc-success/30 p-2.5 space-y-1">
                        <label className="block text-[11px] font-bold text-fc-text">
                          Lời nhắn chỉ gửi riêng {stu.name}
                        </label>
                        <input
                          type="text"
                          value={draft.student_personal_notes?.[sid] ?? ''}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              student_personal_notes: {
                                ...(prev.student_personal_notes ?? {}),
                                [sid]: e.target.value,
                              },
                            }))
                          }
                          placeholder={`VD: Thầy gửi riêng cho ${stu.name}: Em sửa lỗi Writing hôm trước nhé!`}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-xs bg-[var(--fc-study-workspace)] focus:bg-white"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div>
              <div className="text-[11px] font-bold text-fc-text mb-1">
                Hạn hoàn thành
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                {DUE_DATE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setDueLocalInput(computeDueDateLocalValue(p.id))}
                    className="px-2 py-1 rounded-lg bg-white border border-[var(--fc-ui-divider)] text-[11px] font-semibold text-fc-text hover:border-[var(--fc-study-primary)]/45"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <input
                type="datetime-local"
                value={dueLocalInput}
                onChange={(e) => setDueLocalInput(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-[var(--fc-ui-divider)] text-xs bg-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-fc-divider">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="px-4 py-2 rounded-xl bg-fc-workspace text-fc-text text-xs font-bold"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={savingDraft}
              className="px-5 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold disabled:opacity-50"
            >
              {savingDraft ? 'Đang lưu...' : 'Lưu Phiếu Cấu trúc'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ===================== MODAL: QUICK IMPORT MARKDOWN/JSON ===================== */}
      <Modal
        open={quickImportOpen}
        onClose={() => setQuickImportOpen(false)}
        title="Nhập nhanh Phiếu Cấu trúc bằng Markdown / JSON (10 giây)"
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-3">
          <div className="rounded-xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fc-ui-text)]">
            <span>
              Dán Prompt chuẩn gửi ChatGPT/Gemini để tạo giáo án 4 chặng cho bất kỳ cấu trúc nào, rồi dán JSON kết quả vào ô dưới:
            </span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(CLINIC_AI_PROMPT_TEMPLATE);
                  onNotify('Đã copy Prompt mẫu tạo bài Phòng khám Cấu trúc!', 'success');
                } catch {
                  onNotify('Không copy được tự động.', 'error');
                }
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] text-white font-bold hover:bg-[var(--fc-study-hover)]"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Prompt AI mẫu</span>
            </button>
          </div>

          <div className="rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] p-3 text-[11.5px] text-fc-text space-y-1">
            <div className="font-bold text-[var(--fc-ui-text)]">
              Cú pháp soạn nhanh Chặng 3 (Markdown 1 dòng):
            </div>
            <div className="font-mono text-[11px] text-[var(--fc-ui-text)] bg-white border border-[var(--fc-ui-divider)] rounded-lg p-2 overflow-x-auto whitespace-nowrap">
              Lỗi: [A: It is] in [B: the best interests] of [C: students to be given] more [D: career advice]. | Đáp án: C | Sửa: schools to give / universities to provide | Gợi ý: Kiểm tra thể chủ động sau &apos;of&apos;. | Giải thích: Sau &apos;of&apos; dùng chủ thể + to V chủ động.
            </div>
          </div>

          <textarea
            rows={10}
            value={quickImportRaw}
            onChange={(e) => {
              setQuickImportRaw(e.target.value);
              setQuickImportError(null);
            }}
            placeholder={`Dán JSON (hoặc Markdown ngắn gồm # Tiêu đề, Cấu trúc: ..., Nghĩa: ..., Công thức: ..., Ví dụ: ...) vào đây...`}
            className="w-full px-3 py-2.5 rounded-xl border border-fc-control text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]/30"
          />

          {quickImportError ? (
            <div className="p-2.5 rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-xs text-[var(--fc-study-error)] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{quickImportError}</span>
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setQuickImportOpen(false)}
              className="px-4 py-2 rounded-xl bg-fc-workspace text-fc-text text-xs font-bold"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={savingDraft}
              onClick={() => void handleQuickImportParseAndSave()}
              className="px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold disabled:opacity-50"
            >
              {savingDraft ? 'Đang nhập...' : 'Phân tích & Xuất bản Phiếu'}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa Phiếu Cấu trúc?"
        message={`Bạn có chắc muốn xóa "${deleteTarget?.title ?? ''}"? Mọi bài tập và lịch sử nộp liên quan sẽ bị xóa theo.`}
        confirmLabel="Xóa phiếu"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
};
