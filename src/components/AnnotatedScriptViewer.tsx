import React, { useMemo, useState } from 'react';
import { FcSentenceFocus } from './ui/patterns';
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
  const sorted = validSpans.toSorted(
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
          className="bg-fc-pending-bg text-fc-pending font-semibold px-1 py-0.5 rounded mx-0.5 cursor-help"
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
          className="bg-fc-error-bg text-fc-error border-b-2 border-dashed border-fc-error px-0.5 rounded-sm cursor-help"
        >
          {seg.text}
        </span>
      );
    }
    return (
      <span
        key={idx}
        title={seg.span.tooltip}
        className="bg-fc-success-bg text-fc-success-ink border-b-2 border-fc-success font-medium px-0.5 rounded-sm cursor-help"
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
        <mark className="bg-fc-selected text-fc-pressed ring-2 ring-fc-primary/75 px-1.5 py-0.5 rounded font-semibold">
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
    <div className={`rounded-xl border border-fc-selected-border bg-fc-selected/40 overflow-hidden ${compact ? 'text-xs' : 'text-sm'}`}>
      {/* 1. Root-Cause Callout */}
      {showCallout && (primaryTag || autoTagReason) ? (
        <div className="px-3.5 py-2.5 bg-gradient-to-r from-indigo-50 via-white to-amber-50/60 border-b border-fc-selected-border flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <Sparkles className="w-4 h-4 text-fc-primary shrink-0 mt-0.5" />
            <div className="space-y-0.5 leading-relaxed min-w-0">
              {primaryTag ? (
                <div className="font-bold text-fc-pressed">
                  Chẩn đoán tự động:{' '}
                  <span className="text-fc-error">{getTagLabel(primaryTag)}</span>
                </div>
              ) : null}
              {autoTagReason ? (
                <p className="text-fc-text break-words">{autoTagReason}</p>
              ) : null}
            </div>
          </div>
          {onRequestEditScript ? (
            <button
              type="button"
              onClick={onRequestEditScript}
              className="no-print shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-fc-hover bg-white border border-fc-selected-border hover:bg-fc-selected transition-colors"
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
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-fc-pressed">
            <span className="inline-flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-fc-primary" />
              Audio Script (bôi đen từ bất kỳ để thêm vào Kho Từ vựng)
            </span>
            <div className="flex items-center gap-2">
              {evidence?.script_mode === 'partial' ? (
                <span className="text-[11px] font-medium text-fc-pending bg-fc-pending-bg border border-fc-pending/30 px-2 py-0.5 rounded-full">
                  Script chưa đủ 3 phương án
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => setSentenceFocusMode((v) => !v)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                  sentenceFocusMode
                    ? 'bg-fc-primary text-white border-fc-primary'
                    : 'bg-white text-fc-hover border-fc-selected-border hover:bg-fc-selected'
                }`}
              >
                {sentenceFocusMode ? 'Đang bật Focus' : 'Tập trung từng câu'}
              </button>
            </div>
          </div>

          {sentenceFocusMode ? (
            <FcSentenceFocus
              text={cleanScript}
              defaultEnabled
              compactHeader
            />
          ) : parsedView.mode === 'part1' ? (
            <div className="space-y-1.5 leading-relaxed text-fc-text">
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
                        ? 'bg-fc-success-bg/60 border-fc-success/30'
                        : isSelected
                          ? 'bg-fc-error-bg/60 border-fc-error/30'
                          : 'bg-fc-workspace/60 border-fc-divider'
                    }`}
                  >
                    <span className="font-bold mr-1.5 text-fc-text">({st.option})</span>
                    <span>{renderHighlightedText(st.text, lineSpans)}</span>
                    {st.teacherNote ? (
                      <span className="ml-2 text-[11px] text-fc-muted">
                        · {st.teacherNote}
                      </span>
                    ) : null}
                    {isSelected && !isCorrect ? (
                      <span className="ml-2 text-[11px] font-semibold text-fc-error">
                        ← HS chọn
                      </span>
                    ) : null}
                    {isCorrect ? (
                      <span className="ml-2 text-[11px] font-semibold text-fc-success-ink">
                        ✓ Đáp án đúng
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : parsedView.mode === 'part2' ? (
            <div className="space-y-1.5 leading-relaxed text-fc-text">
              {parsedView.p2.promptText ? (
                <div className="px-2.5 py-1.5 rounded-lg bg-fc-selected/70 border border-fc-selected-border">
                  <span className="font-bold text-fc-pressed mr-1.5">Q:</span>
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
                        ? 'bg-fc-success-bg/60 border-fc-success/30'
                        : isSelected
                          ? 'bg-fc-error-bg/60 border-fc-error/30'
                          : 'bg-fc-workspace/60 border-fc-divider'
                    }`}
                  >
                    <span className="font-bold mr-1.5 text-fc-text">({opt})</span>
                    <span>{renderHighlightedText(txt, lineSpans)}</span>
                    {parsedView.p2.optionNotes?.[opt] ? (
                      <span className="ml-2 text-[11px] text-fc-muted">
                        · {parsedView.p2.optionNotes[opt]}
                      </span>
                    ) : null}
                    {isSelected && !isCorrect ? (
                      <span className="ml-2 text-[11px] font-semibold text-fc-error">
                        ← HS chọn
                      </span>
                    ) : null}
                    {isCorrect ? (
                      <span className="ml-2 text-[11px] font-semibold text-fc-success-ink">
                        ✓ Đáp án đúng
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : parsedView.mode === 'part34' ? (
            <div className="space-y-1.5 leading-relaxed text-fc-text">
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
                        ? 'bg-fc-selected border-fc-primary ring-2 ring-fc-selected-border/70 shadow-2xs'
                        : isWrongSpeakerTurn
                          ? 'bg-fc-selected/60 border-fc-selected-border'
                          : isTargetSpeaker
                            ? 'bg-fc-success-bg/40 border-fc-success/30'
                            : 'bg-fc-workspace/50 border-fc-divider'
                    }`}
                  >
                    {isLoopingTurn ? (
                      <span className="inline-flex items-center gap-1 mr-2 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-fc-primary text-white">
                        🔊 Đang phát lặp
                      </span>
                    ) : null}
                    {part === 3 && turn.speakerRaw !== 'Speaker' ? (
                      <span className="inline-flex items-center gap-1.5 mr-2">
                        <span
                          className={`font-bold text-xs px-1.5 py-0.5 rounded ${
                            isTargetSpeaker
                              ? 'bg-fc-success-bg text-fc-success-ink'
                              : isWrongSpeakerTurn
                                ? 'bg-fc-selected text-fc-pressed'
                                : 'bg-fc-divider/80 text-fc-text'
                          }`}
                        >
                          {turn.speakerRaw}
                        </span>
                        {isTargetSpeaker ? (
                          <span className="text-[10px] font-semibold text-fc-success-ink">
                            · Người câu hỏi đang hỏi
                          </span>
                        ) : null}
                        {isWrongSpeakerTurn ? (
                          <span className="text-[10px] font-semibold text-fc-error bg-fc-error-bg px-1.5 py-0.5 rounded">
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
            <p className="whitespace-pre-line leading-relaxed text-fc-text">
              {renderRawWithLoopSentence(cleanScript)}
            </p>
          )}

          {/* 3. Chú thích màu 1 dòng */}
          {highlights.length > 0 ? (
            <div className="pt-2 border-t border-fc-divider/80 flex flex-wrap items-center gap-3 text-[11px] text-fc-muted">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded-sm bg-fc-error-bg border-b-2 border-dashed border-fc-error" />
                Đỏ: Bẫy HS dính
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded-sm bg-fc-success-bg border-b-2 border-fc-success" />
                Xanh: Bằng chứng đáp án đúng
              </span>
              {hasPivot ? (
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block w-3 h-3 rounded-sm bg-fc-pending-bg" />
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
