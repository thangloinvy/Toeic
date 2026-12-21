import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Focus } from 'lucide-react';
import { findEvidenceRangeInText } from '../../../utils/evidenceHighlight';
import { splitAcademicSentences } from '../../../utils/academicSentenceSplitter';

interface FcSentenceFocusProps {
  text: string;
  title?: string;
  defaultEnabled?: boolean;
  highlightSubstring?: string | null;
  activeHighlightRef?: React.RefObject<HTMLElement | null>;
  fontSize?: string;
  compactHeader?: boolean;
  className?: string;
}

const ODOMETER_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

const OdometerNumber: React.FC<{ value: number }> = ({ value }) => {
  const digits = String(Math.max(0, value)).split('');
  return (
    <span className="inline-flex items-center overflow-hidden tabular-nums font-extrabold text-[13px] text-[var(--fc-ui-text)] leading-none h-[18px]">
      {digits.map((ch, idx) => {
        const d = Number(ch);
        return (
          <span
            key={idx}
            className="inline-block h-[18px] overflow-hidden relative w-[0.65em]"
          >
            <span
              className="fc-sf-odo-digit flex flex-col items-center"
              style={{ transform: `translateY(-${d * 18}px)` }}
            >
              {ODOMETER_DIGITS.map((digit) => (
                <span key={digit} className="h-[18px] leading-[18px] block">
                  {digit}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
};

/**
 * #368 FcSentenceFocus — Sentence-following reading focus with mechanical rolling
 * odometer counter (`1 / N`), Focus on/off pill, gliding 4px `--fc-ui-primary` left bar
 * synced via ResizeObserver, academic abbreviation protection, multi-paragraph layout,
 * and compatibility with FcSelectionTooltip text selection & evidence highlights.
 */
export const FcSentenceFocus: React.FC<FcSentenceFocusProps> = ({
  text,
  title,
  defaultEnabled = false,
  highlightSubstring = null,
  activeHighlightRef,
  fontSize,
  compactHeader = false,
  className = '',
}) => {
  const [focusOn, setFocusOn] = useState(defaultEnabled);
  const [hoverFollow, setHoverFollow] = useState(true);
  const [activeIdx, setActiveIdx] = useState(0);
  const [barBox, setBarBox] = useState<{ top: number; height: number; visible: boolean }>({
    top: 0,
    height: 24,
    visible: false,
  });

  const bodyRef = useRef<HTMLDivElement | null>(null);
  const sentenceRefs = useRef<Map<number, HTMLSpanElement>>(new Map());
  const assignedHighlightRefOnce = useRef(false);

  const paragraphs = useMemo(() => splitAcademicSentences(text), [text]);
  const totalSentences = useMemo(
    () => paragraphs.reduce((sum, p) => sum + p.sentences.length, 0),
    [paragraphs]
  );

  useEffect(() => {
    if (activeIdx >= totalSentences && totalSentences > 0) {
      setActiveIdx(totalSentences - 1);
    }
  }, [totalSentences, activeIdx]);

  const measureBar = useCallback(() => {
    if (!focusOn || totalSentences === 0) {
      setBarBox((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const body = bodyRef.current;
    const target = sentenceRefs.current.get(activeIdx);
    if (!body || !target) {
      setBarBox((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const bodyRect = body.getBoundingClientRect();
    const sRect = target.getBoundingClientRect();
    if (sRect.height === 0 && sRect.width === 0) return;
    const nextTop = Math.max(0, sRect.top - bodyRect.top + body.scrollTop);
    const nextHeight = Math.max(20, sRect.height);
    setBarBox((prev) =>
      prev.visible &&
      Math.abs(prev.top - nextTop) < 0.5 &&
      Math.abs(prev.height - nextHeight) < 0.5
        ? prev
        : {
            top: nextTop,
            height: nextHeight,
            visible: true,
          }
    );
  }, [focusOn, activeIdx, totalSentences]);

  useLayoutEffect(() => {
    measureBar();
  }, [measureBar, text, fontSize]);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => measureBar())
        : null;
    ro?.observe(body);
    window.addEventListener('resize', measureBar);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measureBar);
    };
  }, [measureBar]);

  const stepTo = useCallback(
    (nextIdx: number) => {
      if (totalSentences === 0) return;
      const clamped = Math.max(0, Math.min(totalSentences - 1, nextIdx));
      setActiveIdx(clamped);
      window.requestAnimationFrame(() => {
        sentenceRefs.current.get(clamped)?.scrollIntoView({
          block: 'nearest',
          behavior: 'smooth',
        });
      });
    },
    [totalSentences]
  );

  const renderSentenceText = (sentence: string) => {
    if (!highlightSubstring?.trim()) return sentence;
    const range = findEvidenceRangeInText(sentence, highlightSubstring);
    if (!range) return sentence;

    const before = sentence.slice(0, range.start);
    const matched = sentence.slice(range.start, range.end);
    const after = sentence.slice(range.end);
    const attachRef = !assignedHighlightRefOnce.current && activeHighlightRef;
    if (attachRef) assignedHighlightRefOnce.current = true;

    return (
      <>
        {before}
        <mark
          ref={attachRef ? (el) => {
            if (activeHighlightRef && 'current' in activeHighlightRef) {
              (activeHighlightRef as React.MutableRefObject<HTMLElement | null>).current = el;
            }
          } : undefined}
          className="bg-fc-pending-bg/90 text-fc-text rounded px-0.5 ring-2 ring-fc-pending/70 transition-colors"
        >
          {matched}
        </mark>
        {after}
      </>
    );
  };

  if (!text.trim()) return null;

  assignedHighlightRefOnce.current = false;
  let runningIdx = 0;

  return (
    <div
      tabIndex={focusOn ? 0 : undefined}
      onKeyDown={(e) => {
        if (!focusOn) return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          stepTo(activeIdx + 1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          stepTo(activeIdx - 1);
        }
      }}
      className={`w-full h-auto space-y-2.5 focus:outline-none ${className}`}
    >
      {/* Header Toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 ${
          compactHeader ? 'pb-1.5 border-b border-[var(--fc-ui-divider)]' : 'pb-2 border-b border-[var(--fc-ui-divider)]'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          {title ? (
            <span className="text-[13.5px] font-extrabold text-[var(--fc-ui-text)] mr-1">
              {title}
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => setFocusOn((v) => !v)}
            aria-pressed={focusOn}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-bold border transition-all ${
              focusOn
                ? 'bg-[var(--fc-ui-primary)] border-[var(--fc-ui-primary)] text-white shadow-xs'
                : 'bg-[var(--fc-ui-surface)] border-[var(--fc-study-control)] text-[var(--fc-ui-text)] hover:border-[var(--fc-ui-primary)]'
            }`}
          >
            <Focus className="w-3.5 h-3.5 shrink-0" />
            <span>Tập trung từng câu</span>
          </button>

          {focusOn && totalSentences > 0 ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)]">
              <OdometerNumber value={activeIdx + 1} />
              <span className="text-[12px] font-semibold text-[var(--fc-ui-muted)]">
                / {totalSentences}
              </span>
            </span>
          ) : null}
        </div>

        {focusOn && totalSentences > 1 ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHoverFollow((v) => !v)}
              className="hidden md:inline-flex items-center px-2.5 py-1 rounded-full bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] text-[12px] font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]"
              title="Đổi cách di chuyển giữa các câu trên máy tính"
            >
              {hoverFollow ? 'Rê chuột sáng câu' : 'Click / Phím ↑↓'}
            </button>
            <button
              type="button"
              disabled={activeIdx <= 0}
              onClick={() => stepTo(activeIdx - 1)}
              aria-label="Câu trước"
              className="w-8 h-8 rounded-full bg-[var(--fc-ui-surface)] border border-[var(--fc-study-control)] text-[var(--fc-ui-text)] hover:border-[var(--fc-ui-primary)] disabled:opacity-35 inline-flex items-center justify-center"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={activeIdx >= totalSentences - 1}
              onClick={() => stepTo(activeIdx + 1)}
              aria-label="Câu tiếp theo"
              className="w-8 h-8 rounded-full bg-[var(--fc-ui-surface)] border border-[var(--fc-study-control)] text-[var(--fc-ui-text)] hover:border-[var(--fc-ui-primary)] disabled:opacity-35 inline-flex items-center justify-center"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        ) : null}
      </div>

      {/* Multi-paragraph Academic Sentence Stream */}
      <div
        ref={bodyRef}
        style={fontSize ? { fontSize } : undefined}
        className={`relative select-text ${
          focusOn ? 'pl-4' : ''
        } space-y-3.5 text-[16.5px] sm:text-[17px] leading-[1.75] text-[var(--fc-ui-text)]`}
      >
        {focusOn ? (
          <div
            aria-hidden="true"
            className="fc-sf-bar"
            style={{
              transform: `translateY(${barBox.top}px)`,
              height: `${barBox.height}px`,
              opacity: barBox.visible ? 1 : 0,
            }}
          />
        ) : null}

        {paragraphs.map((para) => (
          <p key={para.paragraphIndex} className="leading-[1.75]">
            {para.sentences.map((sent, sIdx) => {
              const myIdx = runningIdx++;
              const isCurrent = focusOn && myIdx === activeIdx;
              const isDim = focusOn && myIdx !== activeIdx;
              return (
                <React.Fragment key={myIdx}>
                  <span
                    ref={(el) => {
                      if (el) sentenceRefs.current.set(myIdx, el);
                      else sentenceRefs.current.delete(myIdx);
                    }}
                    onMouseEnter={() => {
                      if (focusOn && hoverFollow) setActiveIdx(myIdx);
                    }}
                    onClick={() => {
                      if (focusOn) setActiveIdx(myIdx);
                    }}
                    className={`fc-sf-sentence rounded px-0.5 ${
                      focusOn ? 'cursor-pointer' : ''
                    } ${isCurrent ? 'fc-sf-active font-medium' : ''} ${
                      isDim ? 'fc-sf-dim' : ''
                    }`}
                  >
                    {renderSentenceText(sent)}
                  </span>
                  {sIdx < para.sentences.length - 1 ? ' ' : ''}
                </React.Fragment>
              );
            })}
          </p>
        ))}
      </div>
    </div>
  );
};
