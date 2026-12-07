import React, { useMemo, useState } from 'react';
import { LucianSentenceFocus } from './ui/lucian';
import { Pencil, Sparkles, Volume2 } from 'lucide-react';
import { getTagLabel } from '../constants/errorTaxonomy';
import {
  ErrorTag,
  ListeningDiagnosticEvidence,
  ScriptHighlightSpan,
  ToeicPart,
} from '../types';
import {
  parsePart1Script,
  parsePart2Script,
  parsePart34Script,
} from '../utils/listeningScriptParser';

interface AnnotatedScriptViewerProps {
  part: ToeicPart;
  script: string;
  primaryTag?: ErrorTag | null;
  autoTagReason?: string | null;
  evidence?: ListeningDiagnosticEvidence | null;
  showCallout?: boolean;
  compact?: boolean;
  hideScriptBody?: boolean;
  activeLoopSentence?: string | null;
  hideAnswerBadges?: boolean;
  onRequestEditScript?: () => void;
}

interface HighlightSegment {
  text: string;
  span?: ScriptHighlightSpan;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Tô màu các đoạn trích dẫn (trap / answer / pivot) bên trong 1 chuỗi văn bản.
 * Tuyệt đối không dùng select-none để GV & HS vẫn bôi đen lưu từ vựng được.
 */
function renderHighlightedText(
  text: string,
  spans: ScriptHighlightSpan[]
): React.ReactNode {
  if (!text || spans.length === 0) return text;

  const validSpans = spans.filter((s) => s.quote && s.quote.trim().length >= 2);
  if (validSpans.length === 0) return text;

  // Tìm tất cả vị trí khớp không chồng lấn (ưu tiên pivot -> trap -> answer, dài trước ngắn sau)
  const priority: Record<ScriptHighlightSpan['kind'], number> = {
    pivot: 3,
    trap: 2,
    wrong_speaker: 2,
    answer: 1,
  };
  const sorted = [...validSpans].sort(
    (a, b) =>
      priority[b.kind] - priority[a.kind] || b.quote.length - a.quote.length
  );

  const ranges: Array<{ start: number; end: number; span: ScriptHighlightSpan }> = [];
  for (const span of sorted) {
    const q = span.quote.trim();
    const isSingleWord = /^[A-Za-z0-9'-]+$/.test(q);
    const re = new RegExp(
      isSingleWord ? `\\b${escapeRegExp(q)}\\b` : escapeRegExp(q),
      'gi'
    );
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      const overlaps = ranges.some((r) => !(end <= r.start || start >= r.end));
      if (!overlaps) {
        ranges.push({ start, end, span });
      }
    }
  }

  if (ranges.length === 0) return text;
  ranges.sort((a, b) => a.start - b.start);

  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) {
      segments.push({ text: text.slice(cursor, r.start) });
    }
    segments.push({ text: text.slice(r.start, r.end), span: r.span });
    cursor = r.end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor) });
  }

  return segments.map((seg, idx) => {
    if (!seg.span) return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
    if (seg.span.kind === 'pivot') {
      return (
        <span
          key={idx}
          title={seg.span.tooltip}
          className="bg-amber-200 text-amber-950 font-semibold px-1 py-0.5 rounded mx-0.5 cursor-help"
        >
          {seg.text}
        </span>
      );
    }
    if (seg.span.kind === 'trap' || seg.span.kind === 'wrong_speaker') {
      return (
        <span
          key={idx}
          title={seg.span.tooltip}
          className="bg-rose-100 text-rose-950 border-b-2 border-dashed border-rose-500 px-0.5 rounded-sm cursor-help"
        >
          {seg.text}
        </span>
      );
    }
    return (
      <span
        key={idx}
        title={seg.span.tooltip}
        className="bg-emerald-100 text-emerald-950 border-b-2 border-emerald-600 font-medium px-0.5 rounded-sm cursor-help"
      >
        {seg.text}
      </span>
    );
  });
}

export const AnnotatedScriptViewer: React.FC<AnnotatedScriptViewerProps> = ({
  part,
  script,
  primaryTag,
  autoTagReason,
  evidence,
  showCallout = true,
  compact = false,
  hideScriptBody = false,
  activeLoopSentence = null,
  hideAnswerBadges = false,
  onRequestEditScript,
}) => {
  const cleanScript = (script ?? '').trim();
  const highlights = hideAnswerBadges ? [] : evidence?.script_highlights ?? [];
  const [sentenceFocusMode, setSentenceFocusMode] = useState(false);

  const isLoopSentenceMatched = (candidateText: string): boolean => {
    const needle = String(activeLoopSentence ?? '')
      .replace(/^[MW](?:-[A-Za-z]+)?\s*:\s*/i, '')
      .trim()
      .toLowerCase();
    if (needle.length < 6) return false;
    const hay = candidateText.toLowerCase();
    if (hay.includes(needle) || needle.includes(hay.trim())) return true;
    // Also check normalized whitespace / core words >= 4 tokens
    const nNorm = needle.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const hNorm = hay.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    return Boolean(nNorm.length >= 8 && hNorm.includes(nNorm));
  };

  const renderRawWithLoopSentence = (text: string): React.ReactNode => {
    const needle = String(activeLoopSentence ?? '').trim();
    if (needle.length < 6) return renderHighlightedText(text, highlights);
    const idx = text.toLowerCase().indexOf(needle.toLowerCase());
    if (idx < 0) return renderHighlightedText(text, highlights);
    const before = text.slice(0, idx);
    const mid = text.slice(idx, idx + needle.length);
    const after = text.slice(idx + needle.length);
    return (
      <>
        {renderHighlightedText(before, highlights)}
        <mark className="bg-violet-100 text-violet-950 ring-2 ring-violet-400/75 px-1.5 py-0.5 rounded font-semibold">
          🔊 {mid}
        </mark>
        {renderHighlightedText(after, highlights)}
      </>
    );
  };

  const parsedView = useMemo(() => {
    if (!cleanScript) return { mode: 'empty' as const };
    if (part === 1) {
      const statements = parsePart1Script(cleanScript);
      if (statements.length >= 1) {
        return { mode: 'part1' as const, statements };
      }
    }
    if (part === 2) {
      const p2 = parsePart2Script(cleanScript);
      if (p2.promptText || Object.keys(p2.responses).length > 0) {
        return { mode: 'part2' as const, p2 };
      }
    }
    if (part === 3 || part === 4) {
      const turns = parsePart34Script(cleanScript);
      if (turns.length > 0) {
        return { mode: 'part34' as const, turns };
      }
    }
    return { mode: 'raw' as const };
  }, [cleanScript, part]);

  if (!cleanScript && !autoTagReason) return null;

  const hasPivot = highlights.some((h) => h.kind === 'pivot');
  const hasWrongSpeaker =
    primaryTag === 'p34_wrong_speaker' ||
    primaryTag === 'lc_p34_wrong_speaker' ||
    highlights.some((h) => h.kind === 'wrong_speaker');

  return (
    <div className={`rounded-xl border border-indigo-200 bg-indigo-50/40 overflow-hidden ${compact ? 'text-xs' : 'text-sm'}`}>
      {/* 1. Root-Cause Callout */}
      {showCallout && (primaryTag || autoTagReason) ? (
        <div className="px-3.5 py-2.5 bg-gradient-to-r from-indigo-50 via-white to-amber-50/60 border-b border-indigo-100 flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5 leading-relaxed min-w-0">
              {primaryTag ? (
                <div className="font-bold text-indigo-950">
                  Chẩn đoán tự động:{' '}
                  <span className="text-rose-700">{getTagLabel(primaryTag)}</span>
                </div>
              ) : null}
              {autoTagReason ? (
                <p className="text-slate-700 break-words">{autoTagReason}</p>
              ) : null}
            </div>
          </div>
          {onRequestEditScript ? (
            <button
              type="button"
              onClick={onRequestEditScript}
              className="no-print shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-indigo-700 bg-white border border-indigo-200 hover:bg-indigo-50 transition-colors"
            >
              <Pencil className="w-3 h-3" />
              <span>Sửa nhanh Script câu này</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* 2. Audio Script body */}
      {cleanScript && !hideScriptBody ? (
        <div className="p-3.5 space-y-2.5 bg-white/80">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-indigo-900">
            <span className="inline-flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-indigo-600" />
              Audio Script (bôi đen từ bất kỳ để thêm vào Kho Từ vựng)
            </span>
            <div className="flex items-center gap-2">
              {evidence?.script_mode === 'partial' ? (
                <span className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  Script chưa đủ 3 phương án
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => setSentenceFocusMode((v) => !v)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                  sentenceFocusMode
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                }`}
              >
                {sentenceFocusMode ? 'Đang bật Focus' : 'Tập trung từng câu'}
              </button>
            </div>
          </div>

          {sentenceFocusMode ? (
            <LucianSentenceFocus
              text={cleanScript}
              defaultEnabled
              compactHeader
            />
          ) : parsedView.mode === 'part1' ? (
            <div className="space-y-1.5 leading-relaxed text-slate-800">
              {parsedView.statements.map((st) => {
                const lineSpans = highlights.filter(
                  (h) => h.turnIndex === st.option || h.turnIndex === undefined
                );
                const isSelected = !hideAnswerBadges && evidence?.selected_option === st.option;
                const isCorrect = !hideAnswerBadges && evidence?.correct_option === st.option;
                return (
                  <div
                    key={st.option}
                    className={`px-2.5 py-1.5 rounded-lg border ${
                      isCorrect
                        ? 'bg-emerald-50/60 border-emerald-200'
                        : isSelected
                          ? 'bg-rose-50/60 border-rose-200'
                          : 'bg-slate-50/60 border-slate-100'
                    }`}
                  >
                    <span className="font-bold mr-1.5 text-slate-900">({st.option})</span>
                    <span>{renderHighlightedText(st.text, lineSpans)}</span>
                    {st.teacherNote ? (
                      <span className="ml-2 text-[11px] text-slate-500">
                        · {st.teacherNote}
                      </span>
                    ) : null}
                    {isSelected && !isCorrect ? (
                      <span className="ml-2 text-[11px] font-semibold text-rose-700">
                        ← HS chọn
                      </span>
                    ) : null}
                    {isCorrect ? (
                      <span className="ml-2 text-[11px] font-semibold text-emerald-700">
                        ✓ Đáp án đúng
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : parsedView.mode === 'part2' ? (
            <div className="space-y-1.5 leading-relaxed text-slate-800">
              {parsedView.p2.promptText ? (
                <div className="px-2.5 py-1.5 rounded-lg bg-indigo-50/70 border border-indigo-200">
                  <span className="font-bold text-indigo-900 mr-1.5">Q:</span>
                  <span>
                    {renderHighlightedText(
                      parsedView.p2.promptText,
                      highlights.filter((h) => h.turnIndex === 'Q' || h.turnIndex === undefined)
                    )}
                  </span>
                </div>
              ) : null}
              {(['A', 'B', 'C'] as const).map((opt) => {
                const txt = parsedView.p2.responses[opt];
                if (!txt) return null;
                const lineSpans = highlights.filter(
                  (h) => h.turnIndex === opt || h.turnIndex === undefined
                );
                const isSelected = !hideAnswerBadges && evidence?.selected_option === opt;
                const isCorrect = !hideAnswerBadges && evidence?.correct_option === opt;
                return (
                  <div
                    key={opt}
                    className={`px-2.5 py-1.5 rounded-lg border ${
                      isCorrect
                        ? 'bg-emerald-50/60 border-emerald-200'
                        : isSelected
                          ? 'bg-rose-50/60 border-rose-200'
                          : 'bg-slate-50/60 border-slate-100'
                    }`}
                  >
                    <span className="font-bold mr-1.5 text-slate-900">({opt})</span>
                    <span>{renderHighlightedText(txt, lineSpans)}</span>
                    {parsedView.p2.optionNotes?.[opt] ? (
                      <span className="ml-2 text-[11px] text-slate-500">
                        · {parsedView.p2.optionNotes[opt]}
                      </span>
                    ) : null}
                    {isSelected && !isCorrect ? (
                      <span className="ml-2 text-[11px] font-semibold text-rose-700">
                        ← HS chọn
                      </span>
                    ) : null}
                    {isCorrect ? (
                      <span className="ml-2 text-[11px] font-semibold text-emerald-700">
                        ✓ Đáp án đúng
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : parsedView.mode === 'part34' ? (
            <div className="space-y-1.5 leading-relaxed text-slate-800">
              {parsedView.turns.map((turn) => {
                const turnSpans = highlights.filter(
                  (h) => h.turnIndex === turn.turnIndex || h.turnIndex === undefined
                );
                const isWrongSpeakerTurn =
                  !hideAnswerBadges &&
                  turnSpans.some((h) => h.kind === 'wrong_speaker');
                const isTargetSpeaker =
                  !hideAnswerBadges &&
                  hasWrongSpeaker &&
                  evidence?.target_speaker &&
                  turn.speakerGender === evidence.target_speaker;
                const isLoopingTurn = isLoopSentenceMatched(turn.text);

                return (
                  <div
                    key={turn.turnIndex}
                    className={`px-2.5 py-1.5 rounded-lg border transition-all ${
                      isLoopingTurn
                        ? 'bg-violet-50 border-violet-400 ring-2 ring-violet-300/70 shadow-2xs'
                        : isWrongSpeakerTurn
                          ? 'bg-fuchsia-50/60 border-fuchsia-300'
                          : isTargetSpeaker
                            ? 'bg-emerald-50/40 border-emerald-200'
                            : 'bg-slate-50/50 border-slate-100'
                    }`}
                  >
                    {isLoopingTurn ? (
                      <span className="inline-flex items-center gap-1 mr-2 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-violet-600 text-white">
                        🔊 Đang phát lặp
                      </span>
                    ) : null}
                    {part === 3 && turn.speakerRaw !== 'Speaker' ? (
                      <span className="inline-flex items-center gap-1.5 mr-2">
                        <span
                          className={`font-bold text-xs px-1.5 py-0.5 rounded ${
                            isTargetSpeaker
                              ? 'bg-emerald-100 text-emerald-900'
                              : isWrongSpeakerTurn
                                ? 'bg-fuchsia-100 text-fuchsia-900'
                                : 'bg-slate-200/80 text-slate-800'
                          }`}
                        >
                          {turn.speakerRaw}
                        </span>
                        {isTargetSpeaker ? (
                          <span className="text-[10px] font-semibold text-emerald-700">
                            · Người câu hỏi đang hỏi
                          </span>
                        ) : null}
                        {isWrongSpeakerTurn ? (
                          <span className="text-[10px] font-semibold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded">
                            Ý HS chọn nằm ở người này
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                    <span>
                      {renderHighlightedText(
                        turn.text,
                        turnSpans.filter((s) => s.kind !== 'wrong_speaker')
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="whitespace-pre-line leading-relaxed text-slate-800">
              {renderRawWithLoopSentence(cleanScript)}
            </p>
          )}

          {/* 3. Chú thích màu 1 dòng */}
          {highlights.length > 0 ? (
            <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded-sm bg-rose-100 border-b-2 border-dashed border-rose-500" />
                Đỏ: Bẫy HS dính
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded-sm bg-emerald-100 border-b-2 border-emerald-600" />
                Xanh: Bằng chứng đáp án đúng
              </span>
              {hasPivot ? (
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block w-3 h-3 rounded-sm bg-amber-200" />
                  Cam: Từ đảo chiều
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
