import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Volume2 } from 'lucide-react';

interface AudioPlayerProps {
  audioUrl: string;
  replayCount: number;
  onIncrementReplay: () => void;
}

export const AudioPlayer: React.FC<AudioPlayerProps> = ({
  audioUrl,
  replayCount,
  onIncrementReplay,
}) => {
  const isTts = audioUrl.startsWith('tts://');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasPlayedOnce, setHasPlayedOnce] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    // Stop audio when question changes
    setIsPlaying(false);
    setProgress(0);
    setHasPlayedOnce(false);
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
    }
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [audioUrl]);

  const stopTts = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
  };

  const playTts = (isReplay: boolean) => {
    if (isReplay || hasPlayedOnce) {
      onIncrementReplay();
    }
    setHasPlayedOnce(true);
    stopTts();

    const text = audioUrl.replace(/^tts:\/\//, '');
    setIsPlaying(true);
    setProgress(5);

    const estimatedMs = Math.max(4000, text.length * 60);
    const startTs = Date.now();

    timerRef.current = window.setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - startTs) / estimatedMs) * 100));
      setProgress(pct);
      if (pct >= 100) {
        stopTts();
      }
    }, 200);

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'en-US';
        utter.rate = 0.95;
        utter.onend = () => {
          setProgress(100);
          stopTts();
        };
        utter.onerror = () => {
          // Keep visual fallback running cleanly
        };
        window.speechSynthesis.speak(utter);
      } catch {
        // Fallback visual progress continues
      }
    }
  };

  const handleTogglePlay = () => {
    if (isTts) {
      if (isPlaying) {
        stopTts();
      } else {
        playTts(false);
      }
      return;
    }

    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      if (hasPlayedOnce && el.currentTime < 1) {
        onIncrementReplay();
      }
      setHasPlayedOnce(true);
      void el.play();
      setIsPlaying(true);
    }
  };

  const handleReplay = () => {
    if (isTts) {
      playTts(true);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    onIncrementReplay();
    setHasPlayedOnce(true);
    void el.play();
    setIsPlaying(true);
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex items-center gap-3">
      {!isTts ? (
        <audio
          ref={audioRef}
          src={audioUrl}
          onTimeUpdate={() => {
            const el = audioRef.current;
            if (!el || !el.duration) return;
            setProgress(Math.round((el.currentTime / el.duration) * 100));
          }}
          onEnded={() => {
            setIsPlaying(false);
            setProgress(100);
          }}
        />
      ) : null}

      <button
        type="button"
        onClick={handleTogglePlay}
        className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700 transition-colors shrink-0"
        aria-label={isPlaying ? 'Tạm dừng audio' : 'Phát audio'}
      >
        {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-blue-600" />
            <span>{isTts ? 'Audio TOEIC Listening (ETS Voice)' : 'Audio Listening'}</span>
          </span>
          <span className="text-[11px] font-medium text-slate-500 tabular-nums">
            Nghe lại: <b className="text-slate-800">{replayCount}</b> lần
          </span>
        </div>
        <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-600 transition-all duration-200"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <button
        type="button"
        onClick={handleReplay}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 shrink-0"
        title="Nghe lại từ đầu"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        <span>Nghe lại</span>
      </button>
    </div>
  );
};
