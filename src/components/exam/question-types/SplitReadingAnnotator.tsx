import React, { useMemo, useRef, useState } from 'react';
import { Eraser, Highlighter, StickyNote } from 'lucide-react';

interface LocalMark {
  id: string;
  quote: string;
  color: 'yellow' | 'green';
}

interface SplitReadingAnnotatorProps {
  groupKey: string;
  plainText: string;
  children: React.ReactNode;
}

/**
 * Client-only IELTS / THPT QG exam reading annotator:
 * - Highlight Vàng / Xanh on selected text in the passage pane
 * - Collapsible local Scratchpad textarea
 * Zero DB writes (does not affect backend or error_bank).
 */
export const SplitReadingAnnotator: React.FC<SplitReadingAnnotatorProps> = ({
  groupKey,
  plainText,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [marksByGroup, setMarksByGroup] = useState<Record<string, LocalMark[]>>({});
  const [notesByGroup, setNotesByGroup] = useState<Record<string, string>>({});
  const [noteOpen, setNoteOpen] = useState(false);

  const marks = marksByGroup[groupKey] ?? [];
  const note = notesByGroup[groupKey] ?? '';

  const addHighlightFromSelection = (color: 'yellow' | 'green') => {
    const sel = window.getSelection();
    const quote = sel?.toString().trim() ?? '';
    if (!quote || quote.length < 2) return;
    if (containerRef.current && sel?.anchorNode && !containerRef.current.contains(sel.anchorNode)) {
      return;
    }
    setMarksByGroup((prev) => {
      const list = prev[groupKey] ?? [];
      if (list.some((m) => m.quote === quote)) return prev;
      return {
        ...prev,
        [groupKey]: [...list, { id: `m-${Date.now()}`, quote, color }],
      };
    });
    sel?.removeAllRanges();
  };

  const renderedWithMarks = useMemo(() => {
    if (marks.length === 0) return null;
    // Build highlighted spans inside plainText when student explicitly highlighted text
    let segments: Array<{ text: string; color?: 'yellow' | 'green' }> = [
      { text: plainText },
    ];
    for (const m of marks) {
      const next: typeof segments = [];
      for (const seg of segments) {
        if (seg.color) {
          next.push(seg);
          continue;
        }
        const idx = seg.text.toLowerCase().indexOf(m.quote.toLowerCase());
        if (idx === -1) {
          next.push(seg);
          continue;
        }
        if (idx > 0) next.push({ text: seg.text.slice(0, idx) });
        next.push({
          text: seg.text.slice(idx, idx + m.quote.length),
          color: m.color,
        });
        if (idx + m.quote.length < seg.text.length) {
          next.push({ text: seg.text.slice(idx + m.quote.length) });
        }
      }
      segments = next;
    }

    return (
      <div className="text-[15px] leading-7 text-slate-800 whitespace-pre-line">
        {segments.map((seg, i) =>
          seg.color === 'yellow' ? (
            <mark key={i} className="bg-amber-200/90 text-slate-950 rounded px-0.5">
              {seg.text}
            </mark>
          ) : seg.color === 'green' ? (
            <mark key={i} className="bg-emerald-200/90 text-slate-950 rounded px-0.5">
              {seg.text}
            </mark>
          ) : (
            <React.Fragment key={i}>{seg.text}</React.Fragment>
          )
        )}
      </div>
    );
  }, [marks, plainText]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => addHighlightFromSelection('yellow')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-amber-100 text-amber-950 border border-amber-300 hover:bg-amber-200"
            title="Bôi đen chữ trong bài rồi bấm để Highlight Vàng"
          >
            <Highlighter className="w-3 h-3" />
            <span>Highlight Vàng</span>
          </button>
          <button
            type="button"
            onClick={() => addHighlightFromSelection('green')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-100 text-emerald-950 border border-emerald-300 hover:bg-emerald-200"
            title="Bôi đen chữ trong bài rồi bấm để Highlight Xanh"
          >
            <Highlighter className="w-3 h-3" />
            <span>Highlight Xanh</span>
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
              <span>Xóa ({marks.length})</span>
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
