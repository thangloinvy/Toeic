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
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ReadingSectionRecord } from '../../types/reading';
import {
  isCharacterOrIntroSection,
  parseReadingStoryBlocks,
  parseStoryInlineTokens,
} from '../../utils/readingStoryParser';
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
  layoutMode?: 'split' | 'full';
  highlightForEvidenceActive?: boolean;
  liveTimerRef?: React.MutableRefObject<LiveTimedReadingSnapshot>;
  onTimedReadingUpdate?: (
    durationSeconds: number,
    wpm: number,
    isFinalized: boolean
  ) => void;
}

function renderStoryInlineContent(text: string): React.ReactNode {
  const tokens = parseStoryInlineTokens(text);
  return tokens.map((tok, idx) => {
    if (tok.kind === 'strong') {
      return (
        <strong key={idx} className="font-bold text-slate-950">
          {tok.text}
        </strong>
      );
    }
    if (tok.kind === 'em') {
      return (
        <em key={idx} className="italic">
          {tok.text}
        </em>
      );
    }
    if (tok.kind === 'sup') {
      return (
        <sup
          key={idx}
          className="ml-0.5 mr-0.5 inline-flex items-center px-1 rounded bg-indigo-50 border border-indigo-200/80 text-[10px] font-extrabold text-indigo-700 leading-tight align-super select-none"
        >
          {tok.text}
        </sup>
      );
    }
    if (tok.kind === 'sub') {
      return (
        <sub key={idx} className="text-[11px] align-sub select-none">
          {tok.text}
        </sub>
      );
    }
    if (tok.kind === 'br') {
      return <br key={idx} />;
    }
    return <React.Fragment key={idx}>{tok.text}</React.Fragment>;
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
  layoutMode = 'full',
  highlightForEvidenceActive = false,
  liveTimerRef,
  onTimedReadingUpdate,
}) => {
  const wordCount = Math.max(0, section.word_count ?? 0);
  const storyMarkdown = section.content_markdown?.trim() ?? '';
  const hasStoryContent = Boolean(storyMarkdown);
  const isCharacterIntro = isCharacterOrIntroSection(section);

  const [storyExpanded, setStoryExpanded] = useState(true);
  const [elapsed, setElapsed] = useState<number>(Math.max(0, savedDurationSeconds));
  const [running, setRunning] = useState(false);
  const [finalizedWpm, setFinalizedWpm] = useState<number>(Math.max(0, savedWpm));
  const [finalizedDuration, setFinalizedDuration] = useState<number>(
    Math.max(0, savedDurationSeconds)
  );
  const [timerHint, setTimerHint] = useState<string | null>(null);
  const [zoomedImage, setZoomedImage] = useState<{ url: string; alt: string } | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1);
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

  // Close image Lightbox on Escape
  useEffect(() => {
    if (!zoomedImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setZoomedImage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomedImage]);

  const blocks = useMemo(
    () => (hasStoryContent ? parseReadingStoryBlocks(storyMarkdown) : []),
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
        <div
          className={`p-5 sm:p-7 space-y-4 select-text clean-scroll ${
            layoutMode === 'split'
              ? 'max-h-[65vh] lg:max-h-[calc(100vh-14.5rem)] overflow-y-auto'
              : isCharacterIntro
                ? 'overflow-y-visible'
                : 'max-h-[72vh] overflow-y-auto'
          }`}
        >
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
                  <div className="relative group w-full flex justify-center">
                    <img
                      src={blk.url}
                      alt={blk.alt}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onClick={() => {
                        setZoomScale(1);
                        setZoomedImage({ url: blk.url, alt: blk.alt });
                      }}
                      className={
                        isCharacterIntro
                          ? 'w-full max-w-4xl max-h-[82vh] h-auto object-contain rounded-xl border border-slate-200 shadow-sm bg-white cursor-zoom-in transition-transform'
                          : 'w-full max-h-[540px] h-auto object-contain rounded-xl border border-slate-200 shadow-xs bg-slate-50 cursor-zoom-in transition-transform'
                      }
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setZoomScale(1);
                        setZoomedImage({ url: blk.url, alt: blk.alt });
                      }}
                      className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white text-[11px] font-bold shadow-xs transition-opacity opacity-85 group-hover:opacity-100"
                      title="Phóng to hình ảnh"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>Phóng to</span>
                    </button>
                  </div>
                  {blk.alt &&
                  !/^minh họa chương truyện$/i.test(blk.alt) ? (
                    <figcaption className="mt-1.5 text-xs text-slate-500 italic">
                      {blk.alt}
                    </figcaption>
                  ) : null}
                </figure>
              );
            }

            if (blk.kind === 'footnote_group') {
              return (
                <div
                  key={idx}
                  data-testid="reading-story-footnotes"
                  className="my-2 rounded-xl bg-amber-50/60 border border-amber-200/80 px-4 py-3 space-y-1.5 select-none"
                >
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800">
                    Chú thích từ vựng
                  </div>
                  <div className="space-y-1">
                    {blk.items.map((note, noteIdx) => (
                      <div
                        key={noteIdx}
                        className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-700 leading-relaxed"
                      >
                        {note.marker ? (
                          <span className="mt-0.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-200/80 text-amber-950 text-[11px] font-extrabold shrink-0">
                            {note.marker}
                          </span>
                        ) : (
                          <span className="mt-2 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                        )}
                        <span className="font-medium">{note.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            return (
              <p
                key={idx}
                className={`${textSizeClass} text-slate-800 font-normal`}
              >
                {renderStoryInlineContent(blk.text)}
              </p>
            );
          })}
        </div>
      ) : null}

      {zoomedImage ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Phóng to hình minh họa"
          onClick={() => setZoomedImage(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex flex-col p-4 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-wrap items-center justify-between gap-2 pb-3 text-white"
          >
            <div className="text-xs sm:text-sm font-bold text-slate-200 truncate max-w-md">
              {zoomedImage.alt}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setZoomScale((s) => Math.max(1, Number((s - 0.25).toFixed(2))))
                }
                disabled={zoomScale <= 1}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 disabled:opacity-40 text-xs font-bold"
              >
                <ZoomOut className="w-3.5 h-3.5" />
                <span>Thu nhỏ</span>
              </button>
              <button
                type="button"
                onClick={() => setZoomScale(1)}
                className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold tabular-nums"
              >
                {Math.round(zoomScale * 100)}%
              </button>
              <button
                type="button"
                onClick={() =>
                  setZoomScale((s) => Math.min(2.25, Number((s + 0.5).toFixed(2))))
                }
                disabled={zoomScale >= 2.25}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 disabled:opacity-40 text-xs font-bold"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>Phóng to</span>
              </button>
              <button
                type="button"
                onClick={() => setZoomedImage(null)}
                className="ml-1 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                <X className="w-4 h-4" />
                <span>Đóng</span>
              </button>
            </div>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="flex-1 overflow-auto flex items-center justify-center p-2"
          >
            <img
              src={zoomedImage.url}
              alt={zoomedImage.alt}
              referrerPolicy="no-referrer"
              style={{
                width: zoomScale === 1 ? 'auto' : `${Math.round(zoomScale * 100)}%`,
                maxWidth: zoomScale === 1 ? '100%' : 'none',
                maxHeight: zoomScale === 1 ? '85vh' : 'none',
              }}
              className="rounded-xl shadow-2xl object-contain bg-white transition-all"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
};
