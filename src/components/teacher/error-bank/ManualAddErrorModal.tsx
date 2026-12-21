import React, { useEffect, useState } from 'react';
import {
  ALL_ERROR_TAG_IDS,
  getTagLabel,
} from '../../../constants/errorTaxonomy';
import {
  getChoicesForPart,
  isTestStudentAccount,
  type AnswerOption,
  type ErrorBankRecord,
  type ErrorTag,
  type StudentRecord,
  type ToeicPart,
} from '../../../types';
import { Modal } from '../../ui/Modal';

export interface ManualAddErrorModalProps {
  open: boolean;
  onClose: () => void;
  students: StudentRecord[];
  selectableStudents: StudentRecord[];
  defaultStudentId?: string | null;
  onSave: (item: Omit<ErrorBankRecord, 'id' | 'created_at'>) => Promise<void>;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const ManualAddErrorModal: React.FC<ManualAddErrorModalProps> = ({
  open,
  onClose,
  students,
  selectableStudents,
  defaultStudentId,
  onSave,
  onNotify,
}) => {
  const fallbackStuId =
    defaultStudentId ||
    selectableStudents[0]?.id ||
    students.find((s) => !isTestStudentAccount(s))?.id ||
    students[0]?.id ||
    '';

  const [mStudentId, setMStudentId] = useState(fallbackStuId);
  const [mSource, setMSource] = useState('ETS 2022 – Test 2 – Q');
  const [mPart, setMPart] = useState<ToeicPart>(5);
  const [mQuestion, setMQuestion] = useState('');
  const [mOptions, setMOptions] = useState<Record<AnswerOption, string>>({
    A: '',
    B: '',
    C: '',
    D: '',
  });
  const [mCorrect, setMCorrect] = useState<AnswerOption>('A');
  const [mSelected, setMSelected] = useState<AnswerOption>('B');
  const [mTags, setMTags] = useState<ErrorTag[]>(['p56_trap_one_word_trick']);
  const [mNote, setMNote] = useState('');

  useEffect(() => {
    if (open && fallbackStuId) {
      setMStudentId(fallbackStuId);
    }
  }, [open, fallbackStuId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mQuestion.trim()) return;
    const targetStu = mStudentId || fallbackStuId;
    if (!targetStu) {
      onNotify?.('Vui lòng chọn học sinh sở hữu câu yếu.', 'error');
      return;
    }
    await onSave({
      student_id: targetStu,
      question_id: null,
      source_label: mSource.trim() || 'ETS Manual',
      part: mPart,
      question_text: mQuestion.trim(),
      passage_text: null,
      options: {
        A: mOptions.A.trim() || 'Option A',
        B: mOptions.B.trim() || 'Option B',
        C: mOptions.C.trim() || 'Option C',
        D: mPart === 2 ? '' : mOptions.D.trim() || 'Option D',
      },
      correct_option: mPart === 2 && mCorrect === 'D' ? 'A' : mCorrect,
      selected_option: mPart === 2 && mSelected === 'D' ? 'A' : mSelected,
      explanation: mNote.trim(),
      evidence_sentence: null,
      error_tags: mTags,
      teacher_note: mNote.trim(),
      status: 'new',
      consecutive_correct_count: 0,
      visual_chunks: [],
    });
    setMQuestion('');
    setMNote('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Thêm câu yếu thủ công vào Error Bank"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-fc-text mb-1">
              Học sinh
            </label>
            <select
              value={mStudentId}
              onChange={(e) => setMStudentId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg"
            >
              {(selectableStudents.length > 0 ? selectableStudents : students).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-fc-text mb-1">
              Nguồn đề
            </label>
            <input
              type="text"
              value={mSource}
              onChange={(e) => setMSource(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-fc-text mb-1">
            Part
          </label>
          <div className="grid grid-cols-7 gap-1">
            {([1, 2, 3, 4, 5, 6, 7] as ToeicPart[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setMPart(p)}
                className={`py-1.5 text-xs font-bold rounded border ${
                  mPart === p
                    ? 'bg-fc-primary text-white border-fc-primary'
                    : 'bg-white border-[var(--fc-ui-divider)]'
                }`}
              >
                P{p}
              </button>
            ))}
          </div>
        </div>

        <textarea
          rows={2}
          required
          value={mQuestion}
          onChange={(e) => setMQuestion(e.target.value)}
          placeholder="Nội dung câu hỏi tiếng Anh *"
          className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
        />

        <div
          className={`grid gap-2 ${
            mPart === 2 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'
          }`}
        >
          {getChoicesForPart(mPart).map((opt) => (
            <input
              key={opt}
              type="text"
              value={mOptions[opt]}
              onChange={(e) =>
                setMOptions((p) => ({ ...p, [opt]: e.target.value }))
              }
              placeholder={`Đáp án ${opt}`}
              className="px-2.5 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-lg"
            />
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-fc-text mb-1">
              Đáp án đúng
            </label>
            <select
              value={mPart === 2 && mCorrect === 'D' ? 'A' : mCorrect}
              onChange={(e) => setMCorrect(e.target.value as AnswerOption)}
              className="w-full px-3 py-1.5 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg"
            >
              {getChoicesForPart(mPart).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-fc-text mb-1">
              HS chọn
            </label>
            <select
              value={mPart === 2 && mSelected === 'D' ? 'A' : mSelected}
              onChange={(e) => setMSelected(e.target.value as AnswerOption)}
              className="w-full px-3 py-1.5 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg"
            >
              {getChoicesForPart(mPart).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-fc-text mb-1">
            Nhãn lỗi
          </label>
          <div className="flex flex-wrap gap-1.5">
            {ALL_ERROR_TAG_IDS.slice(0, 14).map((t) => {
              const active = mTags.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() =>
                    setMTags((prev) =>
                      prev.includes(t)
                        ? prev.filter((x) => x !== t)
                        : [...prev, t]
                    )
                  }
                  className={`px-2.5 py-1 rounded-full text-xs border ${
                    active
                      ? 'bg-fc-primary text-white border-fc-primary'
                      : 'bg-white text-fc-muted border-[var(--fc-ui-divider)]'
                  }`}
                >
                  {getTagLabel(t)}
                </button>
              );
            })}
          </div>
        </div>

        <input
          type="text"
          value={mNote}
          onChange={(e) => setMNote(e.target.value)}
          placeholder="Ghi chú quy tắc sửa..."
          className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
        />

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-fc-muted bg-white border border-[var(--fc-ui-divider)] rounded-lg"
          >
            Hủy
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-fc-primary rounded-lg hover:bg-fc-hover"
          >
            Lưu vào Error Bank
          </button>
        </div>
      </form>
    </Modal>
  );
};
