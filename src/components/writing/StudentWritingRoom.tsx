import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Maximize2,
  MessageSquareText,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Send,
  X,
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
import { StudentFontScaleControl } from '../student/StudentFontScaleControl';

interface StudentWritingRoomProps {
  task: WritingTaskRecord;
  submission?: WritingSubmissionRecord | null;
  studentId: string;
  studentName?: string;
  pinCode: string;
  onExit: () => void;
  onSubmitted: (sub: WritingSubmissionRecord) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function getParagraphRanges(text: string): Array<{ start: number; end: number; content: string }> {
  const ranges: Array<{ start: number; end: number; content: string }> = [];
  let cursor = 0;
  const lines = text.split('\n');
  for (const line of lines) {
    const start = cursor;
    const end = start + line.length;
    ranges.push({ start, end, content: line });
    cursor = end + 1;
  }
  return ranges;
}

function getWritingDraftKey(taskId: string, studentId: string): string {
  return `toeic_writing_draft_${taskId}_${studentId}`;
}

export const StudentWritingRoom: React.FC<StudentWritingRoomProps> = ({
  task,
  submission = null,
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
  const paragraphComments = useMemo(
    () =>
      [...(submission?.annotations ?? [])].sort(
        (a, b) => a.paragraph_idx - b.paragraph_idx || a.start_offset - b.start_offset
      ),
    [submission?.annotations]
  );
  const hasRightMarginContent = Boolean(
    paragraphComments.length > 0 ||
      submission?.teacher_overall_feedback?.trim() ||
      task.rubric_notes ||
      (task.required_items && task.required_items.length > 0)
  );
  const [marginOpen, setMarginOpen] = useState(hasRightMarginContent);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [readCommentIds, setReadCommentIds] = useState<Record<string, true>>({});
  const [activeCommentHighlight, setActiveCommentHighlight] = useState<{
    id: string;
    paragraphIdx: number;
    label: string;
    comment: string;
  } | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const unreadCommentCount = useMemo(
    () => paragraphComments.filter((c) => !readCommentIds[c.id]).length,
    [paragraphComments, readCommentIds]
  );
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [draftSaveError, setDraftSaveError] = useState(false);
  const essayTextRef = useRef(essayText);
  essayTextRef.current = essayText;

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!mobileSheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileSheetOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileSheetOpen]);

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

  const persistDraftLocal = (text: string): boolean => {
    try {
      const now = new Date();
      window.localStorage.setItem(
        getWritingDraftKey(task.id, studentId),
        JSON.stringify({ text, savedAt: now.toISOString() })
      );
      setDraftSaveError(false);
      setLastSavedTime(now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }));
      return true;
    } catch {
      setDraftSaveError(true);
      return false;
    }
  };

  const handleRetrySaveDraft = () => {
    const ok = persistDraftLocal(essayTextRef.current);
    if (ok) {
      onNotify?.('Đã lưu nháp cục bộ thành công.', 'success');
    } else {
      onNotify?.('Chưa thể lưu cục bộ — nội dung vẫn được giữ trên màn hình.', 'error');
    }
  };

  // Auto-save to localStorage (600ms debounce) + flush immediately on pagehide/beforeunload
  useEffect(() => {
    const t = window.setTimeout(() => {
      persistDraftLocal(essayText);
    }, 600);
    const flushNow = () => {
      window.clearTimeout(t);
      persistDraftLocal(essayTextRef.current);
    };
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
    };
  }, [essayText, task.id, studentId]);

  const jumpToParagraphComment = (
    comment: (typeof paragraphComments)[number]
  ) => {
    setReadCommentIds((prev) => (prev[comment.id] ? prev : { ...prev, [comment.id]: true }));
    setMobileSheetOpen(false);
    const el = textareaRef.current;
    const text = essayTextRef.current;
    const ranges = getParagraphRanges(text);
    let selStart = 0;
    let selEnd = 0;
    const needle = comment.selected_text?.trim();
    if (needle) {
      const idx = text.indexOf(needle);
      if (idx !== -1) {
        selStart = idx;
        selEnd = idx + needle.length;
      }
    }
    if (selEnd === selStart && ranges.length > 0) {
      const clampedIdx = Math.max(0, Math.min(comment.paragraph_idx, ranges.length - 1));
      const range = ranges[clampedIdx];
      selStart = range.start;
      selEnd = range.end;
    }
    if (el) {
      el.focus({ preventScroll: true });
      el.setSelectionRange(selStart, selEnd);
      const ratio = text.length > 0 ? selStart / text.length : 0;
      const targetScroll = Math.max(0, el.scrollHeight * ratio - el.clientHeight * 0.35);
      el.scrollTop = targetScroll;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setActiveCommentHighlight({
      id: comment.id,
      paragraphIdx: comment.paragraph_idx,
      label: `Đoạn ${comment.paragraph_idx + 1}`,
      comment: comment.comment,
    });
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => {
      setActiveCommentHighlight(null);
    }, 2600);
  };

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
      {/* Compact Sticky Top Bar: 52px mobile (Back, word count, save status, Submit), 56px fixed on desktop */}
      <div
        data-testid="writing-sticky-header"
        className="exercise-mast sticky top-0 z-30 flex items-center justify-between gap-2 bg-[var(--fc-study-paper)]/96 backdrop-blur-xs border-b border-[var(--fc-ui-divider)] py-1 px-2 sm:px-3 lg:px-0 min-h-[52px] lg:h-[56px] lg:min-h-[56px]"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onExit}
            aria-label="Quay lại"
            className="min-h-[44px] min-w-[44px] shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 rounded-[var(--fc-radius-button)] text-sm font-bold bg-fc-workspace text-fc-text hover:bg-fc-divider border border-[var(--fc-study-control)]"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Quay lại</span>
          </button>
          <div className="min-w-0 flex items-center gap-2 sm:gap-3">
            <h2 className="hidden sm:block text-sm lg:text-base font-extrabold text-[var(--fc-ui-text)] truncate leading-tight max-w-[18rem] lg:max-w-[24rem]">
              {task.title}
            </h2>
            <span
              data-testid="writing-word-count"
              className={`shrink-0 text-xs font-bold tabular-nums px-2 py-1 rounded-full border ${
                wordTargetReached
                  ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/35'
                  : 'bg-[var(--fc-study-workspace)] text-[var(--fc-ui-text)] border-[var(--fc-ui-divider)]'
              }`}
            >
              {wordCount}/{task.min_words} từ
            </span>
            {draftSaveError ? (
              <button
                type="button"
                data-testid="writing-save-retry"
                onClick={handleRetrySaveDraft}
                className="shrink-0 inline-flex min-h-[36px] items-center gap-1 rounded-[var(--fc-radius-button)] border border-[var(--fc-study-error)]/40 bg-[var(--fc-study-error-bg)] px-2 text-[11px] font-semibold text-[var(--fc-study-error)]"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Chưa lưu · Thử lại</span>
              </button>
            ) : (
              <span
                data-testid="writing-save-status"
                className="truncate text-[11px] sm:text-xs text-[var(--fc-ui-muted)] font-medium leading-tight tabular-nums"
                role="status"
              >
                {lastSavedTime ? `Đã lưu ${lastSavedTime}` : 'Tự động lưu'}
              </span>
            )}
            <span className="hidden xl:inline truncate text-xs text-[var(--fc-ui-muted)]">
              · {WRITING_TASK_TYPE_LABELS[task.task_type]}
            </span>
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

          {!focusMode && hasRightMarginContent ? (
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
                  <span>Góp ý{unreadCommentCount > 0 ? ` (${unreadCommentCount})` : ''}</span>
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

        {/* Center: Anti-Cheat Writing Area (single word count & save status live in sticky topbar) */}
        <div className="exercise-response space-y-2.5">
          {draftSaveError && (
            <div
              role="alert"
              data-testid="writing-save-error-banner"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--fc-study-error)]/35 bg-[var(--fc-study-error-bg)] px-3.5 py-2.5 text-xs sm:text-sm text-[var(--fc-study-error)]"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Không thể lưu nháp cục bộ — toàn bộ nội dung vẫn được giữ trên màn hình.</span>
              </span>
              <button
                type="button"
                onClick={handleRetrySaveDraft}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-study-error)]/40 bg-white px-3 text-xs font-semibold text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Thử lại</span>
              </button>
            </div>
          )}

          {activeCommentHighlight && (
            <div
              role="status"
              data-testid="writing-active-highlight"
              className="rounded-xl border border-[var(--fc-explore-gold)] bg-[var(--fc-study-mark)]/45 px-3 py-2 text-xs text-[var(--fc-ui-text)] transition-opacity"
            >
              <strong>{activeCommentHighlight.label}:</strong> {activeCommentHighlight.comment}
            </div>
          )}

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
            className={`exercise-field w-full px-4 py-3.5 text-base md:text-[17px] leading-relaxed border focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)] text-[var(--fc-ui-text)] transition-shadow ${
              activeCommentHighlight
                ? 'border-[var(--fc-explore-gold)] ring-2 ring-[var(--fc-explore-gold)]/70'
                : 'border-[var(--fc-study-control)]'
            }`}
          />
        </div>

        {/* Right Margin (BP05): Paragraph-linked teacher comments, guidance & live checklist */}
        {!focusMode && marginOpen && hasRightMarginContent ? (
          <aside
            data-testid="writing-right-margin"
            aria-label="Lề góp ý và checklist bài viết"
            className="hidden xl:block min-w-0 max-h-[calc(100dvh-100px)] overflow-y-auto space-y-4 border-l border-[var(--fc-ui-divider)] pl-5 lg:sticky lg:top-[80px]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-[0.08em] text-[var(--fc-study-primary)]">
                Góp ý theo đoạn &amp; Checklist
              </span>
              {unreadCommentCount > 0 && (
                <span className="rounded-full bg-[var(--fc-explore-ribbon)] px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {unreadCommentCount} mới
                </span>
              )}
            </div>

            {paragraphComments.length > 0 && (
              <div className="space-y-2" data-testid="writing-paragraph-comments">
                {paragraphComments.map((comment) => {
                  const isActive = activeCommentHighlight?.id === comment.id;
                  const isRead = Boolean(readCommentIds[comment.id]);
                  return (
                    <button
                      key={comment.id}
                      type="button"
                      onClick={() => jumpToParagraphComment(comment)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors ${
                        isActive
                          ? 'bg-[var(--fc-study-mark)]/40 border-[var(--fc-explore-gold)]'
                          : isRead
                            ? 'bg-[var(--fc-study-surface)] border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-primary)]'
                            : 'bg-[var(--fc-study-selected)] border-[var(--fc-study-selected-border)] hover:border-[var(--fc-study-primary)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[var(--fc-study-primary)]">
                        <span>Đoạn {comment.paragraph_idx + 1}</span>
                        {!isRead && (
                          <span className="text-[10px] text-[var(--fc-explore-ribbon)]">Chưa đọc</span>
                        )}
                      </div>
                      {comment.selected_text ? (
                        <p className="mt-1 text-[11px] italic text-[var(--fc-ui-muted)] line-clamp-1">
                          “{comment.selected_text}”
                        </p>
                      ) : null}
                      <p className="mt-1 text-xs text-[var(--fc-ui-text)] leading-relaxed">
                        {comment.comment}
                      </p>
                      {comment.better_suggestion ? (
                        <p className="mt-1 text-[11px] font-semibold text-[var(--fc-study-success-ink)]">
                          Gợi ý: {comment.better_suggestion}
                        </p>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}

            {submission?.teacher_overall_feedback?.trim() ? (
              <div className="p-3.5 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-xs sm:text-sm text-[var(--fc-study-success-ink)] leading-relaxed">
                <b className="block mb-1">Nhận xét chung của Giáo viên</b>
                {submission.teacher_overall_feedback}
              </div>
            ) : null}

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

      {/* Mobile / Tablet Bottom-Sheet Feedback Trigger + Sheet */}
      {!focusMode && hasRightMarginContent && (
        <div className="xl:hidden">
          <button
            type="button"
            data-testid="writing-mobile-feedback-btn"
            onClick={() => setMobileSheetOpen(true)}
            className="fixed bottom-4 right-4 z-40 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--fc-study-primary)] px-4 text-sm font-semibold text-[var(--fc-study-on-primary)] shadow-lg"
          >
            <MessageSquareText className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Góp ý</span>
            {unreadCommentCount > 0 && (
              <span
                data-testid="writing-mobile-unread-badge"
                className="inline-flex min-w-[20px] h-5 items-center justify-center rounded-full bg-[var(--fc-explore-ribbon)] px-1.5 text-[11px] font-bold text-white tabular-nums"
              >
                {unreadCommentCount}
              </span>
            )}
          </button>

          {mobileSheetOpen && (
            <div className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="Góp ý bài viết">
              <div
                className="absolute inset-0 bg-black/40"
                onClick={() => setMobileSheetOpen(false)}
                aria-hidden="true"
              />
              <div
                data-testid="writing-mobile-feedback-sheet"
                className="relative z-10 max-h-[75dvh] overflow-y-auto rounded-t-2xl border-t border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl space-y-3"
              >
                <div className="mx-auto h-1 w-10 rounded-full bg-[var(--fc-ui-divider)]" aria-hidden="true" />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-[var(--fc-ui-text)]">
                      Góp ý theo đoạn
                    </h3>
                    {unreadCommentCount > 0 && (
                      <span className="rounded-full bg-[var(--fc-explore-ribbon)] px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
                        {unreadCommentCount} chưa đọc
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Đóng góp ý"
                    onClick={() => setMobileSheetOpen(false)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--fc-ui-muted)] hover:bg-[var(--fc-study-workspace)]"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>

                {paragraphComments.length > 0 ? (
                  <div className="space-y-2">
                    {paragraphComments.map((comment) => {
                      const isRead = Boolean(readCommentIds[comment.id]);
                      return (
                        <button
                          key={comment.id}
                          type="button"
                          onClick={() => jumpToParagraphComment(comment)}
                          className={`w-full text-left p-3 rounded-xl border transition-colors ${
                            isRead
                              ? 'bg-[var(--fc-study-surface)] border-[var(--fc-ui-divider)]'
                              : 'bg-[var(--fc-study-selected)] border-[var(--fc-study-selected-border)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--fc-study-primary)]">
                            <span>Đoạn {comment.paragraph_idx + 1}</span>
                            {!isRead && (
                              <span className="text-[11px] text-[var(--fc-explore-ribbon)]">Chưa đọc</span>
                            )}
                          </div>
                          {comment.selected_text ? (
                            <p className="mt-1 text-xs italic text-[var(--fc-ui-muted)]">
                              “{comment.selected_text}”
                            </p>
                          ) : null}
                          <p className="mt-1 text-sm text-[var(--fc-ui-text)] leading-relaxed">
                            {comment.comment}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {submission?.teacher_overall_feedback?.trim() ? (
                  <div className="p-3 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-sm text-[var(--fc-study-success-ink)]">
                    <b className="block mb-1">Nhận xét chung</b>
                    {submission.teacher_overall_feedback}
                  </div>
                ) : null}

                {task.rubric_notes ? (
                  <div className="p-3 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 text-sm text-[var(--fc-study-pending)]">
                    <b className="block mb-1">Lưu ý từ Giáo viên</b>
                    {task.rubric_notes}
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>
      )}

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
