import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Check,
  Copy,
  RotateCcw,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import type {
  AssignmentRecord,
  ErrorBankRecord,
  QuestionRecord,
  StudentRecord,
} from '../../types';
import type { DraftQuestionInput } from '../../utils/bulkParser';
import { shuffleReadingOptionsForRedo } from '../../utils/boosterQuestionPicker';
import { recordErrorInterventions } from '../../utils/errorInterventionStore';
import { buildStudentExamLink } from '../../utils/routing';
import { getTagShortLabel } from '../../constants/errorTaxonomy';
import { Modal } from '../ui/Modal';

interface AssignReadingRedoModalProps {
  open: boolean;
  onClose: () => void;
  student: StudentRecord;
  items: ErrorBankRecord[];
  allQuestions?: QuestionRecord[];
  defaultTitle?: string;
  onCreateAssignment: (
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: DraftQuestionInput[]
  ) => Promise<AssignmentRecord>;
  onAssigned?: (
    assignment: AssignmentRecord,
    errorIds: string[],
    questionIds: string[]
  ) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function makeRedoReadingCode(): string {
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `REDO-R-${suffix}`;
}

export const AssignReadingRedoModal: React.FC<AssignReadingRedoModalProps> = ({
  open,
  onClose,
  student,
  items,
  allQuestions = [],
  defaultTitle,
  onCreateAssignment,
  onAssigned,
  onNotify,
}) => {
  const readingItems = useMemo(
    () => items.filter((item) => item.part >= 5),
    [items]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [shuffleEnabled, setShuffleEnabled] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [createdAssignment, setCreatedAssignment] =
    useState<AssignmentRecord | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedIds(readingItems.map((i) => i.id));
    setTitle(
      defaultTitle || `Làm lại Đọc hiểu 2 bước · ${student.name}`
    );
    setShuffleEnabled(true);
    setCreatedAssignment(null);
  }, [open, student.name, defaultTitle, readingItems]);

  const questionMap = useMemo(
    () => new Map(allQuestions.map((q) => [q.id, q])),
    [allQuestions]
  );

  const toggleItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAssign = async () => {
    const chosen = readingItems.filter((i) => selectedIds.includes(i.id));
    if (chosen.length === 0) {
      onNotify('Hãy chọn ít nhất 1 câu Đọc hiểu sai để giao làm lại.', 'info');
      return;
    }

    setSubmitting(true);
    try {
      const code = makeRedoReadingCode();
      const draftQuestions: DraftQuestionInput[] = chosen.map((eb, idx) => {
        const origQ = eb.question_id ? questionMap.get(eb.question_id) : undefined;
        return shuffleReadingOptionsForRedo(
          {
            part: eb.part,
            group_id: eb.group_id ?? origQ?.group_id ?? null,
            source_label: eb.source_label || origQ?.source_label || `Part ${eb.part}`,
            passage_text: eb.passage_text ?? origQ?.passage_text ?? null,
            audio_script: null,
            audio_url: null,
            question_text: eb.question_text || origQ?.question_text || '',
            options: origQ?.options ?? eb.options,
            correct_option: origQ?.correct_option ?? eb.correct_option,
            explanation: eb.explanation || origQ?.explanation || '',
            evidence_sentence: eb.evidence_sentence ?? origQ?.evidence_sentence ?? null,
            question_format: origQ?.question_format ?? 'mcq_single',
            accepted_answers: origQ?.accepted_answers,
          },
          idx + 1,
          shuffleEnabled
        );
      });

      const track =
        chosen.find((i) => i.track)?.track ??
        student.active_tracks?.[0] ??
        'toeic';

      const created = await onCreateAssignment(
        {
          title: title.trim() || `Làm lại Đọc hiểu 2 bước · ${student.name}`,
          code,
          type: 'weakness_drill',
          status: 'published',
          track,
          target_class_ids: [],
          assigned_student_ids: [student.id],
          student_id: student.id,
          due_at: null,
          time_limit_minutes: Math.max(5, chosen.length * 2),
          show_result_immediately: true,
        },
        draftQuestions
      );

      const errorIds = chosen.map((c) => c.id);
      const questionIds = chosen
        .map((c) => c.question_id)
        .filter((x): x is string => Boolean(x));

      recordErrorInterventions(student.id, errorIds, questionIds, {
        kind: 'reading_redo',
        title: created.title,
        code: created.code,
        assignedAt: new Date().toISOString(),
      });

      setCreatedAssignment(created);
      onAssigned?.(created, errorIds, questionIds);
      onNotify(
        `Đã giao bài Làm lại Đọc 2 bước (${created.code}) khóa riêng cho ${student.name}!`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Không thể tạo bài Làm lại Đọc hiểu 2 bước.',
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
      title="Giao Làm lại Câu Đọc hiểu (2 bước chống đoán mò)"
      subtitle={`Khóa riêng cho học sinh: ${student.name} · Bắt buộc Tìm manh mối trước khi mở khóa chọn A-B-C-D`}
      maxWidthClass="max-w-2xl"
    >
      {createdAssignment ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 p-4 space-y-2">
            <div className="flex items-center gap-2 text-[var(--fc-study-success-ink)] font-bold text-sm">
              <Check className="w-4 h-4 text-[var(--fc-study-success)]" />
              <span>Đã giao thành công bài Làm lại Đọc hiểu 2 bước!</span>
            </div>
            <p className="text-xs text-[var(--fc-study-success-ink)] leading-relaxed">
              Mã bài: <strong className="font-mono">{createdAssignment.code}</strong> · Đã khóa riêng trên Cổng Học sinh của <strong>{student.name}</strong>.
              Học sinh sẽ phải hoàn thành <strong>Bước 1 (Tìm dấu hiệu ngữ pháp / manh mối từ khóa)</strong> thì các nút A–B–C–D ở Bước 2 mới mở khóa.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                const url = buildStudentExamLink(createdAssignment.code);
                void navigator.clipboard?.writeText(url);
                onNotify('Đã sao chép link làm bài cho học sinh!', 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy link gửi học sinh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-study-workspace)] text-xs font-semibold text-fc-text"
            >
              Đóng
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl bg-[var(--fc-study-selected)]/80 border border-[var(--fc-study-selected-border)] p-3.5 text-xs text-[var(--fc-ui-text)] space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" />
              <span>Cơ chế 2 bước sư phạm cho Reading (Part 5–7):</span>
            </div>
            <p className="text-[var(--fc-ui-text)]/90 leading-relaxed">
              <strong>Bước 1 (Tìm manh mối):</strong> Khóa tạm 4 phương án A–D, yêu cầu học sinh chỉ ra dấu hiệu ngữ pháp / cụm từ khóa manh mối.
              {' '}<strong>Bước 2 (Làm lại):</strong> Sau khi xác nhận manh mối, đáp án được mở khóa với thứ tự đã xáo trộn để chống nhớ vẹt chữ cái cũ.
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-fc-text">
              Tên bài giao cho {student.name}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--fc-ui-divider)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]/30"
            />
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] cursor-pointer">
            <input
              type="checkbox"
              checked={shuffleEnabled}
              onChange={(e) => setShuffleEnabled(e.target.checked)}
              className="w-4 h-4 rounded text-[var(--fc-study-primary)]"
            />
            <div className="text-xs">
              <div className="font-bold text-fc-text flex items-center gap-1.5">
                <Shuffle className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                <span>Tự động xáo trộn vị trí A-B-C-D (chống nhớ vẹt đáp án cũ)</span>
              </div>
              <div className="text-fc-muted mt-0.5">
                Giữ nguyên nội dung câu hỏi &amp; lời giải, đổi vị trí chữ cái đáp án đúng sang ô mới.
              </div>
            </div>
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-fc-text">
                Chọn câu Đọc sai cần làm lại ({selectedIds.length}/{readingItems.length} câu)
              </span>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedIds(readingItems.map((i) => i.id))}
                  className="font-semibold text-[var(--fc-study-primary)] hover:underline"
                >
                  Chọn hết
                </button>
                <span className="text-fc-selected-border">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="font-semibold text-fc-muted hover:underline"
                >
                  Bỏ chọn
                </button>
              </div>
            </div>

            {readingItems.length === 0 ? (
              <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] p-4 text-center text-xs text-fc-muted">
                Không có câu Reading (Part 5–7) nào trong lựa chọn hiện tại.
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                {readingItems.map((eb) => {
                  const checked = selectedIds.includes(eb.id);
                  return (
                    <label
                      key={eb.id}
                      className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[var(--fc-study-selected)]/50 border-[var(--fc-study-primary)]/45'
                          : 'bg-white border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleItem(eb.id)}
                        className="mt-0.5 w-4 h-4 rounded text-[var(--fc-study-primary)]"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-fc-rail text-white font-bold text-[10px]">
                            Part {eb.part}
                          </span>
                          <span className="font-semibold text-fc-text">
                            {eb.source_label}
                          </span>
                          {eb.primary_tag ? (
                            <span className="px-1.5 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25 font-semibold text-[10px]">
                              {getTagShortLabel(eb.primary_tag)}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-fc-text line-clamp-2">
                          {eb.question_text}
                        </div>
                        <div className="text-[11px] text-fc-muted">
                          HS chọn sai: <strong className="text-[var(--fc-study-error)]">{eb.last_selected_option ?? eb.selected_option ?? '—'}</strong> · Đáp án đúng cũ: <strong className="text-[var(--fc-study-success-ink)]">{eb.correct_option}</strong>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-fc-divider">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-study-workspace)] text-xs font-semibold text-fc-muted"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={submitting || selectedIds.length === 0}
              onClick={() => void handleAssign()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-50 text-white text-xs font-bold shadow-2xs"
            >
              {submitting ? (
                <>
                  <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang tạo bài...</span>
                </>
              ) : (
                <>
                  <BookOpenCheck className="w-3.5 h-3.5" />
                  <span>Giao Làm lại 2 bước ({selectedIds.length} câu)</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
