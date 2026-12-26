import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Headphones,
  Pause,
  Play,
  RotateCcw,
  Square,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ReadingActivityRecord,
  TrueFalseItem,
  TrueFalsePayload,
} from '../../types/reading';
import { resolveAudioUrl } from '../../services/audioUrlService';
import {
  buildSameOriginAudioProxyUrl,
  getInitialPlayableAudioUrl,
  isGitHubReleaseDownloadUrl,
  recoverPlayableAudioSrc,
} from '../../utils/audioPlaybackHelper';
import { resolveTrueFalseItemReview } from '../../utils/readingEngine';
import {
  LISTENING_TF_SPEED_OPTIONS,
  computeTrueFalseReviewScore,
  countTrueFalseAnswered,
  formatClockSec,
  formatSpeedLabel,
  groupTrueFalseItemsBySpeaker,
  hasEvidenceWindow,
  nextKeyboardTrueFalseIndex,
  readStoredListenCount,
  shouldRevealTranscriptAfterEvidencePlay,
  validateAudioMaxPlays,
  writeStoredListenCount,
} from '../../utils/listeningTrueFalseTemplate';
import './listeningTrueFalse.css';

export interface ListeningTrueFalseTemplateProps {
  activity: ReadingActivityRecord;
  mode: 'taking' | 'review' | 'preview' | 'key_editor';
  answers: Record<string, boolean>;
  onChangeAnswers?: (next: Record<string, boolean>) => void;
  falseReasons?: Record<string, string>;
  onChangeFalseReasons?: (next: Record<string, string>) => void;
  studentId?: string | null;
  showTeacherSamples?: boolean;
  showExplanations?: boolean;
  labelMap?: ReadonlyMap<string, string>;
  page?: number;
  getNavAnchorProps?: (itemId: string) => Record<string, unknown>;
}

interface ActiveEvidenceState {
  itemId: string;
  label: string;
  startSec: number;
  endSec: number;
}

export const ListeningTrueFalseTemplate: React.FC<ListeningTrueFalseTemplateProps> = ({
  activity,
  mode,
  answers,
  onChangeAnswers,
  falseReasons = {},
  onChangeFalseReasons,
  studentId = null,
  showTeacherSamples = false,
  showExplanations = true,
  labelMap,
  page,
  getNavAnchorProps,
}) => {
  const payload = activity.payload as TrueFalsePayload & {
    audio_url?: string | null;
    audio_label?: string | null;
    audio_max_plays?: number | null;
  };
  const items = payload.items ?? [];
  const requireFalseReason = Boolean(payload.require_false_reason);
  const rawAudioUrl = payload.audio_url?.trim() || '';
  const resolvedAudioUrl = useMemo(
    () => (rawAudioUrl ? resolveAudioUrl(rawAudioUrl) ?? rawAudioUrl : ''),
    [rawAudioUrl]
  );
  const audioLabel = payload.audio_label?.trim() || 'Audio bài nghe True / False';
  const maxPlays = validateAudioMaxPlays(payload.audio_max_plays);
  const isInteractive = mode === 'taking' && Boolean(onChangeAnswers);
  const isReview = mode === 'review' || mode === 'preview' || showTeacherSamples;
  const keyMap = useMemo(
    () =>
      activity.answer_key &&
      !Array.isArray(activity.answer_key) &&
      typeof activity.answer_key === 'object'
        ? (activity.answer_key as Record<string, boolean>)
        : {},
    [activity.answer_key]
  );

  // --- Audio player state ---
  const initialAudioSrc = useMemo(
    () => (resolvedAudioUrl ? getInitialPlayableAudioUrl(resolvedAudioUrl) : ''),
    [resolvedAudioUrl]
  );
  const initialRecoveryStage = useMemo(() => {
    if (!resolvedAudioUrl || !isGitHubReleaseDownloadUrl(resolvedAudioUrl)) return 0;
    if (initialAudioSrc === resolvedAudioUrl) return 0;
    return initialAudioSrc === buildSameOriginAudioProxyUrl(resolvedAudioUrl) ? 1 : 2;
  }, [initialAudioSrc, resolvedAudioUrl]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeSrc, setActiveSrc] = useState<string>(initialAudioSrc);
  const recoveryStageRef = useRef(initialRecoveryStage);
  const objectUrlRef = useRef<string | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [listenCount, setListenCount] = useState<number>(() =>
    maxPlays ? readStoredListenCount(activity.id, studentId) : 0
  );
  const hasCountedCurrentRunRef = useRef(false);
  const [activeEvidence, setActiveEvidence] = useState<ActiveEvidenceState | null>(null);
  const activeEvidenceRef = useRef<ActiveEvidenceState | null>(null);
  activeEvidenceRef.current = activeEvidence;
  const [evidencePlayCounts, setEvidencePlayCounts] = useState<Record<string, number>>({});
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);

  const revokeObjectUrl = () => {
    if (objectUrlRef.current) {
      try {
        URL.revokeObjectURL(objectUrlRef.current);
      } catch {
        // ignore
      }
      objectUrlRef.current = null;
    }
  };

  useEffect(() => {
    revokeObjectUrl();
    recoveryStageRef.current = initialRecoveryStage;
    setRecovering(false);
    setAudioError('');
    setActiveSrc(initialAudioSrc);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setActiveEvidence(null);
    hasCountedCurrentRunRef.current = false;
    return () => {
      revokeObjectUrl();
    };
  }, [initialAudioSrc, initialRecoveryStage, resolvedAudioUrl]);

  useEffect(() => {
    if (!maxPlays) return;
    setListenCount(readStoredListenCount(activity.id, studentId));
  }, [activity.id, maxPlays, studentId]);

  const tryRecoverAudio = useCallback(async () => {
    if (!resolvedAudioUrl) return;
    const maxStage = isGitHubReleaseDownloadUrl(resolvedAudioUrl) ? 3 : 2;
    if (recoveryStageRef.current >= maxStage) {
      setAudioError('Không thể phát trực tiếp audio bài nghe này.');
      return;
    }
    setRecovering(true);
    setAudioError('');
    try {
      const recovered = await recoverPlayableAudioSrc(
        resolvedAudioUrl,
        recoveryStageRef.current
      );
      if (!recovered) {
        recoveryStageRef.current = maxStage;
        setAudioError('Không thể phát trực tiếp audio bài nghe này.');
        return;
      }
      recoveryStageRef.current = recovered.stage;
      revokeObjectUrl();
      if (recovered.isObjectUrl) objectUrlRef.current = recovered.src;
      setActiveSrc(recovered.src);
    } finally {
      setRecovering(false);
    }
  }, [resolvedAudioUrl]);

  const isLimitEnforced = mode === 'taking' && maxPlays !== null;
  const isPlayExhausted =
    isLimitEnforced &&
    listenCount >= (maxPlays ?? 0) &&
    !hasCountedCurrentRunRef.current &&
    !isPlaying;

  // High-precision auto-stop monitor when playing an evidence segment
  useEffect(() => {
    if (!isPlaying || !activeEvidence) return;
    const id = window.setInterval(() => {
      const el = audioRef.current;
      const seg = activeEvidenceRef.current;
      if (!el || !seg) return;
      if (el.currentTime >= seg.endSec) {
        el.pause();
        el.currentTime = seg.endSec;
        setCurrentTime(seg.endSec);
        setIsPlaying(false);
        setActiveEvidence(null);
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [isPlaying, activeEvidence]);

  const recordFullPlayIfNeeded = () => {
    if (!isLimitEnforced || maxPlays === null) return;
    if (hasCountedCurrentRunRef.current) return;
    hasCountedCurrentRunRef.current = true;
    setListenCount((prev) => {
      const next = prev + 1;
      writeStoredListenCount(activity.id, next, studentId);
      return next;
    });
  };

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el || !activeSrc) return;
    setAudioError('');
    if (!el.paused) {
      el.pause();
      setIsPlaying(false);
      return;
    }
    if (isPlayExhausted) return;
    // Clear evidence segment when manually hitting main Play
    if (activeEvidenceRef.current && el.currentTime >= activeEvidenceRef.current.endSec - 0.1) {
      setActiveEvidence(null);
    }
    if (duration > 0 && el.currentTime >= duration - 0.15) {
      el.currentTime = 0;
      hasCountedCurrentRunRef.current = false;
    }
    el.playbackRate = playbackRate;
    try {
      await el.play();
      recordFullPlayIfNeeded();
      setIsPlaying(true);
    } catch {
      setAudioError('Không thể bắt đầu phát audio. Vui lòng thử bấm lại.');
    }
  };

  const handleRewind5s = () => {
    const el = audioRef.current;
    if (!el) return;
    const target = Math.max(0, el.currentTime - 5);
    el.currentTime = target;
    setCurrentTime(target);
  };

  const handleSeek = (nextTime: number) => {
    const el = audioRef.current;
    if (!el || !Number.isFinite(nextTime)) return;
    const clamped = Math.max(0, Math.min(duration || nextTime, nextTime));
    el.currentTime = clamped;
    setCurrentTime(clamped);
    if (activeEvidenceRef.current) {
      if (clamped < activeEvidenceRef.current.startSec || clamped > activeEvidenceRef.current.endSec) {
        setActiveEvidence(null);
      }
    }
  };

  const handleSpeedChange = (nextRate: number) => {
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const handleReplayEvidence = async (item: TrueFalseItem, label: string) => {
    // Always increment evidence play count so 2nd play reveals transcript
    setEvidencePlayCounts((prev) => ({
      ...prev,
      [item.id]: (prev[item.id] ?? 0) + 1,
    }));

    if (!hasEvidenceWindow(item) || !audioRef.current || !activeSrc) return;
    const startSec = item.evidenceStartSec as number;
    const endSec = item.evidenceEndSec as number;
    const el = audioRef.current;

    // Toggle stop if user taps the exact currently playing evidence clip
    if (activeEvidenceRef.current?.itemId === item.id && !el.paused) {
      el.pause();
      setIsPlaying(false);
      setActiveEvidence(null);
      return;
    }

    const seg: ActiveEvidenceState = {
      itemId: item.id,
      label: `Câu ${label}`,
      startSec,
      endSec,
    };
    setActiveEvidence(seg);
    setAudioError('');
    el.playbackRate = playbackRate;

    const seekAndPlay = async () => {
      try {
        el.currentTime = startSec;
      } catch {
        // ignore if media not yet seekable
      }
      setCurrentTime(startSec);
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setAudioError('Không thể phát đoạn bằng chứng. Bấm Play trên thanh audio để thử lại.');
      }
    };

    if (el.readyState < 1) {
      el.addEventListener(
        'loadedmetadata',
        () => {
          void seekAndPlay();
        },
        { once: true }
      );
      el.load();
      return;
    }

    await seekAndPlay();
  };

  const handleStopEvidence = () => {
    const el = audioRef.current;
    if (el && !el.paused) el.pause();
    setIsPlaying(false);
    setActiveEvidence(null);
  };

  // --- Grouping & Progress ---
  const { hasSpeakerGroups, groups } = useMemo(
    () => groupTrueFalseItemsBySpeaker(items, labelMap),
    [items, labelMap]
  );
  const progress = useMemo(
    () => countTrueFalseAnswered(items, answers),
    [items, answers]
  );
  const reviewSummary = useMemo(
    () => (isReview ? computeTrueFalseReviewScore(items, answers, keyMap) : null),
    [isReview, items, answers, keyMap]
  );
  const missingFalseReasonsCount = useMemo(() => {
    if (!requireFalseReason || !isInteractive) return 0;
    return items.filter(
      (it) => answers[it.id] === false && !(falseReasons[it.id]?.trim())
    ).length;
  }, [answers, falseReasons, isInteractive, items, requireFalseReason]);

  const setChoice = useCallback(
    (itemId: string, val: boolean) => {
      if (!isInteractive || !onChangeAnswers) return;
      onChangeAnswers({ ...answers, [itemId]: val });
    },
    [answers, isInteractive, onChangeAnswers]
  );

  const setReason = useCallback(
    (itemId: string, text: string) => {
      if (!isInteractive || !onChangeFalseReasons) return;
      onChangeFalseReasons({ ...falseReasons, [itemId]: text });
    },
    [falseReasons, isInteractive, onChangeFalseReasons]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, globalIdx: number, itemId: string) => {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase();
    const isTypingTarget =
      tag === 'input' ||
      tag === 'textarea' ||
      tag === 'select' ||
      Boolean(target?.isContentEditable);
    if (isTypingTarget) return;

    const lower = e.key.toLowerCase();
    if (isInteractive && (lower === 't' || lower === 'f')) {
      e.preventDefault();
      setChoice(itemId, lower === 't');
      return;
    }

    const nextIdx = nextKeyboardTrueFalseIndex(globalIdx, e.key, items.length);
    if (nextIdx !== null) {
      e.preventDefault();
      setFocusedIndex(nextIdx);
      const nextEl = rowRefs.current[nextIdx];
      nextEl?.focus();
      nextEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const evidenceStartPct =
    activeEvidence && duration > 0
      ? Math.max(0, Math.min(100, (activeEvidence.startSec / duration) * 100))
      : 0;
  const evidenceWidthPct =
    activeEvidence && duration > 0
      ? Math.max(
          2,
          Math.min(100 - evidenceStartPct, ((activeEvidence.endSec - activeEvidence.startSec) / duration) * 100)
        )
      : 0;

  return (
    <div className="ltf-root" data-testid="listening-tf-template">
      {/* 1. Sticky Audio Player */}
      {resolvedAudioUrl ? (
        <div className="ltf-player-anchor">
          <div
            className="ltf-player"
            data-testid="listening-tf-sticky-player"
            role="region"
            aria-label="Trình phát audio bài nghe"
          >
            <audio
              key={activeSrc}
              ref={audioRef}
              src={activeSrc}
              preload="metadata"
              onLoadedMetadata={(e) => {
                setAudioError('');
                setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0);
                e.currentTarget.playbackRate = playbackRate;
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                const seg = activeEvidenceRef.current;
                if (seg && t >= seg.endSec) {
                  e.currentTarget.pause();
                  e.currentTarget.currentTime = seg.endSec;
                  setCurrentTime(seg.endSec);
                  setIsPlaying(false);
                  setActiveEvidence(null);
                  return;
                }
                setCurrentTime(t);
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => {
                setIsPlaying(false);
                setActiveEvidence(null);
                hasCountedCurrentRunRef.current = false;
              }}
              onError={() => {
                void tryRecoverAudio();
              }}
              className="hidden"
            />

            <div className="ltf-player-top">
              <div className="ltf-player-label">
                <Headphones className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{audioLabel}</span>
              </div>

              {maxPlays !== null ? (
                <span
                  className="ltf-play-badge"
                  data-testid="listening-tf-play-counter"
                  data-state={
                    !isLimitEnforced
                      ? 'unlocked'
                      : isPlayExhausted
                        ? 'exhausted'
                        : 'counting'
                  }
                >
                  {!isLimitEnforced
                    ? `Xem lại · Mở không giới hạn`
                    : isPlayExhausted
                      ? `Hết lượt nghe (${Math.min(listenCount, maxPlays)}/${maxPlays})`
                      : `Lượt nghe: ${Math.min(listenCount, maxPlays)}/${maxPlays}`}
                </span>
              ) : null}
            </div>

            <div className="ltf-player-controls">
              <button
                type="button"
                className="ltf-btn-play"
                data-testid="listening-tf-play-toggle"
                onClick={() => void handleTogglePlay()}
                disabled={!activeSrc || isPlayExhausted}
                aria-label={isPlaying ? 'Tạm dừng audio' : 'Phát audio'}
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                className="ltf-btn-rewind"
                data-testid="listening-tf-rewind-btn"
                onClick={handleRewind5s}
                disabled={!activeSrc}
                aria-label="Lùi lại 5 giây"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>-5s</span>
              </button>

              <div className="ltf-track-wrap">
                <div className="ltf-track">
                  <div className="ltf-track-bg">
                    {activeEvidence && duration > 0 ? (
                      <span
                        className="ltf-track-segment"
                        style={{
                          left: `${evidenceStartPct}%`,
                          width: `${evidenceWidthPct}%`,
                        }}
                      />
                    ) : null}
                    <span
                      className="ltf-track-fill"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={duration > 0 ? duration : 1}
                    step={0.1}
                    value={Math.min(currentTime, duration > 0 ? duration : 1)}
                    onChange={(e) => handleSeek(Number(e.target.value))}
                    disabled={!activeSrc || duration <= 0}
                    aria-label="Tua thời gian audio"
                    className="ltf-range-input"
                  />
                </div>
                <span className="ltf-clock">
                  {formatClockSec(currentTime)} / {formatClockSec(duration)}
                </span>
              </div>

              <div
                className="ltf-speed-group"
                role="group"
                aria-label="Tốc độ phát audio"
              >
                {LISTENING_TF_SPEED_OPTIONS.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    data-testid={`listening-tf-speed-${rate}`}
                    aria-pressed={playbackRate === rate}
                    onClick={() => handleSpeedChange(rate)}
                    className="ltf-speed-btn"
                  >
                    {formatSpeedLabel(rate)}
                  </button>
                ))}
              </div>
            </div>

            {activeEvidence ? (
              <div className="ltf-evidence-banner" data-testid="listening-tf-evidence-banner">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    Đang phát bằng chứng {activeEvidence.label} ({formatClockSec(activeEvidence.startSec)} – {formatClockSec(activeEvidence.endSec)})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleStopEvidence}
                  className="inline-flex items-center gap-1 font-bold hover:underline shrink-0"
                >
                  <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                  <span>Dừng</span>
                </button>
              </div>
            ) : null}

            {recovering ? (
              <div className="text-xs font-semibold text-[var(--fc-study-pending)]">
                Đang tối ưu luồng phát bài nghe...
              </div>
            ) : audioError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[var(--fc-study-error)]">
                <span>{audioError}</span>
                <button
                  type="button"
                  onClick={() => {
                    recoveryStageRef.current = 0;
                    setAudioError('');
                    void tryRecoverAudio();
                  }}
                  className="px-2.5 py-1 rounded-md bg-[var(--fc-study-pending)] text-white font-bold"
                >
                  Thử lại
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Progress readout (Taking) OR Score Summary (Review) */}
      {isReview && reviewSummary ? (
        <div className="ltf-review-summary" data-testid="listening-tf-review-summary">
          <div className="ltf-review-score">
            {reviewSummary.hasKey ? (
              <>
                <strong>
                  {reviewSummary.correct}/{reviewSummary.total}
                </strong>
                <span>câu đúng</span>
              </>
            ) : (
              <span>Đã hoàn thành {progress.answered}/{progress.total} câu</span>
            )}
          </div>
          {reviewSummary.hasKey ? (
            <div className="ltf-review-chips">
              <span className="ltf-chip" data-tone="success">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                {reviewSummary.correct} đúng
              </span>
              {reviewSummary.wrong > 0 ? (
                <span className="ltf-chip" data-tone="error">
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  {reviewSummary.wrong} sai
                </span>
              ) : null}
              {reviewSummary.unanswered > 0 ? (
                <span className="ltf-chip" data-tone="pending">
                  {reviewSummary.unanswered} bỏ trống
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="ltf-status-bar" data-testid="listening-tf-progress-bar">
          <div className="ltf-progress-wrap">
            <span>
              Đã chọn {progress.answered}/{progress.total} câu
            </span>
            <span
              className="ltf-progress-meter"
              data-complete={progress.complete}
              aria-hidden="true"
            >
              <span style={{ width: `${progress.percent}%` }} />
            </span>
            {missingFalseReasonsCount > 0 ? (
              <span className="text-xs font-semibold text-[var(--fc-study-error)]">
                · Còn {missingFalseReasonsCount} lý do False
              </span>
            ) : null}
          </div>
          {isInteractive ? (
            <div className="ltf-kbd-hint" aria-hidden="true">
              <span>Phím tắt:</span>
              <span className="ltf-kbd">T</span>
              <span className="ltf-kbd">F</span>
              <span className="ltf-kbd">↑</span>
              <span className="ltf-kbd">↓</span>
            </div>
          ) : null}
        </div>
      )}

      {/* 2. Speaker-Grouped True / False Rows */}
      <div className="ltf-groups">
        {groups.map((group, groupIdx) => {
          const accent = hasSpeakerGroups ? String(groupIdx % 3) : 'none';
          return (
            <section
              key={group.key}
              className="ltf-speaker-group"
              data-accent={accent}
              data-testid={hasSpeakerGroups ? 'listening-tf-speaker-group' : undefined}
              aria-label={group.speaker ? `${group.speaker}, câu ${group.rangeLabel}` : undefined}
            >
              {hasSpeakerGroups && group.speaker ? (
                <div className="ltf-speaker-head">
                  <span className="ltf-speaker-badge">
                    <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{group.speaker}</span>
                  </span>
                  <span className="ltf-speaker-range">Câu {group.rangeLabel}</span>
                </div>
              ) : null}

              <div className="ltf-row-list">
                {group.entries.map(({ item, globalIndex, numberLabel }) => {
                  const review = resolveTrueFalseItemReview(answers[item.id], keyMap[item.id]);
                  const picked = review.studentAnswer;
                  const reasonVal = falseReasons[item.id] ?? '';
                  const isReasonOpen = requireFalseReason && isInteractive && picked === false;
                  const anchorProps = getNavAnchorProps ? getNavAnchorProps(item.id) : {};
                  const evidencePlays = evidencePlayCounts[item.id] ?? 0;
                  const hasClip = hasEvidenceWindow(item) && Boolean(resolvedAudioUrl);
                  const hasTranscript = Boolean(item.transcript?.trim());
                  const canShowTranscript =
                    hasTranscript && shouldRevealTranscriptAfterEvidencePlay(evidencePlays);
                  const isClipPlaying = activeEvidence?.itemId === item.id && isPlaying;
                  const explanationText = activity.item_explanations?.[item.id]?.trim();
                  const isWrongOrMissed = isReview && review.hasKey && !review.isCorrect;

                  return (
                    <div
                      key={item.id}
                      {...anchorProps}
                      ref={(el) => {
                        rowRefs.current[globalIndex] = el;
                      }}
                      tabIndex={0}
                      data-ltf-row={item.id}
                      data-answered={typeof picked === 'boolean'}
                      data-focused={focusedIndex === globalIndex || undefined}
                      data-page-hidden={
                        page !== undefined && Math.floor(globalIndex / 3) !== page
                          ? true
                          : undefined
                      }
                      data-review={
                        isReview && review.hasKey ? review.status : undefined
                      }
                      onFocus={() => setFocusedIndex(globalIndex)}
                      onKeyDown={(e) => handleKeyDown(e, globalIndex, item.id)}
                      className="ltf-row"
                    >
                      <div className="ltf-row-main">
                        <div className="ltf-statement">
                          <span className="ltf-num">{numberLabel}</span>
                          <span>{item.text}</span>
                        </div>

                        <div className="ltf-pills" role="group" aria-label={`Chọn True hoặc False cho câu ${numberLabel}`}>
                          {(
                            [
                              [true, 'True'],
                              [false, 'False'],
                            ] as const
                          ).map(([boolVal, label]) => {
                            const isPickedBtn = picked === boolVal;
                            const isCorrectBtn = review.hasKey && review.correctAnswer === boolVal;
                            let reviewState: string | undefined;
                            if (isReview && review.hasKey) {
                              if (isPickedBtn && review.isCorrect) reviewState = 'correct-pick';
                              else if (isPickedBtn && !review.isCorrect) reviewState = 'wrong-pick';
                              else if (isCorrectBtn && !review.isCorrect) reviewState = 'correct-answer';
                              else reviewState = 'muted';
                            }

                            return (
                              <button
                                key={label}
                                type="button"
                                disabled={!isInteractive}
                                aria-pressed={isPickedBtn}
                                data-value={String(boolVal)}
                                data-selected={isPickedBtn && !isReview}
                                data-review-state={reviewState}
                                data-testid={`listening-tf-choice-${item.id}-${label.toLowerCase()}`}
                                onClick={() => {
                                  setFocusedIndex(globalIndex);
                                  setChoice(item.id, boolVal);
                                }}
                                className="ltf-pill"
                              >
                                {isReview && review.hasKey && isCorrectBtn ? (
                                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                ) : isReview && review.hasKey && isPickedBtn && !review.isCorrect ? (
                                  <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                ) : isPickedBtn && !isReview ? (
                                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                ) : null}
                                <span>{label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 4. Anti-guess 50/50 smooth slide-down reason input (taking mode) */}
                      {requireFalseReason && isInteractive ? (
                        <div
                          className="ltf-reason-collapse"
                          data-open={isReasonOpen}
                          aria-hidden={!isReasonOpen}
                        >
                          <div className="ltf-reason-inner">
                            <div className="ltf-reason-box">
                              <label
                                htmlFor={`ltf-reason-${activity.id}-${item.id}`}
                                className="ltf-reason-label"
                              >
                                Vì sao câu này sai? / Sửa lại cho đúng (1 dòng ngắn)
                              </label>
                              <input
                                id={`ltf-reason-${activity.id}-${item.id}`}
                                type="text"
                                tabIndex={isReasonOpen ? 0 : -1}
                                value={reasonVal}
                                data-testid={`listening-tf-reason-${item.id}`}
                                onChange={(e) => setReason(item.id, e.target.value)}
                                placeholder="VD: Không phải Thứ 2 mà là Thứ 4..."
                                className="ltf-reason-input"
                              />
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {/* 5. Review details + evidence replay + 2nd-play transcript reveal */}
                      {isReview ? (
                        <div className="ltf-review-meta">
                          <div className="ltf-review-badges">
                            <span
                              className="ltf-chip"
                              data-tone={
                                review.status === 'correct'
                                  ? 'success'
                                  : review.status === 'wrong'
                                    ? 'error'
                                    : 'pending'
                              }
                            >
                              {review.status === 'correct'
                                ? `Đúng · ${review.studentLabel}`
                                : review.status === 'wrong'
                                  ? `Em chọn ${review.studentLabel}`
                                  : review.status === 'unanswered'
                                    ? 'Bỏ trống'
                                    : review.studentLabel}
                            </span>
                            {review.hasKey && !review.isCorrect && review.correctLabel ? (
                              <span className="ltf-chip" data-tone="success">
                                Đáp án: {review.correctLabel}
                              </span>
                            ) : null}
                          </div>

                          {reasonVal.trim() ? (
                            <div className="ltf-student-reason-note">
                              <strong className="text-[var(--fc-ui-muted)] mr-1.5">
                                {showTeacherSamples ? 'Giải thích của HS:' : 'Em sửa lại:'}
                              </strong>
                              <span>{reasonVal.trim()}</span>
                            </div>
                          ) : null}

                          {isWrongOrMissed && (hasClip || hasTranscript) ? (
                            <div className="ltf-evidence-row">
                              <button
                                type="button"
                                data-playing={isClipPlaying}
                                data-testid={`listening-tf-evidence-btn-${item.id}`}
                                onClick={() => void handleReplayEvidence(item, numberLabel)}
                                className="ltf-btn-evidence"
                              >
                                {isClipPlaying ? (
                                  <Square className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                                ) : (
                                  <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                                )}
                                <span>
                                  {isClipPlaying
                                    ? 'Dừng đoạn bằng chứng'
                                    : hasClip
                                      ? `Nghe lại đoạn bằng chứng (${formatClockSec(item.evidenceStartSec)}–${formatClockSec(item.evidenceEndSec)})`
                                      : evidencePlays === 0
                                        ? 'Mở gợi ý transcript (bấm 2 lần)'
                                        : evidencePlays === 1
                                          ? 'Bấm lần 2 để hiện transcript'
                                          : 'Transcript đã mở'}
                                </span>
                              </button>

                              {hasTranscript && !canShowTranscript ? (
                                <span className="ltf-evidence-hint">
                                  {evidencePlays === 0
                                    ? 'Nghe lần 2 để mở câu transcript'
                                    : 'Nghe thêm 1 lần nữa để mở transcript'}
                                </span>
                              ) : null}
                            </div>
                          ) : null}

                          {isWrongOrMissed && canShowTranscript ? (
                            <div
                              className="ltf-transcript-box"
                              data-testid={`listening-tf-transcript-${item.id}`}
                            >
                              <div className="ltf-transcript-label">
                                <Volume2 className="w-3 h-3" aria-hidden="true" />
                                <span>Transcript bằng chứng</span>
                              </div>
                              <p>“{item.transcript?.trim()}”</p>
                            </div>
                          ) : null}

                          {(showExplanations || showTeacherSamples) && explanationText ? (
                            <div className="ltf-explanation-box">
                              Giải thích: {explanationText}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
