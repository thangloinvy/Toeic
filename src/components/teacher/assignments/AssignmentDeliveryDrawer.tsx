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
  isPastDateWarning,
  resolveDeliveryButtonLabel,
  resolveEffectiveDeliveryRecipients,
} from '../../../utils/worksheetDeliveryModel';

function formatDuePreset22(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(22, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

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
  const [search, setSearch] = useState('');
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [excludedStudentIds, setExcludedStudentIds] = useState<string[]>([]);
  const [expandedClassIds, setExpandedClassIds] = useState<Set<string>>(() => new Set());
  const [scheduleMode, setScheduleMode] = useState<'now' | 'later'>('now');
  const [publishAtLocal, setPublishAtLocal] = useState('');
  const [dueAtLocal, setDueAtLocal] = useState(() => formatDuePreset22(1));
  const [allowLateSubmit, setAllowLateSubmit] = useState(true);
  const [autoCloseAtDue, setAutoCloseAtDue] = useState(false);
  const [modePreset, setModePreset] = useState<DeliveryModePresetId>('homework');
  const [maxAttempts, setMaxAttempts] = useState(2);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(assignment.time_limit_minutes || 15);
  const [allowPause, setAllowPause] = useState(true);
  const [answerRevealPolicy, setAnswerRevealPolicy] = useState<AnswerRevealPolicy>('after_submit');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [waveLabel, setWaveLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<{
    wave: ContentDistributionRecord;
    count: number;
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

  const { alreadyAssignedIds, completedStudentIds } = useMemo(
    () => getExistingRecipientSets(assignment, workspace.submissions, classMembers, students),
    [assignment, workspace.submissions, classMembers, students]
  );

  const initKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      initKeyRef.current = null;
      return;
    }
    const key = `${assignment.id}`;
    if (initKeyRef.current === key) return;
    initKeyRef.current = key;
    setError('');
    setConfirmed(null);
    setSaving(false);
    setSearch('');
    setScheduleMode('now');
    setPublishAtLocal('');
    setDueAtLocal(formatDuePreset22(1));
    setExcludedStudentIds([]);
    setWaveLabel('');
    setNotes('');
    setTimeLimitMinutes(assignment.time_limit_minutes || 15);

    const initialClassIds = (assignment.target_class_ids ?? []).filter((id) =>
      activeClasses.some((c) => c.id === id)
    );
    setSelectedClassIds(initialClassIds);
    setSelectedStudentIds(
      (assignment.assigned_student_ids ?? []).filter((sid) =>
        realStudents.some((s) => s.id === sid)
      )
    );
    if (initialClassIds.length === 1) {
      const saved = loadClassDeliveryPreset(initialClassIds[0]);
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
  }, [open, assignment.id]);

  const applyModePreset = (id: DeliveryModePresetId) => {
    const preset = DELIVERY_MODE_PRESETS[id];
    setModePreset(id);
    setMaxAttempts(preset.maxAttempts);
    setAllowPause(preset.allowPause);
    setAnswerRevealPolicy(preset.answerRevealPolicy);
    setAllowLateSubmit(preset.allowLateSubmit);
    setAutoCloseAtDue(preset.autoCloseAtDue);
    if (preset.defaultDueDays !== null) {
      setDueAtLocal(formatDuePreset22(preset.defaultDueDays));
    } else {
      setDueAtLocal('');
    }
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
        dueAtLocal: dueAtLocal || null,
        alreadyAssignedIds,
        completedStudentIds,
      }),
    [assignment, questions, effective.uniqueStudentIds, dueAtLocal, alreadyAssignedIds, completedStudentIds]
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
        return (effective.perClassMembers.get(cls.id) ?? []).some((m) =>
          normalizeVietnameseText(m.name).includes(normQuery)
        );
      }),
    [activeClasses, effective.perClassMembers, normQuery]
  );

  const matchingSoloStudents = useMemo(
    () =>
      realStudents.filter((s) =>
        normQuery
          ? normalizeVietnameseText(s.name).includes(normQuery)
          : !classMembers.some((m) => m.student_id === s.id)
      ),
    [classMembers, normQuery, realStudents]
  );

  const toggleClass = (classId: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const toggleStudentInClass = (classId: string, studentId: string) => {
    if (selectedClassIds.includes(classId)) {
      setExcludedStudentIds((prev) =>
        prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
      );
    } else {
      setSelectedStudentIds((prev) =>
        prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
      );
    }
  };

  const applyLastWave = () => {
    const latest = existingWaves[0];
    if (!latest) return;
    setSelectedClassIds([...(latest.target_class_ids ?? [])]);
    setSelectedStudentIds([...(latest.assigned_student_ids ?? [])]);
    setExcludedStudentIds([...(latest.excluded_student_ids ?? [])]);
    setWaveLabel(`${latest.label} (Giao lại)`);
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
      scheduleMode === 'later' && publishAtLocal
        ? new Date(publishAtLocal).toISOString()
        : null,
    singleStudentName,
  });

  const handleConfirm = async (asDraft: boolean) => {
    if (!asDraft && !preflight.canDeliver) {
      setError('Vui lòng sửa các mục chặn giao trước khi xác nhận.');
      return;
    }
    if (asDraft && effective.uniqueStudentIds.length === 0) {
      setError('Chọn ít nhất 1 học viên để lưu nháp đợt giao.');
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
      });

      // Remember preset per class for next time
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
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể giao bài.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const examLink = buildStudentExamLink(assignment.code);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Giao bài"
      data-testid="assignment-delivery-drawer"
    >
      <div
        className="fixed inset-0 bg-fc-rail/30 backdrop-blur-[1px]"
        onClick={() => {
          if (!saving) onClose();
        }}
      />

      <aside className="relative z-10 flex h-dvh w-full max-w-[468px] flex-col border-l border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] shadow-2xl">
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-[var(--fc-ui-divider)] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[var(--fc-ui-text)]">Giao bài</h2>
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
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)]"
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
              <CheckCircle2 className="w-9 h-9" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h3 className="text-xl font-bold text-[var(--fc-ui-text)]">
                Đã giao cho {confirmed.count} học sinh
              </h3>
              <p className="text-sm font-semibold text-[var(--fc-study-primary)]">
                {assignment.title}
              </p>
              <p className="text-xs text-[var(--fc-ui-muted)] tabular-nums">
                {confirmed.audienceSummary} · {questions.length} câu · {timeLimitMinutes} phút
              </p>
              {confirmed.wave.due_at ? (
                <p className="text-xs font-medium text-[var(--fc-ui-text)] tabular-nums">
                  Hạn nộp{' '}
                  {new Date(confirmed.wave.due_at).toLocaleString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    day: '2-digit',
                    month: '2-digit',
                  })}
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
                  const msg = `Em làm đề "${assignment.title}" (${assignment.code}) trên Fluency Coach nhé:\n${examLink}`;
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
                className="mt-2 text-sm font-bold text-[var(--fc-study-primary)] hover:underline"
              >
                Xem tiến độ →
              </button>
            ) : null}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {/* 01 · Người nhận */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                  01 · Người nhận
                </h3>
                <span className="text-xs font-bold text-[var(--fc-study-primary)] tabular-nums">
                  Đã chọn {effective.uniqueStudentIds.length} học sinh
                </span>
              </div>

              {(existingWaves.length > 0 || alreadyAssignedIds.size > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {existingWaves.length > 0 ? (
                    <button
                      type="button"
                      onClick={applyLastWave}
                      className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--fc-ui-divider)] bg-white px-2.5 text-[11px] font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)]"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      Giao giống lần trước
                    </button>
                  ) : null}
                  {alreadyAssignedIds.size > 0 ? (
                    <button
                      type="button"
                      onClick={applyNotFinished}
                      className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--fc-ui-divider)] bg-white px-2.5 text-[11px] font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)]"
                    >
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      HS chưa hoàn thành
                    </button>
                  ) : null}
                </div>
              )}

              <label className="relative block">
                <Search className="w-4 h-4 text-[var(--fc-ui-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm lớp, học sinh..."
                  className="min-h-[40px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white pl-9 pr-3 text-sm"
                />
              </label>

              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {filteredClasses.map((cls) => {
                  const members = effective.perClassMembers.get(cls.id) ?? [];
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
                          <span>
                            {countInfo.selected > 0
                              ? `${countInfo.selected}/${countInfo.total} HS`
                              : `${countInfo.total} HS`}
                          </span>
                          {expanded ? (
                            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {expanded && members.length > 0 ? (
                        <div className="border-t border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/45 px-3 py-2 space-y-1">
                          {members.map((m) => {
                            const isOn = checked
                              ? !excludedStudentIds.includes(m.id)
                              : selectedStudentIds.includes(m.id);
                            return (
                              <label
                                key={m.id}
                                className="flex items-center justify-between gap-2 text-xs text-[var(--fc-ui-text)] cursor-pointer pl-4"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={isOn}
                                    onChange={() => toggleStudentInClass(cls.id, m.id)}
                                    className="h-3.5 w-3.5 rounded accent-[var(--fc-study-primary)]"
                                  />
                                  <span className="truncate">{m.name}</span>
                                </span>
                                {completedStudentIds.has(m.id) ? (
                                  <span className="rounded bg-[var(--fc-study-success-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--fc-study-success-ink)] shrink-0">
                                    Đã xong
                                  </span>
                                ) : alreadyAssignedIds.has(m.id) ? (
                                  <span className="rounded bg-[var(--fc-study-pending-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--fc-study-pending)] shrink-0">
                                    Đã nhận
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
                  <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-2.5 space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                      Học viên lẻ ({matchingSoloStudents.length})
                    </div>
                    {matchingSoloStudents.map((stu) => (
                      <label key={stu.id} className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={selectedStudentIds.includes(stu.id)}
                            onChange={() =>
                              setSelectedStudentIds((prev) =>
                                prev.includes(stu.id)
                                  ? prev.filter((id) => id !== stu.id)
                                  : [...prev, stu.id]
                              )
                            }
                            className="h-3.5 w-3.5 rounded accent-[var(--fc-study-primary)]"
                          />
                          <span className="truncate">{stu.name}</span>
                        </span>
                        {completedStudentIds.has(stu.id) ? (
                          <span className="rounded bg-[var(--fc-study-success-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--fc-study-success-ink)] shrink-0">
                            Đã xong
                          </span>
                        ) : alreadyAssignedIds.has(stu.id) ? (
                          <span className="rounded bg-[var(--fc-study-pending-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--fc-study-pending)] shrink-0">
                            Đã nhận
                          </span>
                        ) : null}
                      </label>
                    ))}
                  </div>
                ) : null}
              </div>

              {effective.duplicateCount > 0 ? (
                <p className="text-[11px] font-medium text-[var(--fc-study-primary)]">
                  Đã tự loại {effective.duplicateCount} lượt trùng — mỗi học sinh chỉ nhận đề 1 lần.
                </p>
              ) : null}
            </section>

            {/* 02 · Thời gian */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                02 · Thời gian
              </h3>
              <div className="flex items-center gap-4 text-sm">
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                  <input
                    type="radio"
                    name="exam-sched"
                    checked={scheduleMode === 'now'}
                    onChange={() => setScheduleMode('now')}
                    className="accent-[var(--fc-study-primary)]"
                  />
                  Giao ngay
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                  <input
                    type="radio"
                    name="exam-sched"
                    checked={scheduleMode === 'later'}
                    onChange={() => setScheduleMode('later')}
                    className="accent-[var(--fc-study-primary)]"
                  />
                  Hẹn giờ
                </label>
              </div>
              {scheduleMode === 'later' ? (
                <input
                  type="datetime-local"
                  value={publishAtLocal}
                  onChange={(e) => setPublishAtLocal(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-xs tabular-nums"
                />
              ) : null}
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-semibold">
                  <Calendar className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" aria-hidden="true" />
                  Hạn nộp
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Ngày mai 22:00', days: 1 },
                    { label: '3 ngày', days: 3 },
                    { label: '7 ngày', days: 7 },
                  ].map((p) => (
                    <button
                      key={p.days}
                      type="button"
                      onClick={() => setDueAtLocal(formatDuePreset22(p.days))}
                      className="min-h-8 rounded-full border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold hover:border-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
                    >
                      {p.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setDueAtLocal('')}
                    className="min-h-8 rounded-full border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-medium text-[var(--fc-ui-muted)]"
                  >
                    Không giới hạn
                  </button>
                </div>
                <input
                  type="datetime-local"
                  value={dueAtLocal}
                  onChange={(e) => setDueAtLocal(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-xs tabular-nums"
                />
                {dueAtLocal && isPastDateWarning(dueAtLocal) ? (
                  <p role="alert" className="text-[11px] font-semibold text-[var(--fc-study-error)]">
                    Hạn nộp đang ở trong quá khứ — hệ thống chặn giao cho tới khi chỉnh lại.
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

            {/* 03 · Quy định làm bài (3 chế độ dựng sẵn) */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                03 · Quy định làm bài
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
                      className={`flex flex-col items-center gap-0.5 rounded-xl border px-2 py-2.5 text-center transition-colors ${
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
                <summary className="cursor-pointer font-semibold text-[var(--fc-ui-muted)]">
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
                      className="mt-1 min-h-9 w-full rounded-lg border border-[var(--fc-ui-divider)] px-2 tabular-nums"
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
                      className="mt-1 min-h-9 w-full rounded-lg border border-[var(--fc-ui-divider)] px-2 tabular-nums"
                    />
                  </label>
                </div>
                <label className="block font-semibold">
                  Hiện đáp án
                  <select
                    value={answerRevealPolicy}
                    onChange={(e) => setAnswerRevealPolicy(e.target.value as AnswerRevealPolicy)}
                    className="mt-1 min-h-9 w-full rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2"
                  >
                    <option value="after_submit">Ngay sau khi nộp</option>
                    <option value="after_due">Sau khi hết hạn</option>
                    <option value="manual">Chỉ khi giáo viên cho phép</option>
                  </select>
                </label>
                <div className="flex flex-wrap gap-3 pt-1">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowLateSubmit}
                      onChange={(e) => setAllowLateSubmit(e.target.checked)}
                    />
                    Cho phép nộp muộn
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoCloseAtDue}
                      onChange={(e) => setAutoCloseAtDue(e.target.checked)}
                    />
                    Tự động đóng đề
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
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
                  className="min-h-9 w-full rounded-lg border border-[var(--fc-ui-divider)] px-2.5"
                />
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Lời nhắn cho học sinh (tùy chọn)"
                  className="min-h-9 w-full rounded-lg border border-[var(--fc-ui-divider)] px-2.5"
                />
              </details>
            </section>

            {/* Strict Pre-flight Check */}
            <section
              className={`rounded-xl border p-3 space-y-1.5 text-xs ${
                preflight.canDeliver
                  ? 'border-[var(--fc-study-success)]/30 bg-[var(--fc-study-success-bg)]/45'
                  : 'border-[var(--fc-study-error)]/30 bg-[var(--fc-study-error-bg)]/45'
              }`}
              data-testid="assignment-preflight-panel"
            >
              {preflight.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      item.severity === 'blocker'
                        ? 'text-[var(--fc-study-error)]'
                        : item.severity === 'warning'
                          ? 'text-[var(--fc-study-pending)]'
                          : 'text-[var(--fc-study-success-ink)]'
                    }`}
                  >
                    {item.severity === 'blocker' ? (
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : item.severity === 'warning' ? (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{item.label}</span>
                  </span>
                  {item.questionIndex !== undefined && onEditQuestion ? (
                    <button
                      type="button"
                      onClick={() => {
                        onEditQuestion(item.questionIndex!);
                        onClose();
                      }}
                      className="text-[11px] font-bold text-[var(--fc-study-primary)] hover:underline shrink-0"
                    >
                      Đến câu {item.questionIndex + 1} →
                    </button>
                  ) : null}
                </div>
              ))}
            </section>

            {error ? (
              <p role="alert" className="text-xs font-semibold text-[var(--fc-study-error)]">
                {error}
              </p>
            ) : null}
          </div>
        )}

        {!confirmed ? (
          <footer className="flex items-center justify-between gap-2 border-t border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-5 py-3.5">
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
              disabled={saving || !preflight.canDeliver}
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
          </footer>
        ) : null}
      </aside>
    </div>
  );
};
