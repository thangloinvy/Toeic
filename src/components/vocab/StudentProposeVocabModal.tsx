import React, { useEffect, useRef, useState } from 'react';
import { Send, Sparkles, X } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { StudentVocabRequestResult } from '../../types';
import { Modal } from '../ui/Modal';
import { QuickAddVocabDraft } from './QuickAddVocabModal';

interface StudentProposeVocabModalProps {
  open: boolean;
  draft: QuickAddVocabDraft | null;
  pin: string;
  defaultSourceLabel?: string;
  onClose: () => void;
  onProposed?: (result: StudentVocabRequestResult) => void;
}

export const StudentProposeVocabModal: React.FC<StudentProposeVocabModalProps> = ({
  open,
  draft,
  pin,
  defaultSourceLabel = 'Học sinh đề xuất',
  onClose,
  onProposed,
}) => {
  const [word, setWord] = useState('');
  const [exampleSentence, setExampleSentence] = useState('');
  const [studentNote, setStudentNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const noteInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open || !draft) return;
    setWord(draft.word);
    setExampleSentence(draft.example_sentence || '');
    setStudentNote('');
    setError('');
    const timer = window.setTimeout(() => {
      noteInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, draft]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanWord = word.trim();
    if (!cleanWord) {
      setError('Vui lòng nhập từ hoặc cụm từ muốn đề xuất.');
      return;
    }
    if (!pin.trim()) {
      setError('Không tìm thấy phiên mã PIN học sinh. Vui lòng đăng nhập lại.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await dataService.studentRequestVocabCard({
        pin: pin.trim(),
        word: cleanWord,
        exampleSentence: exampleSentence.trim(),
        studentNote: studentNote.trim(),
        sourceLabel: draft?.source_label || defaultSourceLabel,
      });
      onProposed?.(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi đề xuất từ vựng.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Đề xuất thêm từ mới"
      subtitle="Giáo viên sẽ kiểm tra nghĩa TOEIC chuẩn và ảnh minh họa trước khi đưa vào bộ học của em"
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 flex items-start gap-2">
          <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
          <span>
            Em không cần tự tra nghĩa — chỉ cần gửi từ chưa biết kèm câu ngữ cảnh, thầy/cô sẽ duyệt nghĩa TOEIC chính xác nhất cho em.
          </span>
        </div>

        {error ? (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {error}
          </div>
        ) : null}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Từ / Cụm từ *
          </label>
          <input
            type="text"
            value={word}
            onChange={(e) => setWord(e.target.value)}
            required
            className="w-full px-3 py-2 text-sm font-bold text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Câu ví dụ tự trích xuất từ bài
          </label>
          <textarea
            rows={2}
            value={exampleSentence}
            onChange={(e) => setExampleSentence(e.target.value)}
            placeholder="Câu chứa từ vựng trong bài làm..."
            className="w-full px-3 py-2 text-xs text-slate-700 border border-slate-200 rounded-lg bg-slate-50/70"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Ghi chú của em{' '}
            <span className="font-normal text-slate-400">(không bắt buộc)</span>
          </label>
          <input
            ref={noteInputRef}
            type="text"
            value={studentNote}
            onChange={(e) => setStudentNote(e.target.value)}
            placeholder="VD: Em chưa rõ nghĩa từ này trong câu / Hay nhầm với từ..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <X className="w-3.5 h-3.5" />
            <span>Hủy</span>
          </button>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{submitting ? 'Đang gửi...' : 'Gửi giáo viên duyệt'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
