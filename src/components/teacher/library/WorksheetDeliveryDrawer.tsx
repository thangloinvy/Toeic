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
import {
  buildStudentAssignmentLink,
  copyTextToClipboard,
} from '../../../utils/studentAssignmentLinks';
import {
  isTestStudentAccount,
  type ContentDistributionInput,
  type ContentDistributionRecord,
  type ReadingActivityRecord,
  type ReadingBookRecord,
  type ReadingSectionRecord,
  type WorkspaceSnapshot,
} from '../../../types';
import {
  DELIVERY_STUDENT_STATUS_META,
  buildWeeklyWorkloadGrid,
  buildWorksheetPreflightCheck,
  computeWorksheetStudentStatuses,
  formatDeliveryFooterSummary,
  formatQuickDuePreset,
  formatVietnameseDateTimeShort,
  getActiveDuePresetDays,
  resolveDeliveryButtonLabel,
  resolveEffectiveDeliveryRecipients,
  validateDeliverySchedule,
  type DeliveryStudentStatus,
} from '../../../utils/worksheetDeliveryModel';
import { normalizeVietnameseText } from '../../../services/audioUrlService';

interface WorksheetDeliveryDrawerProps {
  open: boolean;
  onClose: () => void;
  book: ReadingBookRecord;
  sections: readonly ReadingSectionRecord[];
  activities: readonly ReadingActivityRecord[];
  workspace: WorkspaceSnapshot;
  existingWaves: readonly ContentDistributionRecord[];
  onPublishWave: (input: ContentDistributionInput) => Promise<ContentDistributionRecord>;
  onJumpToSection?: (sectionId: string) => void;
  onOpenTracker?: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const STATUS_BADGE_CLASS: Record<Exclude<DeliveryStudentStatus, 'none'>, string> = {
  scheduled: 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]',
  assigned_unstarted: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]',
  opened: 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]',
  submitted: 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]',
  needs_grading: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]',
  overdue: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]',
};

export const WorksheetDeliveryDrawer: React.FC<WorksheetDeliveryDrawerProps> = ({
  open,
  onClose,
  book,
  sections,
  activities,
  workspace,
  existingWaves,
  onPublishWave,
  onJumpToSection,
  onOpenTracker,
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
  const [waveLabel, setWaveLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showCheckDetails, setShowCheckDetails] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmedWave, setConfirmedWave] = useState<{
    wave: ContentDistributionRecord;
    recipientCount: number;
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

  const studentStatusMap = useMemo(
    () => computeWorksheetStudentStatuses(workspace, book, existingWaves),
    [workspace, book, existingWaves]
  );

  const initKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      initKeyRef.current = null;
      return;
    }
    const key = `${book.id}`;
    // Only reset drawer state when opening or switching to a different worksheet!
    // Workspace reloads after publish MUST NOT wipe `confirmedWave` or user selections.
    if (initKeyRef.current === key) return;
    initKeyRef.current = key;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    setError('');
    setConfirmedWave(null);
    setSaving(false);
    setSearch('');
    setRecipientFilter('all');
    setConfirmRedelivery(false);
    setScheduleMode('now');
    setPublishAtLocal('');
    setDueAtLocal(formatQuickDuePreset(3));
    setWaveLabel('');
    setNotes('');
    setShowAdvanced(false);
    setShowCheckDetails(false);
    setExcludedStudentIds([]);
    setSelectedClassIds([]);
    setSelectedStudentIds([]);
    setExpandedClassIds(new Set());
    setLiveAnnouncement('');

    // Focus search box cleanly on open without jumping scroll
    window.requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }));
  }, [open, book.id]);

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

  // Content-only preflight check (never scream red just because teacher hasn't picked recipients yet!)
  const preflight = useMemo(
    () =>
      buildWorksheetPreflightCheck({
        book,
        sections,
        activities,
        recipientCount: effective.uniqueStudentIds.length,
      }),
    [book, sections, activities, effective.uniqueStudentIds.length]
  );
  const contentErrors = useMemo(
    () => preflight.items.filter((i) => i.level === 'error' && i.id !== 'no-recipients'),
    [preflight.items]
  );
  const contentWarnings = useMemo(
    () => preflight.items.filter((i) => i.level === 'warning'),
    [preflight.items]
  );
  const hasContentErrors = contentErrors.length > 0;

  // Overlapping students who already received this worksheet
  const overlappingAssigned = useMemo(() => {
    return effective.uniqueStudentIds
      .map((id) => {
        const status = studentStatusMap.get(id);
        if (!status) return null;
        const name = realStudents.find((s) => s.id === id)?.name ?? 'Học sinh';
        return { id, name, status };
      })
      .filter((x): x is { id: string; name: string; status: Exclude<DeliveryStudentStatus, 'none'> } => Boolean(x));
  }, [effective.uniqueStudentIds, realStudents, studentStatusMap]);

  const needsRedeliveryConfirm = overlappingAssigned.length > 0;

  // Reset intentional re-delivery confirmation whenever selection shrinks/changes
  useEffect(() => {
    if (overlappingAssigned.length === 0) setConfirmRedelivery(false);
  }, [overlappingAssigned.length]);

  const unstartedAssignedToRemind = useMemo(
    () =>
      overlappingAssigned.filter(
        (s) => s.status === 'assigned_unstarted' || s.status === 'overdue'
      ),
    [overlappingAssigned]
  );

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

  const workload = useMemo(
    () => buildWeeklyWorkloadGrid(workspace, selectedClassIds),
    [workspace, selectedClassIds]
  );

  const normQuery = normalizeVietnameseText(search);
  const sortUnreceivedFirst = (list: typeof realStudents) =>
    [...list].sort((a, b) => {
      const aAssigned = studentStatusMap.has(a.id) ? 1 : 0;
      const bAssigned = studentStatusMap.has(b.id) ? 1 : 0;
      if (aAssigned !== bAssigned) return aAssigned - bAssigned;
      return a.name.localeCompare(b.name, 'vi');
    });

  const filteredClasses = useMemo(
    () =>
      activeClasses.filter((cls) => {
        const members = effective.perClassMembers.get(cls.id) ?? [];
        if (recipientFilter === 'unassigned') {
          const hasUnassigned = members.some((m) => !studentStatusMap.has(m.id));
          if (!hasUnassigned) return false;
        }
        if (!normQuery) return true;
        if (normalizeVietnameseText(cls.name).includes(normQuery)) return true;
        return members.some((m) => normalizeVietnameseText(m.name).includes(normQuery));
      }),
    [activeClasses, effective.perClassMembers, normQuery, recipientFilter, studentStatusMap]
  );

  const standaloneStudents = useMemo(() => {
    const base = !normQuery
      ? realStudents.filter((s) => !classMembers.some((m) => m.student_id === s.id))
      : realStudents.filter((s) => normalizeVietnameseText(s.name).includes(normQuery));
    const filtered =
      recipientFilter === 'unassigned' ? base.filter((s) => !studentStatusMap.has(s.id)) : base;
    return sortUnreceivedFirst(filtered);
  }, [classMembers, normQuery, realStudents, recipientFilter, studentStatusMap]);

  const unreceivedTotalCount = useMemo(
    () => realStudents.filter((s) => !studentStatusMap.has(s.id)).length,
    [realStudents, studentStatusMap]
  );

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
    effective.uniqueStudentIds.length > 0 &&
    !hasContentErrors &&
    scheduleCheck.valid &&
    (!needsRedeliveryConfirm || confirmRedelivery);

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
    const classPicked = selectedClassIds.includes(classId);
    if (classPicked) {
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
    const ids = realStudents.filter((s) => !studentStatusMap.has(s.id)).map((s) => s.id);
    if (ids.length === 0) {
      onNotify('Tất cả học viên đều đã nhận phiếu này.', 'info');
      return;
    }
    setSelectedClassIds([]);
    setExcludedStudentIds([]);
    setSelectedStudentIds(ids);
    setConfirmRedelivery(false);
    setError('');
    setLiveAnnouncement(`Đã chọn ${ids.length} học sinh chưa nhận bài.`);
  };

  const applyLastWavePreset = () => {
    const latest = existingWaves[0];
    if (!latest) return;
    setSelectedClassIds([...(latest.target_class_ids ?? [])]);
    setSelectedStudentIds([...(latest.assigned_student_ids ?? [])]);
    setExcludedStudentIds([...(latest.excluded_student_ids ?? [])]);
    setWaveLabel(`${latest.label} (Giao lại)`);
    setNotes(latest.notes ?? '');
    setConfirmRedelivery(false);
    setError('');
    onNotify('Đã điền sẵn lựa chọn từ đợt giao gần nhất.', 'info');
  };

  const applyUnfinishedPreset = () => {
    const unfinished = realStudents
      .filter((s) => {
        const st = studentStatusMap.get(s.id);
        return st === 'assigned_unstarted' || st === 'opened' || st === 'overdue';
      })
      .map((s) => s.id);
    if (unfinished.length === 0) {
      onNotify('Không có học viên cần nhắc trong dữ liệu hiện có.', 'info');
      return;
    }
    setSelectedClassIds([]);
    setExcludedStudentIds([]);
    setSelectedStudentIds(unfinished);
    setConfirmRedelivery(false);
    setError('');
    setWaveLabel(`Nhắc lại · ${unfinished.length} HS chưa xong`);
  };

  const studentLink = buildStudentAssignmentLink({
    kind: 'text_worksheet',
    worksheetId: book.id,
  });

  const handleCopyReminder = () => {
    const names = unstartedAssignedToRemind.map((s) => s.name).join(', ');
    const dueText = dueAtLocal ? ` (hạn ${formatVietnameseDateTimeShort(dueAtLocal)})` : '';
    const msg = `Nhắc các em (${names}) hoàn thành bài "${book.title}"${dueText} trên Fluency Coach nhé:\n${studentLink}`;
    void copyTextToClipboard(msg).then(() =>
      onNotify(`Đã chép lời nhắc Zalo cho ${unstartedAssignedToRemind.length} học sinh (không tạo bài trùng).`, 'success')
    );
  };

  const handleSubmit = async (saveAsDraft: boolean) => {
    if (effective.uniqueStudentIds.length === 0) {
      setError('Vui lòng chọn ít nhất 1 học viên nhận bài.');
      return;
    }
    if (!saveAsDraft) {
      if (hasContentErrors) {
        setShowCheckDetails(true);
        setError('Hãy thêm ít nhất 1 phần bài tập và 1 câu hỏi trước khi giao.');
        return;
      }
      if (!scheduleCheck.valid) {
        setError(scheduleCheck.firstError || 'Thời gian giao bài chưa hợp lệ.');
        return;
      }
      if (needsRedeliveryConfirm && !confirmRedelivery) {
        setError('Vui lòng tích xác nhận giao lại cho học sinh đã nhận bài.');
        return;
      }
    }

    const audienceSummary =
      effective.selectedActiveClassesCount > 0
        ? [
            ...selectedClassIds
              .map((id) => activeClasses.find((c) => c.id === id)?.name)
              .filter(Boolean),
            selectedStudentIds.length > 0 ? `+${selectedStudentIds.length} HS lẻ` : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : singleStudentName || `${effective.uniqueStudentIds.length} học sinh`;

    const autoLabel =
      waveLabel.trim() || `${audienceSummary} · ${effective.uniqueStudentIds.length} HS`;
    const isScheduled =
      !saveAsDraft &&
      scheduleMode === 'later' &&
      Boolean(publishAtLocal) &&
      new Date(publishAtLocal).getTime() > Date.now() + 60_000;

    setSaving(true);
    setError('');
    try {
      const saved = await onPublishWave({
        source_kind: 'worksheet',
        source_id: book.id,
        target_class_ids: selectedClassIds,
        assigned_student_ids: selectedStudentIds,
        excluded_student_ids: excludedStudentIds,
        label: autoLabel,
        publish_at:
          scheduleMode === 'later' && publishAtLocal
            ? new Date(publishAtLocal).toISOString()
            : null,
        due_at: dueAtLocal ? new Date(dueAtLocal).toISOString() : null,
        status: saveAsDraft ? 'draft' : 'published',
        notes: notes.trim() || null,
      });

      if (saveAsDraft) {
        onNotify(`Đã lưu nháp đợt giao "${saved.label}".`, 'success');
        onClose();
        return;
      }

      setConfirmedWave({
        wave: saved,
        recipientCount: effective.uniqueStudentIds.length,
        audienceSummary,
        isScheduled,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu lượt giao bài. Mọi lựa chọn vẫn được giữ nguyên — hãy thử lại.');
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
      aria-label={`Giao bài ${book.title}`}
      data-testid="worksheet-delivery-drawer"
    >
      <div
        className="fixed inset-0 bg-fc-rail/30 backdrop-blur-[1px]"
        onClick={() => {
          if (!saving) onClose();
        }}
      />

      <aside className="relative z-10 flex h-dvh w-full max-w-[480px] flex-col border-l border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] shadow-2xl">
        {/* Live polite announcer for screen readers */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {liveAnnouncement}
        </div>

        {/* Header (metadata shown ONCE here — never duplicated in body!) */}
        <header className="flex items-start justify-between gap-3 border-b border-[var(--fc-ui-divider)] px-5 py-3.5">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-base font-bold text-[var(--fc-ui-text)]">
              {existingWaves.length > 0 || studentStatusMap.size > 0 ? 'Giao thêm' : 'Giao bài'}
            </h2>
            <p className="truncate text-sm font-semibold text-[var(--fc-study-primary)]">
              {book.title}
            </p>
            <p className="text-xs text-[var(--fc-ui-muted)] tabular-nums">
              {preflight.sectionCount} phần · {preflight.questionCount} câu · Khoảng {preflight.estimatedMinutes} phút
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

        {/* Body */}
        {confirmedWave ? (
          <div
            className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-8 text-center"
            data-testid="delivery-success-stage"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success)]">
              {confirmedWave.isScheduled ? (
                <Clock className="w-7 h-7" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[var(--fc-ui-text)]">
                {confirmedWave.isScheduled
                  ? `Đã hẹn giờ giao cho ${confirmedWave.recipientCount} học sinh`
                  : `Đã giao cho ${confirmedWave.recipientCount} học sinh`}
              </h3>
              <p className="text-sm font-semibold text-[var(--fc-study-primary)]">{book.title}</p>
              <p className="text-xs text-[var(--fc-ui-muted)]">
                {confirmedWave.audienceSummary} · {preflight.questionCount} câu
              </p>
              {confirmedWave.wave.publish_at && confirmedWave.isScheduled ? (
                <p className="text-xs font-medium text-[var(--fc-study-primary)] tabular-nums">
                  Mở bài: {formatVietnameseDateTimeShort(confirmedWave.wave.publish_at)}
                </p>
              ) : null}
              {confirmedWave.wave.due_at ? (
                <p className="text-xs font-medium text-[var(--fc-ui-text)] tabular-nums">
                  Hạn nộp: {formatVietnameseDateTimeShort(confirmedWave.wave.due_at)}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  void copyTextToClipboard(studentLink).then(() =>
                    onNotify('Đã sao chép đường dẫn bài tập.', 'success')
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
                  const dueText = confirmedWave.wave.due_at
                    ? ` (hạn ${formatVietnameseDateTimeShort(confirmedWave.wave.due_at)})`
                    : '';
                  const msg = `Em làm bài "${book.title}"${dueText} trên Fluency Coach nhé:\n${studentLink}`;
                  void copyTextToClipboard(msg).then(() =>
                    onNotify('Đã sao chép lời mời Zalo.', 'success')
                  );
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-4 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Lời mời Zalo</span>
              </button>
            </div>

            <div className="flex items-center gap-4 pt-3 text-xs font-semibold">
              {onOpenTracker ? (
                <button
                  type="button"
                  onClick={() => {
                    onOpenTracker();
                    onClose();
                  }}
                  className="min-h-[44px] px-2 text-[var(--fc-study-primary)] hover:underline"
                >
                  Xem tiến độ
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setConfirmedWave(null);
                  setSelectedClassIds([]);
                  setSelectedStudentIds([]);
                  setExcludedStudentIds([]);
                  setConfirmRedelivery(false);
                  setWaveLabel('');
                }}
                className="min-h-[44px] px-2 text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]"
              >
                Giao thêm đợt khác →
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-3.5 space-y-4">
            {/* Compact 1-line content readiness check — expands only on real content errors or teacher click */}
            {(hasContentErrors || contentWarnings.length > 0) ? (
              <div
                className={`rounded-xl border text-xs ${
                  hasContentErrors
                    ? 'border-[var(--fc-study-error)]/30 bg-[var(--fc-study-error-bg)]/45'
                    : 'border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)]/45'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={hasContentErrors || showCheckDetails}
                  onClick={() => setShowCheckDetails((v) => !v)}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 text-left font-semibold"
                >
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      hasContentErrors ? 'text-[var(--fc-study-error)]' : 'text-[var(--fc-study-pending)]'
                    }`}
                  >
                    {hasContentErrors ? (
                      <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {hasContentErrors
                        ? `${contentErrors.length} lỗi nội dung cần sửa trước khi giao`
                        : `${contentWarnings.length} lưu ý nhỏ (vẫn giao được)`}
                    </span>
                  </span>
                  <span className="text-[11px] font-bold text-[var(--fc-study-primary)] shrink-0">
                    {hasContentErrors || showCheckDetails ? 'Ẩn' : 'Chi tiết'}
                  </span>
                </button>
                {(hasContentErrors || showCheckDetails) ? (
                  <div className="space-y-1.5 border-t border-[var(--fc-ui-divider)]/60 px-3 py-2">
                    {[...contentErrors, ...contentWarnings].map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2">
                        <span
                          className={
                            item.level === 'error'
                              ? 'text-[var(--fc-study-error)] font-medium'
                              : 'text-[var(--fc-study-pending)] font-medium'
                          }
                        >
                          {item.label}
                        </span>
                        {item.targetSectionId && onJumpToSection ? (
                          <button
                            type="button"
                            onClick={() => {
                              onJumpToSection(item.targetSectionId!);
                              onClose();
                            }}
                            className="shrink-0 font-bold text-[var(--fc-study-primary)] hover:underline"
                          >
                            Kiểm tra →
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
                <span>Nội dung sẵn sàng để giao</span>
              </div>
            )}

            {/* GROUP 1 · Người nhận */}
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

              {/* Filter & smart shortcuts */}
              <div className="flex flex-wrap items-center gap-1.5">
                {studentStatusMap.size > 0 ? (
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
                {studentStatusMap.size > 0 && unreceivedTotalCount > 0 ? (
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
                    onClick={applyLastWavePreset}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)]"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Giống lần trước</span>
                  </button>
                ) : null}
                {studentStatusMap.size > 0 ? (
                  <button
                    type="button"
                    disabled={workspace.progressIncomplete || !sections.some(section => section.is_unlocked !== false)}
                    title={workspace.progressIncomplete ? 'Hãy tải lại dữ liệu trước khi nhắc bài.' : undefined}
                    onClick={applyUnfinishedPreset}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)]"
                  >
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    <span>HS chưa xong</span>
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
                  placeholder="Tìm lớp hoặc học sinh..."
                  aria-label="Tìm lớp hoặc học sinh"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white pl-9 pr-3 text-sm text-[var(--fc-ui-text)]"
                />
              </label>

              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {filteredClasses.map((cls) => {
                  const rawMembers = effective.perClassMembers.get(cls.id) ?? [];
                  const members = sortUnreceivedFirst(
                    recipientFilter === 'unassigned'
                      ? rawMembers.filter((m) => !studentStatusMap.has(m.id))
                      : rawMembers
                  );
                  const checked = selectedClassIds.includes(cls.id);
                  const expanded = expandedClassIds.has(cls.id);
                  const includedInClass = rawMembers.filter(
                    (m) => !excludedStudentIds.includes(m.id)
                  ).length;
                  const unreceivedInClass = rawMembers.filter((m) => !studentStatusMap.has(m.id)).length;
                  const countText = checked
                    ? `${includedInClass}/${rawMembers.length} HS`
                    : `${rawMembers.length} HS`;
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
                            aria-label={`Chọn cả lớp ${cls.name} (${rawMembers.length} học sinh)`}
                            onChange={() => toggleClass(cls.id, cls.name)}
                            className="h-4 w-4 shrink-0 rounded accent-[var(--fc-study-primary)]"
                          />
                          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--fc-ui-text)]">
                            {cls.name}
                          </span>
                          {studentStatusMap.size > 0 && unreceivedInClass < rawMembers.length ? (
                            <span className="shrink-0 text-[11px] font-medium text-[var(--fc-ui-muted)] tabular-nums">
                              {unreceivedInClass > 0 ? `${unreceivedInClass} chưa nhận` : 'Đã giao hết'}
                            </span>
                          ) : null}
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
                            const st = studentStatusMap.get(m.id);
                            return (
                              <label
                                key={m.id}
                                className="flex min-h-[44px] items-center justify-between gap-2 text-xs text-[var(--fc-ui-text)] cursor-pointer pl-3"
                              >
                                <span className="flex min-w-0 items-center gap-2.5">
                                  <input
                                    type="checkbox"
                                    checked={isOn}
                                    onChange={() => toggleStudentInClass(cls.id, m.id, m.name)}
                                    className="h-4 w-4 shrink-0 rounded accent-[var(--fc-study-primary)]"
                                  />
                                  <span className="truncate font-medium">{m.name}</span>
                                </span>
                                {st ? (
                                  <span
                                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_BADGE_CLASS[st]}`}
                                  >
                                    {DELIVERY_STUDENT_STATUS_META[st].label}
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

                {standaloneStudents.length > 0 ? (
                  <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 py-1.5">
                    <div className="py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                      Học viên lẻ ({standaloneStudents.length})
                    </div>
                    <div className="divide-y divide-[var(--fc-ui-divider)]/50">
                      {standaloneStudents.map((stu) => {
                        const picked = selectedStudentIds.includes(stu.id);
                        const st = studentStatusMap.get(stu.id);
                        return (
                          <label
                            key={stu.id}
                            className="flex min-h-[44px] items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={picked}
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
                              <span className="truncate font-medium text-[var(--fc-ui-text)]">
                                {stu.name}
                              </span>
                            </span>
                            {st ? (
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_BADGE_CLASS[st]}`}
                              >
                                {DELIVERY_STUDENT_STATUS_META[st].label}
                              </span>
                            ) : null}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {filteredClasses.length === 0 && standaloneStudents.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--fc-ui-divider)] bg-white px-3 py-4 text-center text-xs text-[var(--fc-ui-muted)]">
                    {recipientFilter === 'unassigned'
                      ? 'Không còn học sinh nào chưa nhận bài.'
                      : 'Không tìm thấy lớp hoặc học sinh phù hợp.'}
                  </p>
                ) : null}
              </div>

              {effective.duplicateCount > 0 ? (
                <p className="text-[11px] font-medium text-[var(--fc-study-primary)]">
                  Đã tự gộp {effective.duplicateCount} học sinh trùng giữa các nhóm chọn — mỗi em chỉ nhận 1 lần.
                </p>
              ) : null}
            </section>

            {/* GROUP 2 · Thời gian */}
            <section
              aria-labelledby={`${drawerId}-sec-time`}
              className="space-y-3 border-t border-[var(--fc-ui-divider)] pt-4"
            >
              <h3
                id={`${drawerId}-sec-time`}
                className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-text)]"
              >
                2. Thời gian
              </h3>
              <div className="flex items-center gap-4 text-sm">
                <label className="inline-flex min-h-[44px] items-center gap-2 font-semibold text-[var(--fc-ui-text)] cursor-pointer">
                  <input
                    type="radio"
                    name={`delivery-schedule-${drawerId}`}
                    checked={scheduleMode === 'now'}
                    onChange={() => {
                      setScheduleMode('now');
                      setError('');
                    }}
                    className="h-4 w-4 accent-[var(--fc-study-primary)]"
                  />
                  <span>Giao ngay</span>
                </label>
                <label className="inline-flex min-h-[44px] items-center gap-2 font-semibold text-[var(--fc-ui-text)] cursor-pointer">
                  <input
                    type="radio"
                    name={`delivery-schedule-${drawerId}`}
                    checked={scheduleMode === 'later'}
                    onChange={() => {
                      setScheduleMode('later');
                      if (!publishAtLocal) setPublishAtLocal(formatQuickDuePreset(1));
                      setError('');
                    }}
                    className="h-4 w-4 accent-[var(--fc-study-primary)]"
                  />
                  <span>Hẹn giờ</span>
                </label>
              </div>

              {scheduleMode === 'later' ? (
                <label className="block text-xs font-semibold text-[var(--fc-ui-text)]">
                  <span className="flex items-center justify-between gap-2">
                    <span>Thời điểm mở bài</span>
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
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--fc-ui-text)]">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" aria-hidden="true" />
                    <span>Hạn nộp</span>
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
                        className={`min-h-[44px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                            : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] hover:border-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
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
                <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/45 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                    <span>Tải bài tuần này</span>
                    {workload.some((c) => c.overloaded) ? (
                      <span className="text-[var(--fc-study-pending)]">Có ngày khá dày</span>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-6 gap-1 text-center">
                    {workload.map((cell) => (
                      <div
                        key={cell.dateKey}
                        className={`rounded-lg border px-1 py-1 text-[11px] tabular-nums ${
                          cell.overloaded
                            ? 'border-[var(--fc-study-pending)]/40 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
                            : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)]'
                        }`}
                      >
                        <div className="font-bold">{cell.dayLabel}</div>
                        <div className="text-[10px] opacity-80">
                          {cell.minutes > 0 ? `${cell.minutes}'` : '—'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>

            {/* GROUP 3 · Tùy chọn */}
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
              <label className="block text-xs font-semibold text-[var(--fc-ui-text)]">
                Lời nhắn cho học sinh (không bắt buộc)
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="VD: Làm kỹ phần nghe 2 lần trước khi nộp nhé!"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-sm font-normal"
                />
              </label>

              <details
                open={showAdvanced}
                onToggle={(e) => setShowAdvanced((e.target as HTMLDetailsElement).open)}
                className="rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 py-2 text-xs"
              >
                <summary className="min-h-[36px] flex items-center cursor-pointer font-semibold text-[var(--fc-ui-muted)]">
                  Tên đợt giao (nâng cao)
                </summary>
                <label className="mt-2 block font-semibold text-[var(--fc-ui-text)]">
                  Nhãn đợt giao (để phân biệt trong tab Lượt giao bài)
                  <input
                    type="text"
                    value={waveLabel}
                    onChange={(e) => setWaveLabel(e.target.value)}
                    placeholder="VD: Đợt 01 · Toeic 600"
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-normal"
                  />
                </label>
              </details>
            </section>
          </div>
        )}

        {/* Fixed Sticky Footer: anti-duplicate warning, inline error right next to CTA, live summary */}
        {!confirmedWave ? (
          <footer className="space-y-2.5 border-t border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-5 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.04)]">
            {needsRedeliveryConfirm ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fc-study-pending)]/40 bg-[var(--fc-study-pending-bg)]/60 p-2.5 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-[var(--fc-study-pending)]">
                    {overlappingAssigned.length === 1
                      ? `${overlappingAssigned[0].name} đã nhận bài này (${DELIVERY_STUDENT_STATUS_META[overlappingAssigned[0].status].label}).`
                      : `${overlappingAssigned.length} học sinh đã nhận bài này trước đó.`}
                  </p>
                  {unstartedAssignedToRemind.length > 0 ? (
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
                onClick={() => void handleSubmit(true)}
                className="min-h-[44px] rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-3.5 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:opacity-50"
              >
                Lưu nháp
              </button>
              <button
                type="button"
                disabled={!canSubmit}
                data-testid="delivery-confirm-btn"
                onClick={() => void handleSubmit(false)}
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
