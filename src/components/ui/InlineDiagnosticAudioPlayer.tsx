import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Pause, Play, RotateCcw, Volume2 } from 'lucide-react';
import { usePlayableAudioSrc } from '../../hooks/usePlayableAudioSrc';

interface InlineDiagnosticAudioPlayerProps {
  src: string;
  autoPlay?: boolean;
  label?: string;
  compact?: boolean;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Trình nghe Audio gốc chuyên dụng cho màn hình Chấm bài & Kho Câu yếu.
 * Không gắn `crossOrigin="anonymous"` để tương thích 100% redirect của GitHub Releases.
 */
export const InlineDiagnosticAudioPlayer: React.FC<
  InlineDiagnosticAudioPlayerProps
> = ({ src, autoPlay = false, label = 'Audio gốc bài tập', compact = false }) => {
  const { activeSrc, advanceOnError } = usePlayableAudioSrc(src);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<0.85 | 1>(1);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setLoadError(null);
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
    if (autoPlay) {
      void el.play().then(
        () => setIsPlaying(true),
        () => setIsPlaying(false)
      );
    }
  }, [src, autoPlay]);

  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
      return;
    }
    setLoadError(null);
    void el.play().then(
      () => setIsPlaying(true),
      () => {
        setIsPlaying(false);
        setLoadError('Trình duyệt không thể phát link MP3 này.');
      }
    );
  };

  const handleRewind3s = () => {
    const el = audioRef.current;
    if (!el) return;
    const nextTime = Math.max(0, el.currentTime - 3);
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
    if (!isPlaying) {
      void el.play().then(
        () => setIsPlaying(true),
        () => undefined
      );
    }
  };

  return (
    <div
      className={`no-print rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/70 ${
        compact ? 'px-3 py-2 space-y-1.5' : 'px-3.5 py-2.5 space-y-2'
      }`}
    >
      <audio
        key={activeSrc}
        ref={audioRef}
        src={activeSrc}
        preload="metadata"
        onLoadedMetadata={() => {
          const el = audioRef.current;
          if (el && Number.isFinite(el.duration)) {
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
        onEnded={() => setIsPlaying(false)}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
        onError={() => {
          if (advanceOnError()) {
            setLoadError(null);
            return;
          }
          setIsPlaying(false);
          setLoadError('Không tải được file MP3 gốc. Vui lòng kiểm tra lại link audio.');
        }}
      />

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlay}
          className="w-8 h-8 rounded-full bg-[var(--fc-ui-primary)] hover:opacity-95 text-white inline-flex items-center justify-center shrink-0 shadow-2xs transition-opacity"
          aria-label={isPlaying ? 'Tạm dừng' : 'Phát audio'}
        >
          {isPlaying ? (
            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Play className="w-3.5 h-3.5 ml-0.5" aria-hidden="true" />
          )}
        </button>

        <div className="min-w-[140px] flex-1 flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={duration > 0 ? duration : 100}
            step={0.1}
            value={duration > 0 ? Math.min(currentTime, duration) : 0}
            onChange={(e) => {
              const val = Number(e.target.value);
              const el = audioRef.current;
              if (el && Number.isFinite(val)) {
                el.currentTime = val;
                setCurrentTime(val);
              }
            }}
            aria-label="Thanh thời gian audio"
            className="w-full accent-[var(--fc-ui-primary)] h-1.5 cursor-pointer"
          />
          <span className="text-[11px] font-bold text-fc-muted tabular-nums shrink-0">
            {formatClock(currentTime)} / {formatClock(duration)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleRewind3s}
            title="Tua lùi 3 giây để nghe kỹ 3 từ đầu hoặc từ nối giữa câu"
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
            <button
              type="button"
              onClick={() => setPlaybackRate(0.85)}
              className={`px-2 py-1 transition-colors ${
                playbackRate === 0.85
                  ? 'bg-[var(--fc-ui-primary)] text-white'
                  : 'text-fc-muted hover:bg-fc-workspace'
              }`}
            >
              0.85x
            </button>
            <button
              type="button"
              onClick={() => setPlaybackRate(1)}
              className={`px-2 py-1 border-l border-fc-divider transition-colors ${
                playbackRate === 1
                  ? 'bg-[var(--fc-ui-primary)] text-white'
                  : 'text-fc-muted hover:bg-fc-workspace'
              }`}
            >
              1x
            </button>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-fc-muted">
        <span className="inline-flex items-center gap-1 truncate">
          <Volume2 className="w-3 h-3 text-[var(--fc-ui-primary)] shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </span>
        {loadError ? (
          <span className="inline-flex items-center gap-1 text-fc-error font-semibold">
            <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </span>
        ) : null}
      </div>
    </div>
  );
};
