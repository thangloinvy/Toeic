import React from 'react';
import { Sparkles } from 'lucide-react';
import type { ErrorBankRecord, QuestionRecord } from '../../../types';
import { Modal } from '../../ui/Modal';

export interface BulkScriptMatchPreviewItem {
  qKey: string;
  script: string;
  matchedErrors: ErrorBankRecord[];
  matchedQuestions: QuestionRecord[];
}

export interface BulkScriptPasteModalProps {
  open: boolean;
  onClose: () => void;
  examCode: string;
  onExamCodeChange: (val: string) => void;
  rawText: string;
  onRawTextChange: (val: string) => void;
  matchPreview: BulkScriptMatchPreviewItem[];
  saving: boolean;
  onSave: () => void;
}

export const BulkScriptPasteModal: React.FC<BulkScriptPasteModalProps> = ({
  open,
  onClose,
  examCode,
  onExamCodeChange,
  rawText,
  onRawTextChange,
  matchPreview,
  saving,
  onSave,
}) => {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Dán Audio Script hàng loạt theo mã đề"
      subtitle="Dán nguyên Transcript của nhiều câu (VD: Q7..Q31 hoặc 7..31) — hệ thống tự ghép đúng câu hỏi Listening bị thiếu Script và chạy lại Engine chẩn đoán mới!"
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-fc-text mb-1">
              Mã đề cần khớp (tùy chọn — VD: 2022-T1, ETS 2022 - Test 1)
            </label>
            <input
              type="text"
              value={examCode}
              onChange={(e) => onExamCodeChange(e.target.value)}
              placeholder="Để trống để tự khớp theo số câu Q7, Q21... của học sinh đang chọn"
              className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-ui-primary)]"
            />
          </div>
          <div className="text-xs font-semibold text-fc-muted bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-lg px-3 py-2">
            Nhận diện được: <b>{matchPreview.length}</b> đoạn • Khớp sẵn:{' '}
            <b className="text-[var(--fc-study-success-ink)]">
              {
                matchPreview.filter(
                  (m) => m.matchedErrors.length > 0 || m.matchedQuestions.length > 0
                ).length
              }
            </b>{' '}
            câu
          </div>
        </div>

        <textarea
          rows={10}
          value={rawText}
          onChange={(e) => onRawTextChange(e.target.value)}
          placeholder={`Ví dụ:\n7. Do you have the images from the graphics department?\n(A) OK, that won't be a problem.\n(B) I went to the photo lab.\n(C) Let me check my folder.\n\n21. Would you like ice cream or cake?\n(A) Yes, two scoops.\n(B) Yes, I liked it.\n(C) Either is fine with me.`}
          className="w-full p-3 text-xs sm:text-sm font-mono bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-ui-primary)] leading-relaxed"
        />

        {matchPreview.length > 0 ? (
          <div className="max-h-40 overflow-y-auto clean-scroll rounded-xl border border-[var(--fc-ui-divider)] divide-y divide-fc-divider text-xs">
            {matchPreview.map((m, idx) => {
              const hitCount = m.matchedErrors.length + m.matchedQuestions.length;
              return (
                <div
                  key={`${m.qKey}-${idx}`}
                  className="px-3 py-2 flex items-center justify-between gap-2 bg-white"
                >
                  <div className="min-w-0 truncate">
                    <b className="text-[var(--fc-study-primary)] mr-1.5">Q{m.qKey}</b>
                    <span className="text-fc-muted truncate">
                      {m.script.split('\n')[0]}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full font-bold ${
                      hitCount > 0
                        ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/25'
                        : 'bg-fc-workspace text-fc-muted'
                    }`}
                  >
                    {hitCount > 0
                      ? `Khớp ${m.matchedErrors.length} lỗi / ${m.matchedQuestions.length} câu`
                      : 'Chưa thấy câu khớp'}
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-bold text-fc-muted bg-fc-workspace hover:bg-fc-divider"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={saving || matchPreview.length === 0}
            onClick={onSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-white bg-[var(--fc-ui-primary)] hover:opacity-95 disabled:opacity-45"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {saving
                ? 'Đang ghép Script & Chẩn đoán...'
                : 'Lưu Script hàng loạt & Chẩn đoán Engine mới'}
            </span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
