import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  EyeOff,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
} from 'lucide-react';
import type {
  AnswerOption,
  ListeningDiagnosticEvidence,
  SavedAnswerLoopRange,
  ToeicPart,
} from '../../types';
import { usePlayableAudioSrc } from '../../hooks/usePlayableAudioSrc';
import {
  clampAudioRange,
  clearAudioLoopRangeLocal,
  createCursorFallbackLoopRange,
  estimateAudioAnswerSegments,
  getSavedAudioLoopRange,
  saveAudioLoopRangeLocal,
  type AudioLoopMode,
  type AudioTimeRange,
} from '../../utils/audioAnswerSegmentEstimator';

export interface SmartAudioLoopPlaybackState {
  isLooping: boolean;
  loopMode: AudioLoopMode;
  activePhase: 'stem' | 'key' | 'distractor' | 'custom' | null;
  matchedScriptSentence: string | null;
  loopCount: number;
}

export interface SmartAnswerLoopAudioPlayerProps {
  src: string;
  part: ToeicPart;
  audioScript?: string | null;
  options?: Partial<Record<AnswerOption, string>>;
  correctOption: string;
  selectedOption?: string | null;
  explanation?: string | null;
  evidenceSentence?: string | null;
  diagnosticEvidence?: ListeningDiagnosticEvidence | null;
  questionId?: string | null;
  errorItemId?: string | null;
  canonicalCode?: string | null;
  isCoSittingMode?: boolean;
  autoPlay?: boolean;
  label?: string;
  compact?: boolean;
  onSaveLoopRange?: (range: SavedAnswerLoopRange | null) => Promise<void> | void;
  onActiveLoopChange?: (state: SmartAudioLoopPlaybackState) => void;
}

const SPEED_OPTIONS = [0.75, 0.85, 1, 1.15] as const;
type SpeedOption = (typeof SPEED_OPTIONS)[number];

const BREATHING_PAUSE_MS = 600;
const DUAL_STEM_GAP_MS = 400;

function formatClock(sec: number, showTenths = false): string {
  if (!Number.isFinite(sec) || sec < 0) return showTenths ? '0:00.0' : '0:00';
  if (showTenths) {
    const mins = Math.floor(sec / 60);
    const rem = sec - mins * 60;
    const whole = Math.floor(rem);
    const tenths = Math.min(9, Math.floor((rem - whole) * 10 + 0.05));
    return `${mins}:${String(whole).padStart(2, '0')}.${tenths}`;
  }
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const SmartAnswerLoopAudioPlayer: React.FC<
  SmartAnswerLoopAudioPlayerProps
> = ({
  src,
  part,
  audioScript,
  options,
  correctOption,
  selectedOption,
  explanation,
  evidenceSentence,
  diagnosticEvidence,
  questionId,
  errorItemId,
  canonicalCode,
  isCoSittingMode = false,
  autoPlay = false,
  label = 'Audio gốc bài tập',
  compact = false,
  onSaveLoopRange,
  onActiveLoopChange,
}) => {
  const { activeSrc, advanceOnError } = usePlayableAudioSrc(src);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const loopGenRef = useRef(0);
  const dragHandleRef = useRef<'start' | 'end' | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<SpeedOption>(1);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [loopMode, setLoopMode] = useState<AudioLoopMode>('off');
  const [loopPhase, setLoopPhase] = useState<'stem' | 'key' | 'distractor' | 'custom'>('key');
  const [loopCount, setLoopCount] = useState(0);
  const [isBreathingPause, setIsBreathingPause] = useState(false);

  const storageKeys = useMemo(
    () => ({
      canonicalCode: canonicalCode ?? null,
      questionId: questionId ?? null,
      errorItemId: errorItemId ?? null,
    }),
    [canonicalCode, questionId, errorItemId]
  );

  const [savedRangeState, setSavedRangeState] =
    useState<SavedAnswerLoopRange | null>(() =>
      getSavedAudioLoopRange(
        {
          canonicalCode: canonicalCode ?? null,
          questionId: questionId ?? null,
          errorItemId: errorItemId ?? null,
        },
        diagnosticEvidence
      )
    );
  const [manualRange, setManualRange] = useState<AudioTimeRange | null>(() => {
    const initial = getSavedAudioLoopRange(
      {
        canonicalCode: canonicalCode ?? null,
        questionId: questionId ?? null,
        errorItemId: errorItemId ?? null,
      },
      diagnosticEvidence
    );
    return initial ? { startSec: initial.startSec, endSec: initial.endSec } : null;
  });
  const [savedNotice, setSavedNotice] = useState(Boolean(savedRangeState));

  // Sync savedRange when switching question / reloading diagnosticEvidence
  useEffect(() => {
    const stored = getSavedAudioLoopRange(storageKeys, diagnosticEvidence);
    setSavedRangeState(stored);
    setManualRange(stored ? { startSec: stored.startSec, endSec: stored.endSec } : null);
    setSavedNotice(Boolean(stored));
  }, [storageKeys, diagnosticEvidence]);

  const cancelPendingPause = useCallback(() => {
    loopGenRef.current += 1;
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    setIsBreathingPause(false);
  }, []);

  // Reset playback state when audio src changes
  useEffect(() => {
    cancelPendingPause();
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setLoadError(null);
    setLoopMode('off');
    setLoopCount(0);
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
    if (autoPlay) {
      void el.play().then(
        () => setIsPlaying(true),
        () => setIsPlaying(false)
      );
    }
  }, [src, autoPlay, cancelPendingPause]);

  // Apply playback speed
  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Turn off distractor loop automatically if teacher turns on Co-Sitting Mode
  useEffect(() => {
    if (isCoSittingMode && loopMode === 'distractor_chosen') {
      cancelPendingPause();
      setLoopMode('off');
    }
  }, [isCoSittingMode, loopMode, cancelPendingPause]);

  // Clean up timer on unmount
  useEffect(() => () => cancelPendingPause(), [cancelPendingPause]);

  const effectiveSavedRangeForEstimate = useMemo<SavedAnswerLoopRange | null>(() => {
    if (manualRange) {
      return {
        startSec: manualRange.startSec,
        endSec: manualRange.endSec,
        updatedAt: savedRangeState?.updatedAt ?? new Date().toISOString(),
        source: savedRangeState?.source ?? 'manual',
      };
    }
    return savedRangeState;
  }, [manualRange, savedRangeState]);

  const estimated = useMemo(
    () =>
      estimateAudioAnswerSegments({
        duration,
        part,
        audioScript,
        options,
        correctOption,
        selectedOption,
        explanation,
        evidenceSentence,
        diagnosticEvidence,
        savedLoopRange: effectiveSavedRangeForEstimate,
      }),
    [
      duration,
      part,
      audioScript,
      options,
      correctOption,
      selectedOption,
      explanation,
      evidenceSentence,
      diagnosticEvidence,
      effectiveSavedRangeForEstimate,
    ]
  );

  // Active A–B range visible on timeline and used for playback
  const activeKeyWindow = useMemo<AudioTimeRange | null>(() => {
    if (manualRange && duration > 0) {
      return clampAudioRange(manualRange.startSec, manualRange.endSec, duration);
    }
    if (manualRange) return manualRange;
    return estimated.keyRange;
  }, [manualRange, duration, estimated.keyRange]);

  const activeLoopBounds = useMemo<AudioTimeRange | null>(() => {
    if (loopMode === 'distractor_chosen' && estimated.distractorRange) {
      return estimated.distractorRange;
    }
    if (loopMode === 'stem_and_key') {
      if (loopPhase === 'stem' && estimated.stemRange) {
        return estimated.stemRange;
      }
      return activeKeyWindow;
    }
    return activeKeyWindow;
  }, [loopMode, loopPhase, estimated.distractorRange, estimated.stemRange, activeKeyWindow]);

  // Emit active loop state to parent (GradingQuestionOptionsPanel / AnnotatedScriptViewer)
  useEffect(() => {
    if (!onActiveLoopChange) return;
    const isLooping = loopMode !== 'off';
    const activePhase: SmartAudioLoopPlaybackState['activePhase'] = !isLooping
      ? null
      : loopMode === 'stem_and_key'
        ? loopPhase === 'stem'
          ? 'stem'
          : 'key'
        : loopMode === 'distractor_chosen'
          ? 'distractor'
          : loopMode === 'custom'
            ? 'custom'
            : 'key';

    onActiveLoopChange({
      isLooping,
      loopMode,
      activePhase,
      matchedScriptSentence:
        isLooping && (activePhase === 'key' || activePhase === 'custom')
          ? estimated.matchedScriptSentence
          : null,
      loopCount,
    });
  }, [
    loopMode,
    loopPhase,
    loopCount,
    estimated.matchedScriptSentence,
    onActiveLoopChange,
  ]);

  const safePlay = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    setLoadError(null);
    void el.play().then(
      () => setIsPlaying(true),
      () => {
        setIsPlaying(false);
        setLoadError('Trình duyệt không thể phát link Audio này.');
      }
    );
  }, []);

  const persistRange = useCallback(
    (range: AudioTimeRange, source: 'manual' | 'drag' | 'nudge') => {
      const clamped =
        duration > 0 ? clampAudioRange(range.startSec, range.endSec, duration) : range;
      const payload: SavedAnswerLoopRange = {
        startSec: clamped.startSec,
        endSec: clamped.endSec,
        updatedAt: new Date().toISOString(),
        source,
      };
      setManualRange({ startSec: clamped.startSec, endSec: clamped.endSec });
      setSavedRangeState(payload);
      setSavedNotice(true);
      saveAudioLoopRangeLocal(storageKeys, payload);
      if (onSaveLoopRange) {
        void Promise.resolve(onSaveLoopRange(payload)).catch(() => undefined);
      }
      return clamped;
    },
    [duration, storageKeys, onSaveLoopRange]
  );

  const togglePlay = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying || isBreathingPause) {
      cancelPendingPause();
      el.pause();
      setIsPlaying(false);
      return;
    }
    // If looping is enabled and playhead sits past end or before start, start cleanly at loopStart
    if (loopMode !== 'off' && activeLoopBounds) {
      if (
        el.currentTime < activeLoopBounds.startSec - 0.1 ||
        el.currentTime >= activeLoopBounds.endSec - 0.05
      ) {
        el.currentTime = activeLoopBounds.startSec;
        setCurrentTime(activeLoopBounds.startSec);
      }
    }
    safePlay();
  }, [
    isPlaying,
    isBreathingPause,
    cancelPendingPause,
    loopMode,
    activeLoopBounds,
    safePlay,
  ]);

  const stopLoop = useCallback(() => {
    cancelPendingPause();
    setLoopMode('off');
    setLoopCount(0);
  }, [cancelPendingPause]);

  const startKeyLoop = useCallback(() => {
    const el = audioRef.current;
    const dur =
      duration > 0
        ? duration
        : el && Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : 10;

    if (loopMode === 'key_only' || loopMode === 'custom') {
      stopLoop();
      return;
    }

    cancelPendingPause();
    let targetWindow = activeKeyWindow;
    let nextMode: AudioLoopMode = 'key_only';

    if (!targetWindow) {
      const curPos = el ? el.currentTime : currentTime;
      targetWindow = createCursorFallbackLoopRange(curPos, dur);
      persistRange(targetWindow, 'manual');
      nextMode = 'custom';
    }

    setLoopMode(nextMode);
    setLoopPhase('key');
    setLoopCount(1);

    if (el) {
      el.currentTime = targetWindow.startSec;
      setCurrentTime(targetWindow.startSec);
      safePlay();
    }
  }, [
    duration,
    loopMode,
    stopLoop,
    cancelPendingPause,
    activeKeyWindow,
    currentTime,
    persistRange,
    safePlay,
  ]);

  const startStemAndKeyLoop = useCallback(() => {
    if (!estimated.stemRange || !activeKeyWindow) return;
    if (loopMode === 'stem_and_key') {
      stopLoop();
      return;
    }
    cancelPendingPause();
    setLoopMode('stem_and_key');
    setLoopPhase('stem');
    setLoopCount(1);
    const el = audioRef.current;
    if (el) {
      el.currentTime = estimated.stemRange.startSec;
      setCurrentTime(estimated.stemRange.startSec);
      safePlay();
    }
  }, [
    estimated.stemRange,
    activeKeyWindow,
    loopMode,
    stopLoop,
    cancelPendingPause,
    safePlay,
  ]);

  const startDistractorLoop = useCallback(() => {
    if (isCoSittingMode || !estimated.distractorRange) return;
    if (loopMode === 'distractor_chosen') {
      stopLoop();
      return;
    }
    cancelPendingPause();
    setLoopMode('distractor_chosen');
    setLoopPhase('distractor');
    setLoopCount(1);
    const el = audioRef.current;
    if (el) {
      el.currentTime = estimated.distractorRange.startSec;
      setCurrentTime(estimated.distractorRange.startSec);
      safePlay();
    }
  }, [
    isCoSittingMode,
    estimated.distractorRange,
    loopMode,
    stopLoop,
    cancelPendingPause,
    safePlay,
  ]);

  const handlePlayFromStart = useCallback(() => {
    stopLoop();
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setCurrentTime(0);
    safePlay();
  }, [stopLoop, safePlay]);

  const handleRewind3s = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    cancelPendingPause();
    const nextTime = Math.max(0, el.currentTime - 3);
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
    if (!isPlaying) safePlay();
  }, [cancelPendingPause, isPlaying, safePlay]);

  const handleQuickJump = useCallback(
    (segStartSec: number) => {
      const el = audioRef.current;
      if (!el) return;
      cancelPendingPause();
      setLoopMode('off');
      setLoopCount(0);
      el.currentTime = segStartSec;
      setCurrentTime(segStartSec);
      safePlay();
    },
    [cancelPendingPause, safePlay]
  );

  // Pin A ([) or Pin B (]) directly from current playhead
  const handlePinStartA = useCallback(() => {
    const el = audioRef.current;
    const dur =
      duration > 0
        ? duration
        : el && Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : 10;
    const nowSec = el ? el.currentTime : currentTime;
    const curEnd = activeKeyWindow?.endSec ?? Math.min(dur, nowSec + 3);
    const nextEnd =
      curEnd > nowSec + 0.5 ? curEnd : Math.min(dur, nowSec + 3);
    persistRange({ startSec: nowSec, endSec: nextEnd }, 'manual');
  }, [duration, currentTime, activeKeyWindow, persistRange]);

  const handlePinEndB = useCallback(() => {
    const el = audioRef.current;
    const nowSec = Math.max(0.5, el ? el.currentTime : currentTime);
    const curStart = activeKeyWindow?.startSec ?? Math.max(0, nowSec - 3);
    const nextStart =
      curStart < nowSec - 0.5 ? curStart : Math.max(0, nowSec - 3);
    const saved = persistRange({ startSec: nextStart, endSec: nowSec }, 'manual');

    // Automatically activate loop right away when teacher marks End B ]
    cancelPendingPause();
    setLoopMode('custom');
    setLoopPhase('custom');
    setLoopCount((c) => (c > 0 ? c : 1));
    if (el) {
      el.currentTime = saved.startSec;
      setCurrentTime(saved.startSec);
      safePlay();
    }
  }, [
    currentTime,
    activeKeyWindow,
    persistRange,
    cancelPendingPause,
    safePlay,
  ]);

  const handleNudgeBound = useCallback(
    (which: 'start' | 'end', deltaSec: number) => {
      const dur = duration > 0 ? duration : 10;
      const base =
        activeKeyWindow ?? createCursorFallbackLoopRange(currentTime, dur);
      const nextStart =
        which === 'start' ? Math.max(0, base.startSec + deltaSec) : base.startSec;
      const nextEnd =
        which === 'end' ? Math.min(dur, base.endSec + deltaSec) : base.endSec;
      const clamped = persistRange(
        {
          startSec: Math.min(nextStart, nextEnd - 0.4),
          endSec: Math.max(nextEnd, nextStart + 0.4),
        },
        'nudge'
      );
      if (loopMode !== 'off' && audioRef.current) {
        audioRef.current.currentTime = clamped.startSec;
        setCurrentTime(clamped.startSec);
      }
    },
    [duration, activeKeyWindow, currentTime, persistRange, loopMode]
  );

  const handleResetSavedRange = useCallback(() => {
    clearAudioLoopRangeLocal(storageKeys);
    setManualRange(null);
    setSavedRangeState(null);
    setSavedNotice(false);
    if (onSaveLoopRange && savedRangeState) {
      void Promise.resolve(onSaveLoopRange(null)).catch(() => undefined);
    }
  }, [storageKeys, onSaveLoopRange, savedRangeState]);

  // High-precision A-B loop monitor with 0.6s breathing pause between loops
  const loopStateRef = useRef({
    loopMode,
    loopPhase,
    activeLoopBounds,
    stemRange: estimated.stemRange,
    keyRange: activeKeyWindow,
    isPlaying,
    isBreathingPause,
  });
  loopStateRef.current = {
    loopMode,
    loopPhase,
    activeLoopBounds,
    stemRange: estimated.stemRange,
    keyRange: activeKeyWindow,
    isPlaying,
    isBreathingPause,
  };

  useEffect(() => {
    if (loopMode === 'off' || !isPlaying || isBreathingPause) return;

    const timerId = window.setInterval(() => {
      const el = audioRef.current;
      const st = loopStateRef.current;
      if (!el || st.loopMode === 'off' || st.isBreathingPause || !st.activeLoopBounds) {
        return;
      }

      const cur = el.currentTime;
      setCurrentTime(cur);

      // Handle dual-phase Part 2 loop: Stem -> 0.4s -> Key -> 0.6s Pause -> Stem
      if (st.loopMode === 'stem_and_key' && st.stemRange && st.keyRange) {
        if (st.loopPhase === 'stem' && cur >= st.stemRange.endSec - 0.04) {
          const gen = ++loopGenRef.current;
          el.pause();
          setIsBreathingPause(true);
          pauseTimerRef.current = window.setTimeout(() => {
            if (loopGenRef.current !== gen || !audioRef.current) return;
            setLoopPhase('key');
            setIsBreathingPause(false);
            audioRef.current.currentTime = st.keyRange!.startSec;
            setCurrentTime(st.keyRange!.startSec);
            void audioRef.current.play().then(
              () => setIsPlaying(true),
              () => setIsPlaying(false)
            );
          }, DUAL_STEM_GAP_MS);
          return;
        }

        if (st.loopPhase === 'key' && cur >= st.keyRange.endSec - 0.04) {
          const gen = ++loopGenRef.current;
          el.pause();
          setIsBreathingPause(true);
          pauseTimerRef.current = window.setTimeout(() => {
            if (loopGenRef.current !== gen || !audioRef.current) return;
            setLoopPhase('stem');
            setLoopCount((c) => c + 1);
            setIsBreathingPause(false);
            audioRef.current.currentTime = st.stemRange!.startSec;
            setCurrentTime(st.stemRange!.startSec);
            void audioRef.current.play().then(
              () => setIsPlaying(true),
              () => setIsPlaying(false)
            );
          }, BREATHING_PAUSE_MS);
          return;
        }
        return;
      }

      // Single-segment loop with 0.6s pedagogical breathing pause
      if (cur >= st.activeLoopBounds.endSec - 0.04) {
        const gen = ++loopGenRef.current;
        const targetStart = st.activeLoopBounds.startSec;
        el.pause();
        setIsBreathingPause(true);
        pauseTimerRef.current = window.setTimeout(() => {
          if (loopGenRef.current !== gen || !audioRef.current) return;
          setLoopCount((c) => c + 1);
          setIsBreathingPause(false);
          audioRef.current.currentTime = targetStart;
          setCurrentTime(targetStart);
          void audioRef.current.play().then(
            () => setIsPlaying(true),
            () => setIsPlaying(false)
          );
        }, BREATHING_PAUSE_MS);
      }
    }, 50);

    return () => window.clearInterval(timerId);
  }, [loopMode, isPlaying, isBreathingPause]);

  // Dragging handles A & B on the interactive timeline
  const timeFromClientX = useCallback(
    (clientX: number): number => {
      const rect = trackRef.current?.getBoundingClientRect();
      const dur = duration > 0 ? duration : 10;
      if (!rect || rect.width <= 0) return 0;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return Math.round(ratio * dur * 10) / 10;
    },
    [duration]
  );

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragHandleRef.current) return;
    if ((e.target as HTMLElement)?.dataset?.loopHandle) return;
    const seekSec = timeFromClientX(e.clientX);
    const el = audioRef.current;
    if (el) {
      cancelPendingPause();
      el.currentTime = seekSec;
      setCurrentTime(seekSec);
    }
  };

  const handleHandlePointerDown =
    (which: 'start' | 'end') => (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragHandleRef.current = which;
    };

  const handleHandlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const which = dragHandleRef.current;
    if (!which) return;
    const dur = duration > 0 ? duration : 10;
    const nextSec = timeFromClientX(e.clientX);
    const base =
      activeKeyWindow ?? createCursorFallbackLoopRange(currentTime, dur);

    if (which === 'start') {
      const bounded = Math.min(nextSec, Math.max(0, base.endSec - 0.5));
      setManualRange({ startSec: bounded, endSec: base.endSec });
    } else {
      const bounded = Math.max(nextSec, Math.min(dur, base.startSec + 0.5));
      setManualRange({ startSec: base.startSec, endSec: bounded });
    }
  };

  const handleHandlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const which = dragHandleRef.current;
    if (!which) return;
    dragHandleRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if not captured
    }
    const dur = duration > 0 ? duration : 10;
    const base = activeKeyWindow ?? createCursorFallbackLoopRange(currentTime, dur);
    persistRange(base, 'drag');
  };

  // Keyboard shortcuts when player is focused
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      startKeyLoop();
    } else if (e.key === '[') {
      e.preventDefault();
      handlePinStartA();
    } else if (e.key === ']') {
      e.preventDefault();
      handlePinEndB();
    }
  };

  const showTenths = loopMode !== 'off' || Boolean(activeKeyWindow);
  const effectiveDuration = duration > 0 ? duration : 0;
  const playProgressPct =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;
  const loopBandLeftPct =
    effectiveDuration > 0 && activeKeyWindow
      ? Math.min(100, Math.max(0, (activeKeyWindow.startSec / effectiveDuration) * 100))
      : 0;
  const loopBandWidthPct =
    effectiveDuration > 0 && activeKeyWindow
      ? Math.min(
          100 - loopBandLeftPct,
          Math.max(
            2,
            ((activeKeyWindow.endSec - activeKeyWindow.startSec) /
              effectiveDuration) *
              100
          )
        )
      : 0;

  const stemBandLeftPct =
    effectiveDuration > 0 && estimated.stemRange && loopMode === 'stem_and_key'
      ? Math.min(
          100,
          Math.max(0, (estimated.stemRange.startSec / effectiveDuration) * 100)
        )
      : 0;
  const stemBandWidthPct =
    effectiveDuration > 0 && estimated.stemRange && loopMode === 'stem_and_key'
      ? Math.min(
          100 - stemBandLeftPct,
          Math.max(
            2,
            ((estimated.stemRange.endSec - estimated.stemRange.startSec) /
              effectiveDuration) *
              100
          )
        )
      : 0;

  const isKeyLoopActive = loopMode === 'key_only' || loopMode === 'custom';

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={`no-print rounded-2xl border border-[var(--fc-study-control)] bg-gradient-to-b from-white to-slate-50/90 shadow-2xs focus:outline-none focus:ring-2 focus:ring-fc-primary/50 ${
        compact ? 'px-3.5 py-2.5 space-y-2.5' : 'px-4 py-3 space-y-3'
      }`}
      aria-label="Trình nghe lặp đoạn chứa đáp án"
    >
      <audio
        key={activeSrc}
        ref={audioRef}
        src={activeSrc}
        preload="metadata"
        onLoadedMetadata={() => {
          const el = audioRef.current;
          if (el && Number.isFinite(el.duration) && el.duration > 0) {
            setDuration(el.duration);
          }
        }}
        onTimeUpdate={() => {
          const el = audioRef.current;
          if (el) {
            setCurrentTime(el.currentTime);
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setDuration(el.duration);
            }
          }
        }}
        onEnded={() => {
          const st = loopStateRef.current;
          if (st.loopMode !== 'off' && st.activeLoopBounds && audioRef.current) {
            const gen = ++loopGenRef.current;
            setIsBreathingPause(true);
            setIsPlaying(false);
            const jumpTarget =
              st.loopMode === 'stem_and_key' && st.stemRange
                ? st.stemRange.startSec
                : st.activeLoopBounds.startSec;
            pauseTimerRef.current = window.setTimeout(() => {
              if (loopGenRef.current !== gen || !audioRef.current) return;
              if (st.loopMode === 'stem_and_key') setLoopPhase('stem');
              setLoopCount((c) => c + 1);
              setIsBreathingPause(false);
              audioRef.current.currentTime = jumpTarget;
              setCurrentTime(jumpTarget);
              void audioRef.current.play().then(
                () => setIsPlaying(true),
                () => setIsPlaying(false)
              );
            }, BREATHING_PAUSE_MS);
          } else {
            setIsPlaying(false);
          }
        }}
        onPause={() => {
          if (!loopStateRef.current.isBreathingPause) {
            setIsPlaying(false);
          }
        }}
        onPlay={() => setIsPlaying(true)}
        onError={() => {
          if (advanceOnError()) {
            setLoadError(null);
            return;
          }
          cancelPendingPause();
          setIsPlaying(false);
          setLoadError('Không tải được file Audio. Vui lòng kiểm tra lại link nguồn.');
        }}
      />

      {/* Row 1: Play / Pause, Interactive A-B Timeline with Draggable Handles, Clock, -3s & Speed */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlay}
          className="w-9 h-9 rounded-full bg-[var(--fc-ui-primary)] hover:opacity-95 text-white inline-flex items-center justify-center shrink-0 shadow-xs transition-opacity"
          aria-label={isPlaying || isBreathingPause ? 'Tạm dừng' : 'Phát audio'}
          title="Phát / Tạm dừng (Phím Space)"
        >
          {isPlaying || isBreathingPause ? (
            <Pause className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />
          )}
        </button>

        {/* Interactive Timeline with [A --- B] Shaded Band & Handles */}
        <div className="min-w-[170px] flex-1 space-y-1">
          <div
            ref={trackRef}
            onPointerDown={handleTrackPointerDown}
            role="slider"
            aria-label="Thanh thời gian audio và vùng lặp A-B"
            aria-valuemin={0}
            aria-valuemax={effectiveDuration}
            aria-valuenow={currentTime}
            className="relative h-7 flex items-center cursor-pointer select-none touch-none"
          >
            <div className="w-full h-2 rounded-full bg-fc-divider overflow-hidden relative">
              {/* Stem highlight band during Câu hỏi + Đáp án */}
              {stemBandWidthPct > 0 ? (
                <div
                  style={{ left: `${stemBandLeftPct}%`, width: `${stemBandWidthPct}%` }}
                  className="absolute inset-y-0 bg-fc-selected-border/80 border-x border-fc-primary/80"
                />
              ) : null}

              {/* Active Loop Range [A --- B] */}
              {activeKeyWindow && effectiveDuration > 0 ? (
                <div
                  style={{ left: `${loopBandLeftPct}%`, width: `${loopBandWidthPct}%` }}
                  className={`absolute inset-y-0 transition-colors ${
                    loopMode !== 'off'
                      ? 'bg-fc-primary/40 border-x border-fc-primary'
                      : 'bg-fc-selected-border/45'
                  }`}
                />
              ) : null}

              {/* Playhead progress */}
              <div
                style={{ width: `${playProgressPct}%` }}
                className="h-full bg-[var(--fc-ui-primary)]/75 transition-[width] duration-75"
              />
            </div>

            {/* Playhead thumb */}
            <div
              style={{ left: `${playProgressPct}%` }}
              className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-fc-rail ring-2 ring-white shadow-xs"
            />

            {/* Draggable Handle A */}
            {activeKeyWindow && effectiveDuration > 0 ? (
              <>
                <button
                  type="button"
                  data-loop-handle="start"
                  onPointerDown={handleHandlePointerDown('start')}
                  onPointerMove={handleHandlePointerMove}
                  onPointerUp={handleHandlePointerUp}
                  style={{ left: `${loopBandLeftPct}%` }}
                  title={`Kéo chỉnh điểm đầu A (${formatClock(activeKeyWindow.startSec, true)})`}
                  className="absolute top-0 -translate-x-1/2 px-1 h-4 rounded bg-fc-hover hover:bg-fc-pressed text-white text-[9px] font-extrabold leading-4 shadow-xs cursor-ew-resize"
                >
                  A
                </button>
                <button
                  type="button"
                  data-loop-handle="end"
                  onPointerDown={handleHandlePointerDown('end')}
                  onPointerMove={handleHandlePointerMove}
                  onPointerUp={handleHandlePointerUp}
                  style={{ left: `${Math.min(100, loopBandLeftPct + loopBandWidthPct)}%` }}
                  title={`Kéo chỉnh điểm cuối B (${formatClock(activeKeyWindow.endSec, true)})`}
                  className="absolute bottom-0 -translate-x-1/2 px-1 h-4 rounded bg-fc-success-ink hover:bg-fc-success text-white text-[9px] font-extrabold leading-4 shadow-xs cursor-ew-resize"
                >
                  B
                </button>
              </>
            ) : null}
          </div>
        </div>

        <span className="text-[11px] font-bold text-fc-text tabular-nums shrink-0 min-w-[76px] text-right">
          {formatClock(currentTime, showTenths)} /{' '}
          {formatClock(effectiveDuration, showTenths)}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleRewind3s}
            title="Tua lùi 3 giây"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-fc-divider hover:border-[var(--fc-ui-primary)] hover:text-[var(--fc-ui-primary)] text-[11px] font-bold text-fc-text transition-colors"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>-3s</span>
          </button>

          <div
            className="inline-flex rounded-lg border border-fc-divider bg-white overflow-hidden text-[11px] font-bold"
            role="group"
            aria-label="Tốc độ phát"
          >
            {SPEED_OPTIONS.map((spd, idx) => (
              <button
                key={spd}
                type="button"
                onClick={() => setPlaybackRate(spd)}
                className={`px-1.5 py-1 transition-colors ${
                  idx > 0 ? 'border-l border-fc-divider' : ''
                } ${
                  playbackRate === spd
                    ? 'bg-[var(--fc-ui-primary)] text-white'
                    : 'text-fc-muted hover:bg-fc-workspace'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: 1-Touch Smart Answer Loop Buttons & Rapid Pinning [A - B] */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-fc-divider/80">
        <button
          type="button"
          onClick={startKeyLoop}
          title="Bật / tắt nghe lặp câu chứa đáp án (Phím L)"
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all ${
            isKeyLoopActive
              ? 'bg-fc-primary text-white border-fc-hover shadow-xs ring-2 ring-fc-selected-border/60'
              : 'bg-fc-selected text-fc-pressed border-fc-selected-border hover:bg-fc-selected'
          }`}
        >
          <span>
            {isCoSittingMode
              ? '🔁 Lặp đoạn trọng tâm'
              : '🔁 Nghe lặp câu chứa đáp án'}
          </span>
          {isKeyLoopActive && loopCount > 0 ? (
            <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] font-extrabold tabular-nums">
              Vòng lặp #{loopCount}
            </span>
          ) : null}
        </button>

        {/* Part 2 Special: Question Stem + Correct Answer */}
        {part === 2 && estimated.stemRange && activeKeyWindow ? (
          <button
            type="button"
            onClick={startStemAndKeyLoop}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
              loopMode === 'stem_and_key'
                ? 'bg-fc-primary text-white border-fc-hover shadow-xs'
                : 'bg-white text-fc-pressed border-fc-selected-border hover:bg-fc-selected'
            }`}
          >
            <span>🔁 Câu hỏi + Đáp án</span>
            {loopMode === 'stem_and_key' && loopCount > 0 ? (
              <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] tabular-nums">
                #{loopCount}
              </span>
            ) : null}
          </button>
        ) : null}

        {/* Student Chosen Trap Option Comparison (Hidden during Co-Sitting Mode) */}
        {!isCoSittingMode && estimated.distractorRange ? (
          <button
            type="button"
            onClick={startDistractorLoop}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
              loopMode === 'distractor_chosen'
                ? 'bg-fc-pending text-white border-fc-pending shadow-xs'
                : 'bg-white text-fc-pending border-fc-pending/30 hover:bg-fc-pending-bg'
            }`}
          >
            <span>Lặp câu bẫy HS chọn</span>
          </button>
        ) : null}

        {loopMode !== 'off' ? (
          <button
            type="button"
            onClick={stopLoop}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-fc-workspace hover:bg-fc-divider text-fc-text border border-fc-divider transition-colors"
          >
            <span>✕ Tắt lặp</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={handlePlayFromStart}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-fc-workspace text-fc-text border border-fc-divider transition-colors"
        >
          <RotateCw className="w-3 h-3" aria-hidden="true" />
          <span>Nghe từ đầu</span>
        </button>

        {isBreathingPause ? (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold bg-fc-selected text-fc-pressed animate-pulse">
            Nghỉ 0.6s...
          </span>
        ) : null}

        {isCoSittingMode ? (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold bg-fc-workspace text-fc-muted border border-fc-divider ml-auto">
            <EyeOff className="w-3 h-3" aria-hidden="true" />
            <span>Đang ẩn đáp án</span>
          </span>
        ) : null}
      </div>

      {/* Row 3: Quick Part Jumpers + Rapid Manual A-B Pinning & ±0.5s Nudges */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          {estimated.quickJumps.map((jmp) => (
            <button
              key={jmp.key}
              type="button"
              onClick={() => handleQuickJump(jmp.startSec)}
              title={`Nhảy tới ${jmp.label} (${formatClock(jmp.startSec, true)})`}
              className="px-2 py-0.5 rounded-lg bg-white border border-fc-divider hover:border-fc-primary hover:text-fc-pressed font-bold text-fc-text transition-colors"
            >
              {jmp.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={handlePinStartA}
            title="Chốt điểm đầu A tại giây đang phát (Phím [)"
            className="px-2 py-0.5 rounded-lg bg-white border border-fc-selected-border hover:bg-fc-selected font-bold text-fc-pressed transition-colors"
          >
            [ Đặt đầu A
          </button>
          <button
            type="button"
            onClick={handlePinEndB}
            title="Chốt điểm cuối B tại giây đang phát và bật lặp ngay (Phím ])"
            className="px-2 py-0.5 rounded-lg bg-white border border-fc-success/30 hover:bg-fc-success-bg font-bold text-fc-success-ink transition-colors"
          >
            Đặt cuối B ]
          </button>

          <span className="text-fc-selected-border mx-0.5">|</span>

          <button
            type="button"
            onClick={() => handleNudgeBound('start', -0.5)}
            className="px-1.5 py-0.5 rounded bg-white border border-fc-divider hover:bg-fc-workspace font-semibold text-fc-text tabular-nums"
            title="Mở rộng điểm đầu A lùi 0.5s"
          >
            A -0.5s
          </button>
          <button
            type="button"
            onClick={() => handleNudgeBound('start', 0.5)}
            className="px-1.5 py-0.5 rounded bg-white border border-fc-divider hover:bg-fc-workspace font-semibold text-fc-text tabular-nums"
            title="Thu gọn điểm đầu A tiến 0.5s"
          >
            A +0.5s
          </button>
          <button
            type="button"
            onClick={() => handleNudgeBound('end', -0.5)}
            className="px-1.5 py-0.5 rounded bg-white border border-fc-divider hover:bg-fc-workspace font-semibold text-fc-text tabular-nums"
            title="Thu gọn điểm cuối B lùi 0.5s"
          >
            B -0.5s
          </button>
          <button
            type="button"
            onClick={() => handleNudgeBound('end', 0.5)}
            className="px-1.5 py-0.5 rounded bg-white border border-fc-divider hover:bg-fc-workspace font-semibold text-fc-text tabular-nums"
            title="Nới rộng điểm cuối B thêm 0.5s"
          >
            B +0.5s
          </button>
        </div>
      </div>

      {/* Footer Info: Saved Marker Status + Exact A-B Range + Source Label */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-fc-muted">
        <span className="inline-flex items-center gap-1.5 truncate">
          <Volume2 className="w-3 h-3 text-[var(--fc-ui-primary)] shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
          {activeKeyWindow ? (
            <span
              data-testid="loop-range-readout"
              className="px-1.5 py-0.2 rounded bg-fc-workspace text-fc-text font-bold tabular-nums shrink-0"
            >
              A: {formatClock(activeKeyWindow.startSec, true)} — B:{' '}
              {formatClock(activeKeyWindow.endSec, true)}
            </span>
          ) : null}
        </span>

        <div className="flex items-center gap-2 shrink-0">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1 text-fc-success-ink font-bold">
              <span>✓ Đã nhớ mốc câu đáp án</span>
              <button
                type="button"
                onClick={handleResetSavedRange}
                className="ml-1 text-[10px] underline text-fc-muted hover:text-fc-text font-medium"
                title="Xóa mốc tùy chỉnh để dùng lại ước lượng tự động"
              >
                Mặc định
              </button>
            </span>
          ) : null}
          {loadError ? (
            <span className="inline-flex items-center gap-1 text-fc-error font-semibold">
              <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>{loadError}</span>
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
};
