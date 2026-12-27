import { TimedTranscript } from './TimedTranscript';
import type { ListeningCue } from '../../utils/listeningCues';
import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Lock, Pause, Play, RotateCcw, Volume2 } from 'lucide-react';
import { usePlayableAudioSrc } from '../../hooks/usePlayableAudioSrc';

interface AudioEvidenceMarker {
  label: string;
  startSec: number;
  endSec?: number;
  startRatio?: number;
  endRatio?: number;
  isWrong?: boolean;
}

interface AudioPlayerProps {
  audioUrl: string;
  replayCount: number;
  maxReplays?: number | null;
  onIncrementReplay: () => void;
  /** Thông báo ngay khi audio hiện tại (N) đã sẵn sàng phát để hàng đợi tải trước N+1/N+2 */
  onAudioReady?: (audioUrl: string) => void;
  /** Chế độ xem lại sau khi đã nộp bài: mở khóa tua/nghe lại không giới hạn */
  reviewMode?: boolean;
  /** Mốc thời gian bằng chứng cho chế độ chữa bài */
  evidenceStartSec?: number | null;
  evidenceEndSec?: number | null;
  evidenceStartRatio?: number | null;
  evidenceEndRatio?: number | null;
  evidenceLabel?: string | null;
  markers?: AudioEvidenceMarker[];
  reviewCues?: ListeningCue[];
}

type PlayStatus = 'idle' | 'playing' | 'ended';

function formatAudioClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const AudioPlayer: React.FC<AudioPlayerProps> = ({
  audioUrl,
  replayCount,
  maxReplays = null,
  onIncrementReplay,
  onAudioReady,
  reviewMode = false,
  evidenceStartSec = null,
  evidenceEndSec = null,
  evidenceStartRatio = null,
  evidenceEndRatio = null,
  evidenceLabel = null,
  markers = [],
  reviewCues = [],
}) => {
  const isTts = audioUrl.startsWith('tts://');
  const { activeSrc, advanceOnError, resetFallback } = usePlayableAudioSrc(
    isTts ? '' : audioUrl
  );
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const readyNotifiedUrlRef = useRef<string | null>(null);
  const onAudioReadyRef = useRef(onAudioReady);
  onAudioReadyRef.current = onAudioReady;
  const [playStatus, setPlayStatus] = useState<PlayStatus>('idle');
  const [hasStartedOnce, setHasStartedOnce] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<0.75 | 1 | 1.25>(1);
  const [durationSec, setDurationSec] = useState(0);
  const [playError, setPlayError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const timerRef = useRef<number | null>(null);

  const notifyReadyOnce = (url: string) => {
    if (readyNotifiedUrlRef.current === url) return;
    readyNotifiedUrlRef.current = url;
    onAudioReadyRef.current?.(url);
  };

  const hasLimit = typeof maxReplays === 'number' && maxReplays >= 0;
  const remainingReplays = hasLimit ? Math.max(0, maxReplays - replayCount) : null;
  const isReplayExhausted = remainingReplays !== null && remainingReplays <= 0;

  // Khóa nút Play chính khi đang phát, khi đã phát hết (ended), hoặc khi đã hết lượt nghe
  const isPlayDisabled =
    playStatus === 'playing' ||
    playStatus === 'ended' ||
    hasStartedOnce ||
    (hasLimit && isReplayExhausted && hasStartedOnce);

  // Nút Nghe lại chỉ mở sau khi đã bấm Play ít nhất 1 lần và vẫn còn lượt nghe cho phép
  const isReplayDisabled = !hasStartedOnce || isReplayExhausted;

  useEffect(() => {
    setPlayStatus('idle');
    setProgress(0);
    setCurrentTimeSec(0);
    const cachedDuration = audioRef.current?.duration;
    setDurationSec(reviewMode && cachedDuration && Number.isFinite(cachedDuration) ? cachedDuration : 0);
    setHasStartedOnce(false);
    setPlayError(null);
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      if (!reviewMode && (isTts || audioRef.current.readyState >= 2)) {
        notifyReadyOnce(audioUrl);
      }
    } else if (!reviewMode && isTts) {
      notifyReadyOnce(audioUrl);
    }
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [audioUrl, isTts, reviewMode]);

  const stopTtsTimer = (nextStatus: PlayStatus) => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlayStatus(nextStatus);
  };

  const handleRetryAudio = () => {
    setPlayError(null);
    setPlayStatus('idle');
    setProgress(0);
    setCurrentTimeSec(0);
    resetFallback();
    setReloadNonce((n) => n + 1);
    const el = audioRef.current;
    if (el && !isTts) {
      el.load();
    }
  };

  const handleAudioMediaError = () => {
    if (!isTts && advanceOnError()) {
      setPlayError(null);
      setPlayStatus('idle');
      return;
    }
    setPlayError('Audio lỗi hoặc chưa tải được. Kiểm tra mạng rồi thử tải lại.');
    setPlayStatus('idle');
    notifyReadyOnce(audioUrl);
  };

  const playTts = (isReplay: boolean) => {
    if (isReplay && isReplayDisabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setPlayError('Trình duyệt không hỗ trợ đọc tự động TTS.');
      setPlayStatus('idle');
      return;
    }
    setPlayError(null);
    stopTtsTimer('playing');
    if (isReplay) onIncrementReplay();
    setHasStartedOnce(true);

    const text = audioUrl.replace(/^tts:\/\//, '');
    setPlayStatus('playing');
    setProgress(5);

    const estimatedMs = Math.max(3500, text.length * 60);
    const estimatedSec = Math.round(estimatedMs / 1000);
    const startTs = Date.now();
    setDurationSec(estimatedSec);
    setCurrentTimeSec(0);

    timerRef.current = window.setInterval(() => {
      const elapsedMs = Date.now() - startTs;
      const pct = Math.min(100, Math.round((elapsedMs / estimatedMs) * 100));
      setProgress(pct);
      setCurrentTimeSec(Math.min(estimatedSec, elapsedMs / 1000));
      if (pct >= 100) {
        setCurrentTimeSec(estimatedSec);
        stopTtsTimer('ended');
      }
    }, 200);

    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.rate = reviewMode ? playbackRate : 0.95;
      utter.onend = () => {
        setProgress(100);
        setCurrentTimeSec(estimatedSec);
        stopTtsTimer('ended');
      };
      utter.onerror = () => {
        setPlayError('Không thể phát audio TTS. Vui lòng thử lại.');
        stopTtsTimer('idle');
      };
      window.speechSynthesis.speak(utter);
    } catch {
      setPlayError('Không thể phát audio TTS. Vui lòng thử lại.');
      stopTtsTimer('idle');
    }
  };

  // Chỉ khóa Play và đánh dấu đã nghe khi audio thực sự phát thành công.
  const handleInitialPlay = () => {
    if (isPlayDisabled) return;
    if (isTts) {
      playTts(false);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    setPlayError(null);
    el.currentTime = 0;
    setPlayStatus('playing');
    void el.play().then(
      () => {
        setHasStartedOnce(true);
      },
      () => {
        setPlayStatus('idle');
        setPlayError('Không phát được audio. Kiểm tra mạng rồi bấm Thử tải lại (chưa mất lượt nghe).');
      }
    );
  };

  // Chỉ tăng replayCount khi el.play() thực sự thành công để không trừ lượt oan.
  const handleReplay = () => {
    if (isReplayDisabled) return;
    if (isTts) {
      playTts(true);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    setPlayError(null);
    el.pause();
    el.currentTime = 0;
    setProgress(0);
    setCurrentTimeSec(0);
    setPlayStatus('playing');
    void el.play().then(
      () => {
        onIncrementReplay();
        setHasStartedOnce(true);
      },
      () => {
        setPlayStatus('idle');
        setPlayError('Không phát được audio. Lượt nghe lại chưa bị trừ — vui lòng thử tải lại.');
      }
    );
  };

  const applyPlaybackRate = (rate: 0.75 | 1 | 1.25) => {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  };

  const seekAndPlay = (sec: number) => {
    const el = audioRef.current;
    if (!el || isTts) return;
    setPlayError(null);
    el.currentTime = Math.max(0, Number.isFinite(el.duration) ? Math.min(el.duration, sec) : sec);
    el.playbackRate = playbackRate;
    setPlayStatus('playing');
    void el.play().catch(() => {
      setPlayStatus('idle');
      setPlayError('Không phát được audio. Vui lòng thử tải lại.');
    });
  };

  if (reviewMode) {
    const resolvedBaseDur =
      durationSec > 0
        ? durationSec
        : Math.max(
            evidenceEndSec ?? 0,
            evidenceStartSec ? evidenceStartSec + 8 : 0,
            ...markers.map((m) => m.endSec ?? m.startSec + 4),
            18,
          );
    const resolvedMarkers = markers.map((m) => {
      const startSec =
        typeof m.startRatio === 'number' && Number.isFinite(m.startRatio)
          ? Math.max(0, Math.round(m.startRatio * resolvedBaseDur))
          : m.startSec;
      const endSec =
        typeof m.endRatio === 'number' && Number.isFinite(m.endRatio)
          ? Math.max(startSec + 2, Math.round(m.endRatio * resolvedBaseDur))
          : m.endSec;
      return { ...m, startSec, endSec };
    });
    const effEvidenceStart =
      typeof evidenceStartRatio === 'number' && Number.isFinite(evidenceStartRatio)
        ? Math.max(0, Math.round(evidenceStartRatio * resolvedBaseDur))
        : evidenceStartSec;
    const effEvidenceEnd =
      typeof evidenceEndRatio === 'number' && Number.isFinite(evidenceEndRatio)
        ? Math.max((effEvidenceStart ?? 0) + 2, Math.round(evidenceEndRatio * resolvedBaseDur))
        : evidenceEndSec;

    const hasEvidence = typeof effEvidenceStart === 'number' && Number.isFinite(effEvidenceStart);
    const hasTimeline = !isTts && (resolvedMarkers.length > 0 || hasEvidence);
    const maxTimelineSec = Math.max(resolvedBaseDur, 1);
    const evidenceRangeText =
      hasEvidence
        ? `${formatAudioClock(effEvidenceStart)}${
            typeof effEvidenceEnd === 'number' && effEvidenceEnd > effEvidenceStart
              ? `–${formatAudioClock(effEvidenceEnd)}`
              : ''
          }`
        : '';

    return (
      <div className="bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] rounded-2xl px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--fc-ui-text)] inline-flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
            <span>
              {isTts
                ? 'Nghe lại Audio TOEIC (ETS Voice)'
                : 'Dòng thời gian nghe chữa bài'}
            </span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)] p-0.5" role="group" aria-label="Tốc độ phát">
              {([0.75, 1, 1.25] as const).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  aria-pressed={playbackRate === rate}
                  onClick={() => applyPlaybackRate(rate)}
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors ${
                    playbackRate === rate
                      ? 'bg-[var(--fc-ui-surface)] text-[var(--fc-study-primary)] shadow-xs'
                      : 'text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
                  }`}
                >
                  {rate === 1 ? '1.0x' : `${rate}x`}
                </button>
              ))}
            </div>
            {!isTts ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const el = audioRef.current;
                    if (!el) return;
                    el.currentTime = Math.max(0, el.currentTime - 5);
                  }}
                  className="px-2 py-0.5 text-[11px] font-semibold text-[var(--fc-ui-text)] bg-white border border-[var(--fc-ui-divider)] rounded-md hover:bg-[var(--fc-study-selected)] hover:text-[var(--fc-study-primary)]"
                  title="Tua lùi 5 giây"
                >
                  ↺ -5s
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const el = audioRef.current;
                    if (!el) return;
                    const maxTime = Number.isFinite(el.duration) ? el.duration : el.currentTime + 5;
                    el.currentTime = Math.min(maxTime, el.currentTime + 5);
                  }}
                  className="px-2 py-0.5 text-[11px] font-semibold text-[var(--fc-ui-text)] bg-white border border-[var(--fc-ui-divider)] rounded-md hover:bg-[var(--fc-study-selected)] hover:text-[var(--fc-study-primary)]"
                  title="Tua tới 5 giây"
                >
                  +5s ↻
                </button>
              </>
            ) : null}
          </div>
        </div>

        {hasTimeline ? (
          <div className="space-y-2 rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/60 px-3 py-2.5">
            <div className="relative h-2.5 w-full rounded-full bg-[var(--fc-ui-divider)]/70">
              {resolvedMarkers.map((m) => {
                const leftPct = Math.min(96, Math.max(0, (m.startSec / maxTimelineSec) * 100));
                const end = m.endSec ?? m.startSec + 4;
                const widthPct = Math.max(4, Math.min(100 - leftPct, ((end - m.startSec) / maxTimelineSec) * 100));
                return (
                  <button
                    key={`${m.label}-${m.startSec}`}
                    type="button"
                    onClick={() => seekAndPlay(m.startSec)}
                    title={`${m.isWrong ? `Nghe lại ${m.label}` : m.label} (${formatAudioClock(m.startSec)})`}
                    aria-label={`${m.isWrong ? `Nghe lại ${m.label}` : `Nghe mốc ${m.label}`} tại ${formatAudioClock(m.startSec)}`}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`absolute top-0 h-2.5 rounded-full transition-opacity hover:opacity-90 ${
                      m.isWrong ? 'bg-[var(--fc-study-error)]' : 'bg-[var(--fc-study-success)]'
                    }`}
                  />
                );
              })}
              {hasEvidence ? (
                <button
                  type="button"
                  onClick={() => seekAndPlay(effEvidenceStart)}
                  style={{
                    left: `${Math.min(96, Math.max(0, (effEvidenceStart / maxTimelineSec) * 100))}%`,
                    width: `${Math.max(
                      6,
                      Math.min(
                        100 - Math.min(96, Math.max(0, (effEvidenceStart / maxTimelineSec) * 100)),
                        (((effEvidenceEnd ?? effEvidenceStart + 6) - effEvidenceStart) / maxTimelineSec) * 100,
                      ),
                    )}%`,
                  }}
                  aria-label={`Phát đoạn bằng chứng ${evidenceRangeText}`}
                  className="absolute top-0 h-2.5 rounded-full bg-[var(--fc-study-primary)] ring-2 ring-white"
                />
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasEvidence ? (
                <button
                  type="button"
                  onClick={() => seekAndPlay(effEvidenceStart)}
                  className="fc-press-btn inline-flex items-center gap-1.5 rounded-[10px] bg-[var(--fc-study-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--fc-study-hover)]"
                >
                  <Play className="size-3.5" aria-hidden="true" />
                  <span>{evidenceLabel || `Nghe lại đoạn bằng chứng (${evidenceRangeText})`}</span>
                </button>
              ) : null}
              {resolvedMarkers.map((m) => (
                <button
                  key={`chip-${m.label}-${m.startSec}`}
                  type="button"
                  onClick={() => seekAndPlay(m.startSec)}
                  className={`fc-press-btn rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    m.isWrong
                      ? 'border-[var(--fc-study-error)]/30 bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] hover:border-[var(--fc-study-error)]'
                      : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] hover:border-[var(--fc-study-primary)]'
                  }`}
                >
                  {m.isWrong ? `Nghe lại ${m.label}` : m.label} · {formatAudioClock(m.startSec)}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {!isTts ? (
          <>
            <audio
              key={`${activeSrc}:${reloadNonce}`}
              ref={audioRef}
              controls
              preload={reviewCues.length ? 'metadata' : undefined}
              onTimeUpdate={reviewCues.length ? e => setCurrentTimeSec(e.currentTarget.currentTime) : undefined}
              onEmptied={() => { setDurationSec(0); setCurrentTimeSec(0); }}
              src={activeSrc}
              onError={handleAudioMediaError}
              onLoadedMetadata={() => {
                setPlayError(null);
                if (audioRef.current && Number.isFinite(audioRef.current.duration)) {
                  setDurationSec(audioRef.current.duration);
                  audioRef.current.playbackRate = playbackRate;
                }
              }}
              className="w-full h-9"
            />
            <TimedTranscript cues={reviewCues} time={currentTimeSec} duration={durationSec} onPlay={seekAndPlay} />
          </>
        ) : (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (playStatus === 'playing') {
                  stopTtsTimer('idle');
                } else {
                  setHasStartedOnce(false);
                  playTts(false);
                }
              }}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--fc-study-primary)] text-white hover:bg-[var(--fc-study-hover)] shrink-0"
              aria-label={playStatus === 'playing' ? 'Dừng audio' : 'Phát lại audio'}
            >
              {playStatus === 'playing' ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5 ml-0.5" />
              )}
            </button>
            <div className="flex-1 h-2 bg-[var(--fc-ui-workspace)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--fc-study-primary)] transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
        {playError && (
          <div
            role="alert"
            data-testid="audio-error-banner"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--fc-study-error)]/30 bg-[var(--fc-study-error-bg)] px-3 py-2 text-xs text-[var(--fc-study-error)]"
          >
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>Audio lỗi · {playError}</span>
            </span>
            <button
              type="button"
              onClick={handleRetryAudio}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-study-error)]/40 bg-white px-3 text-xs font-semibold text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>Thử tải lại</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="exercise-player space-y-1.5">
      <div className="flex items-center gap-3">
        {!isTts ? (
          <audio
            key={`${activeSrc}:${reloadNonce}`}
            ref={audioRef}
            preload="auto"
            src={activeSrc}
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur) && dur > 0) setDurationSec(dur);
            }}
            onDurationChange={(e) => {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur) && dur > 0) setDurationSec(dur);
            }}
            onLoadedData={() => { setPlayError(null); notifyReadyOnce(audioUrl); }}
            onCanPlay={() => { setPlayError(null); notifyReadyOnce(audioUrl); }}
            onCanPlayThrough={() => { setPlayError(null); notifyReadyOnce(audioUrl); }}
            onError={handleAudioMediaError}
            onTimeUpdate={() => {
              const el = audioRef.current;
              if (!el || !el.duration) return;
              setCurrentTimeSec(el.currentTime);
              if (Number.isFinite(el.duration) && el.duration > 0) {
                setDurationSec(el.duration);
              }
              setProgress(Math.round((el.currentTime / el.duration) * 100));
            }}
            onEnded={() => {
              setPlayStatus('ended');
              setProgress(100);
              const dur = audioRef.current?.duration;
              if (Number.isFinite(dur) && dur && dur > 0) {
                setCurrentTimeSec(dur);
              }
            }}
          />
        ) : null}

        <button
          type="button"
          disabled={isPlayDisabled}
          onClick={handleInitialPlay}
          className={`exercise-play size-11 rounded-full flex items-center justify-center transition-colors shrink-0 ${
            isPlayDisabled
              ? 'bg-fc-divider text-fc-muted cursor-not-allowed'
              : 'bg-fc-primary text-white hover:bg-fc-hover'
          }`}
          aria-label="Phát audio lần đầu"
          title={
            playStatus === 'playing'
              ? 'Audio đang phát'
              : playStatus === 'ended' || hasStartedOnce
                ? 'Nút Play đã khóa — Vui lòng bấm nút Nghe lại'
                : 'Phát audio'
          }
        >
          {isPlayDisabled && playStatus === 'ended' ? (
            <Lock className="w-4 h-4" />
          ) : (
            <Play className="w-4 h-4 ml-0.5" />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
            <span className="font-semibold text-fc-text inline-flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-fc-primary" />
              <span>{isTts ? 'Bài nghe TOEIC' : 'Bài nghe'}</span>
              <span
                data-testid="audio-time-display"
                className="ml-1 font-mono text-[11px] font-semibold tabular-nums text-fc-muted"
              >
                {formatAudioClock(currentTimeSec)} / {durationSec > 0 ? formatAudioClock(durationSec) : '--:--'}
              </span>
            </span>
            <span
              className={`text-[11px] font-medium tabular-nums ${
                isReplayExhausted ? 'text-fc-error font-semibold' : 'text-fc-muted'
              }`}
            >
              {hasLimit ? (
                isReplayExhausted ? (
                  'Hết lượt nghe lại · Tốc độ cố định 1.0x'
                ) : (
                  <>
                    Còn lại: <b className="text-fc-text">{remainingReplays}</b>/{maxReplays} lượt · Tốc độ cố định 1.0x
                  </>
                )
              ) : (
                <>
                  Nghe lại: <b className="text-fc-text">{replayCount}</b> lần
                </>
              )}
            </span>
          </div>
          {/* Thanh tiến trình bị khóa tương tác (không thể kéo tua ngược) */}
          <div className="exercise-audio-track h-2 rounded-full overflow-hidden pointer-events-none select-none">
            <div
              className="h-full bg-fc-primary transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          disabled={isReplayDisabled}
          onClick={handleReplay}
          className={`exercise-replay inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border shrink-0 transition-colors ${
            isReplayDisabled
              ? 'bg-fc-workspace text-fc-muted border-fc-divider cursor-not-allowed'
              : 'bg-white text-fc-text border-fc-divider hover:bg-fc-selected hover:text-fc-hover hover:border-fc-selected-border'
          }`}
          title={
            !hasStartedOnce
              ? 'Hãy bấm nút Play để nghe lần đầu tiên trước'
              : isReplayExhausted
                ? 'Em đã sử dụng hết số lượt nghe lại cho phép'
                : 'Nghe lại từ 00:00'
          }
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Nghe lại</span>
        </button>
      </div>

      {playError ? (
        <div
          role="alert"
          data-testid="audio-error-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--fc-study-error)]/30 bg-[var(--fc-study-error-bg)] px-3 py-2 text-xs text-[var(--fc-study-error)]"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>Audio lỗi · {playError}</span>
          </span>
          <button
            type="button"
            onClick={handleRetryAudio}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-study-error)]/40 bg-white px-3 text-xs font-semibold text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span>Thử tải lại</span>
          </button>
        </div>
      ) : playStatus === 'ended' ? (
        <div
          className={`text-[11px] font-medium pl-12 ${
            isReplayExhausted ? 'text-fc-error' : 'text-fc-hover'
          }`}
        >
          {isReplayExhausted
            ? 'Đã hết lượt nghe lại theo quy định của giáo viên.'
            : 'Audio đã phát xong. Bấm nút "Nghe lại" bên phải nếu muốn nghe lại từ 00:00.'}
        </div>
      ) : null}
    </div>
  );
};
