import '../teacherContextWorkbench.css';
import { ReminderPreview, type Reminder } from '../ReminderPreview';
import { matchesProgressTrack } from '../../../utils/classProgressMatrix';
import type { AssignmentTrack } from '../../../types';
import type { OpenStudentProgress } from '../inbox/useClassProgress';
import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  RotateCcw,
} from 'lucide-react';
import {
  AssignmentRecord,
  ClassMemberRecord,
  ClassRecord,
  PROGRESS_STATUS_META,
  StudentRecord,
  SubmissionRecord,
  TRACK_META,
  isTestStudentAccount,
} from '../../../types';
import {
  buildZaloClassReminderText,
  classTrackService,
  computeAssignmentStudentProgress,
  resolveTargetStudentsForAssignment,
} from '../../../services/modules/classTrackService';
import { Modal } from '../../ui/Modal';

interface ClassroomProgressMatrixProps {
  selectedTrack: AssignmentTrack | 'all';
  onOpenProgress?: OpenStudentProgress;
  open: boolean;
  onClose: () => void;
  assignments: AssignmentRecord[];
  deadlines: ReadonlyMap<string, ReadonlyMap<string, string | null>>;
  students: StudentRecord[];
  classes: ClassRecord[];
  classMembers: ClassMemberRecord[];
  submissions: SubmissionRecord[];
  selectedClassId: string | 'all';
  initialAssignmentId?: string | null;
  onReloadWorkspace: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ClassroomProgressMatrix: React.FC<ClassroomProgressMatrixProps> = ({
  selectedTrack,
  onOpenProgress,
  open,
  onClose,
  assignments,
  deadlines,
  students,
  classes,
  classMembers,
  submissions,
  selectedClassId,
  initialAssignmentId,
  onReloadWorkspace,
  onNotify,
}) => {
  const [focusedAssignmentId, setFocusedAssignmentId] = useState<string>(
    initialAssignmentId || assignments[0]?.id || ''
  );
  const [includeDemo, setIncludeDemo] = useState(false);
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Reminder | null>(null);
  React.useEffect(() => {
    setRevealedId(null);
    setPreview(null);
  }, [open, focusedAssignmentId, selectedClassId, includeDemo]);
  React.useEffect(() => {
    if (!revealedId) return;
    const timer = window.setTimeout(() => setRevealedId(null), 15000);
    const hide = () => setRevealedId(null);
    window.addEventListener('blur', hide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('blur', hide);
    };
  }, [revealedId]);

  // Inline redo-note editor modal state
  const [redoModalSubmission, setRedoModalSubmission] = useState<{
    submission: SubmissionRecord;
    studentName: string;
    assignmentTitle: string;
  } | null>(null);
  const [redoNoteInput, setRedoNoteInput] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const selectedAssignment = useMemo(() => {
    if (initialAssignmentId) {
      const hit = assignments.find((a) => a.id === initialAssignmentId);
      if (hit && !focusedAssignmentId) return hit;
    }
    return (
      assignments.find((a) => a.id === focusedAssignmentId) ??
      assignments[0] ??
      null
    );
  }, [assignments, focusedAssignmentId, initialAssignmentId]);

  const activeClass =
    selectedClassId !== 'all'
      ? classes.find((c) => c.id === selectedClassId) ?? null
      : null;

  const assigned = selectedAssignment && deadlines.get(selectedAssignment.id);
  const targetStudents = useMemo(() => {
    if (!selectedAssignment) return [];
    let list = assigned
      ? students.filter(s => assigned.has(s.id) && (includeDemo || !isTestStudentAccount(s)))
      : resolveTargetStudentsForAssignment(
      selectedAssignment,
      students,
      classMembers,
      { includeDemoAccounts: includeDemo }
    );
    if (selectedClassId !== 'all') {
      const classMemberIds = new Set(
        classMembers
          .filter((m) => m.class_id === selectedClassId)
          .map((m) => m.student_id)
      );
      list = list.filter((s) => classMemberIds.has(s.id));
    }
    return list;
  }, [selectedAssignment, students, classMembers, includeDemo, selectedClassId, assigned]);

  const rows = useMemo(() => {
    if (!selectedAssignment) return [];
    return targetStudents.map((stu) => ({
      student: stu,
      ...computeAssignmentStudentProgress(selectedAssignment, stu.id, submissions, Date.now(), assigned ?? undefined),
    }));
  }, [selectedAssignment, targetStudents, submissions, assigned]);

  const counts = useMemo(() => {
    return {
      not_started: rows.filter((r) => r.status === 'not_started').length,
      submitted_pending: rows.filter((r) => r.status === 'submitted_pending').length,
      needs_redo: rows.filter((r) => r.status === 'needs_redo').length,
      completed: rows.filter((r) => r.status === 'completed').length,
      overdue: rows.filter((r) => r.isOverdue).length,
    };
  }, [rows]);

  const handleMarkCompleted = async (submission: SubmissionRecord) => {
    setUpdatingId(submission.id);
    try {
      await classTrackService.updateSubmissionProgressStatus(
        submission.id,
        'reviewed',
        null
      );
      await onReloadWorkspace();
      onNotify('Đã đánh dấu Hoàn thành bài tập.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.',
        'error'
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmNeedsRedo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redoModalSubmission) return;
    setUpdatingId(redoModalSubmission.submission.id);
    try {
      await classTrackService.updateSubmissionProgressStatus(
        redoModalSubmission.submission.id,
        'needs_redo',
        redoNoteInput
      );
      await onReloadWorkspace();
      onNotify(
        `Đã yêu cầu ${redoModalSubmission.studentName} làm lại (Redo).`,
        'success'
      );
      setRedoModalSubmission(null);
      setRedoNoteInput('');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể chuyển sang Redo.',
        'error'
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const previewReminder = () => {
    if (!selectedAssignment) return;
    const text = buildZaloClassReminderText({
      className: activeClass?.name ?? null,
      assignment: selectedAssignment,
      students: targetStudents,
      deadlines: assigned ?? undefined,
      classMembers,
      submissions,
    });
    const recipients = rows.filter(row => !isTestStudentAccount(row.student)
      && (row.status === 'needs_redo' || row.status === 'not_started')).length;
    if (!recipients) {
      onNotify('Không có học sinh cần nhắc cho đề này.', 'info');
      return;
    }
    setPreview({scope: (activeClass?.name ?? 'Tất cả lớp') + ' · ' + selectedAssignment.title, recipients, tasks: 1, text});
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Tiến độ theo đề"
        subtitle="Theo dõi từng học sinh và sao chép lời nhắc gửi qua Zalo."
        maxWidthClass="max-w-5xl"
      >
        <div className="space-y-4">
          {/* Assignment selector + Zalo copy */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-xl p-3.5">
            <div className="w-full flex-1 min-w-0">
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-fc-muted mb-1">
                Chọn bài tập cần theo dõi
              </label>
              <select
                aria-label="Chọn bài tập cần theo dõi"
                value={selectedAssignment?.id ?? ''}
                onChange={(e) => setFocusedAssignmentId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
              >
                {assignments.map((a) => {
                  const meta = TRACK_META[a.track ?? 'toeic'];
                  return (
                    <option key={a.id} value={a.id}>
                      [{meta?.shortLabel ?? 'TOEIC'}] {a.title} ({a.code})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label className="inline-flex items-center gap-1.5 text-xs text-fc-muted px-2 py-1.5 bg-white border border-[var(--fc-ui-divider)] rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDemo}
                  onChange={(e) => setIncludeDemo(e.target.checked)}
                />
                Hiện HS Thử nghiệm
              </label>

              {selectedAssignment && (
                <button
                  type="button"
                  onClick={previewReminder}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[var(--fc-study-success)] text-white hover:bg-[var(--fc-study-success-ink)]"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Xem trước lời nhắc
                </button>
              )}
            </div>
          </div>

          {/* Summary KPI chips */}
          {selectedAssignment && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="p-2.5 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]">
                <div className="text-[11px] text-fc-muted">Chưa làm</div>
                <div className="text-lg font-bold text-fc-text">{counts.not_started}</div>
              </div>
              <div className="p-2.5 rounded-xl border border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)]">
                <div className="text-[11px] text-[var(--fc-study-pending)]">Chờ chấm</div>
                <div className="text-lg font-bold text-[var(--fc-study-pending)]">
                  {counts.submitted_pending}
                </div>
              </div>
              <div className="p-2.5 rounded-xl border border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)]">
                <div className="text-[11px] text-[var(--fc-study-error)]">Cần sửa (Redo)</div>
                <div className="text-lg font-bold text-[var(--fc-study-error)]">{counts.needs_redo}</div>
              </div>
              <div className="p-2.5 rounded-xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]">
                <div className="text-[11px] text-[var(--fc-study-success-ink)]">Hoàn thành</div>
                <div className="text-lg font-bold text-[var(--fc-study-success-ink)]">{counts.completed}</div>
              </div>
              <div className="p-2.5 rounded-xl border border-[var(--fc-study-error)]/35 bg-white">
                <div className="text-[11px] text-[var(--fc-study-error)] font-medium">Quá hạn</div>
                <div className="text-lg font-bold text-[var(--fc-study-error)]">{counts.overdue}</div>
              </div>
            </div>
          )}

          {/* Table */}
          {!selectedAssignment ? (
            <div className="p-8 text-center text-sm text-fc-muted border border-dashed border-[var(--fc-ui-divider)] rounded-xl">
              Chưa có bài tập nào để hiển thị tiến độ.
            </div>
          ) : rows.length === 0 ? (
            <div className="p-8 text-center text-sm text-fc-muted border border-dashed border-[var(--fc-ui-divider)] rounded-xl">
              Không có học sinh mục tiêu nào khớp bộ lọc lớp hiện tại.
            </div>
          ) : (
            <div className="border border-[var(--fc-ui-divider)] rounded-xl overflow-hidden">
              <table className="fc-assignment-progress w-full text-left border-collapse">
                <thead className="bg-[var(--fc-study-workspace)] text-[11px] font-semibold uppercase tracking-wide text-fc-muted border-b border-[var(--fc-ui-divider)]">
                  <tr>
                    <th className="px-4 py-2.5">Học sinh</th>
                    <th className="px-4 py-2.5">Trạng thái</th>
                    <th className="px-4 py-2.5">Kết quả gần nhất</th>
                    <th className="px-4 py-2.5">Ghi chú Redo</th>
                    <th className="px-4 py-2.5 text-right">Thao tác nhanh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-fc-divider text-xs">
                  {rows.map(({ student, status, latestSubmission, isOverdue }) => {
                    const meta = PROGRESS_STATUS_META[status];
                    const busy = latestSubmission
                      ? updatingId === latestSubmission.id
                      : false;
                    return (
                      <tr key={student.id} className="hover:bg-[var(--fc-study-workspace)]/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[var(--fc-ui-text)] flex items-center gap-1.5">
                            {student.name}
                            {isTestStudentAccount(student) && (
                              <span className="px-1.5 py-0.5 text-[10px] font-extrabold rounded bg-fc-selected text-fc-pressed border border-fc-selected-border">
                                TEST
                              </span>
                            )}
                          </div>
                          <button type="button" className="block min-h-10 text-xs text-fc-muted"
                            aria-label={(revealedId === student.id ? 'Ẩn PIN của ' : 'Hiện PIN trong 15 giây của ') + student.name}
                            onClick={() => setRevealedId(revealedId === student.id ? null : student.id)}>
                            {revealedId === student.id ? 'PIN ' + student.pin_code + ' · Ẩn' : 'Hiện PIN · 15 giây'}
                          </button>
                          {onOpenProgress && !isTestStudentAccount(student) && classes.filter(group =>
                            !group.is_archived && matchesProgressTrack(group, selectedTrack)
                            && (selectedClassId === 'all' || group.id === selectedClassId)
                            && classMembers.some(row => row.class_id === group.id && row.student_id === student.id)
                          ).map(group => (
                            <button key={group.id} type="button" className="block min-h-10 text-left text-xs font-semibold text-fc-pressed"
                              onClick={() => onOpenProgress(group.id, student.id)}>Bài chưa hoàn thành · {group.name} →</button>
                          ))}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${meta.badgeClass}`}
                            >
                              {meta.shortLabel}
                            </span>
                            {isOverdue && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--fc-study-error)] text-white text-[10px] font-semibold">
                                <Clock className="w-3 h-3" />
                                Quá hạn
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {latestSubmission ? (
                            <div>
                              <span className="font-semibold text-[var(--fc-ui-text)]">
                                {latestSubmission.score_correct}/{latestSubmission.score_total}
                              </span>
                              <span className="text-fc-muted ml-1">
                                (
                                {latestSubmission.score_total > 0
                                  ? Math.round(
                                      (latestSubmission.score_correct /
                                        latestSubmission.score_total) *
                                        100
                                    )
                                  : 0}
                                %)
                              </span>
                              <div className="text-[11px] text-fc-muted">
                                {new Date(latestSubmission.submitted_at).toLocaleString(
                                  'vi-VN'
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-fc-muted">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 max-w-[220px]">
                          {latestSubmission?.redo_note ? (
                            <div className="flex items-start gap-1 text-[var(--fc-study-error)]">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span className="line-clamp-2">{latestSubmission.redo_note}</span>
                            </div>
                          ) : (
                            <span className="text-fc-muted">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {latestSubmission ? (
                            <div className="inline-flex flex-wrap items-center gap-1.5">
                              {status !== 'completed' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleMarkCompleted(latestSubmission)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/25 hover:bg-[var(--fc-study-success-bg)] disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Hoàn thành
                                </button>
                              )}
                              {status !== 'needs_redo' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setRedoModalSubmission({
                                      submission: latestSubmission,
                                      studentName: student.name,
                                      assignmentTitle: selectedAssignment.title,
                                    });
                                    setRedoNoteInput(latestSubmission.redo_note ?? '');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25 hover:bg-[var(--fc-study-error-bg)] disabled:opacity-50"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  Cần sửa (Redo)
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-fc-muted italic">
                              Đợi học sinh nộp
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Modal>
      {preview && <ReminderPreview reminder={preview} onClose={() => setPreview(null)} />}

      {/* Redo feedback note modal */}
      <Modal
        open={Boolean(redoModalSubmission)}
        onClose={() => setRedoModalSubmission(null)}
        title="Yêu cầu Học sinh làm lại / sửa bài (Redo)"
        subtitle={
          redoModalSubmission
            ? `${redoModalSubmission.studentName} · ${redoModalSubmission.assignmentTitle}`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleConfirmNeedsRedo} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-fc-text mb-1">
              Lời nhắn gửi học sinh (hiển thị ngay ở Cổng Học sinh)
            </label>
            <textarea
              rows={3}
              value={redoNoteInput}
              onChange={(e) => setRedoNoteInput(e.target.value)}
              placeholder="VD: Em xem lại các câu Part 5 thì quá khứ đơn (Q104, Q109) và làm lại lượt 2 nhé!"
              className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-fc-error"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRedoModalSubmission(null)}
              className="px-3.5 py-1.5 text-xs font-medium text-fc-text bg-white border border-[var(--fc-ui-divider)] rounded-lg hover:bg-[var(--fc-study-workspace)]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={Boolean(updatingId)}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-[var(--fc-study-error)] rounded-lg hover:opacity-90 disabled:opacity-50"
            >
              Xác nhận Cần sửa (Redo)
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
};
