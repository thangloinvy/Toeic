import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Save,
  Sparkles,
} from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { dataService } from '../../../services/dataService';
import { aiCoachService } from '../../../services/modules/aiCoachService';
import {
  READING_ACTIVITY_TYPE_LABELS,
  type ReadingBookRecord,
  type ReadingSectionRecord,
} from '../../../types/reading';
import type { ParsedReadingActivityDraft } from '../../../utils/readingBulkParser';

interface ReadingAiExtractActivitiesModalProps {
  open: boolean;
  onClose: () => void;
  book: ReadingBookRecord;
  section: ReadingSectionRecord;
  existingActivitiesCount: number;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onSaved: () => Promise<void>;
}

export const ReadingAiExtractActivitiesModal: React.FC<
  ReadingAiExtractActivitiesModalProps
> = ({
  open,
  onClose,
  book,
  section,
  existingActivitiesCount,
  onNotify,
  onSaved,
}) => {
  const [customHint, setCustomHint] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [summaryNote, setSummaryNote] = useState('');
  const [drafts, setDrafts] = useState<ParsedReadingActivityDraft[]>([]);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setCustomHint('');
    setExtracting(false);
    setSaving(false);
    setErrorMsg('');
    setSummaryNote('');
    setDrafts([]);
    setCheckedIds(new Set());
  }, [open, section.id]);

  const handleRunExtract = async () => {
    const md = section.content_markdown?.trim() ?? '';
    if (!md) {
      setErrorMsg('Mục này chưa có nội dung văn bản Markdown để bóc tách.');
      return;
    }

    setExtracting(true);
    setErrorMsg('');
    try {
      const res = await aiCoachService.extractReadingActivitiesFromMarkdown({
        bookTitle: book.title,
        sectionTitle: section.title,
        sectionCategory: section.category,
        sectionMarkdown: md,
        customHint: customHint.trim() || undefined,
      });

      setSummaryNote(res.data.summary_note);
      setDrafts(res.data.activities);
      setCheckedIds(new Set(res.data.activities.map((a) => a.tempId)));

      if (res.data.activities.length === 0) {
        onNotify(
          'AI chưa tìm thấy bài tập rõ ràng trong nội dung chương này.',
          'info'
        );
      } else {
        onNotify(
          `AI đã bóc tách ${res.data.activities.length} bài tập từ "${section.title}" (${res.meta.provider}).`,
          'success'
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể gọi AI bóc tách bài tập lúc này.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const toggleDraft = (tempId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tempId)) next.delete(tempId);
      else next.add(tempId);
      return next;
    });
  };

  const handleSaveSelected = async () => {
    const selected = drafts.filter((d) => checkedIds.has(d.tempId));
    if (selected.length === 0) return;

    setSaving(true);
    setErrorMsg('');
    try {
      let nextOrder = existingActivitiesCount + 1;
      for (const act of selected) {
        await dataService.upsertReadingActivity({
          section_id: section.id,
          sort_order: nextOrder,
          title: act.title,
          instruction: act.instruction,
          activity_type: act.activity_type,
          grading_mode: act.grading_mode,
          payload: act.payload,
          answer_key: act.answer_key,
          item_explanations: act.item_explanations ?? {},
        });
        nextOrder += 1;
      }

      await onSaved();
      onNotify(
        `Đã thêm ${selected.length} bài tập AI bóc tách vào "${section.title}".`,
        'success'
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Lỗi khi lưu bài tập vào DB.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="AI bóc tách bài tập & gợi ý đáp án"
      subtitle={`${book.title} • ${section.title}`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950 space-y-2">
          <div className="font-bold flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <span>
              Quét văn bản Markdown hiện có của chương (đã tự lọc bỏ ảnh Base64), tách câu hỏi & gợi ý đáp án chuẩn B1.
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={customHint}
              onChange={(e) => setCustomHint(e.target.value)}
              placeholder="Ghi chú thêm cho AI (tuỳ chọn, VD: Chỉ tách Chapter Check và Vocabulary)"
              className="flex-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="button"
              disabled={extracting || saving}
              onClick={() => void handleRunExtract()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 shrink-0"
            >
              {extracting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {drafts.length > 0
                  ? 'Phân tích lại'
                  : extracting
                    ? 'Đang phân tích...'
                    : 'Chạy AI bóc tách'}
              </span>
            </button>
          </div>
        </div>

        {errorMsg ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {summaryNote ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{summaryNote}</span>
          </div>
        ) : null}

        {drafts.length > 0 ? (
          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1 clean-scroll">
            {drafts.map((act, idx) => {
              const checked = checkedIds.has(act.tempId);
              return (
                <label
                  key={act.tempId}
                  className={`block rounded-xl border p-3.5 cursor-pointer transition-colors space-y-2 ${
                    checked
                      ? 'border-indigo-400 bg-indigo-50/30'
                      : 'border-slate-200 bg-white opacity-70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDraft(act.tempId)}
                        className="mt-0.5 rounded border-slate-300 text-indigo-600"
                      />
                      <div>
                        <div className="text-xs font-extrabold text-slate-900">
                          #{idx + 1} • {act.title}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {act.instruction}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                        {READING_ACTIVITY_TYPE_LABELS[act.activity_type]}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          act.grading_mode === 'auto'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {act.grading_mode === 'auto'
                          ? 'Tự động chấm'
                          : 'GV chấm tay'}
                      </span>
                    </div>
                  </div>

                  {act.answer_key ? (
                    <div className="pl-6 text-[11px] font-mono text-emerald-900 bg-emerald-50/80 border border-emerald-200 rounded-lg px-2.5 py-1.5 overflow-x-auto">
                      Gợi ý đáp án: {JSON.stringify(act.answer_key)}
                    </div>
                  ) : null}
                </label>
              );
            })}
          </div>
        ) : !extracting ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
            Bấm nút <strong>Chạy AI bóc tách</strong> phía trên để AI đọc nội dung mục &ldquo;{section.title}&rdquo; và tạo danh sách bài tập xem trước tại đây.
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={saving || extracting || checkedIds.size === 0}
            onClick={() => void handleSaveSelected()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-bold text-white disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>Lưu {checkedIds.size} bài tập vào chương</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
