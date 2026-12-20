import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  Headphones,
  RefreshCw,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type {
  AssignmentTrack,
  ListeningMaskMode,
  ListeningRedoItem,
  ListeningRedoWithSubmission,
  StudentRecord,
} from '../../../types';
import { listeningRedoService } from '../../../services/modules/listeningRedoService';
import { LISTENING_MASK_MODE_META } from '../../../utils/listeningMaskPolicy';
import { isRealHttpAudioUrl } from '../../../utils/questionAudioResolver';
import { buildStudentHubLink } from '../../../utils/routing';
import {
  extractKeyListeningSentence,
  listScriptCandidateSentences,
} from '../../../utils/keyListeningSentenceExtractor';
import { tokenizeDictationTarget } from '../../../utils/dictationMatcher';
import { Modal } from '../../ui/Modal';

export interface ListeningRedoCandidateInput {
  question_id: string;
  question_order: number;
  part: number;
  part_label: string;
  audio_url: string | null;
  audio_script: string;
  passage_text?: string | null;
  evidence_sentence?: string | null;
  question_text: string;
  options: Record<string, string>;
  correct_option: string;
  original_wrong_option?: string | null;
  explanation?: string | null;
  source_label?: string | null;
}

interface EditableCandidateItem extends ListeningRedoItem {
  selected: boolean;
  part2Mode: 'stem' | 'answer';
  part2StemSentence: string;
  part2AnswerSentence: string | null;
  scriptCandidates: ReturnType<typeof listScriptCandidateSentences>;
  source_label?: string | null;
}

interface AssignListeningRedoModalProps {
  open: boolean;
  onClose: () => void;
  teacherId?: string | null;
  student: StudentRecord;
  defaultTitle: string;
  track?: AssignmentTrack | string;
  sourceSubmissionId?: string | null;
  sourceAssignmentId?: string | null;
  candidates: ListeningRedoCandidateInput[];
  onCreated?: (created: ListeningRedoWithSubmission) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function buildEditableCandidate(
  c: ListeningRedoCandidateInput
): EditableCandidateItem {
  const effectiveScript = (c.audio_script || c.passage_text || '').trim();
  const extractedStem = extractKeyListeningSentence({
    part: c.part,
    audio_script: effectiveScript,
    passage_text: c.passage_text,
    evidence_sentence: c.evidence_sentence,
    question_text: c.question_text,
    options: c.options,
    correct_option: c.correct_option,
    part2Mode: 'stem',
  });
  const candidatesList = listScriptCandidateSentences(effectiveScript, c.part);

  return {
    question_id: c.question_id,
    question_order: c.question_order,
    part: c.part,
    part_label: c.part_label,
    audio_url: isRealHttpAudioUrl(c.audio_url) ? c.audio_url : null,
    audio_script: effectiveScript || null,
    question_text: c.question_text,
    options: c.options,
    correct_option: c.correct_option,
    original_wrong_option: c.original_wrong_option ?? null,
    target_dictation_sentence: extractedStem.targetSentence,
    context_before: extractedStem.contextBefore,
    context_after: extractedStem.contextAfter,
    dictation_role_label_vi: extractedStem.roleLabelVi,
    is_audio_letter_locked: extractedStem.isAudioLetterLocked,
    explanation: c.explanation ?? null,
    selected: true,
    part2Mode: 'stem',
    part2StemSentence: extractedStem.targetSentence,
    part2AnswerSentence: extractedStem.part2AnswerAlternative ?? null,
    scriptCandidates: candidatesList,
    source_label: c.source_label ?? null,
  };
}

export const AssignListeningRedoModal: React.FC<
  AssignListeningRedoModalProps
> = ({
  open,
  onClose,
  teacherId,
  student,
  defaultTitle,
  track = 'toeic',
  sourceSubmissionId,
  sourceAssignmentId,
  candidates,
  onCreated,
  onNotify,
}) => {
  const [title, setTitle] = useState(defaultTitle);
  const [teacherNote, setTeacherNote] = useState(
    'Nghe kỹ băng gốc không giới hạn lượt, chép chính xác câu chốt trước rồi mới đọc kỹ chọn lại đáp án đúng nhé!'
  );
  const [maxHintRatio, setMaxHintRatio] = useState<number>(0.25);
  const [listeningMaskMode, setListeningMaskMode] =
    useState<ListeningMaskMode>('exam_standard');
  const [allowStudentToggleMask, setAllowStudentToggleMask] = useState<boolean>(true);
  const [dueAt, setDueAt] = useState<string>('');
  const [items, setItems] = useState<EditableCandidateItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(defaultTitle);
    setListeningMaskMode('exam_standard');
    setAllowStudentToggleMask(true);
    setItems(candidates.map(buildEditableCandidate));
  }, [open, defaultTitle, candidates]);

  const selectedItems = useMemo(
    () => items.filter((it) => it.selected),
    [items]
  );

  const missingDictationCount = useMemo(
    () =>
      selectedItems.filter(
        (it) => it.target_dictation_sentence.trim().length < 3
      ).length,
    [selectedItems]
  );

  const updateItem = (
    idx: number,
    updater: (cur: EditableCandidateItem) => EditableCandidateItem
  ) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? updater(it) : it)));
  };

  const handleTogglePart2Mode = (idx: number) => {
    updateItem(idx, (cur) => {
      if (cur.part !== 2 || !cur.part2AnswerSentence) return cur;
      const nextMode = cur.part2Mode === 'stem' ? 'answer' : 'stem';
      const extracted = extractKeyListeningSentence({
        part: cur.part,
        audio_script: cur.audio_script,
        question_text: cur.question_text,
        options: cur.options,
        correct_option: cur.correct_option,
        part2Mode: nextMode,
      });
      return {
        ...cur,
        part2Mode: nextMode,
        target_dictation_sentence: extracted.targetSentence,
        context_before: extracted.contextBefore,
        context_after: extracted.contextAfter,
        dictation_role_label_vi: extracted.roleLabelVi,
      };
    });
  };

  const handleSubmitAndCopyZalo = async () => {
    if (selectedItems.length === 0 || missingDictationCount > 0) return;
    setSubmitting(true);
    try {
      const payloadItems: ListeningRedoItem[] = selectedItems.map(
        ({
          selected: _s,
          part2Mode: _m,
          part2StemSentence: _st,
          part2AnswerSentence: _an,
          scriptCandidates: _sc,
          source_label: _sl,
          ...rest
        }) => ({
          ...rest,
          target_dictation_sentence: rest.target_dictation_sentence.trim(),
        })
      );

      const created = await listeningRedoService.createTask({
        teacherId: teacherId ?? null,
        studentId: student.id,
        sourceSubmissionId: sourceSubmissionId ?? null,
        sourceAssignmentId: sourceAssignmentId ?? null,
        title: title.trim() || defaultTitle,
        track,
        teacherNote: teacherNote.trim() || null,
        maxHintRatio,
        listeningMaskMode,
        allowStudentToggleMask,
        items: payloadItems,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
      });

      const hubLink = buildStudentHubLink();
      const zaloMsg = [
        `Chào ${student.name}, Thầy/Cô vừa giao bài "Làm lại Câu Nghe sai (2 Bước)" cho em:`,
        `• Bài tập: ${created.task.title} (${payloadItems.length} câu Listening)`,
        `• Yêu cầu: Bước 1 Nghe & chép chính xác câu chốt (gợi ý tối đa ${Math.round(maxHintRatio * 100)}%) → Bước 2 Nghe & chọn lại đáp án chuẩn.`,
        dueAt ? `• Hạn hoàn thành: ${new Date(dueAt).toLocaleString('vi-VN')}` : null,
        `• Mở Cổng Học sinh tại: ${hubLink}`,
        `• Mã PIN đăng nhập: ${student.pin_code}`,
      ]
        .filter(Boolean)
        .join('\n');

      try {
        await navigator.clipboard?.writeText(zaloMsg);
        onNotify?.(
          `Đã giao ${payloadItems.length} câu Làm lại Listening cho ${student.name} & copy tin nhắn Zalo!`,
          'success'
        );
      } catch {
        onNotify?.(
          `Đã giao ${payloadItems.length} câu Làm lại Listening cho ${student.name}!`,
          'success'
        );
      }

      onCreated?.(created);
      onClose();
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : 'Không thể giao bài Làm lại Listening.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Giao Yêu cầu Làm lại Câu Nghe sai (2 Bước)"
      subtitle={`Học viên: ${student.name} · Hệ thống tự trích xuất đúng câu bằng chứng quan trọng để em chép chính tả trước khi chọn lại đáp án`}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Global Task Controls */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-[#FAF9F7] border border-[var(--ux-line)] rounded-2xl p-4">
          <div className="md:col-span-6 space-y-1">
            <label className="text-xs font-bold text-slate-600">
              Tên phiếu Làm lại Listening
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm font-semibold bg-white border border-[var(--atelier-rule)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--ux-accent)]/30"
            />
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-xs font-bold text-slate-600">
              Ngưỡng gợi ý tối đa (Bước 1)
            </label>
            <select
              value={String(maxHintRatio)}
              onChange={(e) => setMaxHintRatio(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-semibold bg-white border border-[var(--atelier-rule)] rounded-xl focus:outline-none"
            >
              <option value="0.2">20% (Khắt khe)</option>
              <option value="0.25">25% (Mặc định)</option>
              <option value="0.3">30% (Nới lỏng)</option>
            </select>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-xs font-bold text-slate-600">
              Hạn hoàn thành (tuỳ chọn)
            </label>
            <input
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-white border border-[var(--atelier-rule)] rounded-xl focus:outline-none"
            />
          </div>

          <div className="md:col-span-12 space-y-1">
            <label className="text-xs font-bold text-slate-600">
              Lời dặn của Thầy/Cô gửi học viên
            </label>
            <input
              type="text"
              value={teacherNote}
              onChange={(e) => setTeacherNote(e.target.value)}
              placeholder="VD: Nghe kỹ 3 từ đầu câu hỏi Part 2 trước khi chọn đáp án..."
              className="w-full px-3 py-2 text-xs font-medium bg-white border border-[var(--atelier-rule)] rounded-xl focus:outline-none"
            />
          </div>

          <div className="md:col-span-12 pt-2 border-t border-[var(--atelier-rule)]/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--atelier-ink)]">
                <Eye className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                <span>👁 Chế độ hiển thị Đề Bước 2:</span>
              </span>
              <select
                value={listeningMaskMode}
                onChange={(e) =>
                  setListeningMaskMode(e.target.value as ListeningMaskMode)
                }
                className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-[var(--atelier-border-indigo-soft)] rounded-xl"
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
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={allowStudentToggleMask}
                onChange={(e) => setAllowStudentToggleMask(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[var(--fc-study-primary)]"
              />
              <span>Cho phép HS bấm Bật/Tắt xem chữ câu hỏi</span>
            </label>
          </div>
        </div>

        {/* Summary Selection Pill Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--fc-study-selected)] text-[var(--ux-accent)] border border-[var(--atelier-border-indigo-soft)] font-bold">
              <Headphones className="w-3.5 h-3.5" />
              <span>
                Đã chọn {selectedItems.length}/{items.length} câu Listening
              </span>
            </span>
            {missingDictationCount > 0 ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[#85520A]/30 font-bold">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>
                  {missingDictationCount} câu chưa có câu chốt — hãy gõ nhanh bên dưới
                </span>
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setItems((prev) => prev.map((it) => ({ ...it, selected: true })))
              }
              className="font-bold text-[var(--ux-accent)] hover:underline"
            >
              Chọn tất cả
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() =>
                setItems((prev) => prev.map((it) => ({ ...it, selected: false })))
              }
              className="font-semibold text-slate-500 hover:underline"
            >
              Bỏ chọn
            </button>
          </div>
        </div>

        {/* Candidate Items List */}
        {items.length === 0 ? (
          <div className="p-8 text-center rounded-2xl border border-[var(--atelier-rule)] bg-[var(--fc-study-workspace)] text-sm text-slate-500">
            Không có câu Listening sai nào trong danh sách này.
          </div>
        ) : (
          <div className="space-y-3 max-h-[54vh] overflow-y-auto pr-1">
            {items.map((item, idx) => {
              const wordCount = tokenizeDictationTarget(
                item.target_dictation_sentence
              ).length;
              const hasRealAudio = isRealHttpAudioUrl(item.audio_url);

              return (
                <div
                  key={`${item.question_id}-${idx}`}
                  className={`rounded-2xl border p-4 space-y-3 transition-all ${
                    item.selected
                      ? 'bg-white border-[var(--ux-accent)]/35 shadow-2xs'
                      : 'bg-[var(--fc-study-workspace)]/70 border-[var(--atelier-rule)] opacity-65'
                  }`}
                >
                  {/* Item Top Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={(e) =>
                          updateItem(idx, (cur) => ({
                            ...cur,
                            selected: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 rounded border-slate-300 text-[var(--ux-accent)]"
                      />
                      <span className="text-sm font-extrabold text-[var(--atelier-ink)]">
                        {item.part_label}
                      </span>
                      {item.source_label ? (
                        <span className="text-[11px] font-medium text-slate-500">
                          ({item.source_label})
                        </span>
                      ) : null}
                      {item.original_wrong_option ? (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[#AF3047]/25">
                          HS chọn: {item.original_wrong_option} → Đúng: {item.correct_option}
                        </span>
                      ) : null}
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      {hasRealAudio ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[#168260]/25">
                          <Volume2 className="w-3 h-3" />
                          <span>Audio MP3 gốc</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[#85520A]/25">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Chưa khớp link MP3</span>
                        </span>
                      )}

                      {item.part === 2 && item.part2AnswerSentence ? (
                        <button
                          type="button"
                          onClick={() => handleTogglePart2Mode(idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] text-[var(--ux-accent)] border border-[var(--atelier-border-indigo-soft)] text-[11px] font-bold transition-colors"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>
                            {item.part2Mode === 'stem'
                              ? 'Đang chép: Câu hỏi gốc · Đổi sang Câu trả lời đúng'
                              : 'Đang chép: Câu trả lời đúng · Đổi lại Câu hỏi gốc'}
                          </span>
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Mini Real Audio Preview (Zero TTS) */}
                  {hasRealAudio && item.audio_url ? (
                    <audio
                      controls
                      preload="none"
                      src={item.audio_url}
                      className="w-full h-9"
                    />
                  ) : null}

                  {/* Highlighted Target Dictation Sentence Box */}
                  <div className="rounded-xl bg-[#EAF8F2] border border-[#119C72]/35 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[#0B7352]">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{item.dictation_role_label_vi}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white text-[#0B7352] border border-[#119C72]/30 text-[11px] font-extrabold tabular-nums">
                        {wordCount} từ
                      </span>
                    </div>

                    {item.context_before ? (
                      <div className="text-[11px] text-slate-600 italic">
                        Trước: &ldquo;{item.context_before}&rdquo;
                      </div>
                    ) : null}

                    <input
                      type="text"
                      value={item.target_dictation_sentence}
                      onChange={(e) =>
                        updateItem(idx, (cur) => ({
                          ...cur,
                          target_dictation_sentence: e.target.value,
                        }))
                      }
                      placeholder="Nhập hoặc chọn câu chốt cần học sinh nghe chép chính tả..."
                      className="w-full px-3 py-2 text-sm font-bold text-[var(--atelier-ink)] bg-white border border-[#119C72]/35 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#119C72]/30"
                    />

                    {item.context_after ? (
                      <div className="text-[11px] text-slate-600 italic">
                        Sau: &ldquo;{item.context_after}&rdquo;
                      </div>
                    ) : null}
                  </div>

                  {/* 1-Click Script Candidate Selector */}
                  {item.scriptCandidates.length > 1 ? (
                    <details className="rounded-xl border border-[var(--atelier-rule)] bg-[var(--fc-study-workspace)]/70 px-3 py-2">
                      <summary className="cursor-pointer text-xs font-bold text-slate-700 select-none">
                        Bấm chọn câu khác trong Audio Script ({item.scriptCandidates.length} câu)
                      </summary>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {item.scriptCandidates.map((cand) => {
                          const isCurrent =
                            cand.sentence.trim().toLowerCase() ===
                            item.target_dictation_sentence.trim().toLowerCase();
                          return (
                            <button
                              key={`${item.question_id}-cand-${cand.index}`}
                              type="button"
                              onClick={() =>
                                updateItem(idx, (cur) => ({
                                  ...cur,
                                  target_dictation_sentence: cand.sentence,
                                  context_before: cand.contextBefore,
                                  context_after: cand.contextAfter,
                                }))
                              }
                              className={`text-left px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                                isCurrent
                                  ? 'bg-[#119C72] text-white border-[#119C72] font-bold'
                                  : 'bg-white text-slate-700 border-[var(--atelier-rule)] hover:border-[var(--ux-accent)]'
                              }`}
                            >
                              {isCurrent ? (
                                <Check className="w-3 h-3 inline mr-1" />
                              ) : null}
                              {cand.labelVi ? (
                                <span className="font-bold opacity-80 mr-1">
                                  [{cand.labelVi}]
                                </span>
                              ) : null}
                              <span>{cand.sentence}</span>
                            </button>
                          );
                        })}
                      </div>
                    </details>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        {/* Footer Buttons */}
        <div className="pt-3 border-t border-[var(--atelier-rule)] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[var(--ux-mint)]" />
            <span>
              Part 1 &amp; 2 giữ đúng A-B-C; Part 3/4/IELTS tự xáo trộn đáp án Bước 2
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 bg-white border border-[var(--atelier-rule)] rounded-xl hover:bg-[var(--fc-study-workspace)]"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={
                submitting ||
                selectedItems.length === 0 ||
                missingDictationCount > 0
              }
              onClick={() => void handleSubmitAndCopyZalo()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-white bg-[var(--ux-accent)] hover:opacity-95 disabled:opacity-45 rounded-xl shadow-xs transition-all"
            >
              <Send className="w-4 h-4" />
              <Copy className="w-3.5 h-3.5 opacity-80" />
              <span>
                {submitting
                  ? 'Đang giao bài...'
                  : 'Giao Yêu cầu Làm lại + Copy tin nhắn báo Zalo'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
