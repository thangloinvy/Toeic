import React, { useMemo, useRef, useState } from 'react';
import { Eraser, Highlighter, StickyNote } from 'lucide-react';
import {
  getEvidenceColorClasses,
  splitTextWithLabeledMarks,
  type LabeledEvidenceMark,
} from '../../../utils/evidenceHighlightHelper';

interface SplitReadingAnnotatorProps {
  groupKey: string;
  plainText: string;
  questionLabels?: string[];
  children: React.ReactNode;
}

/**
 * Client-only Reading Passage annotator:
 * - Highlight Vàng / Xanh tagged with exact question labels (`Câu 1`, `Câu 147`...)
 * - Collapsible local Scratchpad textarea
 * Zero DB writes (does not affect backend or error_bank).
 */
export const SplitReadingAnnotator: React.FC<SplitReadingAnnotatorProps> = ({
  groupKey,
  plainText,
  questionLabels = [],
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [marksByGroup, setMarksByGroup] = useState<Record<string, LabeledEvidenceMark[]>>({});
  const [notesByGroup, setNotesByGroup] = useState<Record<string, string>>({});
  const [activeQByGroup, setActiveQByGroup] = useState<Record<string, string>>({});
  const [noteOpen, setNoteOpen] = useState(false);

  const marks = marksByGroup[groupKey] ?? [];
  const note = notesByGroup[groupKey] ?? '';
  const activeQuestionLabel =
    activeQByGroup[groupKey] || questionLabels[0] || 'Chung';

  const addHighlightFromSelection = (color: 'yellow' | 'green') => {
    const sel = window.getSelection();
    const quote = sel?.toString().trim() ?? '';
    if (!quote || quote.length < 2) return;
    if (containerRef.current && sel?.anchorNode && !containerRef.current.contains(sel.anchorNode)) {
      return;
    }
    setMarksByGroup((prev) => {
      const list = prev[groupKey] ?? [];
      const existing = list.find(
        (m) => m.quote.toLowerCase() === quote.toLowerCase()
      );
      if (existing) {
        return {
          ...prev,
          [groupKey]: list.map((m) =>
            m.id === existing.id
              ? { ...m, color, questionLabel: activeQuestionLabel }
              : m
          ),
        };
      }
      return {
        ...prev,
        [groupKey]: [
          ...list,
          {
            id: `m-${Date.now()}`,
            quote,
            questionLabel: activeQuestionLabel,
            color,
          },
        ],
      };
    });
    sel?.removeAllRanges();
  };

  const renderedWithMarks = useMemo(() => {
    if (marks.length === 0) return null;
    const segments = splitTextWithLabeledMarks(plainText, marks);

    return (
      <div className="text-[15px] leading-7 text-slate-800 whitespace-pre-line">
        {segments.map((seg, i) => {
          if (!seg.mark) {
            return <React.Fragment key={i}>{seg.text}</React.Fragment>;
          }
          const style = getEvidenceColorClasses(
            seg.mark.questionLabel,
            seg.mark.color
          );
          return (
            <mark key={i} className={style.markClass}>
              <span
                className={`inline-flex items-center px-1.5 py-0 mr-1 rounded text-[10px] font-extrabold leading-tight select-none ${style.badgeClass}`}
              >
                {seg.mark.questionLabel}
              </span>
              {seg.text}
            </mark>
          );
        })}
      </div>
    );
  }, [marks, plainText]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200">
        <div className="flex flex-wrap items-center gap-1.5">
          {questionLabels.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1 mr-1">
              <span className="text-[11px] font-bold text-slate-500">Gắn câu:</span>
              <select
                value={activeQuestionLabel}
                onChange={(e) =>
                  setActiveQByGroup((prev) => ({
                    ...prev,
                    [groupKey]: e.target.value,
                  }))
                }
                aria-label="Chọn câu hỏi cho bằng chứng tô sáng"
                className="px-2 py-1 rounded-lg text-[11px] font-bold bg-white border border-slate-300 text-slate-800"
              >
                {questionLabels.map((ql) => (
                  <option key={ql} value={ql}>
                    {ql}
                  </option>
                ))}
                <option value="Chung">Ghi chú chung</option>
              </select>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => addHighlightFromSelection('yellow')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-amber-100 text-amber-950 border border-amber-300 hover:bg-amber-200"
            title={`Bôi đen chữ trong bài rồi bấm để Highlight Vàng (${activeQuestionLabel})`}
          >
            <Highlighter className="w-3 h-3" />
            <span>Tô Vàng ({activeQuestionLabel})</span>
          </button>
          <button
            type="button"
            onClick={() => addHighlightFromSelection('green')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-100 text-emerald-950 border border-emerald-300 hover:bg-emerald-200"
            title={`Bôi đen chữ trong bài rồi bấm để Highlight Xanh (${activeQuestionLabel})`}
          >
            <Highlighter className="w-3 h-3" />
            <span>Tô Xanh ({activeQuestionLabel})</span>
          </button>
          {marks.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setMarksByGroup((prev) => ({ ...prev, [groupKey]: [] }))
              }
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-white text-slate-600 border border-slate-200 hover:text-rose-700"
            >
              <Eraser className="w-3 h-3" />
              <span>Xóa hết ({marks.length})</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setNoteOpen((o) => !o)}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border ${
            noteOpen || note.trim()
              ? 'bg-indigo-50 text-indigo-800 border-indigo-300'
              : 'bg-white text-slate-600 border-slate-200'
          }`}
        >
          <StickyNote className="w-3 h-3" />
          <span>Nháp {note.trim() ? '●' : ''}</span>
        </button>
      </div>

      {marks.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 px-1">
          {marks.map((m) => {
            const st = getEvidenceColorClasses(m.questionLabel, m.color);
            return (
              <span
                key={m.id}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[11px] font-semibold max-w-full ${st.chipClass}`}
              >
                <span className={`px-1.5 py-0 rounded text-[10px] font-extrabold ${st.badgeClass}`}>
                  {m.questionLabel}
                </span>
                <span className="truncate max-w-[190px]">&ldquo;{m.quote}&rdquo;</span>
                <button
                  type="button"
                  onClick={() =>
                    setMarksByGroup((prev) => ({
                      ...prev,
                      [groupKey]: (prev[groupKey] ?? []).filter((x) => x.id !== m.id),
                    }))
                  }
                  className="text-slate-500 hover:text-rose-700 font-bold"
                  aria-label="Xóa bằng chứng này"
                >
                  ×
                </button>
              </span>
            );
          })}
        </div>
      ) : null}

      {noteOpen && (
        <textarea
          rows={3}
          value={note}
          onChange={(e) =>
            setNotesByGroup((prev) => ({ ...prev, [groupKey]: e.target.value }))
          }
          placeholder="Ghi chú từ khóa / paraphrase nháp (chỉ lưu tạm trên màn hình làm bài)..."
          className="w-full px-3 py-2 text-xs bg-amber-50/40 border border-amber-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-300"
        />
      )}

      <div ref={containerRef}>{renderedWithMarks ?? children}</div>
    </div>
  );
};
