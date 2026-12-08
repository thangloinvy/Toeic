import React, { useEffect, useRef, useState } from 'react';
import { Lock, Pause, Play, RotateCcw, Volume2 } from 'lucide-react';

interface AudioPlayerProps {
  audioUrl: string;
  replayCount: number;
  maxReplays?: number | null;
  onIncrementReplay: () => void;
  /** Thông báo ngay khi audio hiện tại (N) đã sẵn sàng phát để hàng đợi tải trước N+1/N+2 */
  onAudioReady?: (audioUrl: string) => void;
  /** Chế độ xem lại sau khi đã nộp bài: mở khóa tua/nghe lại không giới hạn */
  reviewMode?: boolean;
}

type PlayStatus = 'idle' | 'playing' | 'ended';

export const AudioPlayer: React.FC<AudioPlayerProps> = ({
  audioUrl,
  replayCount,
  maxReplays = null,
  onIncrementReplay,
  onAudioReady,
  reviewMode = false,
}) => {
  const isTts = audioUrl.startsWith('tts://');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const readyNotifiedUrlRef = useRef<string | null>(null);
  const onAudioReadyRef = useRef(onAudioReady);
  onAudioReadyRef.current = onAudioReady;
  const [playStatus, setPlayStatus] = useState<PlayStatus>('idle');
  const [hasStartedOnce, setHasStartedOnce] = useState(false);
  const [progress, setProgress] = useState(0);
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
    setHasStartedOnce(false);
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

  const playTts = (isReplay: boolean) => {
    if (isReplay) {
      if (isReplayDisabled) return;
      onIncrementReplay();
    }
    stopTtsTimer('playing');
    setHasStartedOnce(true);

    const text = audioUrl.replace(/^tts:\/\//, '');
    setPlayStatus('playing');
    setProgress(5);

    const estimatedMs = Math.max(3500, text.length * 60);
    const startTs = Date.now();

    timerRef.current = window.setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - startTs) / estimatedMs) * 100));
      setProgress(pct);
      if (pct >= 100) {
        stopTtsTimer('ended');
      }
    }, 200);

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'en-US';
        utter.rate = 0.95;
        utter.onend = () => {
          setProgress(100);
          stopTtsTimer('ended');
        };
        utter.onerror = () => {
          // Visual fallback timer will cleanly complete and trigger 'ended'
        };
        window.speechSynthesis.speak(utter);
      } catch {
        // Fallback visual progress continues
      }
    }
  };

  // Chỉ cho phép bấm Play đúng lần đầu tiên (khi status === 'idle' & !hasStartedOnce)
  const handleInitialPlay = () => {
    if (isPlayDisabled) return;
    if (isTts) {
      playTts(false);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setHasStartedOnce(true);
    setPlayStatus('playing');
    void el.play().catch(() => {
      setPlayStatus('ended');
    });
  };

  // Chỉ nút "Nghe lại" mới được phép tua về 00:00 và tăng replayCount
  const handleReplay = () => {
    if (isReplayDisabled) return;
    if (isTts) {
      playTts(true);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    el.pause();
    el.currentTime = 0;
    setProgress(0);
    onIncrementReplay();
    setHasStartedOnce(true);
    setPlayStatus('playing');
    void el.play().catch(() => {
      setPlayStatus('ended');
    });
  };

  if (reviewMode) {
    return (
      <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-blue-600" />
            <span>
              {isTts
                ? 'Nghe lại Audio TOEIC (ETS Voice)'
                : 'Nghe lại & tua đoạn chưa nghe được'}
            </span>
          </span>
          {!isTts ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const el = audioRef.current;
                  if (!el) return;
                  el.currentTime = Math.max(0, el.currentTime - 5);
                }}
                className="px-2 py-0.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded hover:bg-blue-50 hover:text-blue-700"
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
                className="px-2 py-0.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded hover:bg-blue-50 hover:text-blue-700"
                title="Tua tới 5 giây"
              >
                +5s ↻
              </button>
            </div>
          ) : null}
        </div>

        {!isTts ? (
          <audio ref={audioRef} controls src={audioUrl} className="w-full h-9" />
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
              className="w-8 h-8 rounded-full flex items-center justify-center bg-blue-600 text-white hover:bg-blue-700 shrink-0"
              aria-label={playStatus === 'playing' ? 'Dừng audio' : 'Phát lại audio'}
            >
              {playStatus === 'playing' ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5 ml-0.5" />
              )}
            </button>
            <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 space-y-1.5">
      <div className="flex items-center gap-3">
        {!isTts ? (
          <audio
            ref={audioRef}
            preload="auto"
            src={audioUrl}
            onLoadedData={() => notifyReadyOnce(audioUrl)}
            onCanPlay={() => notifyReadyOnce(audioUrl)}
            onCanPlayThrough={() => notifyReadyOnce(audioUrl)}
            onError={() => notifyReadyOnce(audioUrl)}
            onTimeUpdate={() => {
              const el = audioRef.current;
              if (!el || !el.duration) return;
              setProgress(Math.round((el.currentTime / el.duration) * 100));
            }}
            onEnded={() => {
              setPlayStatus('ended');
              setProgress(100);
            }}
          />
        ) : null}

        <button
          type="button"
          disabled={isPlayDisabled}
          onClick={handleInitialPlay}
          className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0 ${
            isPlayDisabled
              ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
              : 'bg-blue-600 text-white hover:bg-blue-700'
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
          <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
            <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-blue-600" />
              <span>{isTts ? 'Audio TOEIC Listening (ETS Voice)' : 'Audio Listening'}</span>
            </span>
            <span
              className={`text-[11px] font-medium tabular-nums ${
                isReplayExhausted ? 'text-rose-600 font-semibold' : 'text-slate-500'
              }`}
            >
              {hasLimit ? (
                isReplayExhausted ? (
                  'Hết lượt nghe lại'
                ) : (
                  <>
                    Còn lại: <b className="text-slate-800">{remainingReplays}</b>/{maxReplays} lượt
                  </>
                )
              ) : (
                <>
                  Nghe lại: <b className="text-slate-800">{replayCount}</b> lần
                </>
              )}
            </span>
          </div>
          {/* Thanh tiến trình bị khóa tương tác (không thể kéo tua ngược) */}
          <div className="h-2 bg-slate-200 rounded-full overflow-hidden pointer-events-none select-none">
            <div
              className="h-full bg-blue-600 transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          disabled={isReplayDisabled}
          onClick={handleReplay}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border shrink-0 transition-colors ${
            isReplayDisabled
              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300'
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

      {playStatus === 'ended' ? (
        <div
          className={`text-[11px] font-medium pl-12 ${
            isReplayExhausted ? 'text-rose-600' : 'text-blue-700'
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
