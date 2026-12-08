import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Gauge,
  Highlighter,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { ReadingSectionRecord } from '../../types/reading';
import {
  MIN_TIMED_READING_SECONDS,
  calculateReadingWpm,
  formatReadingDuration,
  formatStopwatchClock,
} from '../../utils/readingWpmHelper';

export interface LiveTimedReadingSnapshot {
  elapsedSeconds: number;
  running: boolean;
  finalized: boolean;
}

interface ReadingChapterStoryPanelProps {
  section: ReadingSectionRecord;
  savedDurationSeconds?: number;
  savedWpm?: number;
  isSubmittedView: boolean;
  fontSize?: 'sm' | 'md' | 'lg';
  highlightForEvidenceActive?: boolean;
  liveTimerRef?: React.MutableRefObject<LiveTimedReadingSnapshot>;
  onTimedReadingUpdate?: (
    durationSeconds: number,
    wpm: number,
    isFinalized: boolean
  ) => void;
}

type StoryBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'image'; alt: string; url: string }
  | { kind: 'paragraph'; text: string };

function parseStoryMarkdownBlocks(markdown: string): StoryBlock[] {
  const lines = String(markdown ?? '').replace(/\r\n/g, '\n').split('\n');
  const blocks: StoryBlock[] = [];
  let paraLines: string[] = [];

  const flushParagraph = () => {
    const joined = paraLines.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) {
      blocks.push({ kind: 'paragraph', text: joined });
    }
    paraLines = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    const imgMatch = line.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      flushParagraph();
      const url = imgMatch[2].trim().replace(/^<|>$/g, '');
      if (url) {
        blocks.push({
          kind: 'image',
          alt: imgMatch[1].trim() || 'Minh họa chương truyện',
          url,
        });
      }
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      blocks.push({
        kind: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].replace(/\*\*/g, '').trim(),
      });
      continue;
    }

    paraLines.push(line);
  }

  flushParagraph();
  return blocks;
}

function renderInlineEmphasis(text: string): React.ReactNode {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-950">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return (
        <em key={idx} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{tok}</React.Fragment>;
  });
}

export const ReadingChapterStoryPanel: React.FC<
  ReadingChapterStoryPanelProps
> = ({
  section,
  savedDurationSeconds = 0,
  savedWpm = 0,
  isSubmittedView,
  fontSize = 'md',
  highlightForEvidenceActive = false,
  liveTimerRef,
  onTimedReadingUpdate,
}) => {
  const wordCount = Math.max(0, section.word_count ?? 0);
  const storyMarkdown = section.content_markdown?.trim() ?? '';
  const hasStoryContent = Boolean(storyMarkdown);

  const [storyExpanded, setStoryExpanded] = useState(true);
  const [elapsed, setElapsed] = useState<number>(Math.max(0, savedDurationSeconds));
  const [running, setRunning] = useState(false);
  const [finalizedWpm, setFinalizedWpm] = useState<number>(Math.max(0, savedWpm));
  const [finalizedDuration, setFinalizedDuration] = useState<number>(
    Math.max(0, savedDurationSeconds)
  );
  const [timerHint, setTimerHint] = useState<string | null>(null);
  const lastSectionIdRef = useRef<string>(section.id);

  // Sync timer reset / persisted snapshot whenever section changes or DB updates
  useEffect(() => {
    if (lastSectionIdRef.current !== section.id) {
      lastSectionIdRef.current = section.id;
      setRunning(false);
      setTimerHint(null);
      setElapsed(Math.max(0, savedDurationSeconds));
      setFinalizedDuration(Math.max(0, savedDurationSeconds));
      setFinalizedWpm(Math.max(0, savedWpm));
      setStoryExpanded(true);
    } else if (savedWpm > 0 && finalizedWpm === 0 && !running) {
      setFinalizedWpm(savedWpm);
      setFinalizedDuration(Math.max(0, savedDurationSeconds));
      setElapsed(Math.max(0, savedDurationSeconds));
    }
  }, [section.id, savedDurationSeconds, savedWpm, finalizedWpm, running]);

  // Expand story automatically when student triggers evidence highlighting
  useEffect(() => {
    if (highlightForEvidenceActive && !storyExpanded) {
      setStoryExpanded(true);
    }
  }, [highlightForEvidenceActive, storyExpanded]);

  // 1-second stopwatch tick while running
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  // Keep parent live ref synchronized
  useEffect(() => {
    if (liveTimerRef) {
      liveTimerRef.current = {
        elapsedSeconds: elapsed,
        running,
        finalized: finalizedWpm > 0,
      };
    }
  }, [elapsed, running, finalizedWpm, liveTimerRef]);

  const blocks = useMemo(
    () => (hasStoryContent ? parseStoryMarkdownBlocks(storyMarkdown) : []),
    [hasStoryContent, storyMarkdown]
  );

  if (!hasStoryContent && wordCount <= 0) {
    return null;
  }

  const handleFinishReading = () => {
    if (elapsed < MIN_TIMED_READING_SECONDS) {
      setTimerHint(
        `Hãy đọc ít nhất ${MIN_TIMED_READING_SECONDS} giây trước khi bấm Đã đọc xong để tính WPM chính xác.`
      );
      return;
    }
    const wpm = calculateReadingWpm(wordCount, elapsed);
    setRunning(false);
    setTimerHint(null);
    setFinalizedWpm(wpm);
    setFinalizedDuration(elapsed);
    onTimedReadingUpdate?.(elapsed, wpm, true);
  };

  const handleRestartTimer = () => {
    setRunning(true);
    setElapsed(0);
    setFinalizedWpm(0);
    setFinalizedDuration(0);
    setTimerHint(null);
  };

  const textSizeClass =
    fontSize === 'sm'
      ? 'text-[15.5px] leading-[1.72]'
      : fontSize === 'lg'
        ? 'text-[19px] leading-[1.82]'
        : 'text-[17px] leading-[1.78]';

  return (
    <div
      data-testid="reading-chapter-story-panel"
      className="bg-white border-2 border-slate-200 rounded-2xl overflow-hidden shadow-2xs"
    >
      {/* Top Bar: Story Header + Timed Reading Stopwatch */}
      <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-slate-900">
            <BookOpen className="w-4 h-4 text-indigo-600" />
            <span>Bài đọc chương truyện</span>
          </span>
          {wordCount > 0 ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-800 tabular-nums">
              <FileText className="w-3 h-3" />
              <span>{wordCount.toLocaleString('vi-VN')} từ</span>
            </span>
          ) : null}
          {hasStoryContent ? (
            <button
              type="button"
              onClick={() => setStoryExpanded((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700"
            >
              {storyExpanded ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Thu gọn truyện</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Mở lại bài đọc</span>
                </>
              )}
            </button>
          ) : null}
        </div>

        {/* Timed Reading Controls (when chapter has word_count > 0) */}
        {wordCount > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {finalizedWpm > 0 ? (
              <div className="inline-flex flex-wrap items-center gap-2">
                <span
                  data-testid="timed-reading-wpm-badge"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 border border-emerald-300 text-xs font-extrabold text-emerald-900 tabular-nums"
                >
                  <Gauge className="w-3.5 h-3.5" />
                  <span>
                    {finalizedWpm} WPM · {formatReadingDuration(finalizedDuration)}
                  </span>
                </span>
                {!isSubmittedView ? (
                  <button
                    type="button"
                    onClick={handleRestartTimer}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-600"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Đo lại</span>
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="inline-flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-extrabold text-slate-800 tabular-nums">
                  <Clock
                    className={`w-3.5 h-3.5 ${
                      running ? 'text-indigo-600 animate-pulse' : 'text-slate-400'
                    }`}
                  />
                  <span>{formatStopwatchClock(elapsed)}</span>
                </span>

                {!running ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTimerHint(null);
                      setRunning(true);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-2xs"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{elapsed > 0 ? 'Đọc tiếp' : 'Bắt đầu bấm giờ đọc'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRunning(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 text-xs font-bold"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Tạm dừng</span>
                  </button>
                )}

                {running || elapsed > 0 ? (
                  <button
                    type="button"
                    onClick={handleFinishReading}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-2xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Đã đọc xong</span>
                  </button>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </div>

      {timerHint ? (
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs font-semibold text-amber-900">
          {timerHint}
        </div>
      ) : null}

      {highlightForEvidenceActive && hasStoryContent ? (
        <div className="px-4 py-2.5 bg-indigo-50 border-b border-indigo-200 flex items-center gap-2 text-xs font-bold text-indigo-900">
          <Highlighter className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>
            Chế độ tìm bằng chứng đang bật: Hãy bôi đen 1–2 câu trong truyện bên dưới rồi bấm &ldquo;Điền vào ô Bằng chứng&rdquo; (tối đa 250 ký tự).
          </span>
        </div>
      ) : null}

      {hasStoryContent && storyExpanded ? (
        <div className="p-5 sm:p-7 max-h-[65vh] overflow-y-auto space-y-4 select-text">
          {blocks.map((blk, idx) => {
            if (blk.kind === 'heading') {
              return blk.level <= 2 ? (
                <h3
                  key={idx}
                  className="text-lg sm:text-xl font-extrabold text-slate-900 pt-1"
                >
                  {blk.text}
                </h3>
              ) : (
                <h4
                  key={idx}
                  className="text-base font-bold text-indigo-900 pt-0.5"
                >
                  {blk.text}
                </h4>
              );
            }

            if (blk.kind === 'image') {
              return (
                <figure key={idx} className="my-3 flex flex-col items-center">
                  <img
                    src={blk.url}
                    alt={blk.alt}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="max-h-96 rounded-xl border border-slate-200 shadow-xs object-contain bg-slate-50"
                  />
                  {blk.alt &&
                  !/^minh họa chương truyện$/i.test(blk.alt) ? (
                    <figcaption className="mt-1.5 text-xs text-slate-500 italic">
                      {blk.alt}
                    </figcaption>
                  ) : null}
                </figure>
              );
            }

            return (
              <p
                key={idx}
                className={`${textSizeClass} text-slate-800 font-normal`}
              >
                {renderInlineEmphasis(blk.text)}
              </p>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};
