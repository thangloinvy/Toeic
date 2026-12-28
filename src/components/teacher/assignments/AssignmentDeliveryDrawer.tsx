import { examAudienceIndex } from '../../../utils/studentDelivery';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Link2,
  Loader2,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { buildStudentExamLink } from '../../../utils/routing';
import { copyTextToClipboard } from '../../../utils/studentAssignmentLinks';
import { normalizeVietnameseText } from '../../../services/audioUrlService';
import {
  isTestStudentAccount,
  type AssignmentRecord,
  type ContentDistributionInput,
  type ContentDistributionRecord,
  type QuestionRecord,
  type WorkspaceSnapshot,
} from '../../../types';
import {
  DELIVERY_MODE_PRESETS,
  buildAssignmentPreflightCheck,
  computeClassSelectedCount,
  getExistingRecipientSets,
  loadClassDeliveryPreset,
  saveClassDeliveryPreset,
  type AnswerRevealPolicy,
  type DeliveryModePresetId,
} from '../../../utils/assignmentDeliveryModel';
import {
  buildWeeklyWorkloadGrid,
  formatDeliveryFooterSummary,
  formatQuickDuePreset,
  formatVietnameseDateTimeShort,
  getActiveDuePresetDays,
  resolveDeliveryButtonLabel,
  resolveEffectiveDeliveryRecipients,
  validateDeliverySchedule,
} from '../../../utils/worksheetDeliveryModel';

interface AssignmentDeliveryDrawerProps {
  open: boolean;
  onClose: () => void;
  assignment: AssignmentRecord;
  questions: readonly QuestionRecord[];
  workspace: WorkspaceSnapshot;
  existingWaves: readonly ContentDistributionRecord[];
  onPublishWave: (input: ContentDistributionInput) => Promise<ContentDistributionRecord>;
  onEditQuestion?: (questionIndex: number) => void;
  onOpenProgress?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AssignmentDeliveryDrawer: React.FC<AssignmentDeliveryDrawerProps> = ({
  open,
  onClose,
  assignment,
  questions,
  workspace,
  existingWaves,
  onPublishWave,
  onEditQuestion,
  onOpenProgress,
  onNotify,
}) => {
  const drawerId = useId();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [search, setSearch] = useState('');
  const [recipientFilter, setRecipientFilter] = useState<'all' | 'unassigned'>('all');
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [excludedStudentIds, setExcludedStudentIds] = useState<string[]>([]);
  const [expandedClassIds, setExpandedClassIds] = useState<Set<string>>(() => new Set());
  const [confirmRedelivery, setConfirmRedelivery] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<'now' | 'later'>('now');
  const [publishAtLocal, setPublishAtLocal] = useState('');
  const [dueAtLocal, setDueAtLocal] = useState(() => formatQuickDuePreset(3));
  const [allowLateSubmit, setAllowLateSubmit] = useState(true);
  const [autoCloseAtDue, setAutoCloseAtDue] = useState(false);
  const [modePreset, setModePreset] = useState<DeliveryModePresetId>('homework');
  const [maxAttempts, setMaxAttempts] = useState(2);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(assignment.time_limit_minutes || 15);
  const [allowPause, setAllowPause] = useState(true);
  const [answerRevealPolicy, setAnswerRevealPolicy] = useState<AnswerRevealPolicy>('after_submit');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showCheckDetails, setShowCheckDetails] = useState(false);
  const [waveLabel, setWaveLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<{
    wave: ContentDistributionRecord;
    count: number;
    audienceSummary: string;
    isScheduled: boolean;
  } | null>(null);

  const classes = workspace.classes ?? [];
  const classMembers = workspace.classMembers ?? [];
  const students = workspace.students ?? [];
  const activeClasses = useMemo(() => classes.filter((c) => !c.is_archived), [classes]);
  const realStudents = useMemo(
    () => students.filter((s) => !isTestStudentAccount(s)),
    [students]
  );

  const { alreadyAssignedIds, completedStudentIds } = useMemo(() => {
    const result = getExistingRecipientSets(assignment, workspace.submissions, classMembers, students);
    const deadlines = examAudienceIndex(workspace).get(assignment.id);
    if (deadlines) {
      result.alreadyAssignedIds = new Set(realStudents.filter(s => deadlines.has(s.id)).map(s => s.id));
    }
    return result;
  }, [assignment, workspace, classMembers, students, realStudents]);

  const initKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      initKeyRef.current = null;
      return;
    }
    const key = `${assignment.id}`;
    if (initKeyRef.current === key) return;
    initKeyRef.current = key;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    setError('');
    setConfirmed(null);
    setSaving(false);
    setSearch('');
    setRecipientFilter('all');
    setConfirmRedelivery(false);
    setScheduleMode('now');
    setPublishAtLocal('');
    setDueAtLocal(formatQuickDuePreset(3));
    setExcludedStudentIds([]);
    setSelectedClassIds([]);
    setSelectedStudentIds([]);
    setExpandedClassIds(new Set());
    setShowAdvanced(false);
    setShowCheckDetails(false);
    setWaveLabel('');
    setNotes('');
    setLiveAnnouncement('');
    setTimeLimitMinutes(assignment.time_limit_minutes || 15);

    // Load last-used mode preset from the first target class (without pre-selecting already-assigned students!)
    const firstClassId = (assignment.target_class_ids ?? []).find((id) =>
      activeClasses.some((c) => c.id === id)
    );
    if (firstClassId) {
      const saved = loadClassDeliveryPreset(firstClassId);
      if (saved) {
        setModePreset(saved.mode);
        setAllowLateSubmit(saved.allowLateSubmit);
        setAutoCloseAtDue(saved.autoCloseAtDue);
        setMaxAttempts(saved.maxAttempts);
        setAllowPause(saved.allowPause);
        setAnswerRevealPolicy(saved.answerRevealPolicy);
        setTimeLimitMinutes(saved.timeLimitMinutes || assignment.time_limit_minutes || 15);
      }
    }

    window.requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }));
  }, [open, assignment.id, assignment.target_class_ids, assignment.time_limit_minutes, activeClasses]);

  // Restore focus & handle Escape cleanly
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (previousFocusRef.current?.isConnected) {
        window.requestAnimationFrame(() => previousFocusRef.current?.focus({ preventScroll: true }));
      }
    };
  }, [open, saving, onClose]);

  const applyModePreset = (id: DeliveryModePresetId) => {
    const preset = DELIVERY_MODE_PRESETS[id];
    setModePreset(id);
    setMaxAttempts(preset.maxAttempts);
    setAllowPause(preset.allowPause);
    setAnswerRevealPolicy(preset.answerRevealPolicy);
    setAllowLateSubmit(preset.allowLateSubmit);
    setAutoCloseAtDue(preset.autoCloseAtDue);
    if (preset.defaultDueDays !== null) {
      setDueAtLocal(formatQuickDuePreset(preset.defaultDueDays));
    } else {
      setDueAtLocal('');
    }
    setError('');
  };

  const effective = useMemo(
    () =>
      resolveEffectiveDeliveryRecipients({
        selectedClassIds,
        selectedStudentIds,
        excludedStudentIds,
        classes,
        classMembers,
        students,
      }),
    [selectedClassIds, selectedStudentIds, excludedStudentIds, classes, classMembers, students]
  );

  const preflight = useMemo(
    () =>
      buildAssignmentPreflightCheck({
        assignment,
        questions,
        recipientIds: effective.uniqueStudentIds,
        scheduleMode,
        publishAtLocal,
        dueAtLocal: dueAtLocal || null,
        alreadyAssignedIds,
        completedStudentIds,
      }),
    [
      assignment,
      questions,
      effective.uniqueStudentIds,
      scheduleMode,
      publishAtLocal,
      dueAtLocal,
      alreadyAssignedIds,
      completedStudentIds,
    ]
  );

  const contentBlockers = useMemo(
    () =>
      preflight.blockers.filter(
        (i) => i.id !== 'no-recipients' && i.id !== 'past-due-date' && i.id !== 'invalid-publish-date'
      ),
    [preflight.blockers]
  );
  const contentWarnings = useMemo(
    () => preflight.warnings.filter((w) => w.id === 'missing-explanation'),
    [preflight.warnings]
  );
  const hasContentBlockers = contentBlockers.length > 0;

  const scheduleCheck = useMemo(
    () =>
      validateDeliverySchedule({
        scheduleMode,
        publishAtLocal,
        dueAtLocal,
      }),
    [scheduleMode, publishAtLocal, dueAtLocal]
  );

  const activePresetDays = useMemo(() => getActiveDuePresetDays(dueAtLocal), [dueAtLocal]);

  const overlappingAssigned = useMemo(
    () =>
      effective.uniqueStudentIds
        .filter((id) => alreadyAssignedIds.has(id) || completedStudentIds.has(id))
        .map((id) => ({
          id,
          name: realStudents.find((s) => s.id === id)?.name ?? 'Học sinh',
          completed: completedStudentIds.has(id),
        })),
    [alreadyAssignedIds, completedStudentIds, effective.uniqueStudentIds, realStudents]
  );
  const needsRedeliveryConfirm = overlappingAssigned.length > 0;
  useEffect(() => {
    if (overlappingAssigned.length === 0) setConfirmRedelivery(false);
  }, [overlappingAssigned.length]);

  const unstartedToRemind = useMemo(
    () => overlappingAssigned.filter((s) => !s.completed),
    [overlappingAssigned]
  );

  const workload = useMemo(
    () => buildWeeklyWorkloadGrid(workspace, selectedClassIds),
    [workspace, selectedClassIds]
  );

  const normQuery = normalizeVietnameseText(search);
  const sortUnreceivedFirst = (list: typeof realStudents) =>
    [...list].sort((a, b) => {
      const aHas = alreadyAssignedIds.has(a.id) || completedStudentIds.has(a.id) ? 1 : 0;
      const bHas = alreadyAssignedIds.has(b.id) || completedStudentIds.has(b.id) ? 1 : 0;
      if (aHas !== bHas) return aHas - bHas;
      return a.name.localeCompare(b.name, 'vi');
    });

  const filteredClasses = useMemo(
    () =>
      activeClasses.filter((cls) => {
        const members = effective.perClassMembers.get(cls.id) ?? [];
        if (recipientFilter === 'unassigned') {
          if (!members.some((m) => !alreadyAssignedIds.has(m.id) && !completedStudentIds.has(m.id))) {
            return false;
          }
        }
        if (!normQuery) return true;
        if (normalizeVietnameseText(cls.name).includes(normQuery)) return true;
        return members.some((m) => normalizeVietnameseText(m.name).includes(normQuery));
      }),
    [activeClasses, alreadyAssignedIds, completedStudentIds, effective.perClassMembers, normQuery, recipientFilter]
  );

  const matchingSoloStudents = useMemo(() => {
    const base = realStudents.filter((s) =>
      normQuery
        ? normalizeVietnameseText(s.name).includes(normQuery)
        : !classMembers.some((m) => m.student_id === s.id)
    );
    const filtered =
      recipientFilter === 'unassigned'
        ? base.filter((s) => !alreadyAssignedIds.has(s.id) && !completedStudentIds.has(s.id))
        : base;
    return sortUnreceivedFirst(filtered);
  }, [alreadyAssignedIds, classMembers, completedStudentIds, normQuery, realStudents, recipientFilter]);

  const unreceivedTotalCount = useMemo(
    () => realStudents.filter((s) => !alreadyAssignedIds.has(s.id) && !completedStudentIds.has(s.id)).length,
    [alreadyAssignedIds, completedStudentIds, realStudents]
  );

  const toggleClass = (classId: string, className: string) => {
    setError('');
    setSelectedClassIds((prev) => {
      const exists = prev.includes(classId);
      setLiveAnnouncement(
        exists ? `Đã bỏ chọn lớp ${className}.` : `Đã chọn lớp ${className}.`
      );
      return exists ? prev.filter((id) => id !== classId) : [...prev, classId];
    });
  };

  const toggleStudentInClass = (classId: string, studentId: string, studentName: string) => {
    setError('');
    if (selectedClassIds.includes(classId)) {
      setExcludedStudentIds((prev) => {
        const excluded = prev.includes(studentId);
        setLiveAnnouncement(
          excluded ? `Đã đưa lại ${studentName} vào danh sách.` : `Đã loại ${studentName} khỏi đợt giao.`
        );
        return excluded ? prev.filter((id) => id !== studentId) : [...prev, studentId];
      });
    } else {
      setSelectedStudentIds((prev) => {
        const picked = prev.includes(studentId);
        setLiveAnnouncement(picked ? `Đã bỏ chọn ${studentName}.` : `Đã chọn ${studentName}.`);
        return picked ? prev.filter((id) => id !== studentId) : [...prev, studentId];
      });
    }
  };

  const selectAllUnreceived = () => {
    const ids = realStudents
      .filter((s) => !alreadyAssignedIds.has(s.id) && !completedStudentIds.has(s.id))
      .map((s) => s.id);
    if (ids.length === 0) {
      onNotify('Tất cả học viên đều đã nhận đề này.', 'info');
      return;
    }
    setSelectedClassIds([]);
    setExcludedStudentIds([]);
    setSelectedStudentIds(ids);
    setConfirmRedelivery(false);
    setError('');
    setLiveAnnouncement(`Đã chọn ${ids.length} học sinh chưa nhận đề.`);
  };

  const applyLastWave = () => {
    const latest = existingWaves[0];
    if (!latest) return;
    setSelectedClassIds([...(latest.target_class_ids ?? [])]);
    setSelectedStudentIds([...(latest.assigned_student_ids ?? [])]);
    setExcludedStudentIds([...(latest.excluded_student_ids ?? [])]);
    setWaveLabel(`${latest.label} (Giao lại)`);
    setConfirmRedelivery(false);
    setError('');
    onNotify('Đã điền sẵn lựa chọn từ lượt giao gần nhất.', 'info');
  };

  const applyNotFinished = () => {
    const pending = realStudents
      .filter((s) => !completedStudentIds.has(s.id) && alreadyAssignedIds.has(s.id))
      .map((s) => s.id);
    if (pending.length === 0) {
      onNotify('Không có học viên nào còn nợ đề này.', 'info');
      return;
    }
    setSelectedClassIds([]);
    setExcludedStudentIds([]);
    setSelectedStudentIds(pending);
    setConfirmRedelivery(false);
    setError('');
    setWaveLabel(`Nhắc lại · ${pending.length} HS chưa xong`);
  };

  const singleStudentName =
    effective.uniqueStudentIds.length === 1
      ? realStudents.find((s) => s.id === effective.uniqueStudentIds[0])?.name ?? null
      : null;
  const ctaLabel = resolveDeliveryButtonLabel({
    studentCount: effective.uniqueStudentIds.length,
    classCount: effective.selectedActiveClassesCount,
    publishAtIso:
      scheduleMode === 'later' && publishAtLocal && scheduleCheck.valid
        ? new Date(publishAtLocal).toISOString()
        : null,
    singleStudentName,
    isRedelivery: needsRedeliveryConfirm,
  });

  const footerSummary = formatDeliveryFooterSummary({
    studentCount: effective.uniqueStudentIds.length,
    classCount: effective.selectedActiveClassesCount,
    dueAtLocal,
    publishAtLocal,
    scheduleMode,
  });

  const canSubmit =
    !saving &&
    preflight.canDeliver &&
    scheduleCheck.valid &&
    (!needsRedeliveryConfirm || confirmRedelivery);

  const examLink = buildStudentExamLink(assignment.code);

  const handleCopyReminder = () => {
    const names = unstartedToRemind.map((s) => s.name).join(', ');
    const dueText = dueAtLocal ? ` (hạn ${formatVietnameseDateTimeShort(dueAtLocal)})` : '';
    const msg = `Nhắc các em (${names}) hoàn thành đề "${assignment.title}" (${assignment.code})${dueText} trên Fluency Coach nhé:\n${examLink}`;
    void copyTextToClipboard(msg).then(() =>
      onNotify(`Đã chép lời nhắc Zalo cho ${unstartedToRemind.length} học sinh (không tạo đề trùng).`, 'success')
    );
  };

  const handleConfirm = async (asDraft: boolean) => {
    if (!asDraft) {
      if (hasContentBlockers) {
        setShowCheckDetails(true);
        setError('Vui lòng sửa các lỗi nội dung trước khi giao đề.');
        return;
      }
      if (effective.uniqueStudentIds.length === 0) {
        setError('Vui lòng chọn ít nhất 1 học viên nhận đề.');
        return;
      }
      if (!scheduleCheck.valid) {
        setError(scheduleCheck.firstError || 'Thời gian giao bài chưa hợp lệ.');
        return;
      }
      if (needsRedeliveryConfirm && !confirmRedelivery) {
        setError('Vui lòng tích xác nhận giao lại cho học sinh đã nhận đề.');
        return;
      }
    }
    if (asDraft && effective.uniqueStudentIds.length === 0) {
      setError('Chọn ít nhất 1 học viên để lưu nháp đợt giao.');
      return;
    }

    if (!Number.isInteger(maxAttempts) || maxAttempts < 0 || maxAttempts > 20 ||
        !Number.isInteger(timeLimitMinutes) || timeLimitMinutes < 1 || timeLimitMinutes > 240) {
      setError('Nhập số nguyên từ 0 đến 20 lượt và từ 1 đến 240 phút.');
      return;
    }
    if (answerRevealPolicy === 'after_due' && !dueAtLocal) {
      setError('Cần đặt hạn nộp để hiện đáp án sau hạn.');
      return;
    }
    const audienceSummary =
      effective.selectedActiveClassesCount > 0
        ? selectedClassIds
            .map((id) => activeClasses.find((c) => c.id === id)?.name)
            .filter(Boolean)
            .join(', ')
        : singleStudentName || `${effective.uniqueStudentIds.length} học sinh`;

    const modeMeta = DELIVERY_MODE_PRESETS[modePreset];
    const autoLabel =
      waveLabel.trim() || `${modeMeta.label} · ${audienceSummary}`;
    const rulesNote = [
      `Chế độ: ${modeMeta.label}`,
      `Tối đa ${maxAttempts === 0 ? '∞' : maxAttempts} lượt`,
      allowLateSubmit ? 'Cho nộp muộn' : 'Không nhận nộp muộn',
      autoCloseAtDue ? 'Tự đóng đúng hạn' : null,
      notes.trim() || null,
    ]
      .filter(Boolean)
      .join(' · ');

    const isScheduled =
      !asDraft &&
      scheduleMode === 'later' &&
      Boolean(publishAtLocal) &&
      new Date(publishAtLocal).getTime() > Date.now() + 60_000;

    setSaving(true);
    setError('');
    try {
      const saved = await onPublishWave({
        source_kind: 'assignment',
        source_id: assignment.id,
        target_class_ids: selectedClassIds,
        assigned_student_ids: selectedStudentIds,
        excluded_student_ids: excludedStudentIds,
        label: autoLabel,
        publish_at:
          scheduleMode === 'later' && publishAtLocal
            ? new Date(publishAtLocal).toISOString()
            : null,
        due_at: dueAtLocal ? new Date(dueAtLocal).toISOString() : null,
        status: asDraft ? 'draft' : 'published',
        notes: rulesNote,
        exam_rules: { maxAttempts, timeLimitMinutes, allowPause, answerRevealPolicy, allowLateSubmit, autoCloseAtDue },
      });

      for (const cid of selectedClassIds) {
        saveClassDeliveryPreset(cid, {
          mode: modePreset,
          allowLateSubmit,
          autoCloseAtDue,
          maxAttempts,
          allowPause,
          answerRevealPolicy,
          timeLimitMinutes,
        });
      }

      if (asDraft) {
        onNotify(`Đã lưu nháp lượt giao "${saved.label}".`, 'success');
        onClose();
        return;
      }

      setConfirmed({
        wave: saved,
        count: effective.uniqueStudentIds.length,
        audienceSummary,
        isScheduled,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể giao bài. Mọi lựa chọn vẫn được giữ nguyên — hãy thử lại.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Giao đề ${assignment.title}`}
      data-testid="assignment-delivery-drawer"
    >
      <div
        className="fixed inset-0 bg-fc-rail/30 backdrop-blur-[1px]"
        onClick={() => {
          if (!saving) onClose();
        }}
      />

      <aside className="relative z-10 flex h-dvh w-full max-w-[480px] flex-col border-l border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] shadow-2xl">
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {liveAnnouncement}
        </div>

        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-[var(--fc-ui-divider)] px-5 py-3.5">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-base font-bold text-[var(--fc-ui-text)]">
              {existingWaves.length > 0 || alreadyAssignedIds.size > 0 ? 'Giao thêm' : 'Giao bài'}
            </h2>
            <p className="truncate text-sm font-semibold text-[var(--fc-study-primary)]">
              {assignment.title}
            </p>
            <p className="text-xs text-[var(--fc-ui-muted)] tabular-nums">
              {assignment.code} · {questions.length} câu · {timeLimitMinutes} phút
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Đóng bảng giao bài"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {confirmed ? (
          <div
            className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-8 text-center"
            data-testid="assignment-delivery-success"
          >
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success)] animate-[fc-pop_360ms_cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none">
              {confirmed.isScheduled ? (
                <Clock className="w-8 h-8" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-9 h-9" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1">
              <h3 className="text-xl font-bold text-[var(--fc-ui-text)]">
                {confirmed.isScheduled
                  ? `Đã hẹn giờ giao cho ${confirmed.count} học sinh`
                  : `Đã giao cho ${confirmed.count} học sinh`}
              </h3>
              <p className="text-sm font-semibold text-[var(--fc-study-primary)]">
                {assignment.title}
              </p>
              <p className="text-xs text-[var(--fc-ui-muted)] tabular-nums">
                {confirmed.audienceSummary} · {questions.length} câu · {timeLimitMinutes} phút
              </p>
              {confirmed.wave.publish_at && confirmed.isScheduled ? (
                <p className="text-xs font-medium text-[var(--fc-study-primary)] tabular-nums">
                  Mở bài: {formatVietnameseDateTimeShort(confirmed.wave.publish_at)}
                </p>
              ) : null}
              {confirmed.wave.due_at ? (
                <p className="text-xs font-medium text-[var(--fc-ui-text)] tabular-nums">
                  Hạn nộp: {formatVietnameseDateTimeShort(confirmed.wave.due_at)}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  void copyTextToClipboard(examLink).then(() =>
                    onNotify(`Đã chép link đề ${assignment.code}.`, 'success')
                  );
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--fc-study-hover)]"
              >
                <Link2 className="w-4 h-4" aria-hidden="true" />
                <span>Sao chép link</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const dueText = confirmed.wave.due_at
                    ? ` (hạn ${formatVietnameseDateTimeShort(confirmed.wave.due_at)})`
                    : '';
                  const msg = `Em làm đề "${assignment.title}" (${assignment.code})${dueText} trên Fluency Coach nhé:\n${examLink}`;
                  void copyTextToClipboard(msg).then(() =>
                    onNotify('Đã chép lời mời Zalo.', 'success')
                  );
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-4 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Chép lời mời Zalo</span>
              </button>
            </div>
            {onOpenProgress ? (
              <button
                type="button"
                onClick={() => {
                  onOpenProgress();
                  onClose();
                }}
                className="mt-2 min-h-[44px] px-3 text-sm font-bold text-[var(--fc-study-primary)] hover:underline"
              >
                Xem tiến độ →
              </button>
            ) : null}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-3.5 space-y-4">
            {/* Compact 1-line content readiness check */}
            <div data-testid="assignment-preflight-panel">
              {hasContentBlockers || contentWarnings.length > 0 ? (
                <div
                  className={`rounded-xl border text-xs ${
                    hasContentBlockers
                      ? 'border-[var(--fc-study-error)]/30 bg-[var(--fc-study-error-bg)]/45'
                      : 'border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)]/45'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={hasContentBlockers || showCheckDetails}
                    onClick={() => setShowCheckDetails((v) => !v)}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 text-left font-semibold"
                  >
                    <span
                      className={`inline-flex items-center gap-1.5 ${
                        hasContentBlockers ? 'text-[var(--fc-study-error)]' : 'text-[var(--fc-study-pending)]'
                      }`}
                    >
                      {hasContentBlockers ? (
                        <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {hasContentBlockers
                          ? `${contentBlockers.length} lỗi nội dung cần sửa trước khi giao`
                          : `${contentWarnings.length} lưu ý nhỏ (vẫn giao được)`}
                      </span>
                    </span>
                    <span className="text-[11px] font-bold text-[var(--fc-study-primary)] shrink-0">
                      {hasContentBlockers || showCheckDetails ? 'Ẩn' : 'Chi tiết'}
                    </span>
                  </button>
                  {hasContentBlockers || showCheckDetails ? (
                    <div className="space-y-1.5 border-t border-[var(--fc-ui-divider)]/60 px-3 py-2">
                      {[...contentBlockers, ...contentWarnings].map((item) => (
                        <div key={item.id} className="flex items-center justify-between gap-2">
                          <span
                            className={
                              item.severity === 'blocker'
                                ? 'font-semibold text-[var(--fc-study-error)]'
                                : 'font-medium text-[var(--fc-study-pending)]'
                            }
                          >
                            {item.label}
                          </span>
                          {item.questionIndex !== undefined && onEditQuestion ? (
                            <button
                              type="button"
                              onClick={() => {
                                onEditQuestion(item.questionIndex!);
                                onClose();
                              }}
                              className="shrink-0 font-bold text-[var(--fc-study-primary)] hover:underline"
                            >
                              Đến câu {item.questionIndex + 1} →
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--fc-study-success-ink)]">
                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Nội dung đề sẵn sàng để giao</span>
                </div>
              )}
            </div>

            {/* 1. Người nhận */}
            <section aria-labelledby={`${drawerId}-sec-recipients`} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3
                  id={`${drawerId}-sec-recipients`}
                  className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-text)]"
                >
                  1. Người nhận
                </h3>
                <span className="text-xs font-bold text-[var(--fc-study-primary)] tabular-nums">
                  Đã chọn {effective.uniqueStudentIds.length} HS
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {alreadyAssignedIds.size > 0 || completedStudentIds.size > 0 ? (
                  <button
                    type="button"
                    aria-pressed={recipientFilter === 'unassigned'}
                    onClick={() =>
                      setRecipientFilter((prev) => (prev === 'unassigned' ? 'all' : 'unassigned'))
                    }
                    className={`min-h-[36px] rounded-full border px-2.5 text-xs font-semibold transition-colors ${
                      recipientFilter === 'unassigned'
                        ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                        : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]'
                    }`}
                  >
                    Chưa nhận ({unreceivedTotalCount})
                  </button>
                ) : null}
                {(alreadyAssignedIds.size > 0 || completedStudentIds.size > 0) && unreceivedTotalCount > 0 ? (
                  <button
                    type="button"
                    onClick={selectAllUnreceived}
                    className="min-h-[36px] rounded-full border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)]"
                  >
                    Chọn người chưa nhận
                  </button>
                ) : null}
                {existingWaves.length > 0 ? (
                  <button
                    type="button"
                    onClick={applyLastWave}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)]"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    Giống lần trước
                  </button>
                ) : null}
                {alreadyAssignedIds.size > 0 ? (
                  <button
                    type="button"
                    onClick={applyNotFinished}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)]"
                  >
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    HS chưa hoàn thành
                  </button>
                ) : null}
              </div>

              <label className="relative block">
                <Search className="w-4 h-4 text-[var(--fc-ui-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm lớp, học sinh..."
                  aria-label="Tìm lớp hoặc học sinh"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white pl-9 pr-3 text-sm"
                />
              </label>

              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {filteredClasses.map((cls) => {
                  const rawMembers = effective.perClassMembers.get(cls.id) ?? [];
                  const members = sortUnreceivedFirst(
                    recipientFilter === 'unassigned'
                      ? rawMembers.filter((m) => !alreadyAssignedIds.has(m.id) && !completedStudentIds.has(m.id))
                      : rawMembers
                  );
                  const checked = selectedClassIds.includes(cls.id);
                  const expanded = expandedClassIds.has(cls.id);
                  const countInfo = computeClassSelectedCount(
                    cls.id,
                    selectedClassIds,
                    selectedStudentIds,
                    excludedStudentIds,
                    classes,
                    classMembers,
                    students
                  );
                  const countText =
                    countInfo.selected > 0
                      ? `${countInfo.selected}/${countInfo.total} HS`
                      : `${countInfo.total} HS`;
                  const panelId = `${drawerId}-cls-panel-${cls.id}`;
                  return (
                    <div
                      key={cls.id}
                      className="rounded-xl border border-[var(--fc-ui-divider)] bg-white overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-1 pl-3 pr-1">
                        <label className="flex min-h-[44px] flex-1 min-w-0 items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            aria-label={`Chọn cả lớp ${cls.name} (${countInfo.total} học sinh)`}
                            onChange={() => toggleClass(cls.id, cls.name)}
                            className="h-4 w-4 shrink-0 rounded accent-[var(--fc-study-primary)]"
                          />
                          <span className="truncate text-sm font-semibold text-[var(--fc-ui-text)]">
                            {cls.name}
                          </span>
                        </label>
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-controls={panelId}
                          aria-label={`${expanded ? 'Thu gọn' : 'Mở rộng'} danh sách học sinh lớp ${cls.name} (${countText})`}
                          onClick={() =>
                            setExpandedClassIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(cls.id)) next.delete(cls.id);
                              else next.add(cls.id);
                              return next;
                            })
                          }
                          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)] tabular-nums"
                        >
                          <span>{countText}</span>
                          {expanded ? (
                            <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {expanded && members.length > 0 ? (
                        <div
                          id={panelId}
                          role="group"
                          aria-label={`Học viên lớp ${cls.name}`}
                          className="border-t border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/45 px-3 py-1.5 divide-y divide-[var(--fc-ui-divider)]/50"
                        >
                          {members.map((m) => {
                            const isOn = checked
                              ? !excludedStudentIds.includes(m.id)
                              : selectedStudentIds.includes(m.id);
                            return (
                              <label
                                key={m.id}
                                className="flex min-h-[44px] items-center justify-between gap-2 text-xs text-[var(--fc-ui-text)] cursor-pointer pl-3"
                              >
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={isOn}
                                    onChange={() => toggleStudentInClass(cls.id, m.id, m.name)}
                                    className="h-4 w-4 shrink-0 rounded accent-[var(--fc-study-primary)]"
                                  />
                                  <span className="truncate font-medium">{m.name}</span>
                                </span>
                                {completedStudentIds.has(m.id) ? (
                                  <span className="rounded-full bg-[var(--fc-study-success-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-success-ink)] shrink-0">
                                    Đã nộp
                                  </span>
                                ) : alreadyAssignedIds.has(m.id) ? (
                                  <span className="rounded-full bg-[var(--fc-study-pending-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-pending)] shrink-0">
                                    Đã giao · Chưa làm
                                  </span>
                                ) : null}
                              </label>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
                {matchingSoloStudents.length > 0 ? (
                  <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 py-1.5">
                    <div className="py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                      Học viên lẻ ({matchingSoloStudents.length})
                    </div>
                    <div className="divide-y divide-[var(--fc-ui-divider)]/50">
                      {matchingSoloStudents.map((stu) => (
                        <label key={stu.id} className="flex min-h-[44px] items-center justify-between gap-2 text-xs cursor-pointer">
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={selectedStudentIds.includes(stu.id)}
                              onChange={() => {
                                setError('');
                                setSelectedStudentIds((prev) => {
                                  const next = prev.includes(stu.id)
                                    ? prev.filter((id) => id !== stu.id)
                                    : [...prev, stu.id];
                                  setLiveAnnouncement(
                                    prev.includes(stu.id)
                                      ? `Đã bỏ chọn ${stu.name}.`
                                      : `Đã chọn ${stu.name}.`
                                  );
                                  return next;
                                });
                              }}
                              className="h-4 w-4 shrink-0 rounded accent-[var(--fc-study-primary)]"
                            />
                            <span className="truncate font-medium">{stu.name}</span>
                          </span>
                          {completedStudentIds.has(stu.id) ? (
                            <span className="rounded-full bg-[var(--fc-study-success-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-success-ink)] shrink-0">
                              Đã nộp
                            </span>
                          ) : alreadyAssignedIds.has(stu.id) ? (
                            <span className="rounded-full bg-[var(--fc-study-pending-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-pending)] shrink-0">
                              Đã giao · Chưa làm
                            </span>
                          ) : null}
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              {effective.duplicateCount > 0 ? (
                <p className="text-[11px] font-medium text-[var(--fc-study-primary)]">
                  Đã tự loại {effective.duplicateCount} lượt trùng — mỗi học sinh chỉ nhận đề 1 lần.
                </p>
              ) : null}
            </section>

            {/* 2. Thời gian */}
            <section
              aria-labelledby={`${drawerId}-sec-time`}
              className="space-y-2.5 border-t border-[var(--fc-ui-divider)] pt-4"
            >
              <h3
                id={`${drawerId}-sec-time`}
                className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-text)]"
              >
                2. Thời gian
              </h3>
              <div className="flex items-center gap-4 text-sm">
                <label className="inline-flex min-h-[44px] items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="radio"
                    name={`exam-sched-${drawerId}`}
                    checked={scheduleMode === 'now'}
                    onChange={() => {
                      setScheduleMode('now');
                      setError('');
                    }}
                    className="h-4 w-4 accent-[var(--fc-study-primary)]"
                  />
                  Giao ngay
                </label>
                <label className="inline-flex min-h-[44px] items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="radio"
                    name={`exam-sched-${drawerId}`}
                    checked={scheduleMode === 'later'}
                    onChange={() => {
                      setScheduleMode('later');
                      if (!publishAtLocal) setPublishAtLocal(formatQuickDuePreset(1));
                      setError('');
                    }}
                    className="h-4 w-4 accent-[var(--fc-study-primary)]"
                  />
                  Hẹn giờ
                </label>
              </div>
              {scheduleMode === 'later' ? (
                <label className="block text-xs font-semibold text-[var(--fc-ui-text)]">
                  <span className="flex items-center justify-between gap-2">
                    <span>Thời điểm mở đề</span>
                    {publishAtLocal ? (
                      <span className="font-bold text-[var(--fc-study-primary)] tabular-nums">
                        {formatVietnameseDateTimeShort(publishAtLocal)}
                      </span>
                    ) : null}
                  </span>
                  <input
                    type="datetime-local"
                    lang="vi-VN"
                    value={publishAtLocal}
                    aria-invalid={Boolean(scheduleCheck.publishError)}
                    onChange={(e) => {
                      setPublishAtLocal(e.target.value);
                      setError('');
                    }}
                    className={`mt-1 min-h-[44px] w-full rounded-xl border bg-white px-3 text-xs tabular-nums ${
                      scheduleCheck.publishError
                        ? 'border-[var(--fc-study-error)]'
                        : 'border-[var(--fc-ui-divider)]'
                    }`}
                  />
                  {scheduleCheck.publishError ? (
                    <span role="alert" className="mt-1 block text-[11px] font-semibold text-[var(--fc-study-error)]">
                      {scheduleCheck.publishError}
                    </span>
                  ) : null}
                </label>
              ) : null}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" aria-hidden="true" />
                    Hạn nộp
                  </span>
                  {dueAtLocal ? (
                    <span className="font-bold text-[var(--fc-study-primary)] tabular-nums">
                      {formatVietnameseDateTimeShort(dueAtLocal)}
                    </span>
                  ) : (
                    <span className="text-[var(--fc-ui-muted)]">Không giới hạn</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn nhanh hạn nộp">
                  {[
                    { label: 'Ngày mai', days: 1 },
                    { label: '3 ngày', days: 3 },
                    { label: '7 ngày', days: 7 },
                  ].map((p) => {
                    const active = activePresetDays === p.days;
                    return (
                      <button
                        key={p.days}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setDueAtLocal(formatQuickDuePreset(p.days));
                          setError('');
                        }}
                        className={`min-h-[44px] rounded-full border px-3 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                            : 'border-[var(--fc-ui-divider)] bg-white hover:border-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={!dueAtLocal}
                    onClick={() => {
                      setDueAtLocal('');
                      setError('');
                    }}
                    className={`min-h-[44px] rounded-full border px-3 text-xs font-medium ${
                      !dueAtLocal
                        ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] font-semibold'
                        : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)]'
                    }`}
                  >
                    Không GH
                  </button>
                </div>
                <input
                  type="datetime-local"
                  lang="vi-VN"
                  aria-label="Ngày giờ hạn nộp"
                  value={dueAtLocal}
                  aria-invalid={Boolean(scheduleCheck.dueError)}
                  onChange={(e) => {
                    setDueAtLocal(e.target.value);
                    setError('');
                  }}
                  className={`min-h-[44px] w-full rounded-xl border bg-white px-3 text-xs tabular-nums ${
                    scheduleCheck.dueError
                      ? 'border-[var(--fc-study-error)]'
                      : 'border-[var(--fc-ui-divider)]'
                  }`}
                />
                {scheduleCheck.dueError ? (
                  <p role="alert" className="text-[11px] font-semibold text-[var(--fc-study-error)]">
                    {scheduleCheck.dueError}
                  </p>
                ) : null}
              </div>

              {workload.some((c) => c.minutes > 0) ? (
                <div className="grid grid-cols-6 gap-1 text-center pt-1">
                  {workload.map((cell) => (
                    <div
                      key={cell.dateKey}
                      className={`rounded-lg border px-1 py-1 text-[10px] tabular-nums ${
                        cell.overloaded
                          ? 'border-[var(--fc-study-pending)]/40 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
                          : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)]'
                      }`}
                    >
                      <div className="font-bold text-[var(--fc-ui-text)]">{cell.dayLabel}</div>
                      <div>{cell.minutes > 0 ? `${cell.minutes}'` : '—'}</div>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>

            {/* 3. Tùy chọn */}
            <section
              aria-labelledby={`${drawerId}-sec-options`}
              className="space-y-2.5 border-t border-[var(--fc-ui-divider)] pt-4"
            >
              <h3
                id={`${drawerId}-sec-options`}
                className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-text)]"
              >
                3. Tùy chọn
              </h3>
              <div className="grid grid-cols-3 gap-1.5">
                {(['practice', 'homework', 'exam'] as DeliveryModePresetId[]).map((id) => {
                  const preset = DELIVERY_MODE_PRESETS[id];
                  const active = modePreset === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => applyModePreset(id)}
                      className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-2 text-center transition-colors ${
                        active
                          ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                          : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]'
                      }`}
                    >
                      <span className="text-base" aria-hidden="true">{preset.emoji}</span>
                      <span className="text-xs font-bold">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[var(--fc-ui-muted)]">
                {DELIVERY_MODE_PRESETS[modePreset].description}
              </p>

              <details
                open={showAdvanced}
                onToggle={(e) => setShowAdvanced((e.target as HTMLDetailsElement).open)}
                className="rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 py-2 text-xs space-y-2"
              >
                <summary className="min-h-[36px] flex items-center cursor-pointer font-semibold text-[var(--fc-ui-muted)]">
                  Cài đặt nâng cao
                </summary>
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <label className="font-semibold">
                    Số lần làm (0 = không GH)
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={maxAttempts}
                      onChange={(e) => setMaxAttempts(Math.max(0, Number(e.target.value) || 0))}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[var(--fc-ui-divider)] px-2 tabular-nums"
                    />
                  </label>
                  <label className="font-semibold">
                    Thời gian (phút)
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={timeLimitMinutes}
                      onChange={(e) => setTimeLimitMinutes(Math.max(1, Number(e.target.value) || 15))}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[var(--fc-ui-divider)] px-2 tabular-nums"
                    />
                  </label>
                </div>
                <label className="block font-semibold">
                  Hiện đáp án
                  <select
                    value={answerRevealPolicy}
                    onChange={(e) => setAnswerRevealPolicy(e.target.value as AnswerRevealPolicy)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2"
                  >
                    <option value="after_submit">Ngay sau khi nộp</option>
                    <option value="after_due">Sau khi hết hạn</option>
                    <option value="manual">Chỉ khi giáo viên cho phép</option>
                  </select>
                </label>
                <div className="flex flex-wrap gap-3 pt-1">
                  <label className="inline-flex min-h-[36px] items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowLateSubmit}
                      onChange={(e) => setAllowLateSubmit(e.target.checked)}
                    />
                    Cho phép nộp muộn
                  </label>
                  <label className="inline-flex min-h-[36px] items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoCloseAtDue}
                      onChange={(e) => setAutoCloseAtDue(e.target.checked)}
                    />
                    Tự động đóng đề
                  </label>
                  <label className="inline-flex min-h-[36px] items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowPause}
                      onChange={(e) => setAllowPause(e.target.checked)}
                    />
                    Cho tạm dừng
                  </label>
                </div>
                <input
                  type="text"
                  value={waveLabel}
                  onChange={(e) => setWaveLabel(e.target.value)}
                  placeholder="Nhãn đợt giao (tùy chọn)"
                  className="min-h-[40px] w-full rounded-lg border border-[var(--fc-ui-divider)] px-2.5"
                />
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Lời nhắn cho học sinh (tùy chọn)"
                  className="min-h-[40px] w-full rounded-lg border border-[var(--fc-ui-divider)] px-2.5"
                />
              </details>
            </section>
          </div>
        )}

        {!confirmed ? (
          <footer className="space-y-2.5 border-t border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-5 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.04)]">
            {needsRedeliveryConfirm ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fc-study-pending)]/40 bg-[var(--fc-study-pending-bg)]/60 p-2.5 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-[var(--fc-study-pending)]">
                    {overlappingAssigned.length === 1
                      ? `${overlappingAssigned[0].name} đã nhận đề này (${overlappingAssigned[0].completed ? 'Đã nộp' : 'Đã giao · Chưa làm'}).`
                      : `${overlappingAssigned.length} học sinh đã nhận đề này trước đó.`}
                  </p>
                  {unstartedToRemind.length > 0 ? (
                    <button
                      type="button"
                      onClick={handleCopyReminder}
                      className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[var(--fc-study-pending)]/40 bg-white px-2.5 text-[11px] font-bold text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]"
                    >
                      <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Nhắc Zalo</span>
                    </button>
                  ) : null}
                </div>
                <label className="flex items-center gap-2 font-medium text-[var(--fc-ui-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmRedelivery}
                    onChange={(e) => {
                      setConfirmRedelivery(e.target.checked);
                      setError('');
                    }}
                    className="h-4 w-4 shrink-0 rounded accent-[var(--fc-study-primary)]"
                  />
                  <span>
                    Tôi vẫn muốn giao lại (không nên tạo trùng nếu chỉ muốn nhắc làm)
                  </span>
                </label>
              </div>
            ) : null}

            {error ? (
              <div
                role="alert"
                aria-live="assertive"
                className="flex items-start gap-2 rounded-xl border border-[var(--fc-study-error)]/35 bg-[var(--fc-study-error-bg)] px-3 py-2 text-xs font-semibold text-[var(--fc-study-error)]"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="text-xs font-semibold text-[var(--fc-ui-muted)] tabular-nums truncate">
              {footerSummary}
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirm(true)}
                className="min-h-[44px] rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-3.5 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
              >
                Lưu nháp
              </button>
              <button
                type="button"
                disabled={!canSubmit}
                data-testid="assignment-delivery-confirm-btn"
                onClick={() => void handleConfirm(false)}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] px-4 text-sm font-bold text-white hover:bg-[var(--fc-study-hover)] disabled:opacity-45"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{ctaLabel}</span>
              </button>
            </div>
          </footer>
        ) : null}
      </aside>
    </div>
  );
};
