import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Eye,
  FileSearch,
  Headphones,
  Lock,
  RotateCcw,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import type {
  AssignmentRecord,
  AssignmentTrack,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ListeningMaskMode,
  QuestionRecord,
  StudentRecord,
  TargetedRedoItemPayload,
} from '../../types';
import { errorRedoService } from '../../services/modules/errorRedoService';
import { LISTENING_MASK_MODE_META } from '../../utils/listeningMaskPolicy';
import {
  groupTargetedRedoItems,
} from '../../utils/passageContextResolver';
import { buildTargetedRedoItemsFromErrors } from '../../utils/targetedRedoQuickBuilder';
import { recordErrorInterventions } from '../../utils/errorInterventionStore';
import { Modal } from '../ui/Modal';

interface AssignTargetedRedoModalProps {
  open: boolean;
  onClose: () => void;
  teacherId?: string;
  student: StudentRecord;
  selectedErrors: ErrorBankRecord[];
  allAssignments: AssignmentRecord[];
  allQuestions: QuestionRecord[];
  existingErrorRedos?: ErrorRedoTaskRecord[];
  track?: AssignmentTrack;
  onAssigned?: (created: ErrorRedoTaskRecord) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const AssignTargetedRedoModal: React.FC<AssignTargetedRedoModalProps> = ({
  open,
  onClose,
  teacherId,
  student,
  selectedErrors,
  allAssignments,
  allQuestions,
  existingErrorRedos = [],
  track = 'toeic',
  onAssigned,
  onNotify,
}) => {
  const nextSeqNum = useMemo(() => {
    const countForStudent = existingErrorRedos.filter(
      (t) => t.student_id === student.id
    ).length;
    return String(countForStudent + 1).padStart(2, '0');
  }, [existingErrorRedos, student.id]);

  const [title, setTitle] = useState('');
  const [dueAtLocal, setDueAtLocal] = useState('');
  const [teacherNote, setTeacherNote] = useState('');
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [requireEvidence, setRequireEvidence] = useState(false);
  const [listeningMaskMode, setListeningMaskMode] =
    useState<ListeningMaskMode>('exam_standard');
  const [allowStudentToggleMask, setAllowStudentToggleMask] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdTask, setCreatedTask] = useState<ErrorRedoTaskRecord | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(`Làm lại câu sai chọn lọc #${nextSeqNum} — ${student.name}`);
    setDueAtLocal('');
    setTeacherNote('');
    setShuffleOptions(true);
    setRequireEvidence(false);
    setListeningMaskMode('exam_standard');
    setAllowStudentToggleMask(true);
    setSubmitting(false);
    setErrorMsg(null);
    setCreatedTask(null);
  }, [open, student.id, student.name, nextSeqNum]);

  // Dựng danh sách item đã kế thừa trọn vẹn Đoạn văn/Ngữ cảnh + Trạng thái xáo trộn
  const resolvedItems: TargetedRedoItemPayload[] = useMemo(
    () =>
      buildTargetedRedoItemsFromErrors({
        selectedErrors,
        allAssignments,
        allQuestions,
      }),
    [selectedErrors, allAssignments, allQuestions]
  );

  const previewGroups = useMemo(
    () => groupTargetedRedoItems(resolvedItems),
    [resolvedItems]
  );

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resolvedItems.length === 0) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const created = await errorRedoService.createTask({
        teacherId,
        studentId: student.id,
        title: title.trim() || `Làm lại câu sai chọn lọc #${nextSeqNum} — ${student.name}`,
        track,
        teacherNote: teacherNote.trim() || null,
        dueAt: dueAtLocal ? new Date(dueAtLocal).toISOString() : null,
        shuffleOptions,
        requireEvidence,
        listeningMaskMode,
        allowStudentToggleMask,
        items: resolvedItems,
      });

      recordErrorInterventions(
        student.id,
        resolvedItems.map((it) => it.error_bank_id),
        resolvedItems.map((it) => it.question_id).filter((x): x is string => Boolean(x)),
        {
          kind: 'targeted_redo',
          title: created.title,
          assignedAt: created.created_at,
        }
      );

      setCreatedTask(created);
      onAssigned?.(created);
      onNotify?.(
        `Đã giao phiếu "${created.title}" (${resolvedItems.length} câu) cho ${student.name}!`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể giao bài làm lại.';
      setErrorMsg(msg);
      onNotify?.(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const zaloMessage = useMemo(() => {
    if (!createdTask) return '';
    const dueStr = createdTask.due_at
      ? `\n• Hạn hoàn thành: ${new Date(createdTask.due_at).toLocaleString('vi-VN')}`
      : '';
    const noteStr = createdTask.teacher_note ? `\n• Lời dặn: ${createdTask.teacher_note}` : '';
    return [
      `[NHIỆM VỤ LÀM LẠI CÂU SAI · ${student.name.toUpperCase()}]`,
      `• Bài: ${createdTask.title}`,
      `• Số câu cần sửa: ${createdTask.items.length} câu (giữ nguyên đoạn văn/hội thoại gốc, chỉ hiện đúng câu em cần sửa${createdTask.shuffle_options ? ' & đã đảo thứ tự đáp án A-D' : ''})`,
      dueStr + noteStr,
      `• Em mở Cổng Học sinh -> tab "Cần làm / Cần sửa lại" để hoàn thành nhé!`,
    ]
      .filter(Boolean)
      .join('\n');
  }, [createdTask, student.name]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Giao Làm lại Câu yếu chọn lọc · ${student.name}`}
      subtitle="Giữ nguyên Đoạn văn/Ngữ cảnh gốc, tự động ẩn mọi câu anh em không chọn và xáo trộn A-B-C-D chống học vẹt."
      maxWidthClass="max-w-3xl"
    >
      {createdTask ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)] p-4 flex items-start gap-3">
            <Check className="w-5 h-5 text-[var(--fc-study-success)] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs sm:text-sm text-[var(--fc-study-success-ink)]">
              <p className="font-extrabold">
                Đã giao thành công &ldquo;{createdTask.title}&rdquo; cho {student.name}!
              </p>
              <p className="text-[var(--fc-study-success-ink)]">
                Phiếu làm lại chỉ định đích danh học sinh <strong>{student.name}</strong> (PIN:{' '}
                <code>{student.pin_code}</code>) và đã cập nhật huy hiệu{' '}
                <strong>⏳ Đang giao HS làm lại</strong> trong Kho câu yếu.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-fc-muted">
              Tin nhắn báo nhanh qua Zalo:
            </label>
            <textarea
              rows={5}
              readOnly
              value={zaloMessage}
              className="w-full rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] p-3 text-xs text-fc-text"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(zaloMessage).then(() => {
                  onNotify?.('Đã sao chép tin nhắn gửi Zalo!');
                });
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-[var(--fc-study-success-ink)] bg-[var(--fc-study-success-bg)] hover:bg-fc-success-bg transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy tin nhắn báo Zalo</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-extrabold text-white bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)]"
            >
              Hoàn tất &amp; Đóng
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleAssign} className="space-y-4">
          {errorMsg ? (
            <div className="rounded-xl border border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--fc-study-error)]">
              {errorMsg}
            </div>
          ) : null}

          {/* Bản Xem Trước Cấu Trúc Đề Làm Lại */}
          <div className="rounded-2xl border border-[var(--fc-study-selected-border)]/80 bg-gradient-to-br from-indigo-50/60 via-white to-slate-50 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[var(--fc-ui-text)]">
                <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)]" />
                <span>
                  Bản Xem Trước Cấu Trúc Đề Làm Lại ({resolvedItems.length} câu đã chọn)
                </span>
              </div>
              <span className="text-[11px] font-semibold text-fc-muted">
                {previewGroups.length} khối hiển thị
              </span>
            </div>

            <div className="max-h-60 overflow-y-auto clean-scroll space-y-2 pr-1">
              {previewGroups.map((g) => {
                const selectedNumLabels = g.items.map((it) =>
                  it.question_number ? `Q${it.question_number}` : it.source_label
                );
                const hiddenCount = Math.max(0, g.siblingTotalCount - g.items.length);
                const isContextual = g.hasSharedContext && (g.part === 3 || g.part === 4 || g.part === 6 || g.part === 7);

                return (
                  <div
                    key={g.groupKey}
                    className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        {isContextual ? (
                          g.part <= 4 ? (
                            <Headphones className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0 mt-0.5" />
                          ) : (
                            <BookOpen className="w-4 h-4 text-fc-primary shrink-0 mt-0.5" />
                          )
                        ) : (
                          <FileSearch className="w-4 h-4 text-fc-muted shrink-0 mt-0.5" />
                        )}
                        <div className="text-xs text-fc-text leading-relaxed">
                          {isContextual ? (
                            <span>
                              <strong>
                                {g.part <= 4 ? `Hội thoại/Bài nói Part ${g.part}` : `Đoạn văn Part ${g.part}`}
                                {g.groupRangeLabel ? ` (Gốc ${g.groupRangeLabel})` : ''}:
                              </strong>{' '}
                              Hiển thị đầy đủ {g.part <= 4 ? 'audio & ngữ cảnh' : 'đoạn văn'} +{' '}
                              <span className="font-bold text-[var(--fc-study-primary)]">
                                CHỈ hiện {g.items.length} câu làm lại ({selectedNumLabels.join(', ')})
                              </span>
                              {hiddenCount > 0 ? (
                                <span className="text-fc-muted">
                                  {' '}
                                  · Đã ẩn {hiddenCount} câu không chọn
                                </span>
                              ) : null}
                              {g.part === 6 && g.nonTargetBlanks.length > 0 ? (
                                <span className="block text-[11px] text-[var(--fc-study-success-ink)] font-semibold mt-0.5">
                                  ✓ Tự động điền từ đúng màu xám dịu vào {g.nonTargetBlanks.length} ô trống còn lại để liền mạch nghĩa.
                                </span>
                              ) : null}
                            </span>
                          ) : (
                            <span>
                              <strong>Câu đơn Part {g.part}:</strong> {g.items.length} câu (
                              {selectedNumLabels.join(', ')})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pl-6">
                      {g.items.map((it) => {
                        const willShuffle = shuffleOptions && it.can_shuffle;
                        return (
                          <span
                            key={it.error_bank_id}
                            title={it.shuffle_lock_reason ?? undefined}
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold border ${
                              willShuffle
                                ? 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]'
                                : 'bg-fc-workspace text-fc-muted border-[var(--fc-ui-divider)]'
                            }`}
                          >
                            {willShuffle ? (
                              <Shuffle className="w-2.5 h-2.5" />
                            ) : (
                              <Lock className="w-2.5 h-2.5" />
                            )}
                            <span>
                              {it.question_number ? `Q${it.question_number}` : it.source_label}:{' '}
                              {willShuffle ? 'Xáo trộn A–D' : 'Khóa thứ tự'}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tùy chọn xáo trộn & trích bằng chứng */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3 flex items-start gap-2.5 cursor-pointer hover:bg-[var(--fc-study-workspace)]/70">
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-fc-control text-[var(--fc-study-primary)]"
              />
              <div>
                <div className="text-xs font-bold text-[var(--fc-ui-text)]">
                  🔀 Xáo trộn vị trí các phương án A, B, C, D
                </div>
                <div className="text-[11px] text-fc-muted mt-0.5">
                  Tự khóa đối với Part 1–2, T/F/NG và câu chèn [1]–[4].
                </div>
              </div>
            </label>

            <label className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3 flex items-start gap-2.5 cursor-pointer hover:bg-[var(--fc-study-workspace)]/70">
              <input
                type="checkbox"
                checked={requireEvidence}
                onChange={(e) => setRequireEvidence(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-fc-control text-[var(--fc-study-primary)]"
              />
              <div>
                <div className="text-xs font-bold text-[var(--fc-ui-text)]">
                  🔍 Yêu cầu HS trích/chọn bằng chứng trước khi chốt
                </div>
                <div className="text-[11px] text-fc-muted mt-0.5">
                  Tắt mặc định để làm nhanh; bật khi muốn rèn đọc sâu.
                </div>
              </div>
            </label>
          </div>

          {resolvedItems.some((it) => it.part <= 4) ? (
            <div className="rounded-xl border border-[var(--fc-study-selected-border)]/80 bg-[var(--fc-study-selected)]/40 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--fc-ui-text)]">
                  <Eye className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                  <span>👁 Chế độ hiển thị Đề &amp; Phương án bài Nghe</span>
                </label>
                <select
                  value={listeningMaskMode}
                  onChange={(e) =>
                    setListeningMaskMode(e.target.value as ListeningMaskMode)
                  }
                  className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-[var(--fc-study-selected-border)] rounded-lg"
                >
                  {(['off', 'exam_standard', 'stem_only'] as ListeningMaskMode[]).map(
                    (k) => (
                      <option key={k} value={k}>
                        {LISTENING_MASK_MODE_META[k].label}
                      </option>
                    )
                  )}
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-fc-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowStudentToggleMask}
                  onChange={(e) => setAllowStudentToggleMask(e.target.checked)}
                  className="h-4 w-4 rounded border-fc-control text-[var(--fc-study-primary)]"
                />
                <span>
                  Cho phép học sinh tự bấm Bật/Tắt xem chữ câu hỏi khi đang luyện (nút A–D luôn hiển thị)
                </span>
              </label>
            </div>
          ) : null}

          {/* Tên phiếu, hạn nộp & lời dặn */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Tên phiếu Làm lại
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-[var(--fc-ui-divider)] px-3 py-2 text-sm font-semibold text-[var(--fc-ui-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Hạn nộp (tùy chọn)
              </label>
              <input
                type="datetime-local"
                value={dueAtLocal}
                onChange={(e) => setDueAtLocal(e.target.value)}
                className="w-full rounded-xl border border-[var(--fc-ui-divider)] px-3 py-2 text-xs text-fc-text"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-fc-text mb-1">
              Lời dặn của thầy/cô (tùy chọn)
            </label>
            <input
              type="text"
              value={teacherNote}
              onChange={(e) => setTeacherNote(e.target.value)}
              placeholder="VD: Đọc kỹ đoạn văn đối chiếu từ đồng nghĩa trước khi chọn nhé!"
              className="w-full rounded-xl border border-[var(--fc-ui-divider)] px-3 py-2 text-sm text-fc-text"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-fc-text bg-white border border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting || resolvedItems.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold text-white bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-50 shadow-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {submitting ? 'Đang giao...' : `Giao bài Làm lại ngay (${resolvedItems.length} câu)`}
              </span>
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};
