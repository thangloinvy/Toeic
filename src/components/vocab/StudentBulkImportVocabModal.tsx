import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clipboard,
  ClipboardPaste,
  Eraser,
  Loader2,
  Trash2,
  Volume2,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import {
  StudentBulkAddVocabResult,
  VocabBulkImportMode,
  VocabCardRecord,
} from '../../types';
import {
  MAX_STUDENT_BULK_VOCAB_ITEMS,
  ParsedVocabDraftRow,
  SAMPLE_STUDENT_VOCAB_BULK_TEXT,
  parseVocabBulkText,
  validateVocabDraftRow,
} from '../../utils/vocabBulkParser';
import { normalizeMediaUrl } from '../../utils/vocabMedia';
import { speakEnglishWord } from '../../utils/vocabStudy';
import { Modal } from '../ui/Modal';

interface StudentBulkImportVocabModalProps {
  open: boolean;
  pin: string;
  studentId?: string | null;
  existingCards: VocabCardRecord[];
  defaultSourceLabel?: string;
  onClose: () => void;
  onSaved?: (result: StudentBulkAddVocabResult) => void;
  onSwitchToSingle?: () => void;
}

export const StudentBulkImportVocabModal: React.FC<
  StudentBulkImportVocabModalProps
> = ({
  open,
  pin,
  studentId = null,
  existingCards,
  defaultSourceLabel = 'Tự nhập hàng loạt',
  onClose,
  onSaved,
  onSwitchToSingle,
}) => {
  const [rawText, setRawText] = useState('');
  const [rows, setRows] = useState<ParsedVocabDraftRow[]>([]);
  const [sourceLabel, setSourceLabel] = useState(defaultSourceLabel);
  const [duplicateMode, setDuplicateMode] = useState<VocabBulkImportMode>('skip');
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setSourceLabel(defaultSourceLabel);
    setError('');
    setProgress({ done: 0, total: 0 });
  }, [open, defaultSourceLabel]);

  const handleTextChange = (nextText: string) => {
    setRawText(nextText);
    setRows(parseVocabBulkText(nextText));
    if (error) setError('');
  };

  const handlePasteClipboard = async () => {
    setError('');
    try {
      const clipText = await navigator.clipboard?.readText?.();
      if (!clipText || !clipText.trim()) {
        setError('Clipboard hiện đang trống. Em hãy copy danh sách từ trước hoặc dán trực tiếp vào ô bên dưới.');
        return;
      }
      handleTextChange(clipText);
    } catch {
      setError('Trình duyệt chưa cấp quyền đọc Clipboard — em nhấn Ctrl+V (hoặc Cmd+V) thẳng vào ô văn bản nhé.');
    }
  };

  const existingWordSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of existingCards) {
      const norm = c.word.trim().toLowerCase();
      if (norm) set.add(norm);
    }
    return set;
  }, [existingCards]);

  const rowStatuses = useMemo(() => {
    const seenInBatch = new Set<string>();
    return rows.map((r) => {
      const norm = r.word.trim().toLowerCase();
      const isBatchDup = Boolean(norm && seenInBatch.has(norm));
      if (norm) seenInBatch.add(norm);
      const isExistingDup = Boolean(norm && !isBatchDup && existingWordSet.has(norm));
      const willSave =
        r.isValid && !isBatchDup && (!isExistingDup || duplicateMode === 'overwrite');
      return { isBatchDup, isExistingDup, willSave };
    });
  }, [rows, existingWordSet, duplicateMode]);

  const stats = useMemo(() => {
    let validCount = 0;
    let invalidCount = 0;
    let existingDupCount = 0;
    let batchDupCount = 0;
    let saveableCount = 0;

    rows.forEach((r, idx) => {
      const st = rowStatuses[idx];
      if (!r.isValid) {
        invalidCount += 1;
        return;
      }
      validCount += 1;
      if (st?.isBatchDup) batchDupCount += 1;
      if (st?.isExistingDup) existingDupCount += 1;
      if (st?.willSave) saveableCount += 1;
    });

    return {
      validCount,
      invalidCount,
      existingDupCount,
      batchDupCount,
      saveableCount,
      exceedsLimit: saveableCount > MAX_STUDENT_BULK_VOCAB_ITEMS,
    };
  }, [rows, rowStatuses]);

  const updateRowField = (
    rowId: string,
    field: 'word' | 'part_of_speech' | 'toeic_meaning' | 'example_sentence',
    value: string
  ) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        return validateVocabDraftRow({
          ...r,
          [field]: value,
        });
      })
    );
  };

  const deleteRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.id !== rowId));
  };

  const removeInvalidRows = () => {
    setRows((prev) => prev.filter((r) => r.isValid));
  };

  const handleSubmit = async () => {
    if (!pin.trim() && !studentId) {
      setError('Không tìm thấy phiên học sinh. Vui lòng đăng nhập lại bằng mã PIN.');
      return;
    }

    const validRows = rows.filter((r) => r.isValid);
    if (validRows.length === 0) {
      setError('Chưa có dòng từ vựng nào hợp lệ (cần ít nhất Từ tiếng Anh và Nghĩa).');
      return;
    }

    if (stats.saveableCount === 0) {
      setError(
        'Tất cả các từ hợp lệ đều đã có trong bộ từ của em. Nếu muốn đưa lại vào lượt ôn hôm nay, hãy chọn "Đưa từ đã có vào lượt ôn hôm nay".'
      );
      return;
    }

    if (stats.saveableCount > MAX_STUDENT_BULK_VOCAB_ITEMS) {
      setError(
        `Mỗi lần chỉ nhập tối đa ${MAX_STUDENT_BULK_VOCAB_ITEMS} từ (hiện đang có ${stats.saveableCount} từ). Em hãy chia bớt sang đợt tiếp theo nhé.`
      );
      return;
    }

    setSaving(true);
    setError('');
    setProgress({ done: 0, total: stats.saveableCount });

    const cleanSource = sourceLabel.trim() || defaultSourceLabel;
    try {
      const result = await dataService.studentBulkAddSharedVocabWords({
        pin: pin.trim(),
        studentId,
        existingWords: Array.from(existingWordSet),
        duplicateMode,
        items: validRows.map((r) => {
          const normMedia = r.media_url.trim() ? normalizeMediaUrl(r.media_url) : null;
          return {
            word: r.word,
            partOfSpeech: r.part_of_speech.trim(),
            toeicMeaning: r.toeic_meaning,
            commonTrapMeaning: r.common_trap_meaning.trim(),
            exampleSentence: r.example_sentence.trim(),
            mediaUrl: normMedia ? normMedia.url : null,
            mediaType: normMedia ? (r.media_type ?? normMedia.type) : null,
            sourceLabel: cleanSource,
          };
        }),
        onProgress: (done, total) => setProgress({ done, total }),
      });

      setRawText('');
      setRows([]);
      onSaved?.(result);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể lưu danh sách từ vựng. Em vui lòng thử lại nhé.'
      );
    } finally {
      setSaving(false);
    }
  };

  const progressPct =
    progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title="Nhập từ vựng hàng loạt vào Kho & SRS"
      subtitle="Dán danh sách từ Quizlet, ChatGPT, Excel, Google Sheets hoặc ghi chú — tự tách từ, loại từ/IPA, nghĩa và ví dụ"
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4">
        {onSwitchToSingle ? (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs">
            <span className="text-indigo-950 font-medium">
              Muốn tra từ điển IPA, câu ví dụ &amp; ảnh minh họa tự động cho 1 từ lẻ?
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={onSwitchToSingle}
              className="inline-flex items-center gap-1 font-bold text-indigo-700 hover:underline disabled:opacity-50"
            >
              <span>Thêm từng từ</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Cột trái: Ô dán & cấu hình */}
          <div className="lg:col-span-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                1. Dán danh sách (1 dòng = 1 thẻ từ)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleTextChange(SAMPLE_STUDENT_VOCAB_BULK_TEXT)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 disabled:opacity-50"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  <span>Dán mẫu thử</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handlePasteClipboard()}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  <Clipboard className="w-3 h-3" />
                  <span>Từ Clipboard</span>
                </button>
                {rawText ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleTextChange('')}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-600 bg-white border border-slate-200 rounded-lg hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Eraser className="w-3 h-3" />
                    <span>Xóa</span>
                  </button>
                ) : null}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1 leading-relaxed">
              <div>
                <b>Định dạng hỗ trợ:</b> <code>|</code>, <code>Tab</code> (Excel/Quizlet),{' '}
                <code>;</code>, <code>Từ - Nghĩa</code>, <code>Từ: Nghĩa</code>,{' '}
                <code>Từ = Nghĩa</code>.
              </div>
              <div>
                <b>Tự tách thông minh:</b> tự nhận diện loại từ <code>(n)</code>,{' '}
                <code>(v)</code>, <code>(adj)</code>, <code>/IPA/</code>, cột nghĩa hay nhầm và câu ví dụ nếu có.
              </div>
            </div>

            <textarea
              data-testid="student-bulk-vocab-textarea"
              rows={10}
              disabled={saving}
              value={rawText}
              onChange={(e) => handleTextChange(e.target.value)}
              placeholder={`VD:\n1. itinerary (n) | lịch trình | Check your itinerary.\nreimburse (v) - hoàn trả chi phí\nput off: trì hoãn`}
              className="w-full px-3 py-2.5 text-xs font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Nguồn / Chủ đề (tùy chọn)
                </label>
                <input
                  type="text"
                  disabled={saving}
                  value={sourceLabel}
                  onChange={(e) => setSourceLabel(e.target.value)}
                  placeholder="VD: Robin Hood Ch.1, IELTS Reading..."
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Khi gặp từ đã có
                </label>
                <select
                  disabled={saving}
                  value={duplicateMode}
                  onChange={(e) => setDuplicateMode(e.target.value as VocabBulkImportMode)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="skip">Bỏ qua từ đã có (Mặc định)</option>
                  <option value="overwrite">Đưa từ đã có vào lượt ôn hôm nay</option>
                </select>
              </div>
            </div>
          </div>

          {/* Cột phải: Bảng xem trước trực tiếp */}
          <div className="lg:col-span-7 space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                2. Kiểm tra &amp; chỉnh sửa trước khi lưu ({rows.length} dòng)
              </span>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Hợp lệ: {stats.validCount}
                </span>
                {stats.invalidCount > 0 ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={removeInvalidRows}
                    className="px-2 py-0.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200"
                    title="Bấm để xóa toàn bộ các dòng bị thiếu thông tin"
                  >
                    Thiếu thông tin: {stats.invalidCount} · Xóa dòng lỗi
                  </button>
                ) : null}
                {stats.existingDupCount > 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    Đã có: {stats.existingDupCount}
                  </span>
                ) : null}
                {stats.batchDupCount > 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                    Trùng danh sách: {stats.batchDupCount}
                  </span>
                ) : null}
              </div>
            </div>

            {stats.exceedsLimit ? (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  Mỗi lần nhập tối đa {MAX_STUDENT_BULK_VOCAB_ITEMS} từ (đang chọn{' '}
                  {stats.saveableCount} từ). Em hãy xóa bớt hoặc tách thành 2 lần nhé.
                </span>
              </div>
            ) : null}

            <div className="border border-slate-200 rounded-xl overflow-hidden max-h-[380px] overflow-y-auto clean-scroll bg-white">
              {rows.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 space-y-1.5">
                  <p className="font-semibold text-slate-700">
                    Chưa có từ nào trong bảng xem trước.
                  </p>
                  <p>
                    Dán danh sách từ bên trái hoặc bấm <b>&ldquo;Dán mẫu thử&rdquo;</b> để xem thử ngay.
                  </p>
                </div>
              ) : (
                <>
                  {/* Mobile stacked cards (< sm): 0 horizontal overflow */}
                  <div className="sm:hidden divide-y divide-slate-200">
                    {rows.map((r, idx) => {
                      const st = rowStatuses[idx];
                      return (
                        <div
                          key={r.id}
                          className={`p-3 space-y-2 ${
                            !r.isValid
                              ? 'bg-rose-50/70'
                              : st?.isBatchDup || st?.isExistingDup
                                ? 'bg-amber-50/40'
                                : 'bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold text-slate-500">
                              #{idx + 1}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {st?.isBatchDup ? (
                                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-slate-200 text-slate-700 rounded">
                                  Trùng dòng trên
                                </span>
                              ) : st?.isExistingDup ? (
                                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded">
                                  Đã có
                                </span>
                              ) : null}
                              {r.word.trim() ? (
                                <button
                                  type="button"
                                  onClick={() => speakEnglishWord(r.word.trim())}
                                  className="p-1 text-slate-500 hover:text-indigo-600 rounded"
                                  title="Nghe phát âm"
                                >
                                  <Volume2 className="w-3.5 h-3.5" />
                                </button>
                              ) : null}
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => deleteRow(r.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded disabled:opacity-40"
                                title="Xóa dòng này"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-12 gap-1.5">
                            <input
                              type="text"
                              disabled={saving}
                              value={r.word}
                              onChange={(e) => updateRowField(r.id, 'word', e.target.value)}
                              placeholder="Từ tiếng Anh *"
                              className={`col-span-7 px-2 py-1.5 text-xs font-bold rounded border ${
                                r.isMissingWord
                                  ? 'border-rose-400 bg-rose-50'
                                  : 'border-slate-200 bg-white'
                              }`}
                            />
                            <input
                              type="text"
                              disabled={saving}
                              value={r.part_of_speech}
                              onChange={(e) =>
                                updateRowField(r.id, 'part_of_speech', e.target.value)
                              }
                              placeholder="(n)/(v) IPA"
                              className="col-span-5 px-2 py-1.5 text-xs rounded border border-slate-200 bg-white"
                            />
                          </div>

                          <input
                            type="text"
                            disabled={saving}
                            value={r.toeic_meaning}
                            onChange={(e) =>
                              updateRowField(r.id, 'toeic_meaning', e.target.value)
                            }
                            placeholder="Nghĩa tiếng Việt *"
                            className={`w-full px-2 py-1.5 text-xs rounded border ${
                              r.isMissingMeaning
                                ? 'border-rose-400 bg-rose-50'
                                : 'border-slate-200 bg-white'
                            }`}
                          />

                          <input
                            type="text"
                            disabled={saving}
                            value={r.example_sentence}
                            onChange={(e) =>
                              updateRowField(r.id, 'example_sentence', e.target.value)
                            }
                            placeholder="Câu ví dụ (tùy chọn)"
                            className="w-full px-2 py-1.5 text-xs rounded border border-slate-200 bg-white"
                          />
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop/tablet table (>= sm) */}
                  <table className="hidden sm:table w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-50 text-[11px] text-slate-600 uppercase sticky top-0 border-b border-slate-200 z-10">
                      <tr>
                        <th className="px-2.5 py-2">Từ tiếng Anh *</th>
                        <th className="px-2 py-2 w-28">Loại / IPA</th>
                        <th className="px-2.5 py-2">Nghĩa *</th>
                        <th className="px-2.5 py-2">Câu ví dụ</th>
                        <th className="px-2 py-2 text-right w-14">Xóa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((r, idx) => {
                        const st = rowStatuses[idx];
                        return (
                          <tr
                            key={r.id}
                            className={
                              !r.isValid
                                ? 'bg-rose-50/70'
                                : st?.isBatchDup || st?.isExistingDup
                                  ? 'bg-amber-50/40'
                                  : 'hover:bg-slate-50/60'
                            }
                          >
                            <td className="px-2 py-1.5 align-top">
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  disabled={saving}
                                  value={r.word}
                                  onChange={(e) => updateRowField(r.id, 'word', e.target.value)}
                                  placeholder="Từ vựng..."
                                  className={`w-full px-2 py-1 text-xs font-semibold rounded border ${
                                    r.isMissingWord
                                      ? 'border-rose-400 bg-rose-50'
                                      : 'border-slate-200 bg-white'
                                  }`}
                                />
                                {r.word.trim() ? (
                                  <button
                                    type="button"
                                    onClick={() => speakEnglishWord(r.word.trim())}
                                    className="p-1 text-slate-400 hover:text-indigo-600 rounded shrink-0"
                                    title="Nghe phát âm"
                                  >
                                    <Volume2 className="w-3.5 h-3.5" />
                                  </button>
                                ) : null}
                              </div>
                              {st?.isBatchDup ? (
                                <span className="inline-block mt-1 px-1.5 py-0.5 text-[10px] font-bold bg-slate-200 text-slate-700 rounded">
                                  Trùng dòng trên
                                </span>
                              ) : st?.isExistingDup ? (
                                <span className="inline-block mt-1 px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded">
                                  Đã có
                                </span>
                              ) : null}
                            </td>
                            <td className="px-1.5 py-1.5 align-top">
                              <input
                                type="text"
                                disabled={saving}
                                value={r.part_of_speech}
                                onChange={(e) =>
                                  updateRowField(r.id, 'part_of_speech', e.target.value)
                                }
                                placeholder="(n)/(v)"
                                className="w-full px-2 py-1 text-xs rounded border border-slate-200 bg-white"
                              />
                            </td>
                            <td className="px-2 py-1.5 align-top">
                              <input
                                type="text"
                                disabled={saving}
                                value={r.toeic_meaning}
                                onChange={(e) =>
                                  updateRowField(r.id, 'toeic_meaning', e.target.value)
                                }
                                placeholder="Nghĩa ngắn gọn..."
                                className={`w-full px-2 py-1 text-xs rounded border ${
                                  r.isMissingMeaning
                                    ? 'border-rose-400 bg-rose-50'
                                    : 'border-slate-200 bg-white'
                                }`}
                              />
                            </td>
                            <td className="px-2 py-1.5 align-top">
                              <input
                                type="text"
                                disabled={saving}
                                value={r.example_sentence}
                                onChange={(e) =>
                                  updateRowField(r.id, 'example_sentence', e.target.value)
                                }
                                placeholder="(tùy chọn)"
                                className="w-full px-2 py-1 text-xs rounded border border-slate-200 bg-white"
                              />
                            </td>
                            <td className="px-2 py-1.5 align-top text-right">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => deleteRow(r.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded disabled:opacity-40"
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
                </>
              )}
            </div>
          </div>
        </div>

        {saving ? (
          <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-indigo-950">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                <span>
                  Đang lưu {progress.done}/{progress.total} từ vào Kho chung &amp; SRS...
                </span>
              </span>
              <span className="tabular-nums">{progressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-indigo-100 overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            data-testid="student-bulk-vocab-submit"
            disabled={saving || stats.saveableCount === 0 || stats.exceedsLimit}
            onClick={() => void handleSubmit()}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl disabled:opacity-50"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang lưu...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>
                  Lưu {stats.saveableCount} từ vào Kho chung &amp; Học ngay
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
};
