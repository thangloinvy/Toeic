import { useInstructionLanguage } from '../../shared/ExerciseInstruction';
import { TimedTranscript } from '../TimedTranscript';
import { listeningText, parseListeningCues } from '../../../utils/listeningCues';
import { ListeningAudioRetryNotice, type AudioRetryStatus } from './ListeningAudioRetryNotice';
import { ListeningLoopControls, canMarkLoopEnd, canMarkLoopStart } from './ListeningLoopControls';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePlayableAudioSrc } from '../../../hooks/usePlayableAudioSrc';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Headphones,
  Lightbulb,
  Lock,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import type {
  ListeningRedoItem,
  ListeningRedoItemProgress,
  ListeningRedoWithSubmission,
} from '../../../types';
import { listeningRedoService } from '../../../services/modules/listeningRedoService';
import { isRealHttpAudioUrl } from '../../../utils/questionAudioResolver';
import {
  getListeningOptionLabelText,
  resolveListeningMaskDisplay,
} from '../../../utils/listeningMaskPolicy';
import { isPlaceholderOptionText } from '../../../utils/listeningScriptParser';
import {
  computeAllowedHintLimit,
  matchDictationSentence,
} from '../../../utils/dictationMatcher';
import {
  FcQuestionFeedbackButton,
  FcStepItem,
  FcStepper,
} from '../../ui/patterns';

interface StudentListeningRedoPlayerProps {
  initialRecord: ListeningRedoWithSubmission;
  studentId: string;
  studentName: string;
  onExit: () => void;
  onRecordUpdated?: (updated: ListeningRedoWithSubmission) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function formatAudioClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedScript(
  script: string,
  highlightSentence: string
): React.ReactNode {
  const cleanTarget = highlightSentence.trim();
  if (!cleanTarget) return script;
  const re = new RegExp(`(${escapeRegExp(cleanTarget)})`, 'i');
  const parts = script.split(re);
  if (parts.length <= 1) return script;
  return parts.map((p, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className="px-1.5 py-0.5 rounded bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] font-extrabold border border-[var(--fc-study-success)]/35"
      >
        {p}
      </mark>
    ) : (
      <React.Fragment key={idx}>{p}</React.Fragment>
    )
  );
}

function buildStep2Options(
  item: ListeningRedoItem
): Array<{ originalKey: string; displayLabel: string; displayText: string }> {
  const rawKeys = item.part === 2 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
  const entries = rawKeys
    .map((k) => ({
      originalKey: k,
      text: (item.options?.[k] ?? '').trim(),
    }))
    .filter((e) => e.text.length > 0 || item.is_audio_letter_locked);

  if (item.is_audio_letter_locked) {
    return entries.map((e) => {
      // Part 1 & 2 TOEIC keep (A)(B)(C)(D) order and hide raw response text if placeholder/unneeded before answer
      const isPlainPlaceholder = isPlaceholderOptionText(e.text);
      return {
        originalKey: e.originalKey,
        displayLabel: e.originalKey,
        displayText:
          item.part === 2 || item.part === 1
            ? isPlainPlaceholder
              ? `Phương án (${e.originalKey}) trong băng audio`
              : e.text
            : e.text || `Phương án (${e.originalKey})`,
      };
    });
  }

  // Part 3 / Part 4 / IELTS MCQs: deterministic shuffle different from original A-B-C-D order
  const seed = item.question_id
    .split('')
    .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 997, 7);
  const shuffled = [...entries];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = (seed + i * 7) % (i + 1);
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  // Ensure at least first position differs if possible so position-memorization fails
  if (
    shuffled.length > 1 &&
    shuffled.every((s, idx) => s.originalKey === entries[idx]?.originalKey)
  ) {
    const first = shuffled.shift()!;
    shuffled.push(first);
  }

  return shuffled.map((e, idx) => ({
    originalKey: e.originalKey,
    displayLabel: `${idx + 1}`,
    displayText: e.text || `Lựa chọn ${idx + 1}`,
  }));
}

export const StudentListeningRedoPlayer: React.FC<
  StudentListeningRedoPlayerProps
> = ({
  initialRecord,
  studentId,
  studentName,
  onExit,
  onRecordUpdated,
  onNotify,
}) => {
  const [record, setRecord] = useState<ListeningRedoWithSubmission>(initialRecord);
  const items = record.task.items ?? [];
  const progressMap = record.submission?.item_progress ?? {};

  const firstIncompleteIdx = useMemo(() => {
    const idx = items.findIndex((it) => {
      const p = progressMap[it.question_id];
      return !(p?.step1_passed && p?.step2_passed);
    });
    return idx >= 0 ? idx : 0;
  }, [items, progressMap]);

  const [itemIdx, setItemIdx] = useState<number>(firstIncompleteIdx);
  const currentItem = items[itemIdx] ?? items[0];

  const cues = useMemo(() => parseListeningCues(currentItem?.audio_script), [currentItem?.audio_script]);
  const sourceKey = JSON.stringify([currentItem?.question_id, currentItem?.audio_url]);
  const hasRealAudio = isRealHttpAudioUrl(currentItem?.audio_url);
  const {
    activeSrc: resolvedAudioSrc,
    candidateIndex: audioCandidateIndex,
    advanceOnError: advanceAudioFallback,
    resetFallback: resetAudioFallback,
  } = usePlayableAudioSrc(hasRealAudio ? currentItem?.audio_url : '');
  const [audioAttempt, setAudioAttempt] = useState<{
    key: string;
    version: number;
    status: AudioRetryStatus;
    resumeAt: number;
  }>();
  const mediaAttempt = audioAttempt?.key === sourceKey ? audioAttempt :
    { key: sourceKey, version: 0, status: 'initial' as const, resumeAt: 0 };
  const { version: mediaVersion, status: audioStatus } = mediaAttempt;
  const isAudioUnavailable = audioStatus === 'failed' || audioStatus === 'loading' || audioStatus === 'cancelled';

  // Step & Audio state
  const [step, setStep] = useState<1 | 2>(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const retryButtonRef = useRef<HTMLButtonElement | null>(null);
  const playButtonRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusOnReady = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<0.8 | 0.9 | 1>(1);
  const fullPlayer = useRef<HTMLDivElement>(null);
  const [miniTop, setMiniTop] = useState<number | null>(null);
  useEffect(() => {
    const player = fullPlayer.current;
    if (!player || !hasRealAudio || typeof IntersectionObserver === 'undefined') return;
    const scroller = player.closest<HTMLElement>('[data-session-body]');
    const headers = scroller ? [] : Array.from(player.closest('.student-studio-shell')?.querySelectorAll(':scope > header') ?? []);
    let observer: IntersectionObserver;
    const measure = () => {
      const top = Math.ceil(Math.max(0, ...headers.map(h => h.getBoundingClientRect().height)));
      observer?.disconnect();
      observer = new IntersectionObserver(([entry]) => {
        setMiniTop(entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? top) ? top : null);
      }, { root: scroller, rootMargin: `-${top}px 0px 0px 0px` });
      observer.observe(player);
    };
    const resize = new ResizeObserver(measure);
    headers.forEach(h => resize.observe(h));
    measure();
    return () => { resize.disconnect(); observer.disconnect(); };
  }, [hasRealAudio, sourceKey]);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [replayCount, setReplayCount] = useState<number>(0);

  // Step 1 Dictation state
  const { lang, vi, toggle } = useInstructionLanguage();
  const [typedSentence, setTypedSentence] = useState('');
  const [hasCheckedStep1, setHasCheckedStep1] = useState(false);
  const [revealedHintIndices, setRevealedHintIndices] = useState<number[]>([]);
  const [partialHintIndex, setPartialHintIndex] = useState<number | null>(null);
  const [step1Passed, setStep1Passed] = useState(false);
  const [overHintReviewSec, setOverHintReviewSec] = useState<number | null>(null);
  const [isCleanRetry, setIsCleanRetry] = useState(false);
  const [cleanRetryCount, setCleanRetryCount] = useState(0);
  const [firstPassHintRatio, setFirstPassHintRatio] = useState(0);

  // Step 2 Clean Question Retry state
  const [step2Attempts, setStep2Attempts] = useState(0);
  const [lockedWrongOptions, setLockedWrongOptions] = useState<string[]>([]);
  const [step2LockSeconds, setStep2LockSeconds] = useState(0);
  const [step2ChosenCorrect, setStep2ChosenCorrect] = useState(false);
  const [savingItem, setSavingItem] = useState(false);
  const [step2ShowTextOverride, setStep2ShowTextOverride] = useState<boolean | null>(
    null
  );

  // Sync per-item state when switching itemIdx
  useEffect(() => {
    if (!currentItem) return;
    const saved = record.submission?.item_progress?.[currentItem.question_id];
    if (saved?.step1_passed && saved?.step2_passed) {
      setStep(2);
      setTypedSentence(saved.final_typed_sentence || currentItem.target_dictation_sentence);
      setHasCheckedStep1(true);
      setRevealedHintIndices([]);
      setPartialHintIndex(null);
      setStep1Passed(true);
      setOverHintReviewSec(null);
      setIsCleanRetry(false);
      setCleanRetryCount(saved.clean_retry_count ?? 0);
      setFirstPassHintRatio(saved.first_pass_hint_ratio ?? 0);
      setReplayCount(saved.audio_replay_count ?? 0);
      setStep2Attempts(saved.step2_attempts ?? 1);
      setLockedWrongOptions([]);
      setStep2LockSeconds(0);
      setStep2ChosenCorrect(true);
    } else {
      setStep(1);
      setTypedSentence('');
      setHasCheckedStep1(false);
      setRevealedHintIndices([]);
      setPartialHintIndex(null);
      setStep1Passed(false);
      setOverHintReviewSec(null);
      setIsCleanRetry(false);
      setCleanRetryCount(0);
      setFirstPassHintRatio(0);
      setReplayCount(saved?.audio_replay_count ?? 0);
      setStep2Attempts(0);
      setLockedWrongOptions([]);
      setStep2LockSeconds(0);
      setStep2ChosenCorrect(false);
    }
    setLoopA(null);
    setLoopB(null);
    setStep2ShowTextOverride(null);
  }, [currentItem?.question_id]);

  useEffect(() => {
    setAudioAttempt(prev => prev?.key === sourceKey ? prev : undefined);
    setIsPlaying(false);
    setAudioCurrentTime(0);
    const media = audioRef.current;
    // Cached metadata may arrive before this passive reset. Keep the new
    // element's valid duration rather than re-disabling its ready controls.
    setAudioDuration(media && Number.isFinite(media.duration) ? media.duration : 0);
    if (media) {
      media.pause();
      media.currentTime = 0;
    }
  }, [sourceKey]);

  useEffect(() => {
    const media = audioRef.current;
    return () => media?.pause();
  }, [sourceKey, mediaVersion]);

  useEffect(() => {
    if (!restoreFocusOnReady.current) return;
    if (audioStatus === 'ready' && mediaVersion > 0) {
      restoreFocusOnReady.current = false;
      // Keyboard focus should not disappear when the retry button leaves.
      if (document.activeElement === document.body) playButtonRef.current?.focus({ preventScroll: true });
    } else if (audioStatus === 'initial') {
      restoreFocusOnReady.current = false;
    }
  }, [audioStatus, mediaVersion]);

  const reportAudioFailure = useCallback((media: HTMLAudioElement) => {
    if (audioRef.current !== media || !hasRealAudio || !media.getAttribute('src')) return;
    media.pause();
    setAudioDuration(0);
    setIsPlaying(false);
    if (advanceAudioFallback()) {
      setAudioAttempt(attempt => {
        const current = attempt?.key === sourceKey && attempt.version === mediaVersion ? attempt : null;
        return { key: sourceKey, version: mediaVersion + 1, status: 'loading', resumeAt: current?.resumeAt ?? 0 };
      });
      return;
    }
    setAudioAttempt(attempt => {
      const current = attempt?.key === sourceKey && attempt.version === mediaVersion ? attempt : null;
      if (current?.status === 'failed' || current?.status === 'cancelled') return attempt;
      return { key: sourceKey, version: mediaVersion, status: 'failed', resumeAt: current?.resumeAt ?? 0 };
    });
  }, [advanceAudioFallback, hasRealAudio, sourceKey, mediaVersion]);

  useEffect(() => {
    const media = audioRef.current;
    if (!media || !hasRealAudio) return;
    const syncError = () => { if (media.error) reportAudioFailure(media); };
    media.addEventListener('error', syncError);
    // The browser can finish a cached failed load before the React ref/listener
    // is attached. Read the real media error once rather than guessing.
    syncError();
    return () => media.removeEventListener('error', syncError);
  }, [hasRealAudio, reportAudioFailure]);

  // Keep audio playbackRate synced
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Countdown timer for 4-second over-hint full sentence review
  useEffect(() => {
    if (overHintReviewSec === null || overHintReviewSec <= 0) return;
    const id = window.setTimeout(() => {
      setOverHintReviewSec((s) => (s !== null ? Math.max(0, s - 1) : null));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [overHintReviewSec]);

  // Countdown timer for 6-second wrong-answer lock in Step 2
  useEffect(() => {
    if (step2LockSeconds <= 0) return;
    const id = window.setTimeout(() => {
      setStep2LockSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [step2LockSeconds]);

  const revealedSet = useMemo(
    () => new Set(revealedHintIndices),
    [revealedHintIndices]
  );

  // Merge typed sentence + revealed hinted words cleanly for matcher
  const matchResult = useMemo(
    () =>
      matchDictationSentence(
        currentItem?.target_dictation_sentence ?? '',
        typedSentence,
        revealedSet
      ),
    [currentItem?.target_dictation_sentence, typedSentence, revealedSet]
  );

  const allowedHints = useMemo(
    () =>
      computeAllowedHintLimit(
        matchResult.totalWords,
        record.task.max_hint_ratio ?? 0.25,
        isCleanRetry
      ),
    [matchResult.totalWords, record.task.max_hint_ratio, isCleanRetry]
  );

  const step2Options = useMemo(
    () => (currentItem ? buildStep2Options(currentItem) : []),
    [currentItem]
  );

  const handleRetryAudio = () => {
    const media = audioRef.current;
    if (!hasRealAudio || (audioStatus !== 'failed' && audioStatus !== 'cancelled')) return;
    restoreFocusOnReady.current = document.activeElement === retryButtonRef.current;
    const resumeAt = Math.max(0, audioCurrentTime);
    media?.pause();
    setIsPlaying(false);
    setAudioDuration(0);
    // Retry starting from the preferred stream proxy (and fall back cleanly on error).
    // The new element remounts without autoplay, replacing in-flight events.
    resetAudioFallback();
    setAudioAttempt({ key: sourceKey, version: mediaVersion + 1, status: 'loading', resumeAt });
  };

  const handleCancelAudioRetry = () => {
    if (audioStatus !== 'loading') return;
    const media = audioRef.current;
    if (media) {
      media.removeAttribute('src');
      media.load();
    }
    restoreFocusOnReady.current = false;
    setAudioAttempt({ ...mediaAttempt, version: mediaVersion + 1, status: 'cancelled' });
  };

  const togglePlayAudio = useCallback(() => {
    const el = audioRef.current;
    if (!el || !hasRealAudio || isAudioUnavailable) return;
    if (el.paused) {
      if (loopA !== null && loopB !== null && canMarkLoopEnd(loopA, loopB, el.duration) &&
          (el.currentTime < loopA || el.currentTime >= loopB)) {
        el.currentTime = loopA;
      }
      el.playbackRate = playbackRate;
      void el.play().then(
        () => { if (audioRef.current === el) setReplayCount((c) => c + 1); },
        (error: unknown) => {
          if (audioRef.current !== el) return;
          setIsPlaying(false);
          if (el.error || (error instanceof DOMException &&
            (error.name === 'NotSupportedError' || error.name === 'NetworkError'))) reportAudioFailure(el);
        },
      );
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [hasRealAudio, isAudioUnavailable, loopA, loopB, playbackRate, reportAudioFailure]);

  const seekToAudioPosition = (position: number) => {
    const el = audioRef.current;
    if (!el || !hasRealAudio || isAudioUnavailable || !Number.isFinite(el.duration)) return;
    const requested = Math.max(0, Math.min(position, el.duration));
    // Paused learners may move freely to mark a different range. During
    // playback the requested seek must not leave an enabled loop.
    const next = !el.paused && loopA !== null && loopB !== null &&
      canMarkLoopEnd(loopA, loopB, el.duration) && (requested < loopA || requested >= loopB) ? loopA : requested;
    el.currentTime = next;
    setAudioCurrentTime(next);
  };

  const handleSeekOffset = (deltaSeconds: number) => {
    const el = audioRef.current;
    if (el) seekToAudioPosition(el.currentTime + deltaSeconds);
  };

  const handleSetLoopStart = () => {
    const el = audioRef.current;
    if (!el || !hasRealAudio || !canMarkLoopStart(el.currentTime, el.duration)) return;
    setLoopA(el.currentTime);
    setLoopB(null);
  };

  const handleSetLoopEnd = () => {
    const el = audioRef.current;
    if (!el || !hasRealAudio || loopA === null || !canMarkLoopEnd(loopA, el.currentTime, el.duration)) return;
    setLoopB(Math.min(el.currentTime, el.duration));
    el.currentTime = loopA;
    setAudioCurrentTime(loopA);
  };

  const handleResetLoop = () => {
    setLoopA(null);
    setLoopB(null);
  };

  const handleRequestWordHint = () => {
    if (step1Passed || overHintReviewSec !== null) return;
    const nextMissingSlot = matchResult.slots.find((s) => !s.matched);
    if (!nextMissingSlot) return;

    if (partialHintIndex !== nextMissingSlot.index) {
      setPartialHintIndex(nextMissingSlot.index);
      return;
    }

    setRevealedHintIndices((prev) =>
      prev.includes(nextMissingSlot.index) ? prev : [...prev, nextMissingSlot.index]
    );
    setPartialHintIndex(null);
  };

  const handleCheckStep1 = () => {
    if (!currentItem || overHintReviewSec !== null) return;
    setHasCheckedStep1(true);

    if (!matchResult.allMatched) {
      return;
    }

    const totalW = Math.max(1, matchResult.totalWords);
    const usedRatio = Number((revealedHintIndices.length / totalW).toFixed(2));
    if (revealedHintIndices.length <= allowedHints) {
      if (!isCleanRetry) {
        setFirstPassHintRatio(usedRatio);
      }
      setStep1Passed(true);
      onNotify?.(
        'Xuất sắc! Em đã chép chính xác câu chốt — mở khóa Bước 2!',
        'success'
      );
    } else {
      if (firstPassHintRatio === 0) {
        setFirstPassHintRatio(usedRatio);
      }
      setOverHintReviewSec(4);
    }
  };

  const handleStartCleanRetry = () => {
    setCleanRetryCount((c) => c + 1);
    setIsCleanRetry(true);
    setTypedSentence('');
    setHasCheckedStep1(false);
    setRevealedHintIndices([]);
    setPartialHintIndex(null);
    setStep1Passed(false);
    setOverHintReviewSec(null);
  };

  const handleChooseStep2Option = async (chosenOriginalKey: string) => {
    if (
      !currentItem ||
      step2ChosenCorrect ||
      step2LockSeconds > 0 ||
      lockedWrongOptions.includes(chosenOriginalKey)
    ) {
      return;
    }

    const nextAttempts = step2Attempts + 1;
    setStep2Attempts(nextAttempts);

    const correctKey = currentItem.correct_option.trim().toUpperCase();
    if (chosenOriginalKey.toUpperCase() === correctKey) {
      setStep2ChosenCorrect(true);
      const progressPayload: ListeningRedoItemProgress = {
        step1_passed: true,
        step2_passed: true,
        audio_replay_count: replayCount,
        first_pass_hint_ratio: firstPassHintRatio,
        clean_retry_count: cleanRetryCount,
        final_typed_sentence:
          typedSentence.trim() || currentItem.target_dictation_sentence,
        step2_attempts: nextAttempts,
        step2_first_try_correct: nextAttempts === 1,
        completed_at: new Date().toISOString(),
      };

      setSavingItem(true);
      try {
        const updated = await listeningRedoService.saveStudentItemProgress(
          record.task.id,
          studentId,
          currentItem.question_id,
          progressPayload
        );
        setRecord(updated);
        onRecordUpdated?.(updated);
        onNotify?.(
          updated.task.workflow_status === 'completed'
            ? 'Chúc mừng em đã hoàn thành toàn bộ phiếu Làm lại Listening!'
            : 'Chính xác! Tiến độ câu này đã được lưu ngay lập tức.',
          'success'
        );
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Không thể lưu tiến độ câu này.',
          'error'
        );
      } finally {
        setSavingItem(false);
      }
    } else {
      setLockedWrongOptions((prev) =>
        prev.includes(chosenOriginalKey) ? prev : [...prev, chosenOriginalKey]
      );
      setStep2LockSeconds(6);
    }
  };

  const completedItemsCount = items.filter((it) => {
    const p = record.submission?.item_progress?.[it.question_id];
    return Boolean(p?.step1_passed && p?.step2_passed);
  }).length;

  const isWholeTaskCompleted =
    items.length > 0 && completedItemsCount >= items.length;

  const stepItems: FcStepItem[] = [
    {
      id: 'step1',
      label: 'Bước 1 · Nghe & chép chính tả câu chốt',
      shortLabel: 'B1: Chép câu chốt',
      unlocked: true,
      completed: step1Passed,
    },
    {
      id: 'step2',
      label: 'Bước 2 · Nghe & chọn lại đáp án chuẩn',
      shortLabel: 'B2: Làm lại câu sai',
      unlocked: step1Passed,
      completed: step2ChosenCorrect,
    },
  ];

  if (!currentItem) {
    return (
      <div className="bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] rounded-2xl p-8 text-center space-y-3">
        <p className="text-sm text-fc-muted">Phiếu làm lại Listening này chưa có câu hỏi.</p>
        <button
          type="button"
          onClick={onExit}
          className="px-4 py-2 rounded-xl bg-fc-rail text-white text-xs font-bold"
        >
          Quay lại Cổng Học sinh
        </button>
      </div>
    );
  }

  return (
    <div className="exercise-sheet student-portal-root max-w-5xl mx-auto space-y-5 pb-12">
      {/* Top Studio Header */}
      <div className="exercise-mast space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onExit}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-fc-divider hover:bg-fc-workspace text-xs font-bold text-fc-text shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại</span>
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-fc-selected text-[var(--fc-ui-primary)] border border-fc-selected-border">
                  <Headphones className="w-3 h-3" />
                  <span>Làm lại Listening 2 Bước</span>
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/30">
                  Hoàn thành {completedItemsCount}/{items.length} câu
                </span>
              </div>
              <h1 className="text-base sm:text-lg font-extrabold text-[var(--fc-ui-text)] truncate mt-1">
                {record.task.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <FcQuestionFeedbackButton
              compact
              moduleType="weakness_drill"
              containerId={record.task.id}
              containerTitle={record.task.title}
              itemId={currentItem.question_id}
              itemLabel={`${currentItem.part_label} (Bước ${step})`}
              studentId={studentId}
              studentName={studentName}
              contextSnapshot={{
                mode: 'listening_redo',
                step,
                partLabel: currentItem.part_label,
                targetDictationSentence: currentItem.target_dictation_sentence,
                typedSentence,
              }}
            />
          </div>
        </div>

        {record.task.teacher_note ? (
          <div className="rounded-xl bg-fc-pending-bg/80 border border-fc-pending/30 px-3.5 py-2.5 text-xs sm:text-sm text-fc-pending font-medium">
            <b className="font-extrabold">Lời dặn Thầy/Cô:</b>{' '}
            {record.task.teacher_note}
          </div>
        ) : null}

        {/* Question Selector Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {items.map((it, idx) => {
            const p = progressMap[it.question_id];
            const done = Boolean(p?.step1_passed && p?.step2_passed);
            const active = idx === itemIdx;
            return (
              <button
                key={it.question_id}
                type="button"
                onClick={() => setItemIdx(idx)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                  active
                    ? 'bg-[var(--fc-ui-text)] text-white border-[var(--fc-ui-text)] shadow-xs'
                    : done
                      ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/35'
                      : 'bg-white text-fc-text border-fc-divider hover:border-[var(--fc-ui-primary)]/50'
                }`}
              >
                {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : null}
                <span>
                  Câu {idx + 1} · P{it.part}
                </span>
              </button>
            );
          })}
        </div>

        {/* 2-Step Stepper */}
        <div className="pt-2 border-t border-[var(--fc-ui-divider)]">
          <FcStepper
            steps={stepItems}
            activeIndex={step === 1 ? 0 : 1}
            onStepClick={(idx) => {
              if (idx === 0) setStep(1);
              else if (idx === 1 && step1Passed) setStep(2);
            }}
          />
        </div>
      </div>

      {/* Dedicated Unlimited Real Audio Player (Zero TTS) */}
      <div ref={fullPlayer} className="exercise-section space-y-3">
        <audio
          key={`${sourceKey}:${audioCandidateIndex}:${mediaVersion}`}
          ref={audioRef}
          src={hasRealAudio && audioStatus !== 'cancelled' ? resolvedAudioSrc || undefined : undefined}
          preload={mediaVersion > 0 ? 'auto' : 'metadata'}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            if (audioRef.current !== el) return;
            const duration = Number.isFinite(el.duration) ? el.duration : 0;
            setAudioDuration(duration);
            el.playbackRate = playbackRate;
            if (mediaVersion > 0 && duration > 0) {
              el.currentTime = Math.min(mediaAttempt.resumeAt, duration);
              setAudioCurrentTime(el.currentTime);
            }
          }}
          onCanPlay={(e) => {
            if (audioRef.current !== e.currentTarget || audioStatus !== 'loading') return;
            setAudioAttempt({ ...mediaAttempt, status: 'ready' });
          }}
          onError={(e) => reportAudioFailure(e.currentTarget)}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            if (audioRef.current !== el || isAudioUnavailable) return;
            if (!el.paused && loopA !== null && loopB !== null && canMarkLoopEnd(loopA, loopB, el.duration)) {
              if (el.currentTime >= loopB) {
                el.currentTime = loopA;
                setReplayCount((c) => c + 1);
              } else if (el.currentTime < loopA - 0.001) {
                el.currentTime = loopA;
              }
            }
            setAudioCurrentTime(el.currentTime);
          }}
          onEnded={(e) => {
            const el = e.currentTarget;
            if (audioRef.current !== el || isAudioUnavailable) return;
            if (el.ended && loopA !== null && loopB !== null && canMarkLoopEnd(loopA, loopB, el.duration)) {
              el.currentTime = loopA;
              void el.play().then(
                () => { if (audioRef.current === el) setReplayCount((c) => c + 1); },
                () => { if (audioRef.current === el) setIsPlaying(false); },
              );
            } else {
              setIsPlaying(false);
            }
          }}
          onPause={(e) => { if (audioRef.current === e.currentTarget) setIsPlaying(false); }}
          onPlay={(e) => { if (audioRef.current === e.currentTarget && !isAudioUnavailable) setIsPlaying(true); }}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--fc-ui-text)]">
              <Volume2 className="w-4 h-4 text-[var(--fc-ui-primary)]" />
              <span>Băng Audio gốc · {currentItem.part_label}</span>
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/30">
              ∞ Không giới hạn lượt nghe
            </span>
          </div>

          <span className="text-xs font-bold text-fc-muted tabular-nums">
            Đã nghe: <b>{replayCount}</b> lượt
          </span>
        </div>

        {hasRealAudio ? (
          <>
            <ListeningAudioRetryNotice status={audioStatus} version={mediaVersion}
              retryRef={retryButtonRef} onRetry={handleRetryAudio} onCancel={handleCancelAudioRetry} />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                ref={playButtonRef}
                onClick={togglePlayAudio}
                disabled={isAudioUnavailable}
                className="disabled:opacity-60 min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-ui-primary)] hover:opacity-95 text-white text-xs sm:text-sm font-extrabold shadow-xs"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-4 h-4" />
                    <span>Tạm dừng</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    <span>Nghe câu này</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleSeekOffset(-2)}
                disabled={isAudioUnavailable || !audioDuration}
                className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-fc-divider hover:bg-fc-workspace text-xs font-bold text-fc-text"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Lùi 2 giây</span>
              </button>

              <button
                type="button"
                onClick={() => handleSeekOffset(2)}
                disabled={isAudioUnavailable || !audioDuration}
                className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-fc-divider hover:bg-fc-workspace text-xs font-bold text-fc-text"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Tiến 2 giây</span>
              </button>

              {/* Speed Switcher */}
              <div className="inline-flex rounded-xl border border-fc-divider bg-fc-workspace p-0.5 text-xs font-bold">
                {([0.8, 0.9, 1] as const).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setPlaybackRate(rate)}
                    className={`px-2.5 py-1.5 rounded-lg transition-colors ${
                      playbackRate === rate
                        ? 'bg-white text-[var(--fc-ui-primary)] shadow-2xs'
                        : 'text-fc-muted hover:text-fc-text'
                    }`}
                  >
                    {rate === 1 ? '1.0x' : `${rate}x`}
                  </button>
                ))}
              </div>

            </div>

            {/* Scrubber */}
            <div className="flex items-center gap-3 text-xs font-mono text-fc-muted">
              <span className="tabular-nums w-10">
                {formatAudioClock(audioCurrentTime)}
              </span>
              <input
                type="range"
                aria-label="Vị trí phát audio"
                aria-valuetext={`${audioCurrentTime.toFixed(1).replace('.', ',')} giây`}
                min={0}
                max={Math.max(audioDuration, 1)}
                step={0.1}
                value={Math.min(audioCurrentTime, Math.max(audioDuration, 1))}
                disabled={isAudioUnavailable || !audioDuration}
                onChange={(e) => seekToAudioPosition(Number(e.target.value))}
                className="flex-1 accent-[var(--fc-ui-primary)] cursor-pointer"
              />
              <span className="tabular-nums w-10 text-right">
                {formatAudioClock(audioDuration)}
              </span>
            </div>

            <ListeningLoopControls start={loopA} end={loopB} duration={isAudioUnavailable ? 0 : audioDuration}
              currentTime={audioCurrentTime} onStart={handleSetLoopStart} onEnd={handleSetLoopEnd}
              onReset={handleResetLoop} />
          </>
        ) : (
          <div className="rounded-xl bg-fc-pending-bg border border-fc-pending/30 px-3.5 py-2.5 text-xs text-fc-pending flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Câu hỏi này chưa gắn link file Audio MP3 gốc. Hãy báo Thầy/Cô qua nút &ldquo;Báo lỗi / Góp ý&rdquo; ở góc trên nếu cần bổ sung băng nghe.
            </span>
          </div>
        )}
      </div>

      {hasRealAudio && miniTop !== null && !isAudioUnavailable && (
        <div className="sticky z-20 h-0" style={{ top: miniTop, margin: 0 }}>
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-fc-divider bg-white px-1 py-1 shadow-sm"
            role="group" aria-label="Thanh nghe thu gọn">
            <button type="button" onClick={togglePlayAudio} aria-label={isPlaying ? 'Tạm dừng' : 'Phát tiếp'}
              className="grid size-11 place-items-center rounded-full bg-fc-primary text-white">
              {isPlaying ? <Pause aria-hidden className="size-5"/> : <Play aria-hidden className="size-5"/>}
            </button>
            <button type="button" className="min-h-11 min-w-11 text-sm font-semibold text-fc-primary"
              aria-label="Lùi 3 giây" disabled={!audioDuration} onClick={() => handleSeekOffset(-3)}>−3s</button>
            <span className="flex-1 text-center text-xs tabular-nums text-fc-text">
              {formatAudioClock(audioCurrentTime)}<span className="hidden sm:inline"> / {formatAudioClock(audioDuration)}</span>
            </span>
            <select className="min-h-11 rounded-lg bg-fc-workspace px-1 text-sm text-fc-text" aria-label="Tốc độ nghe"
              value={playbackRate} onChange={e => setPlaybackRate(Number(e.target.value) as typeof playbackRate)}>
              <option value={0.8}>0,8×</option><option value={0.9}>0,9×</option><option value={1}>1×</option>
            </select>
          </div>
        </div>
      )}

      {/* ===================== STEP 1: KEY SENTENCE DICTATION ===================== */}
      {step === 1 ? (
        <div className="exercise-section space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--fc-ui-divider)] pb-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-primary)]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{currentItem.dictation_role_label_vi}</span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)]">
                <span lang={lang}>
                  {vi ? 'Chỉ chép một câu then chốt gồm ' : 'Type just the key sentence. It has '}
                  <b className="text-[var(--fc-ui-text)]">{matchResult.totalWords} {vi ? 'từ' : 'words'}</b>.
                  {vi ? ' Nhấn ' : ' Press '}
                  <kbd className="px-1.5 py-0.5 rounded border border-fc-control bg-fc-workspace text-[11px] font-bold">
                    Ctrl + Space
                  </kbd>
                  {vi ? ' để nghe lại ngay khi đang gõ.' : ' to listen again as you type.'}
                </span>
                {toggle}
              </p>
            </div>

            <div className="px-3 py-1.5 rounded-xl bg-fc-workspace border border-fc-divider text-xs font-bold text-fc-text tabular-nums">
              {isCleanRetry ? (
                <span className="text-fc-pending">
                  Lượt chép lại tự lực · Gợi ý tối đa: {allowedHints} từ
                </span>
              ) : (
                <span>
                  Đã dùng gợi ý: <b>{revealedHintIndices.length}</b> /{' '}
                  {matchResult.totalWords} từ (Tối đa ≤{' '}
                  {Math.round((record.task.max_hint_ratio ?? 0.25) * 100)}% — tối đa{' '}
                  {allowedHints} từ)
                </span>
              )}
            </div>
          </div>

          {/* Surrounding Context Framing Guides */}
          {(currentItem.context_before || currentItem.context_after) && (
            <div className="space-y-2 rounded-xl bg-[var(--fc-ui-paper)]/70 border border-[var(--fc-ui-divider)] p-3.5 text-xs sm:text-sm">
              {currentItem.context_before ? (
                <div className="text-fc-muted leading-relaxed">
                  <span className="font-bold text-fc-muted">Câu liền trước:</span>{' '}
                  {currentItem.context_before}
                </div>
              ) : null}
              <div className="font-bold text-[var(--fc-ui-primary)]">
                → Đoạn cần nghe chép chính tả ({matchResult.totalWords} từ) ở ngay bên dưới
              </div>
              {currentItem.context_after ? (
                <div className="text-fc-muted leading-relaxed">
                  <span className="font-bold text-fc-muted">Câu liền sau:</span>{' '}
                  {currentItem.context_after}
                </div>
              ) : null}
            </div>
          )}

          {/* Word-by-Word Matching Slots */}
          <div className="flex flex-wrap gap-2 p-4 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
            {matchResult.slots.map((slot) => {
              const isHinted = revealedSet.has(slot.index);
              const isPartialHint = partialHintIndex === slot.index;

              if (slot.matched && (hasCheckedStep1 || isHinted || step1Passed)) {
                return (
                  <span
                    key={slot.index}
                    className={`px-2.5 py-1 rounded-lg text-sm font-bold border ${
                      isHinted
                        ? 'bg-fc-pending-bg border-fc-pending/30 text-fc-pending'
                        : 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)]'
                    }`}
                  >
                    {slot.originalWord}
                  </span>
                );
              }

              if (isPartialHint) {
                const alphaPrefix = slot.originalWord.slice(0, 2);
                return (
                  <span
                    key={slot.index}
                    className="px-2.5 py-1 rounded-lg text-sm font-extrabold border border-dashed border-fc-pending bg-fc-pending-bg/70 text-fc-pending"
                  >
                    {alphaPrefix}___
                  </span>
                );
              }

              return (
                <span
                  key={slot.index}
                  className="px-2.5 py-1 rounded-lg text-sm font-mono font-bold border border-dashed border-fc-control bg-white text-fc-muted"
                >
                  {hasCheckedStep1 ? '_____' : `${slot.index + 1}`}
                </span>
              );
            })}
          </div>

          {/* Over-Hint Review Mode (4-second full display + forced Clean Retry) */}
          {overHintReviewSec !== null ? (
            <div className="rounded-2xl bg-fc-pending-bg border-2 border-fc-pending/30 p-5 space-y-4">
              <div className="flex items-start gap-2.5 text-fc-pending">
                <AlertTriangle className="w-5 h-5 text-fc-pending shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-sm sm:text-base font-extrabold">
                    Em đã mở gợi ý {revealedHintIndices.length}/{matchResult.totalWords} từ (vượt ngưỡng tự lực cho phép {allowedHints} từ).
                  </div>
                  <p className="text-xs sm:text-sm leading-relaxed text-fc-pending">
                    <span lang={lang}>{vi ? 'Hãy nghe lại và tự gõ cả câu không dùng gợi ý để vượt qua Bước 1.'
                      : 'Listen again and type the whole sentence without hints to finish Step 1.'}</span>
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-white border border-fc-pending/30 text-base sm:text-lg font-extrabold text-fc-text text-center select-none">
                {currentItem.target_dictation_sentence}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={togglePlayAudio}
                  disabled={isAudioUnavailable}
                  className="disabled:opacity-60 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-fc-pending/30 text-xs font-bold text-fc-pending hover:bg-fc-pending-bg"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Nghe lại 1 lượt đối chiếu</span>
                </button>

                <button
                  type="button"
                  disabled={overHintReviewSec > 0}
                  onClick={handleStartCleanRetry}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-primary)] disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>
                    {overHintReviewSec > 0
                      ? `Hãy nhìn & nghe kỹ (${overHintReviewSec}s)...`
                      : 'Bắt đầu lượt chép lại tự lực ↺'}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Clean Dictation Input */}
              <div className="rounded-2xl bg-white border-2 border-[var(--fc-ui-divider)] focus-within:border-[var(--fc-ui-primary)] focus-within:ring-4 focus-within:ring-[var(--fc-ui-primary)]/12 transition-all overflow-hidden">
                <textarea
                  rows={2}
                  value={typedSentence}
                  disabled={step1Passed}
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                  onPaste={(e) => e.preventDefault()}
                  onDrop={(e) => e.preventDefault()}
                  onKeyDown={(e) => {
                    if (e.ctrlKey && e.code === 'Space' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      if (!e.repeat) togglePlayAudio();
                    } else if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (e.nativeEvent.isComposing || e.keyCode === 229) {
                        return;
                      }
                      handleCheckStep1();
                    }
                  }}
                  onChange={(e) => setTypedSentence(e.target.value)}
                  aria-label="Chép lại câu vừa nghe"
                  aria-keyshortcuts="Control+Space"
                  style={{ scrollMarginTop: (miniTop ?? 64) + 76 }}
                  placeholder="Gõ câu vừa nghe. Ctrl + Space để phát hoặc dừng, Enter để kiểm tra."
                  className="w-full px-4 pt-3.5 pb-2.5 bg-transparent text-base sm:text-lg font-medium text-[var(--fc-ui-text)] placeholder:text-fc-muted resize-none focus:outline-none disabled:bg-fc-workspace"
                />

                <div className="px-4 py-2.5 bg-[var(--fc-study-workspace)] border-t border-[var(--fc-ui-divider)] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={step1Passed || matchResult.allMatched}
                    onClick={handleRequestWordHint}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-fc-pending-bg hover:bg-fc-mark disabled:opacity-45 text-fc-pending border border-fc-pending/30 text-xs font-bold transition-colors"
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    <span>
                      {partialHintIndex !== null
                        ? 'Bấm lần nữa để mở trọn từ gợi ý này'
                        : 'Mở gợi ý 1 từ'}
                    </span>
                  </button>

                  {!step1Passed ? (
                    <button
                      type="button"
                      onClick={handleCheckStep1}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-primary)] text-white text-xs sm:text-sm font-extrabold transition-colors"
                    >
                      <span>Kiểm tra chính tả</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : null}
                </div>
              </div>

              {hasCheckedStep1 && !matchResult.allMatched ? (
                <div className="rounded-xl bg-fc-error-bg border border-fc-error/30 px-4 py-3 text-xs sm:text-sm text-fc-error flex items-center justify-between gap-2">
                  <span>
                    Đã khớp <b>{matchResult.matchedCount}/{matchResult.totalWords}</b> từ.{' '}
                    <span lang={lang}>{vi ? 'Nhấn Ctrl + Space để nghe lại những từ còn trống.'
                      : 'Press Ctrl + Space to listen for the missing words.'}</span>
                  </span>
                </div>
              ) : null}

              {step1Passed ? (
                <div className="rounded-2xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-[var(--fc-study-success-ink)]">
                    <CheckCircle2 className="w-5 h-5 text-[var(--fc-study-success)] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-extrabold">
                        Hoàn thành Bước 1 · Bắt âm chuẩn xác!
                      </div>
                      <div className="text-xs">
                        <span lang={lang}>{vi ? 'Sang Bước 2 để chọn lại đáp án đúng nhé!'
                          : 'Go to Step 2 and choose the correct answer.'}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--fc-study-success)] hover:brightness-105 text-white text-sm font-extrabold shadow-xs"
                  >
                    <span>Chuyển sang Bước 2</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : (
        /* ===================== STEP 2: CLEAN QUESTION RETRY ===================== */
        (() => {
          const step2Mask = resolveListeningMaskDisplay({
            part: currentItem.part,
            maskMode: record.task.listening_mask_mode ?? 'off',
            allowStudentToggle: record.task.allow_student_toggle_mask ?? true,
            studentShowTextOverride: step2ChosenCorrect ? true : step2ShowTextOverride,
          });
          return (
        <div className="exercise-section space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--fc-ui-divider)] pb-3">
            <div className="space-y-1 flex-1 min-w-[220px]">
              <span className="text-xs font-extrabold tracking-wider text-[var(--fc-ui-primary)]" lang={lang}>
                {vi ? 'Bước 2 · Nghe và chọn lại đáp án. Các phương án đã được đảo thứ tự.'
                  : 'Step 2 · Listen and answer again. The choices have been shuffled.'}
              </span>
              {toggle}
              {step2Mask.maskStem && !step2ChosenCorrect ? (
                <div className="rounded-xl border border-fc-selected-border bg-fc-selected/70 px-3 py-2 text-xs font-semibold text-fc-pressed flex items-center gap-1.5">
                  <Headphones className="w-3.5 h-3.5 text-fc-primary shrink-0" />
                  <span>
                    <span lang={lang}>{vi ? 'Đang che chữ câu hỏi. Nghe và chọn phương án đúng bên dưới.'
                      : 'The question is hidden. Listen and choose the correct answer below.'}</span>
                  </span>
                </div>
              ) : (
                <h2 className="text-base sm:text-lg font-extrabold text-[var(--fc-ui-text)]">
                  {currentItem.question_text}
                </h2>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {step2Mask.canStudentToggle && !step2ChosenCorrect ? (
                <button
                  type="button"
                  onClick={() => setStep2ShowTextOverride(step2Mask.maskStem)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-fc-selected border border-fc-selected-border text-xs font-bold text-fc-pressed hover:bg-fc-selected"
                >
                  {step2Mask.maskStem ? (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>👁 Hiện chữ câu hỏi</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>🙈 Che chữ câu hỏi</span>
                    </>
                  )}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs font-bold text-fc-muted hover:text-[var(--fc-ui-primary)] underline"
              >
                ← Xem lại Bước 1
              </button>
            </div>
          </div>

          {/* Clean Options List */}
          <div className="space-y-2.5">
            {step2Options.map((opt) => {
              const isLockedWrong = lockedWrongOptions.includes(opt.originalKey);
              const isCorrectOption =
                opt.originalKey.toUpperCase() ===
                currentItem.correct_option.trim().toUpperCase();
              const showAsCorrect = step2ChosenCorrect && isCorrectOption;
              const isCoolingDown = step2LockSeconds > 0;
              const optionLabel = getListeningOptionLabelText(
                currentItem.part,
                opt.displayLabel,
                opt.displayText,
                step2Mask.maskOptionText && !step2ChosenCorrect
              );

              return (
                <button
                  key={opt.originalKey}
                  type="button"
                  disabled={
                    savingItem || step2ChosenCorrect || isLockedWrong || isCoolingDown
                  }
                  onClick={() => void handleChooseStep2Option(opt.originalKey)}
                  data-outcome={showAsCorrect ? 'correct' : isLockedWrong ? 'wrong' : 'neutral'}
                  className={`exercise-choice w-full justify-between ${
                    showAsCorrect
                      ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)] text-[var(--fc-study-success-ink)]'
                      : isLockedWrong
                        ? 'bg-fc-error-bg/70 border-fc-error/30 text-fc-error cursor-not-allowed line-through opacity-75'
                        : isCoolingDown
                          ? 'bg-fc-workspace border-fc-divider text-fc-muted cursor-wait'
                          : 'bg-white border-fc-divider hover:border-[var(--fc-ui-primary)] text-fc-text cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`exercise-letter ${
                        showAsCorrect
                          ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                          : isLockedWrong
                            ? 'bg-fc-error-bg text-fc-error border-fc-error/30'
                            : 'bg-fc-workspace text-fc-text border-fc-divider'
                      }`}
                    >
                      {opt.displayLabel}
                    </span>
                    <span className="text-sm sm:text-base font-semibold">
                      {optionLabel}
                    </span>
                  </div>

                  {showAsCorrect ? (
                    <CheckCircle2 className="w-5 h-5 text-[var(--fc-study-success)] shrink-0" />
                  ) : isLockedWrong ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-fc-error shrink-0">
                      <XCircle className="w-4 h-4" />
                      Sai — đã khóa
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Wrong Choice Reminder + 6-Second Cooldown Lock */}
          {!step2ChosenCorrect && (lockedWrongOptions.length > 0 || step2LockSeconds > 0) ? (
            <div className="rounded-2xl bg-fc-pending-bg border-2 border-fc-pending/30 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-fc-pending">
                  <Lock className="w-4 h-4 text-fc-pending" />
                  <span>
                    Chưa chính xác! Em hãy nhìn lại câu chốt em vừa chép ở Bước 1 xem thông tin khớp với ý nào nhé!
                  </span>
                </span>
                {step2LockSeconds > 0 ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-fc-pending-bg text-fc-pending text-xs font-extrabold tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Nghe &amp; đọc lại ({step2LockSeconds}s)</span>
                  </span>
                ) : null}
              </div>

              <div className="p-3 rounded-xl bg-white border border-fc-pending/30 text-sm font-bold text-fc-text">
                Câu chốt em vừa chép: &ldquo;
                {typedSentence.trim() || currentItem.target_dictation_sentence}
                &rdquo;
              </div>
            </div>
          ) : null}

          {/* Success + Highlighted Full Audio Script & Explanation */}
          {step2ChosenCorrect ? (
            <div className="rounded-2xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[var(--fc-study-success-ink)]">
                  <CheckCircle2 className="w-6 h-6 text-[var(--fc-study-success)]" />
                  <div>
                    <div className="text-base font-extrabold">
                      Chính xác! Đã gỡ bẫy thành công câu {itemIdx + 1}/{items.length}
                    </div>
                    <div className="text-xs">
                      {savingItem
                        ? 'Đang lưu tiến độ lên hệ thống...'
                        : 'Tiến độ và điểm luyện tập đã được ghi nhận.'}
                    </div>
                  </div>
                </div>

                {itemIdx + 1 < items.length ? (
                  <button
                    type="button"
                    onClick={() => setItemIdx(itemIdx + 1)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--fc-study-success)] hover:brightness-105 text-white text-sm font-extrabold shadow-xs"
                  >
                    <span>Sang câu tiếp theo</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onExit}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-primary)] text-white text-sm font-extrabold shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {isWholeTaskCompleted
                        ? 'Hoàn tất & Về Cổng Học sinh'
                        : 'Về danh sách bài tập'}
                    </span>
                  </button>
                )}
              </div>

              {currentItem.audio_script ? (
                <div className="rounded-xl bg-white border border-fc-success/30 p-4 space-y-1.5 text-xs sm:text-sm">
                  <div className="font-extrabold text-fc-success-ink">
                    Audio Script đầy đủ (đã tô sáng câu bằng chứng):
                  </div>
                  <div className="text-fc-text whitespace-pre-line leading-relaxed">
                    {renderHighlightedScript(
                      listeningText(currentItem.audio_script),
                      currentItem.target_dictation_sentence
                    )}
                  </div>
                  {hasRealAudio && !isAudioUnavailable && (
                    <TimedTranscript cues={cues} time={audioCurrentTime} duration={audioDuration}
                      onPlay={start => {
                        const el = audioRef.current;
                        if (!el) return;
                        handleResetLoop();
                        el.currentTime = start;
                        setAudioCurrentTime(start);
                        if (el.paused) {
                          void el.play().then(() => {
                            if (audioRef.current === el) setReplayCount(c => c + 1);
                          }, () => { if (audioRef.current === el) reportAudioFailure(el); });
                        }
                      }} />
                  )}
                </div>
              ) : null}

              {(currentItem.explanation || currentItem.original_wrong_option) && (
                <div className="rounded-xl bg-white border border-fc-success/30 p-3.5 text-xs sm:text-sm text-fc-text space-y-1">
                  {currentItem.original_wrong_option ? (
                    <div>
                      <span className="font-bold text-fc-error">
                        Bẫy lần thi trước ({currentItem.original_wrong_option}):
                      </span>{' '}
                      Đáp án chuẩn là <b>{currentItem.correct_option}</b>.
                    </div>
                  ) : null}
                  {currentItem.explanation ? (
                    <div className="leading-relaxed">{currentItem.explanation}</div>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}
        </div>
          );
        })()
      )}
    </div>
  );
};
