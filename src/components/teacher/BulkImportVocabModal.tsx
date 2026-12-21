import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Trash2,
} from 'lucide-react';
import {
  StudentRecord,
  VocabBulkImportItem,
  VocabBulkImportMode,
  VocabBulkImportResult,
  VocabCardRecord,
} from '../../types';
import {
  ParsedVocabDraftRow,
  SAMPLE_VOCAB_BULK_TEXT,
  parseVocabBulkText,
  validateVocabDraftRow,
} from '../../utils/vocabBulkParser';
import { normalizeMediaUrl } from '../../utils/vocabMedia';
import { Modal } from '../ui/Modal';

interface BulkImportVocabModalProps {
  open: boolean;
  onClose: () => void;
  students: StudentRecord[];
  existingVocabCards: VocabCardRecord[];
  onBulkImport: (
    studentId: string,
    cards: VocabBulkImportItem[],
    mode: VocabBulkImportMode
  ) => Promise<VocabBulkImportResult>;
}

export const BulkImportVocabModal: React.FC<BulkImportVocabModalProps> = ({
  open,
  onClose,
  students,
  existingVocabCards,
  onBulkImport,
}) => {
  const [rawText, setRawText] = useState('');
  const [rows, setRows] = useState<ParsedVocabDraftRow[]>([]);
  const [studentId, setStudentId] = useState(students[0]?.id ?? '');
  const [duplicateMode, setDuplicateMode] = useState<VocabBulkImportMode>('skip');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setStudentId((prev) => prev || students[0]?.id || '');
    setError('');
  }, [open, students]);

  const handleTextChange = (nextText: string) => {
    setRawText(nextText);
    setRows(parseVocabBulkText(nextText));
  };

  const existingWordSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of existingVocabCards) {
      if (!studentId || c.student_id === studentId) {
        set.add(c.word.trim().toLowerCase());
      }
    }
    return set;
  }, [existingVocabCards, studentId]);

  const stats = useMemo(() => {
    let validCount = 0;
    let invalidCount = 0;
    let duplicateCount = 0;
    let saveableCount = 0;

    for (const r of rows) {
      if (!r.isValid) {
        invalidCount += 1;
        continue;
      }
      validCount += 1;
      const isDup = existingWordSet.has(r.word.trim().toLowerCase());
      if (isDup) {
        duplicateCount += 1;
        if (duplicateMode === 'overwrite') saveableCount += 1;
      } else {
        saveableCount += 1;
      }
    }

    return { validCount, invalidCount, duplicateCount, saveableCount };
  }, [rows, existingWordSet, duplicateMode]);

  const updateRowField = (
    rowId: string,
    field:
      | 'word'
      | 'common_trap_meaning'
      | 'toeic_meaning'
      | 'example_sentence'
      | 'media_url',
    value: string
  ) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const norm = field === 'media_url' && value.trim() ? normalizeMediaUrl(value) : null;
        const nextMediaType =
          field === 'media_url' ? (norm ? norm.type : null) : r.media_type;
        return validateVocabDraftRow({
          ...r,
          [field]: field === 'media_url' && norm ? norm.url : value,
          media_type: nextMediaType,
        });
      })
    );
  };

  const deleteRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.id !== rowId));
  };

  const handleSubmit = async () => {
    if (!studentId) {
      setError('Vui lòng chọn học sinh.');
      return;
    }
    const validRows = rows.filter((r) => r.isValid);
    if (validRows.length === 0) {
      setError('Chưa có dòng từ vựng nào hợp lệ để lưu.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onBulkImport(
        studentId,
        validRows.map((r) => {
          const norm = r.media_url.trim() ? normalizeMediaUrl(r.media_url) : null;
          return {
            word: r.word,
            part_of_speech: r.part_of_speech,
            common_trap_meaning: r.common_trap_meaning,
            toeic_meaning: r.toeic_meaning,
            example_sentence: r.example_sentence,
            media_url: norm ? norm.url : null,
            media_type: norm ? (r.media_type ?? norm.type) : null,
            source_label: 'Bulk Import',
            cohort: 'recent',
          };
        }),
        duplicateMode
      );
      setRawText('');
      setRows([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu danh sách từ vựng.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nhập từ vựng hàng loạt từ Text"
      subtitle="Dán danh sách từ Excel, Google Sheets, ChatGPT hoặc Markdown — hệ thống tự nhận diện 2, 3 hoặc 4 cột"
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Cột trái: Ô dán Text */}
          <div className="lg:col-span-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-fc-text">
                1. Dán văn bản (1 dòng = 1 thẻ từ)
              </span>
              <button
                type="button"
                onClick={() => handleTextChange(SAMPLE_VOCAB_BULK_TEXT)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-fc-hover bg-fc-selected border border-fc-selected-border rounded-lg hover:bg-fc-selected"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Dán mẫu thử</span>
              </button>
            </div>

            <div className="p-2.5 rounded-lg bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] text-[11px] text-fc-muted space-y-1 leading-relaxed">
              <div>
                <b>Hỗ trợ dấu phân cách:</b> <code>|</code>, <code>Tab</code> (Excel/Sheets), <code>;</code>, hoặc <code>Từ - Nghĩa</code>.
              </div>
              <div>
                <b>5 cột:</b> Từ | Nghĩa hay nhầm | Nghĩa TOEIC | Ví dụ | Link Media (tùy chọn)
              </div>
              <div>
                <b>3 cột:</b> Từ | Nghĩa TOEIC | Ví dụ • <b>2 cột:</b> Từ | Nghĩa TOEIC
              </div>
            </div>

            <textarea
              rows={13}
              value={rawText}
              onChange={(e) => handleTextChange(e.target.value)}
              placeholder="Dán danh sách từ vựng vào đây..."
              className="w-full px-3 py-2.5 text-xs font-mono border border-[var(--fc-ui-divider)] rounded-xl focus:outline-none focus:ring-2 focus:ring-fc-primary"
            />
          </div>

          {/* Cột phải: Bảng xem trước trực tiếp */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-fc-text">
                2. Bảng xem trước trực tiếp ({rows.length} dòng)
              </span>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/25">
                  Hợp lệ: {stats.validCount}
                </span>
                {stats.invalidCount > 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25">
                    Lỗi thiếu thông tin: {stats.invalidCount}
                  </span>
                ) : null}
                {stats.duplicateCount > 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/25">
                    Trùng: {stats.duplicateCount}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-[var(--fc-study-workspace)] p-2.5 rounded-xl border border-[var(--fc-ui-divider)]">
              <div>
                <label className="block text-[11px] font-semibold text-fc-muted mb-1">
                  Áp dụng cho học sinh
                </label>
                <select
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-fc-muted mb-1">
                  Xử lý khi gặp từ trùng
                </label>
                <select
                  value={duplicateMode}
                  onChange={(e) => setDuplicateMode(e.target.value as VocabBulkImportMode)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                >
                  <option value="skip">Bỏ qua từ đã có (Mặc định)</option>
                  <option value="overwrite">Ghi đè cập nhật từ đã có</option>
                </select>
              </div>
            </div>

            <div className="border border-[var(--fc-ui-divider)] rounded-xl overflow-hidden max-h-[340px] overflow-y-auto clean-scroll bg-white">
              {rows.length === 0 ? (
                <div className="p-8 text-center text-xs text-fc-muted">
                  Dán dữ liệu bên trái hoặc bấm &ldquo;Dán mẫu thử&rdquo; để xem trước bảng từ vựng.
                </div>
              ) : (
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-[var(--fc-study-workspace)] text-[11px] text-fc-muted uppercase sticky top-0 border-b border-[var(--fc-ui-divider)]">
                    <tr>
                      <th className="px-2.5 py-2">Từ vựng *</th>
                      <th className="px-2.5 py-2">Nghĩa hay nhầm</th>
                      <th className="px-2.5 py-2">Nghĩa TOEIC *</th>
                      <th className="px-2.5 py-2">Câu ví dụ</th>
                      <th className="px-2 py-2 text-right">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-fc-divider">
                    {rows.map((r) => {
                      const isDup =
                        r.word.trim() &&
                        existingWordSet.has(r.word.trim().toLowerCase());

                      return (
                        <tr
                          key={r.id}
                          className={
                            !r.isValid
                              ? 'bg-[var(--fc-study-error-bg)]/70'
                              : isDup
                                ? 'bg-[var(--fc-study-pending-bg)]/40'
                                : 'hover:bg-[var(--fc-study-workspace)]/60'
                          }
                        >
                          <td className="px-2 py-1.5 align-top">
                            <input
                              type="text"
                              value={r.word}
                              onChange={(e) => updateRowField(r.id, 'word', e.target.value)}
                              placeholder="Từ vựng..."
                              className={`w-full px-2 py-1 text-xs font-semibold rounded border ${
                                r.isMissingWord
                                  ? 'border-fc-error bg-[var(--fc-study-error-bg)]'
                                  : 'border-[var(--fc-ui-divider)] bg-white'
                              }`}
                            />
                            {isDup ? (
                              <span className="inline-block mt-1 px-1.5 py-0.5 text-[10px] font-bold bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] rounded">
                                Trùng
                              </span>
                            ) : null}
                          </td>
                          <td className="px-2 py-1.5 align-top">
                            <input
                              type="text"
                              value={r.common_trap_meaning}
                              onChange={(e) =>
                                updateRowField(r.id, 'common_trap_meaning', e.target.value)
                              }
                              placeholder="(tùy chọn)"
                              className="w-full px-2 py-1 text-xs rounded border border-[var(--fc-ui-divider)] bg-white"
                            />
                          </td>
                          <td className="px-2 py-1.5 align-top">
                            <input
                              type="text"
                              value={r.toeic_meaning}
                              onChange={(e) =>
                                updateRowField(r.id, 'toeic_meaning', e.target.value)
                              }
                              placeholder="Nghĩa TOEIC..."
                              className={`w-full px-2 py-1 text-xs rounded border ${
                                r.isMissingMeaning
                                  ? 'border-fc-error bg-[var(--fc-study-error-bg)]'
                                  : 'border-[var(--fc-ui-divider)] bg-white'
                              }`}
                            />
                          </td>
                          <td className="px-2 py-1.5 align-top">
                            <input
                              type="text"
                              value={r.example_sentence}
                              onChange={(e) =>
                                updateRowField(r.id, 'example_sentence', e.target.value)
                              }
                              placeholder="Câu ví dụ..."
                              className="w-full px-2 py-1 text-xs rounded border border-[var(--fc-ui-divider)] bg-white"
                            />
                          </td>
                          <td className="px-2 py-1.5 align-top text-right">
                            <button
                              type="button"
                              onClick={() => deleteRow(r.id)}
                              className="p-1 text-fc-muted hover:text-[var(--fc-study-error)] rounded"
                              title="Xóa dòng này"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        {error ? (
          <div className="p-2.5 rounded-lg bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-xs text-[var(--fc-study-error)] font-medium flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-fc-divider">
          <div className="text-xs text-fc-muted flex items-center gap-1.5">
            {stats.invalidCount > 0 ? (
              <span className="text-[var(--fc-study-error)] font-medium">
                Có {stats.invalidCount} dòng màu đỏ bị thiếu Từ vựng hoặc Nghĩa TOEIC (sẽ không được lưu).
              </span>
            ) : stats.validCount > 0 ? (
              <span className="text-[var(--fc-study-success-ink)] font-medium inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Sẵn sàng lưu {stats.saveableCount} từ vào bộ từ vựng.
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-fc-muted bg-white border border-[var(--fc-ui-divider)] rounded-lg hover:bg-[var(--fc-study-workspace)]"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={saving || stats.validCount === 0}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-fc-primary rounded-lg hover:bg-fc-hover disabled:opacity-40"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? 'Đang lưu...'
                  : `Lưu tất cả (${stats.validCount} từ hợp lệ)`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
