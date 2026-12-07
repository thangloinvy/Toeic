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
import { canShuffleQuestion } from '../../utils/optionShuffler';
import {
  extractQuestionNumber,
  groupTargetedRedoItems,
  resolveQuestionSharedContext,
} from '../../utils/passageContextResolver';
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

  const questionsById = useMemo(
    () => new Map(allQuestions.map((q) => [q.id, q])),
    [allQuestions]
  );

  // Dựng danh sách item đã kế thừa trọn vẹn Đoạn văn/Ngữ cảnh + Trạng thái xáo trộn
  const resolvedItems: TargetedRedoItemPayload[] = useMemo(() => {
    const selectedQuestionIdSet = new Set<string>(
      selectedErrors.map((eb) => eb.question_id || eb.id)
    );

    return selectedErrors.map((eb, idx) => {
      const linkedQ = eb.question_id ? questionsById.get(eb.question_id) : undefined;
      const mergedTarget = {
        ...eb,
        id: eb.question_id || eb.id,
        assignment_id: eb.assignment_id ?? linkedQ?.assignment_id ?? undefined,
        group_id: eb.group_id ?? linkedQ?.group_id ?? null,
        passage_text: eb.passage_text?.trim()
          ? eb.passage_text
          : linkedQ?.passage_text ?? null,
        audio_url: eb.audio_url?.trim() ? eb.audio_url : linkedQ?.audio_url ?? null,
        audio_script: eb.audio_script?.trim()
          ? eb.audio_script
          : linkedQ?.audio_script ?? null,
        question_text: eb.question_text || linkedQ?.question_text || '',
        options: (eb.options &&
        Object.values(eb.options).some((v) => String(v ?? '').trim())
          ? eb.options
          : linkedQ?.options ?? {}) as Record<string, string>,
        correct_option: eb.correct_option || linkedQ?.correct_option || 'A',
        question_format: linkedQ?.question_format,
        accepted_answers: linkedQ?.accepted_answers,
        order_index: linkedQ?.order_index ?? idx + 1,
      };

      const ctx = resolveQuestionSharedContext(
        mergedTarget,
        allAssignments,
        allQuestions,
        selectedQuestionIdSet
      );

      const shuffleCheck = canShuffleQuestion({
        part: eb.part,
        questionFormat: linkedQ?.question_format,
        questionText: mergedTarget.question_text,
        options: mergedTarget.options,
      });

      const qNum =
        ctx.question_number ??
        extractQuestionNumber(eb.source_label, mergedTarget.question_text, idx + 1);

      return {
        error_bank_id: eb.id,
        question_id: eb.question_id ?? linkedQ?.id ?? null,
        assignment_id: ctx.source_assignment_id,
        part: eb.part,
        question_format: linkedQ?.question_format,
        source_label: eb.source_label,
        question_number: qNum,
        passage_group_key: ctx.passage_group_key,
        group_range_label: ctx.group_range_label,
        sibling_total_count: ctx.sibling_total_count,
        has_shared_context: ctx.has_shared_context,
        passage_text: ctx.passage_text,
        passage_html: ctx.passage_html,
        image_url: ctx.image_url,
        audio_url: ctx.audio_url,
        audio_script: ctx.audio_script,
        non_target_blanks: ctx.non_target_blanks,
        question_text: mergedTarget.question_text,
        options: mergedTarget.options,
        correct_option: mergedTarget.correct_option,
        accepted_answers: linkedQ?.accepted_answers,
        original_wrong_option:
          eb.last_selected_option ?? eb.selected_option ?? null,
        explanation: eb.explanation || linkedQ?.explanation || '',
        evidence_sentence: eb.evidence_sentence ?? linkedQ?.evidence_sentence ?? null,
        can_shuffle: shuffleCheck.canShuffle,
        shuffle_lock_reason: shuffleCheck.reason,
      };
    });
  }, [selectedErrors, allAssignments, allQuestions, questionsById]);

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
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
            <Check className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs sm:text-sm text-emerald-950">
              <p className="font-extrabold">
                Đã giao thành công &ldquo;{createdTask.title}&rdquo; cho {student.name}!
              </p>
              <p className="text-emerald-800">
                Phiếu làm lại chỉ định đích danh học sinh <strong>{student.name}</strong> (PIN:{' '}
                <code>{student.pin_code}</code>) và đã cập nhật huy hiệu{' '}
                <strong>⏳ Đang giao HS làm lại</strong> trong Kho câu yếu.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-600">
              Tin nhắn báo nhanh qua Zalo:
            </label>
            <textarea
              rows={5}
              readOnly
              value={zaloMessage}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800"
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
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy tin nhắn báo Zalo</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-700"
            >
              Hoàn tất &amp; Đóng
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleAssign} className="space-y-4">
          {errorMsg ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {errorMsg}
            </div>
          ) : null}

          {/* Bản Xem Trước Cấu Trúc Đề Làm Lại */}
          <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/60 via-white to-slate-50 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-indigo-900">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <span>
                  Bản Xem Trước Cấu Trúc Đề Làm Lại ({resolvedItems.length} câu đã chọn)
                </span>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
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
                    className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        {isContextual ? (
                          g.part <= 4 ? (
                            <Headphones className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                          ) : (
                            <BookOpen className="w-4 h-4 text-violet-600 shrink-0 mt-0.5" />
                          )
                        ) : (
                          <FileSearch className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                        )}
                        <div className="text-xs text-slate-800 leading-relaxed">
                          {isContextual ? (
                            <span>
                              <strong>
                                {g.part <= 4 ? `Hội thoại/Bài nói Part ${g.part}` : `Đoạn văn Part ${g.part}`}
                                {g.groupRangeLabel ? ` (Gốc ${g.groupRangeLabel})` : ''}:
                              </strong>{' '}
                              Hiển thị đầy đủ {g.part <= 4 ? 'audio & ngữ cảnh' : 'đoạn văn'} +{' '}
                              <span className="font-bold text-indigo-700">
                                CHỈ hiện {g.items.length} câu làm lại ({selectedNumLabels.join(', ')})
                              </span>
                              {hiddenCount > 0 ? (
                                <span className="text-slate-500">
                                  {' '}
                                  · Đã ẩn {hiddenCount} câu không chọn
                                </span>
                              ) : null}
                              {g.part === 6 && g.nonTargetBlanks.length > 0 ? (
                                <span className="block text-[11px] text-emerald-700 font-semibold mt-0.5">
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
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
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
            <label className="rounded-xl border border-slate-200 bg-white p-3 flex items-start gap-2.5 cursor-pointer hover:bg-slate-50/70">
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <div>
                <div className="text-xs font-bold text-slate-900">
                  🔀 Xáo trộn vị trí các phương án A, B, C, D
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Tự khóa đối với Part 1–2, T/F/NG và câu chèn [1]–[4].
                </div>
              </div>
            </label>

            <label className="rounded-xl border border-slate-200 bg-white p-3 flex items-start gap-2.5 cursor-pointer hover:bg-slate-50/70">
              <input
                type="checkbox"
                checked={requireEvidence}
                onChange={(e) => setRequireEvidence(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <div>
                <div className="text-xs font-bold text-slate-900">
                  🔍 Yêu cầu HS trích/chọn bằng chứng trước khi chốt
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Tắt mặc định để làm nhanh; bật khi muốn rèn đọc sâu.
                </div>
              </div>
            </label>
          </div>

          {resolvedItems.some((it) => it.part <= 4) ? (
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                  <Eye className="w-3.5 h-3.5 text-indigo-600" />
                  <span>👁 Chế độ hiển thị Đề &amp; Phương án bài Nghe</span>
                </label>
                <select
                  value={listeningMaskMode}
                  onChange={(e) =>
                    setListeningMaskMode(e.target.value as ListeningMaskMode)
                  }
                  className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-indigo-200 rounded-lg"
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
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowStudentToggleMask}
                  onChange={(e) => setAllowStudentToggleMask(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên phiếu Làm lại
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Hạn nộp (tùy chọn)
              </label>
              <input
                type="datetime-local"
                value={dueAtLocal}
                onChange={(e) => setDueAtLocal(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Lời dặn của thầy/cô (tùy chọn)
            </label>
            <input
              type="text"
              value={teacherNote}
              onChange={(e) => setTeacherNote(e.target.value)}
              placeholder="VD: Đọc kỹ đoạn văn đối chiếu từ đồng nghĩa trước khi chọn nhé!"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting || resolvedItems.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 shadow-xs"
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
