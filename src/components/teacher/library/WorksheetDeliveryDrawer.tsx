import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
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
  buildWeeklyWorkloadGrid,
  buildWorksheetPreflightCheck,
  formatQuickDuePreset,
  isPastDateWarning,
  resolveDeliveryButtonLabel,
  resolveEffectiveDeliveryRecipients,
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
  const [search, setSearch] = useState('');
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [excludedStudentIds, setExcludedStudentIds] = useState<string[]>([]);
  const [expandedClassIds, setExpandedClassIds] = useState<Set<string>>(() => new Set());
  const [scheduleMode, setScheduleMode] = useState<'now' | 'later'>('now');
  const [publishAtLocal, setPublishAtLocal] = useState('');
  const [dueAtLocal, setDueAtLocal] = useState(() => formatQuickDuePreset(3));
  const [waveLabel, setWaveLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmedWave, setConfirmedWave] = useState<{
    wave: ContentDistributionRecord;
    recipientCount: number;
    audienceSummary: string;
  } | null>(null);

  const classes = workspace.classes ?? [];
  const classMembers = workspace.classMembers ?? [];
  const students = workspace.students ?? [];
  const activeClasses = useMemo(() => classes.filter((c) => !c.is_archived), [classes]);
  const realStudents = useMemo(
    () => students.filter((s) => !isTestStudentAccount(s)),
    [students]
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
    setError('');
    setConfirmedWave(null);
    setSaving(false);
    setSearch('');
    setScheduleMode('now');
    setPublishAtLocal('');
    setDueAtLocal(formatQuickDuePreset(3));
    setWaveLabel('');
    setNotes('');
    setExcludedStudentIds([]);
    if (book.worksheet_class_id && activeClasses.some((c) => c.id === book.worksheet_class_id)) {
      setSelectedClassIds([book.worksheet_class_id]);
      setExpandedClassIds(new Set([book.worksheet_class_id]));
    } else {
      setSelectedClassIds([]);
      setExpandedClassIds(new Set());
    }
    setSelectedStudentIds([]);
  }, [open, book.id, book.worksheet_class_id, activeClasses]);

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
      buildWorksheetPreflightCheck({
        book,
        sections,
        activities,
        recipientCount: effective.uniqueStudentIds.length,
      }),
    [book, sections, activities, effective.uniqueStudentIds.length]
  );

  const workload = useMemo(
    () => buildWeeklyWorkloadGrid(workspace, selectedClassIds),
    [workspace, selectedClassIds]
  );

  const normQuery = normalizeVietnameseText(search);
  const filteredClasses = useMemo(
    () =>
      activeClasses.filter((cls) => {
        if (!normQuery) return true;
        if (normalizeVietnameseText(cls.name).includes(normQuery)) return true;
        const members = effective.perClassMembers.get(cls.id) ?? [];
        return members.some((m) => normalizeVietnameseText(m.name).includes(normQuery));
      }),
    [activeClasses, effective.perClassMembers, normQuery]
  );

  const standaloneStudents = useMemo(() => {
    if (!normQuery) return realStudents.filter((s) => !classMembers.some((m) => m.student_id === s.id));
    return realStudents.filter((s) => normalizeVietnameseText(s.name).includes(normQuery));
  }, [classMembers, normQuery, realStudents]);

  const duePast = isPastDateWarning(dueAtLocal);
  const publishPast = scheduleMode === 'later' && isPastDateWarning(publishAtLocal);
  const singleStudentName =
    effective.uniqueStudentIds.length === 1
      ? realStudents.find((s) => s.id === effective.uniqueStudentIds[0])?.name ?? null
      : null;

  const ctaLabel = resolveDeliveryButtonLabel({
    studentCount: effective.uniqueStudentIds.length,
    classCount: effective.selectedActiveClassesCount,
    publishAtIso: scheduleMode === 'later' && publishAtLocal ? new Date(publishAtLocal).toISOString() : null,
    singleStudentName,
  });

  const toggleClass = (classId: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const toggleStudentInClass = (classId: string, studentId: string) => {
    const classPicked = selectedClassIds.includes(classId);
    if (classPicked) {
      setExcludedStudentIds((prev) =>
        prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
      );
    } else {
      setSelectedStudentIds((prev) =>
        prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
      );
    }
  };

  const applyLastWavePreset = () => {
    const latest = existingWaves[0];
    if (!latest) return;
    setSelectedClassIds([...(latest.target_class_ids ?? [])]);
    setSelectedStudentIds([...(latest.assigned_student_ids ?? [])]);
    setExcludedStudentIds([...(latest.excluded_student_ids ?? [])]);
    setWaveLabel(`${latest.label} (Giao lại)`);
    setNotes(latest.notes ?? '');
    onNotify('Đã điền sẵn lựa chọn từ đợt giao gần nhất.', 'info');
  };

  const applyUnfinishedPreset = () => {
    const doneIds = new Set(
      (workspace.readingSubmissions ?? [])
        .filter((s) => s.book_id === book.id && (s.status === 'submitted' || s.status === 'reviewed'))
        .map((s) => s.student_id)
    );
    const unfinished = realStudents
      .filter((s) => book.assigned_student_ids.includes(s.id) && !doneIds.has(s.id))
      .map((s) => s.id);
    if (unfinished.length === 0) {
      onNotify('Tất cả học viên đã hoàn thành phiếu này!', 'info');
      return;
    }
    setSelectedClassIds([]);
    setExcludedStudentIds([]);
    setSelectedStudentIds(unfinished);
    setWaveLabel(`Nhắc lại · ${unfinished.length} HS chưa xong`);
  };

  const handleSubmit = async (saveAsDraft: boolean) => {
    if (effective.uniqueStudentIds.length === 0) {
      setError('Vui lòng chọn ít nhất 1 học viên nhận bài.');
      return;
    }
    if (!saveAsDraft && preflight.items.some((i) => i.level === 'error' && i.id !== 'no-recipients')) {
      setError('Hãy thêm ít nhất 1 phần bài tập và 1 câu hỏi trước khi giao.');
      return;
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

    const autoLabel = waveLabel.trim() || `${audienceSummary} · ${effective.uniqueStudentIds.length} HS`;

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
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu lượt giao bài.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const studentLink = buildStudentAssignmentLink({
    kind: 'text_worksheet',
    worksheetId: book.id,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Giao bài"
      data-testid="worksheet-delivery-drawer"
    >
      <div
        className="fixed inset-0 bg-fc-rail/30 backdrop-blur-[1px]"
        onClick={() => {
          if (!saving) onClose();
        }}
      />

      <aside className="relative z-10 flex h-dvh w-full max-w-[468px] flex-col border-l border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] shadow-2xl">
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-[var(--fc-ui-divider)] px-5 py-4">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-base font-bold text-[var(--fc-ui-text)]">Giao bài</h2>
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
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)]"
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
              <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[var(--fc-ui-text)]">
                Đã giao cho {confirmedWave.recipientCount} học sinh
              </h3>
              <p className="text-sm font-semibold text-[var(--fc-study-primary)]">{book.title}</p>
              <p className="text-xs text-[var(--fc-ui-muted)]">
                {confirmedWave.audienceSummary} · {preflight.questionCount} câu
              </p>
              {confirmedWave.wave.due_at ? (
                <p className="text-xs font-medium text-[var(--fc-ui-text)] tabular-nums">
                  Hạn nộp:{' '}
                  {new Date(confirmedWave.wave.due_at).toLocaleString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  })}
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
                  const msg = `Em làm bài "${book.title}" trên Fluency Coach nhé:\n${studentLink}`;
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
                  className="text-[var(--fc-study-primary)] hover:underline"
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
                  setWaveLabel('');
                }}
                className="text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]"
              >
                Giao thêm đợt khác →
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {/* Pre-flight Check */}
            <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/55 p-3 space-y-1.5">
              {preflight.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      item.level === 'error'
                        ? 'text-[var(--fc-study-error)]'
                        : item.level === 'warning'
                          ? 'text-[var(--fc-study-pending)]'
                          : 'text-[var(--fc-study-success-ink)]'
                    }`}
                  >
                    {item.level === 'ok' ? (
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{item.label}</span>
                  </span>
                  {item.targetSectionId && onJumpToSection ? (
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToSection(item.targetSectionId!);
                        onClose();
                      }}
                      className="text-[11px] font-bold text-[var(--fc-study-primary)] hover:underline shrink-0"
                    >
                      Kiểm tra →
                    </button>
                  ) : null}
                </div>
              ))}
            </div>

            {/* 1-click Re-assign shortcuts */}
            {existingWaves.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={applyLastWavePreset}
                  className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--fc-ui-divider)] bg-white px-2.5 text-[11px] font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)]"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Giao giống lần trước</span>
                </button>
                <button
                  type="button"
                  onClick={applyUnfinishedPreset}
                  className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--fc-ui-divider)] bg-white px-2.5 text-[11px] font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)]"
                >
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  <span>Học sinh chưa xong</span>
                </button>
              </div>
            ) : null}

            {/* RECIPIENTS */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                  Người nhận
                </h3>
                <span className="text-xs font-bold text-[var(--fc-study-primary)] tabular-nums">
                  Đã chọn {effective.uniqueStudentIds.length} học sinh
                </span>
              </div>

              <label className="relative block">
                <Search className="w-4 h-4 text-[var(--fc-ui-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm lớp hoặc học sinh..."
                  className="min-h-[40px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white pl-9 pr-3 text-sm text-[var(--fc-ui-text)]"
                />
              </label>

              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {filteredClasses.map((cls) => {
                  const members = effective.perClassMembers.get(cls.id) ?? [];
                  const checked = selectedClassIds.includes(cls.id);
                  const expanded = expandedClassIds.has(cls.id);
                  const includedInClass = members.filter((m) => !excludedStudentIds.includes(m.id)).length;
                  return (
                    <div
                      key={cls.id}
                      className="rounded-xl border border-[var(--fc-ui-divider)] bg-white overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-2 px-3 py-2">
                        <label className="flex flex-1 min-w-0 items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleClass(cls.id)}
                            className="h-4 w-4 rounded accent-[var(--fc-study-primary)]"
                          />
                          <span className="truncate text-sm font-semibold text-[var(--fc-ui-text)]">
                            {cls.name}
                          </span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedClassIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(cls.id)) next.delete(cls.id);
                              else next.add(cls.id);
                              return next;
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)] tabular-nums"
                        >
                          <span>{checked ? `${includedInClass}/${members.length}` : members.length} HS</span>
                          {expanded ? (
                            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>

                      {expanded && members.length > 0 ? (
                        <div className="border-t border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/45 px-3 py-2 space-y-1.5">
                          {members.map((m) => {
                            const isOn = checked
                              ? !excludedStudentIds.includes(m.id)
                              : selectedStudentIds.includes(m.id);
                            return (
                              <label
                                key={m.id}
                                className="flex items-center gap-2 text-xs text-[var(--fc-ui-text)] cursor-pointer pl-4"
                              >
                                <input
                                  type="checkbox"
                                  checked={isOn}
                                  onChange={() => toggleStudentInClass(cls.id, m.id)}
                                  className="h-3.5 w-3.5 rounded accent-[var(--fc-study-primary)]"
                                />
                                <span>{m.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })}

                {standaloneStudents.length > 0 ? (
                  <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-2.5 space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                      Học viên lẻ
                    </div>
                    {standaloneStudents.map((stu) => {
                      const picked = selectedStudentIds.includes(stu.id);
                      return (
                        <label
                          key={stu.id}
                          className="flex items-center gap-2 text-xs text-[var(--fc-ui-text)] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={picked}
                            onChange={() =>
                              setSelectedStudentIds((prev) =>
                                prev.includes(stu.id)
                                  ? prev.filter((id) => id !== stu.id)
                                  : [...prev, stu.id]
                              )
                            }
                            className="h-3.5 w-3.5 rounded accent-[var(--fc-study-primary)]"
                          />
                          <span>{stu.name}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              {effective.duplicateCount > 0 ? (
                <p className="text-[11px] font-medium text-[var(--fc-study-primary)]">
                  Đã tự gộp {effective.duplicateCount} học sinh trùng giữa các nhóm chọn — mỗi em chỉ nhận 1 lần.
                </p>
              ) : null}
            </section>

            {/* Weekly workload visual */}
            {workload.some((c) => c.minutes > 0) ? (
              <section className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/45 p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                  <span>Tải bài tuần này (ước tính phút)</span>
                  {workload.some((c) => c.overloaded) ? (
                    <span className="text-[var(--fc-study-pending)]">Có ngày khá dày</span>
                  ) : null}
                </div>
                <div className="grid grid-cols-6 gap-1.5 text-center">
                  {workload.map((cell) => (
                    <div
                      key={cell.dateKey}
                      className={`rounded-lg border px-1 py-1.5 text-[11px] tabular-nums ${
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
              </section>
            ) : null}

            {/* SCHEDULE & DUE DATE */}
            <section className="space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                Thời gian
              </h3>
              <div className="flex items-center gap-4 text-sm">
                <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--fc-ui-text)] cursor-pointer">
                  <input
                    type="radio"
                    name="delivery-schedule"
                    checked={scheduleMode === 'now'}
                    onChange={() => setScheduleMode('now')}
                    className="accent-[var(--fc-study-primary)]"
                  />
                  <span>Giao ngay</span>
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--fc-ui-text)] cursor-pointer">
                  <input
                    type="radio"
                    name="delivery-schedule"
                    checked={scheduleMode === 'later'}
                    onChange={() => setScheduleMode('later')}
                    className="accent-[var(--fc-study-primary)]"
                  />
                  <span>Hẹn giờ</span>
                </label>
              </div>

              {scheduleMode === 'later' ? (
                <label className="block text-xs font-semibold text-[var(--fc-ui-text)]">
                  Thời điểm mở bài
                  <input
                    type="datetime-local"
                    value={publishAtLocal}
                    onChange={(e) => setPublishAtLocal(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-xs tabular-nums"
                  />
                  {publishPast ? (
                    <span className="mt-1 block text-[11px] text-[var(--fc-study-pending)]">
                      Thời điểm hẹn giờ đang ở trong quá khứ — bài sẽ mở ngay khi lưu.
                    </span>
                  ) : null}
                </label>
              ) : null}

              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fc-ui-text)]">
                  <Calendar className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" aria-hidden="true" />
                  <span>Hạn nộp</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Ngày mai', days: 1 },
                    { label: '3 ngày', days: 3 },
                    { label: '7 ngày', days: 7 },
                  ].map((p) => (
                    <button
                      key={p.days}
                      type="button"
                      onClick={() => setDueAtLocal(formatQuickDuePreset(p.days))}
                      className="min-h-8 rounded-full border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)] hover:border-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <input
                  type="datetime-local"
                  value={dueAtLocal}
                  onChange={(e) => setDueAtLocal(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-xs tabular-nums"
                />
                {duePast ? (
                  <p role="alert" className="text-[11px] font-semibold text-[var(--fc-study-pending)]">
                    Cảnh báo: Hạn nộp đang ở trong quá khứ. Học sinh sẽ thấy bài ở trạng thái quá hạn.
                  </p>
                ) : null}
              </div>
            </section>

            {/* Message */}
            <label className="block text-xs font-semibold text-[var(--fc-ui-text)]">
              Lời nhắn cho học sinh (tùy chọn)
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="VD: Làm kỹ phần nghe 2 lần trước khi nộp nhé!"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-sm font-normal"
              />
            </label>

            {/* Advanced collapsible */}
            <details
              open={showAdvanced}
              onToggle={(e) => setShowAdvanced((e.target as HTMLDetailsElement).open)}
              className="rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 py-2 text-xs"
            >
              <summary className="cursor-pointer font-semibold text-[var(--fc-ui-muted)]">
                Cài đặt nâng cao
              </summary>
              <label className="mt-2.5 block font-semibold text-[var(--fc-ui-text)]">
                Tên đợt giao (để phân biệt trong tab Lượt giao bài)
                <input
                  type="text"
                  value={waveLabel}
                  onChange={(e) => setWaveLabel(e.target.value)}
                  placeholder="VD: Đợt 01 · Toeic 600"
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-normal"
                />
              </label>
            </details>

            {error ? (
              <p role="alert" className="text-xs font-semibold text-[var(--fc-study-error)]">
                {error}
              </p>
            ) : null}
          </div>
        )}

        {/* Footer */}
        {!confirmedWave ? (
          <footer className="flex items-center justify-between gap-2 border-t border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-5 py-3.5">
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
              disabled={saving || effective.uniqueStudentIds.length === 0}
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
          </footer>
        ) : null}
      </aside>
    </div>
  );
};
