import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Send,
  ShieldCheck,
  ZoomIn,
} from 'lucide-react';
import {
  WRITING_TASK_TYPE_LABELS,
  WritingSubmissionRecord,
  WritingTaskRecord,
} from '../../types';
import { writingService } from '../../services/modules/writingService';
import {
  countWritingWords,
  detectUsedRequiredItems,
  evaluateAiIntegrityRisk,
  isBlockedBeforeInputType,
} from '../../utils/writingAntiCheat';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';
import { FcQuestionFeedbackButton } from '../ui/patterns';
import { BookmarkRibbon } from '../ui/BookmarkRibbon';
import { StudentFontScaleControl } from '../student/StudentFontScaleControl';

interface StudentWritingRoomProps {
  task: WritingTaskRecord;
  studentId: string;
  studentName?: string;
  pinCode: string;
  onExit: () => void;
  onSubmitted: (sub: WritingSubmissionRecord) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function getWritingDraftKey(taskId: string, studentId: string): string {
  return `toeic_writing_draft_${taskId}_${studentId}`;
}

export const StudentWritingRoom: React.FC<StudentWritingRoomProps> = ({
  task,
  studentId,
  studentName,
  pinCode,
  onExit,
  onSubmitted,
  onNotify,
}) => {
  const [essayText, setEssayText] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const saved = window.localStorage.getItem(getWritingDraftKey(task.id, studentId));
      return saved ? String(JSON.parse(saved).text ?? '') : '';
    } catch {
      return '';
    }
  });

  const [zoomChartOpen, setZoomChartOpen] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [promptCollapsed, setPromptCollapsed] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(width < 40rem)').matches
  );
  const [focusMode, setFocusMode] = useState(false);
  const [marginOpen, setMarginOpen] = useState(
    Boolean(task.rubric_notes || (task.required_items && task.required_items.length > 0))
  );
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [draftSaveError, setDraftSaveError] = useState(false);
  const essayTextRef = useRef(essayText);
  essayTextRef.current = essayText;

  // Timer state
  const [elapsedSec, setElapsedSec] = useState(0);
  const totalLimitSec = task.time_limit_minutes ? task.time_limit_minutes * 60 : null;

  // Anti-cheat & AI telemetry refs
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const keystrokesRef = useRef(0);
  const backspacesRef = useRef(0);
  const blockedPastesRef = useRef(0);
  const burstInsertsRef = useRef(0);
  const tabSwitchesRef = useRef(0);
  const awaySecRef = useRef(0);
  const hiddenAtRef = useRef<number | null>(null);
  const lastTextLenRef = useRef(essayText.length);
  const wordsAtMinuteStartRef = useRef(countWritingWords(essayText));
  const wpmBucketsRef = useRef<Array<{ minute: number; wpm: number; words: number }>>([]);

  // Elapsed clock & 60s WPM buckets
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.hidden) {
        awaySecRef.current += 1;
        return;
      }
      setElapsedSec((prev) => {
        const next = prev + 1;
        if (next > 0 && next % 60 === 0) {
          const curWords = countWritingWords(textareaRef.current?.value ?? '');
          const delta = Math.max(0, curWords - wordsAtMinuteStartRef.current);
          wordsAtMinuteStartRef.current = curWords;
          wpmBucketsRef.current.push({
            minute: Math.round(next / 60),
            wpm: delta,
            words: curWords,
          });
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  // Tab switch tracking
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        tabSwitchesRef.current += 1;
        hiddenAtRef.current = Date.now();
      } else if (hiddenAtRef.current) {
        hiddenAtRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Native beforeinput listener to block browser/OS replacement & paste tools reliably
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || !task.strict_no_paste) return;

    const handleNativeBeforeInput = (e: Event) => {
      const inputEvt = e as InputEvent;
      if (isBlockedBeforeInputType(inputEvt.inputType)) {
        e.preventDefault();
        blockedPastesRef.current += 1;
        onNotify?.(
          'Em hãy tự gõ câu bằng lời của mình để ghi nhớ cấu trúc sâu hơn nhé!',
          'info'
        );
      }
    };

    el.addEventListener('beforeinput', handleNativeBeforeInput);
    return () => el.removeEventListener('beforeinput', handleNativeBeforeInput);
  }, [task.strict_no_paste, onNotify]);

  // Auto-save to localStorage (600ms debounce) + flush immediately on pagehide/beforeunload
  useEffect(() => {
    const saveLocal = (text: string) => {
      try {
        const now = new Date();
        window.localStorage.setItem(
          getWritingDraftKey(task.id, studentId),
          JSON.stringify({ text, savedAt: now.toISOString() })
        );
        setDraftSaveError(false);
        setLastSavedTime(now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }));
      } catch {
        setDraftSaveError(true);
      }
    };
    const t = window.setTimeout(() => saveLocal(essayText), 600);
    const flushNow = () => {
      window.clearTimeout(t);
      saveLocal(essayTextRef.current);
    };
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
    };
  }, [essayText, task.id, studentId]);

  const wordCount = useMemo(() => countWritingWords(essayText), [essayText]);
  const usedRequiredIds = useMemo(
    () => detectUsedRequiredItems(essayText, task.required_items ?? []),
    [essayText, task.required_items]
  );

  const triggerBlockedPaste = () => {
    blockedPastesRef.current += 1;
    onNotify?.(
      'Em hãy tự gõ câu bằng lời của mình để ghi nhớ cấu trúc sâu hơn nhé!',
      'info'
    );
  };

  const handleConfirmSubmit = async () => {
    setConfirmSubmitOpen(false);
    setSubmitting(true);

    // Flush partial final WPM bucket if >10s elapsed in current minute
    const remSec = elapsedSec % 60;
    if (remSec >= 10) {
      const curWords = countWritingWords(essayText);
      const delta = Math.max(0, curWords - wordsAtMinuteStartRef.current);
      const estimatedWpm = Math.round((delta / remSec) * 60);
      wpmBucketsRef.current.push({
        minute: Math.floor(elapsedSec / 60) + 1,
        wpm: estimatedWpm,
        words: curWords,
      });
    }

    const totalKeys = keystrokesRef.current;
    const editRatio =
      totalKeys > 0
        ? Number((backspacesRef.current / totalKeys).toFixed(3))
        : 0;

    const baseTelemetry = {
      active_typing_seconds: elapsedSec,
      total_keystrokes: totalKeys,
      backspace_delete_count: backspacesRef.current,
      edit_ratio: editRatio,
      blocked_paste_count: blockedPastesRef.current,
      burst_insert_events: burstInsertsRef.current,
      tab_switch_count: tabSwitchesRef.current,
      away_seconds: awaySecRef.current,
      wpm_buckets: wpmBucketsRef.current,
    };

    const risk = evaluateAiIntegrityRisk(baseTelemetry, wordCount);

    try {
      const saved = await writingService.submitDraft1({
        pinCode,
        taskId: task.id,
        studentId,
        draft1Text: essayText.trim(),
        draft1WordCount: wordCount,
        usedRequiredItems: usedRequiredIds,
        telemetry: { ...baseTelemetry, ...risk },
      });

      try {
        window.localStorage.removeItem(getWritingDraftKey(task.id, studentId));
      } catch {
        // ignore
      }

      onNotify?.(
        'Đã nộp bài Writing (Draft 1) thành công! Chờ giáo viên chấm 7 mã màu nhé.',
        'success'
      );
      onSubmitted(saved);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể nộp bài Writing.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const remainingSec =
    totalLimitSec !== null ? Math.max(0, totalLimitSec - elapsedSec) : null;
  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  const wordTargetReached = wordCount >= task.min_words;

  return (
    <div className="student-portal-root exercise-sheet writing-room space-y-4">
      {/* Compact Sticky Top Bar (44–56px on mobile, stays pinned with word count, save status & Submit) */}
      <div
        data-testid="writing-sticky-header"
        className="exercise-mast sticky top-0 z-30 flex items-center justify-between gap-2 bg-[var(--fc-study-paper)]/95 backdrop-blur-xs border-b border-[var(--fc-ui-divider)] py-1.5 sm:py-2 -mx-2 px-2 sm:mx-0 sm:px-0 min-h-[48px] sm:min-h-[56px]"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onExit}
            aria-label="Thoát"
            className="min-h-[44px] min-w-[44px] shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 rounded-[var(--fc-radius-button)] text-sm font-bold bg-fc-workspace text-fc-text hover:bg-fc-divider border border-[var(--fc-study-control)]"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Thoát</span>
          </button>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-[var(--fc-ui-text)] truncate leading-tight">
              {task.title}
            </h2>
            <div className="flex items-center gap-2 text-[11px] sm:text-xs text-[var(--fc-ui-muted)] font-medium leading-tight tabular-nums">
              <span className={wordTargetReached ? 'text-[var(--fc-study-success-ink)] font-bold' : ''}>
                {wordCount}/{task.min_words} từ
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={draftSaveError ? 'text-[var(--fc-study-error)] font-semibold' : 'truncate'}
                role="status"
              >
                {draftSaveError
                  ? 'Chưa lưu cục bộ'
                  : lastSavedTime
                    ? `Đã lưu ${lastSavedTime}`
                    : 'Tự động lưu'}
              </span>
              <span className="hidden md:inline truncate">
                · {WRITING_TASK_TYPE_LABELS[task.task_type]}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!focusMode && (
            <div className="hidden lg:flex">
              <StudentFontScaleControl stepperOnly />
            </div>
          )}

          <button
            type="button"
            data-testid="writing-focus-mode-toggle"
            aria-pressed={focusMode}
            aria-label={focusMode ? 'Thoát tập trung' : 'Tập trung'}
            onClick={() => setFocusMode((prev) => !prev)}
            className={`hidden sm:inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] border px-2.5 text-xs font-semibold transition-colors ${
              focusMode
                ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] hover:border-[var(--fc-study-primary)]'
            }`}
          >
            {focusMode ? (
              <>
                <Minimize2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline">Thoát tập trung</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline">Tập trung</span>
              </>
            )}
          </button>

          {!focusMode && (task.rubric_notes || (task.required_items && task.required_items.length > 0)) ? (
            <button
              type="button"
              data-testid="writing-margin-toggle"
              aria-pressed={marginOpen}
              onClick={() => setMarginOpen((prev) => !prev)}
              className="hidden xl:inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:border-[var(--fc-study-primary)] transition-colors"
            >
              {marginOpen ? (
                <>
                  <PanelRightClose className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Ẩn lề góp ý</span>
                </>
              ) : (
                <>
                  <PanelRightOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Mở lề góp ý</span>
                </>
              )}
            </button>
          ) : null}

          <span
            className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-extrabold border tabular-nums ${
              remainingSec !== null && remainingSec <= 180
                ? 'bg-[var(--fc-study-error-bg)] border-fc-error/30 text-fc-error'
                : 'bg-fc-workspace border-[var(--fc-study-control)] text-[var(--fc-ui-text)]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            {remainingSec !== null
              ? formatClock(remainingSec)
              : formatClock(elapsedSec)}
          </span>

          <button
            type="button"
            disabled={submitting || wordCount === 0}
            onClick={() => setConfirmSubmitOpen(true)}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 sm:px-4 rounded-[var(--fc-radius-button)] text-xs sm:text-sm font-semibold exercise-action disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">Nộp</span>
            <span className="hidden sm:inline">Nộp bài viết</span>
          </button>
        </div>
      </div>

      {/* BP05 Writing Desk: collapsible prompt left · spacious writing canvas center · optional right margin */}
      <div
        className={
          focusMode
            ? 'mx-auto w-full max-w-4xl'
            : 'grid grid-cols-1 exercise-spread writing-columns items-start'
        }
        data-prompt-collapsed={promptCollapsed}
      >
        {/* Left: Prompt + Chart Image (collapsible when writing, hidden in Focus mode) */}
        {!focusMode && (
          <div className="min-w-0 space-y-4 lg:sticky lg:top-[80px]">
            <div className="exercise-prompt space-y-4 lg:max-h-[calc(100vh-140px)] overflow-y-auto clean-scroll">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-extrabold uppercase tracking-wide text-[var(--fc-study-primary)]">
                    Đề bài
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPromptCollapsed((prev) => !prev)}
                      aria-expanded={!promptCollapsed}
                      className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:border-[var(--fc-study-primary)]"
                    >
                      {promptCollapsed ? (
                        <>
                          <PanelLeftOpen className="size-3.5" aria-hidden="true" />
                          <span>Mở rộng đề</span>
                        </>
                      ) : (
                        <>
                          <PanelLeftClose className="size-3.5" aria-hidden="true" />
                          <span>Thu gọn</span>
                        </>
                      )}
                    </button>
                    {!promptCollapsed ? (
                      <FcQuestionFeedbackButton
                        moduleType="writing"
                        containerId={task.id}
                        containerTitle={task.title}
                        itemId={task.id}
                        itemLabel={`Đề bài Writing · ${task.title}`}
                        studentId={studentId}
                        studentName={studentName}
                        compact
                        contextSnapshot={{
                          question_text: task.prompt_text,
                          student_answer: essayText.slice(0, 500) || null,
                        }}
                      />
                    ) : null}
                  </div>
                </div>
                <div className={`${promptCollapsed ? 'hidden lg:block text-sm lg:line-clamp-4' : 'text-base md:text-[17px] whitespace-pre-line'} text-[var(--fc-ui-text)] leading-relaxed font-medium`}>
                  {task.prompt_text}
                </div>
                {!promptCollapsed && task.rubric_notes && (
                  <div className={`${marginOpen ? 'xl:hidden' : ''} p-3.5 rounded-xl bg-fc-pending-bg border border-fc-pending/30 text-sm sm:text-base text-fc-pending leading-relaxed`}>
                    <b>Lưu ý từ Giáo viên:</b> {task.rubric_notes}
                  </div>
                )}
              </div>

              {!promptCollapsed && task.chart_image_url && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-fc-muted">
                    <span>Biểu đồ / Hình minh họa Task 1</span>
                    <button
                      type="button"
                      onClick={() => setZoomChartOpen(true)}
                      className="inline-flex items-center gap-1 text-[var(--fc-study-primary)] hover:underline"
                    >
                      <ZoomIn className="w-3.5 h-3.5" /> Phóng to
                    </button>
                  </div>
                  <div
                    onClick={() => setZoomChartOpen(true)}
                    className="border border-[var(--fc-ui-divider)] rounded-xl overflow-hidden bg-[var(--fc-study-workspace)] cursor-zoom-in relative group"
                  >
                    <img
                      src={task.chart_image_url}
                      alt="Task 1 Chart"
                      className="w-full max-h-[260px] object-contain mx-auto"
                    />
                    <span className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-fc-rail/70 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                      <Maximize2 className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              )}

              {/* Required Items Live Checklist (mobile/tablet & when right margin is closed) */}
              {!promptCollapsed && task.required_items && task.required_items.length > 0 && (
                <div className={`${marginOpen ? 'xl:hidden' : ''} space-y-2 pt-2 border-t border-[var(--fc-ui-divider)]`}>
                  <div className="flex items-center justify-between text-xs font-bold text-fc-text">
                    <span>Checklist Từ vựng / Cấu trúc mục tiêu</span>
                    <span className="text-[var(--fc-study-success-ink)] tabular-nums">
                      {usedRequiredIds.length}/{task.required_items.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {task.required_items.map((item) => {
                      const used = usedRequiredIds.includes(item.id);
                      return (
                        <div
                          key={item.id}
                          className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-2 transition-colors ${
                            used
                              ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/35 text-fc-success-ink'
                              : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)] text-fc-text'
                          }`}
                        >
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              used ? 'text-[var(--fc-study-success)]' : 'text-fc-selected-border'
                            }`}
                          />
                          <div>
                            <div className="font-bold">{item.phrase}</div>
                            {item.hint && (
                              <div className="text-[11px] opacity-80">{item.hint}</div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Center: Anti-Cheat Writing Area */}
        <div className="exercise-response space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--fc-ui-divider)]">
            <div className="flex flex-wrap items-center gap-2">
              <BookmarkRibbon
                context="writing"
                label={`Đang viết · ${wordCount}/${task.min_words} từ`}
              />
              <div className="flex items-center gap-1.5 text-xs text-[var(--fc-ui-muted)]">
                <ShieldCheck className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" />
                <span>
                  {lastSavedTime
                    ? `Đã lưu nháp cục bộ lúc ${lastSavedTime}`
                    : 'Tự động lưu nháp cục bộ mỗi 3 giây'}
                </span>
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-extrabold border tabular-nums ${
                wordTargetReached
                  ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success)] border-[var(--fc-study-success)]/35'
                  : 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/25'
              }`}
            >
              {wordCount} / {task.min_words} từ {wordTargetReached ? '· Đạt mục tiêu' : ''}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--fc-ui-workspace)] overflow-hidden" aria-hidden="true">
            <div
              className={`h-full rounded-full transition-all ${
                wordTargetReached ? 'bg-[var(--fc-study-success)]' : 'bg-[var(--fc-study-primary)]'
              }`}
              style={{
                width: `${task.min_words > 0 ? Math.min(100, Math.round((wordCount / task.min_words) * 100)) : 0}%`,
              }}
            />
          </div>

          <textarea
            aria-label="Bài viết của em"
            ref={textareaRef}
            rows={18}
            value={essayText}
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            data-gramm="false"
            data-gramm_editor="false"
            data-enable-grammarly="false"
            onPaste={(e) => {
              if (task.strict_no_paste) {
                e.preventDefault();
                triggerBlockedPaste();
              }
            }}
            onDrop={(e) => {
              if (task.strict_no_paste) {
                e.preventDefault();
                triggerBlockedPaste();
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' || e.key === 'Delete') {
                backspacesRef.current += 1;
              }
            }}
            onChange={(e) => {
              const nextVal = e.target.value;
              const diff = nextVal.length - lastTextLenRef.current;
              lastTextLenRef.current = nextVal.length;
              keystrokesRef.current += 1;

              // Silent burst insert telemetry (> 15 chars in single input tick)
              if (diff > 15 && task.strict_no_paste) {
                burstInsertsRef.current += 1;
              }
              setEssayText(nextVal);
            }}
            placeholder="Bắt đầu viết bài của em tại đây..."
            className="exercise-field w-full px-4 py-3.5 text-base md:text-[17px] leading-relaxed border border-[var(--fc-study-control)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)] text-[var(--fc-ui-text)]"
          />
        </div>

        {/* Right Margin (BP05): Parallel teacher guidance & live checklist on xl desktop */}
        {!focusMode && marginOpen && (task.rubric_notes || (task.required_items && task.required_items.length > 0)) ? (
          <aside
            data-testid="writing-right-margin"
            aria-label="Lề góp ý và checklist bài viết"
            className="hidden xl:block min-w-0 max-h-[calc(100dvh-100px)] overflow-y-auto space-y-4 border-l border-[var(--fc-ui-divider)] pl-5 lg:sticky lg:top-[80px]"
          >
            <div className="text-xs font-extrabold uppercase tracking-[0.08em] text-[var(--fc-study-primary)]">
              Lề hướng dẫn &amp; Checklist
            </div>
            {task.rubric_notes ? (
              <div className="p-3.5 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 text-sm text-[var(--fc-study-pending)] leading-relaxed">
                <b className="block mb-1">Lưu ý từ Giáo viên</b>
                {task.rubric_notes}
              </div>
            ) : null}
            {task.required_items && task.required_items.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[var(--fc-ui-text)]">
                  <span>Từ vựng / Cấu trúc mục tiêu</span>
                  <span className="text-[var(--fc-study-success-ink)] tabular-nums">
                    {usedRequiredIds.length}/{task.required_items.length}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {task.required_items.map((item) => {
                    const used = usedRequiredIds.includes(item.id);
                    return (
                      <div
                        key={item.id}
                        className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-2 transition-colors ${
                          used
                            ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)]'
                            : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)] text-[var(--fc-ui-text)]'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            used ? 'text-[var(--fc-study-success)]' : 'text-[var(--fc-study-control)]'
                          }`}
                        />
                        <div>
                          <div className="font-bold">{item.phrase}</div>
                          {item.hint ? (
                            <div className="text-[11px] opacity-80">{item.hint}</div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </aside>
        ) : null}
      </div>

      {/* Chart Zoom Modal */}
      <Modal
        open={zoomChartOpen}
        onClose={() => setZoomChartOpen(false)}
        title="Biểu đồ Task 1 (Phóng to)"
        maxWidthClass="max-w-4xl"
      >
        {task.chart_image_url ? (
          <img
            src={task.chart_image_url}
            alt="Zoomed Task 1 Chart"
            className="w-full max-h-[75vh] object-contain mx-auto rounded-lg"
          />
        ) : null}
      </Modal>

      {/* Confirm Submit */}
      <ConfirmModal
        open={confirmSubmitOpen}
        title="Xác nhận nộp bài Writing?"
        message={
          wordCount < task.min_words
            ? `Bài viết hiện có ${wordCount} từ (chưa đạt mức tối thiểu ${task.min_words} từ). Em vẫn muốn nộp ngay cho Giáo viên chấm chứ?`
            : `Bài viết đạt ${wordCount} từ. Sau khi nộp sẽ gửi thẳng lên Bàn chấm 7 mã màu của Giáo viên.`
        }
        confirmLabel={submitting ? 'Đang nộp...' : 'Xác nhận nộp'}
        variant="primary"
        onConfirm={handleConfirmSubmit}
        onCancel={() => setConfirmSubmitOpen(false)}
      />
    </div>
  );
};
