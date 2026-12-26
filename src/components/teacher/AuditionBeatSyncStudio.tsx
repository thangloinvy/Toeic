import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePlayableAudioSrc } from '../../hooks/usePlayableAudioSrc';
import { Clock, Crosshair, Flag, Loader2, Radio, RotateCcw, Sparkles } from 'lucide-react';
import { fetchAssetBuffer } from '../../utils/auditionAssetCache';
import { analyzeAuditionAudioUrl } from '../../utils/auditionAutoBeat';
import {
  computeWaveformPeaks,
  estimateBeatGridFromTaps,
  type TapTempoResult,
} from '../../utils/auditionMusicMath';

interface AuditionBeatSyncStudioProps {
  audioUrl: string;
  bpm: number;
  onBpmChange: (bpm: number) => void;
  /** Milliseconds from the start of the file to the first real beat. */
  firstBeatMs: number;
  onFirstBeatMsChange: (ms: number) => void;
  /** Where students start when previewing the song (usually the chorus). */
  previewStartSec: number;
  onPreviewStartSecChange: (sec: number) => void;
  /** Optional custom end timestamp (seconds) so long songs don't exceed 4 minutes. */
  playEndSec?: number | null;
  onPlayEndSecChange?: (sec: number | null) => void;
  quickBpmValues: readonly number[];
}

const WAVE_BINS = 720;

function formatSec(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

/**
 * Teacher tool: tap along to the REAL song position (not wall-clock) to get BPM + beat-1 offset,
 * see the beat grid on the waveform, and mark the chorus used for student previews.
 */
export const AuditionBeatSyncStudio: React.FC<AuditionBeatSyncStudioProps> = ({
  audioUrl,
  bpm,
  onBpmChange,
  firstBeatMs,
  onFirstBeatMsChange,
  previewStartSec,
  onPreviewStartSecChange,
  playEndSec = null,
  onPlayEndSecChange,
  quickBpmValues,
}) => {
  const { activeSrc: playableAudioSrc, advanceOnError: advancePlayableAudio } =
    usePlayableAudioSrc(audioUrl);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [peaks, setPeaks] = useState<Float32Array | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [waveNote, setWaveNote] = useState<string>('');
  const [tapCount, setTapCount] = useState(0);
  const [tapResult, setTapResult] = useState<TapTempoResult | null>(null);
  const [clickCheck, setClickCheck] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);

  const tapSongTimesRef = useRef<number[]>([]);
  const lastTapWallRef = useRef(0);
  const playheadRef = useRef(0);
  const clickCtxRef = useRef<AudioContext | null>(null);
  const lastClickBeatRef = useRef(-1);
  const gridRef = useRef({ bpm, firstBeatMs, previewStartSec, playEndSec, clickCheck });
  gridRef.current = { bpm, firstBeatMs, previewStartSec, playEndSec, clickCheck };

  // Decode once for the waveform (shares the byte cache with the game, so students reuse the download)
  useEffect(() => {
    let cancelled = false;
    setPeaks(null);
    setWaveNote('');
    setDurationSec(0);
    if (!audioUrl.trim()) return;
    setWaveNote('Đang phân tích sóng âm...');
    void (async () => {
      let ctx: AudioContext | null = null;
      try {
        const bytes = await fetchAssetBuffer(audioUrl.trim(), { sizeHint: 4 * 1024 * 1024 });
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtor) throw new Error('no-audio-context');
        ctx = new AudioCtor();
        const decoded = await ctx.decodeAudioData(bytes.slice(0));
        if (cancelled) return;
        const mono = decoded.getChannelData(0);
        setPeaks(computeWaveformPeaks(mono, WAVE_BINS));
        setDurationSec(decoded.duration);
        setWaveNote('');
      } catch {
        if (!cancelled) {
          setWaveNote(
            'Không phân tích được sóng âm (liên kết ngoài bị chặn). Vẫn dùng được Tap nhịp bằng tai nghe.'
          );
        }
      } finally {
        if (ctx) void ctx.close().catch(() => undefined);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [audioUrl]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(200, Math.floor(rect.width * dpr));
    const h = Math.max(60, Math.floor(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const g = canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#0f172a';
    g.fillRect(0, 0, w, h);

    const audio = audioRef.current;
    const total = durationSec || audio?.duration || 0;
    if (peaks) {
      g.fillStyle = '#6366f1';
      const mid = h / 2;
      for (let i = 0; i < peaks.length; i++) {
        const x = (i / peaks.length) * w;
        const amp = Math.max(1, peaks[i] * mid * 0.95);
        g.fillRect(x, mid - amp, Math.max(1, w / peaks.length), amp * 2);
      }
    }
    if (total > 0) {
      const snap = gridRef.current;
      const beatDur = 60 / Math.max(58, snap.bpm);
      const first = snap.firstBeatMs / 1000;
      for (let t = first, i = 0; t < total; t += beatDur, i++) {
        const x = (t / total) * w;
        g.fillStyle = i % 4 === 0 ? 'rgba(244,114,182,0.75)' : 'rgba(148,163,184,0.28)';
        g.fillRect(x, 0, i % 4 === 0 ? 2 : 1, h);
      }
      g.fillStyle = '#f472b6';
      g.fillRect((first / total) * w - 2, 0, 4, h);
      g.fillStyle = '#22d3ee';
      const px = (snap.previewStartSec / total) * w;
      g.fillRect(px - 1, 0, 3, h);
      if (snap.playEndSec != null && snap.playEndSec > 0 && snap.playEndSec < total) {
        const ex = (snap.playEndSec / total) * w;
        g.fillStyle = 'rgba(15, 23, 42, 0.58)';
        g.fillRect(ex, 0, Math.max(0, w - ex), h);
        g.fillStyle = '#f59e0b';
        g.fillRect(ex - 1, 0, 3, h);
      }
      const head = (playheadRef.current / total) * w;
      g.fillStyle = '#ffffff';
      g.fillRect(head - 1, 0, 2, h);
    }
  }, [durationSec, peaks]);

  // Animation loop: playhead + (optional) audible grid check for the TEACHER only
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const audio = audioRef.current;
      if (audio) {
        playheadRef.current = audio.currentTime;
        const snap = gridRef.current;
        if (snap.clickCheck && !audio.paused) {
          const beatDur = 60 / Math.max(58, snap.bpm);
          const idx = Math.floor((audio.currentTime - snap.firstBeatMs / 1000) / beatDur);
          if (idx >= 0 && idx !== lastClickBeatRef.current) {
            lastClickBeatRef.current = idx;
            try {
              const ctx = clickCtxRef.current;
              if (ctx) {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.frequency.value = idx % 4 === 0 ? 1500 : 1000;
                gain.gain.setValueAtTime(0.18, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start();
                osc.stop(ctx.currentTime + 0.06);
              }
            } catch {
              // ignore
            }
          }
        } else if (audio.paused) {
          lastClickBeatRef.current = -1;
        }
      }
      draw();
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
  }, [draw]);

  useEffect(
    () => () => {
      const ctx = clickCtxRef.current;
      clickCtxRef.current = null;
      if (ctx) void ctx.close().catch(() => undefined);
    },
    []
  );

  const handleReanalyzeAuto = async () => {
    if (!audioUrl.trim() || autoRunning) return;
    setAutoRunning(true);
    try {
      const res = await analyzeAuditionAudioUrl(audioUrl.trim());
      if (res.method === 'auto') {
        onBpmChange(res.bpm);
        onFirstBeatMsChange(Math.max(1, Math.round(res.firstBeatSec * 1000)));
        onPreviewStartSecChange(Math.round(res.previewStartSec * 100) / 100);
        setWaveNote(
          `Đã tự động phân tích lại: ${res.bpm} BPM · Beat 1 tại ${formatSec(res.firstBeatSec)}.`
        );
      } else {
        setWaveNote('Chưa nhận diện chắc chắn — hệ thống vẫn sẽ tự đồng bộ nhịp khi phát.');
      }
    } finally {
      setAutoRunning(false);
    }
  };

  const resetTaps = useCallback(() => {
    tapSongTimesRef.current = [];
    setTapCount(0);
    setTapResult(null);
  }, []);

  const handleTap = () => {
    const audio = audioRef.current;
    if (!audio || audio.paused) return;
    const nowWall = performance.now();
    if (nowWall - lastTapWallRef.current > 3500) {
      tapSongTimesRef.current = [];
    }
    lastTapWallRef.current = nowWall;
    const list = [...tapSongTimesRef.current, audio.currentTime].slice(-16);
    tapSongTimesRef.current = list;
    setTapCount(list.length);
    const result = estimateBeatGridFromTaps(list);
    setTapResult(result);
    if (result && result.confidence >= 0.3) {
      onBpmChange(result.bpm);
      onFirstBeatMsChange(Math.round(result.firstBeatSec * 1000));
    }
  };

  const nudgeFirstBeat = (deltaMs: number) => {
    onFirstBeatMsChange(Math.max(0, Math.min(120000, Math.round(firstBeatMs + deltaMs))));
  };

  const toggleClickCheck = (checked: boolean) => {
    if (checked && !clickCtxRef.current) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtor) clickCtxRef.current = new AudioCtor();
    }
    lastClickBeatRef.current = -1;
    setClickCheck(checked);
  };

  const handleSeek = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const audio = audioRef.current;
    const canvas = canvasRef.current;
    const total = durationSec || audio?.duration || 0;
    if (!audio || !canvas || total <= 0) return;
    const rect = canvas.getBoundingClientRect();
    audio.currentTime = Math.max(0, Math.min(total, ((e.clientX - rect.left) / rect.width) * total));
  };

  if (!audioUrl.trim()) {
    return (
      <div className="rounded-xl bg-[var(--fc-study-workspace)] border border-dashed border-slate-300 p-3 text-xs font-semibold text-slate-500">
        Tải file nhạc hoặc dán URL trước, rồi dùng công cụ Tap nhịp để căn nhịp chính xác.
      </div>
    );
  }

  return (
    <div className="rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-slate-800">
          Căn nhịp với nhạc thật · <span className="text-[var(--fc-study-primary)]">{Number(bpm.toFixed(2))} BPM</span> · Beat 1 tại{' '}
          <span className="text-pink-700">{formatSec(firstBeatMs / 1000)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={autoRunning}
            onClick={() => void handleReanalyzeAuto()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-60 text-white text-[11px] font-bold transition-colors"
          >
            {autoRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{autoRunning ? 'Đang phân tích...' : 'Tự động phân tích lại'}</span>
          </button>
          <button
            type="button"
            onClick={handleTap}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-700 active:scale-95 text-white text-[11px] font-extrabold transition-all"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Tap theo nhịp (tùy chọn)</span>
          </button>
        </div>
      </div>

      <p className="text-[11px] font-medium text-slate-500 leading-snug">
        Bấm Phát, gõ nút <b>Tap</b> đúng theo tiếng trống (≥ 4 lần) để tự tính BPM và vị trí nhịp. Nếu bài có
        đoạn mở đầu im lặng, hãy tua tới tiếng trống đầu tiên rồi bấm <b>Đặt Beat 1</b>. Vạch hồng đậm là đầu
        mỗi ô nhịp, vạch trắng là vị trí đang phát.
      </p>

      <audio key={playableAudioSrc} ref={audioRef} controls src={playableAudioSrc} onError={() => { advancePlayableAudio(); }} className="w-full h-9" preload="metadata" />

      <canvas
        ref={canvasRef}
        onClick={handleSeek}
        className="w-full h-20 rounded-lg cursor-pointer"
        aria-label="Sóng âm và lưới nhịp"
      />
      {waveNote ? <div className="text-[11px] font-semibold text-[var(--fc-study-pending)]">{waveNote}</div> : null}

      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="font-semibold text-slate-600">
          Tap: {tapCount}
          {tapResult
            ? ` · ${tapResult.bpm} BPM · độ ổn định ${Math.round(tapResult.confidence * 100)}%`
            : tapCount > 0
              ? ' · cần ≥ 4 lần tap'
              : ' · bấm Phát rồi gõ theo trống'}
        </span>
        <button
          type="button"
          onClick={resetTaps}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white text-slate-600 font-bold hover:bg-slate-100"
        >
          <RotateCcw className="w-3 h-3" />
          Làm lại
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="rounded-lg bg-white border border-[var(--fc-ui-divider)] p-2 space-y-1.5">
          <div className="text-[11px] font-bold text-slate-700">Chỉnh tinh Beat 1 (ms)</div>
          <div className="flex flex-wrap items-center gap-1">
            {[-100, -10, -1].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => nudgeFirstBeat(d)}
                className="px-1.5 py-0.5 rounded border border-[var(--fc-ui-divider)] text-[11px] font-bold text-slate-700 hover:bg-slate-100 tabular-nums"
              >
                {d}
              </button>
            ))}
            <input
              type="number"
              min={0}
              max={120000}
              value={firstBeatMs}
              onChange={(e) =>
                onFirstBeatMsChange(Math.max(0, Math.min(120000, Number(e.target.value) || 0)))
              }
              className="w-20 px-1.5 py-0.5 text-xs font-bold rounded border border-[var(--fc-ui-divider)] tabular-nums"
            />
            {[1, 10, 100].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => nudgeFirstBeat(d)}
                className="px-1.5 py-0.5 rounded border border-[var(--fc-ui-divider)] text-[11px] font-bold text-slate-700 hover:bg-slate-100 tabular-nums"
              >
                +{d}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              onFirstBeatMsChange(Math.round((audioRef.current?.currentTime ?? 0) * 1000))
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-pink-50 border border-pink-200 text-[11px] font-bold text-pink-700 hover:bg-pink-100"
          >
            <Crosshair className="w-3 h-3" />
            Đặt Beat 1 = vị trí đang phát
          </button>
        </div>

        <div className="rounded-lg bg-white border border-[var(--fc-ui-divider)] p-2 space-y-1.5">
          <div className="text-[11px] font-bold text-slate-700">
            Điểm nghe thử cho học sinh:{' '}
            <span className="text-cyan-700">{formatSec(previewStartSec)}</span>
          </div>
          <button
            type="button"
            onClick={() =>
              onPreviewStartSecChange(
                Math.round(Math.max(0, audioRef.current?.currentTime ?? 0) * 100) / 100
              )
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cyan-50 border border-cyan-200 text-[11px] font-bold text-cyan-700 hover:bg-cyan-100"
          >
            <Flag className="w-3 h-3" />
            Đặt điểm nghe thử = vị trí đang phát (điệp khúc)
          </button>
          <button
            type="button"
            onClick={() => onPreviewStartSecChange(0)}
            className="ml-1 px-2 py-1 rounded-lg border border-[var(--fc-ui-divider)] text-[11px] font-bold text-slate-600 hover:bg-slate-100"
          >
            Từ đầu
          </button>
        </div>

        {onPlayEndSecChange ? (
          <div className="sm:col-span-2 rounded-lg bg-white border border-[var(--fc-ui-divider)] p-2.5 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-bold text-slate-700 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[var(--fc-study-pending)]" />
                <span>
                  Kết thúc bài tại giây:{' '}
                  <span className="text-[var(--fc-study-pending)]">
                    {playEndSec != null && playEndSec >= 30
                      ? `${formatSec(playEndSec)} (${Math.round(playEndSec)}s)`
                      : durationSec > 0
                        ? `Hết file (${formatSec(durationSec)})`
                        : 'Hết file'}
                  </span>
                </span>
              </div>
              {durationSec > 240 ? (
                <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[#85520A]/25 text-[10px] font-bold text-[var(--fc-study-pending)]">
                  Bài dài hơn 4 phút — nên đặt điểm kết thúc ≤ 240s
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="number"
                min={30}
                max={3600}
                step={1}
                placeholder="Trống = hết bài"
                value={playEndSec != null ? playEndSec : ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  if (!raw) {
                    onPlayEndSecChange(null);
                    return;
                  }
                  const val = Math.max(30, Math.min(3600, Math.round(Number(raw) * 100) / 100));
                  onPlayEndSecChange(Number.isFinite(val) ? val : null);
                }}
                aria-label="Kết thúc bài tại giây"
                className="w-28 px-2 py-1 text-xs font-bold rounded border border-[var(--fc-ui-divider)] tabular-nums"
              />
              <button
                type="button"
                onClick={() => {
                  const cur = Math.round(Math.max(30, audioRef.current?.currentTime ?? 0) * 100) / 100;
                  onPlayEndSecChange(cur >= 30 ? cur : null);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--fc-study-pending-bg)] border border-[#85520A]/25 text-[11px] font-bold text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]"
              >
                <Flag className="w-3 h-3" />
                Đặt điểm kết thúc = vị trí đang phát
              </button>
              <button
                type="button"
                onClick={() => onPlayEndSecChange(null)}
                className="px-2 py-1 rounded-lg border border-[var(--fc-ui-divider)] text-[11px] font-bold text-slate-600 hover:bg-slate-100"
              >
                Hết file
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="number"
          min={60}
          max={200}
          step={0.01}
          value={bpm}
          onChange={(e) =>
            onBpmChange(
              Math.round(Math.max(60, Math.min(200, Number(e.target.value) || 110)) * 100) / 100
            )
          }
          className="w-24 px-2.5 py-1 text-xs font-bold rounded-lg border border-[var(--fc-ui-divider)] bg-white tabular-nums"
          aria-label="BPM"
        />
        <div className="flex flex-wrap items-center gap-1">
          {quickBpmValues.map((val) => (
            <button
              key={val}
              type="button"
              onClick={() => onBpmChange(val)}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                bpm === val
                  ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                  : 'bg-white text-slate-600 border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-primary)]/45'
              }`}
            >
              {val}
            </button>
          ))}
        </div>
        <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={clickCheck}
            onChange={(e) => toggleClickCheck(e.target.checked)}
            className="rounded border-slate-300"
          />
          Nghe click kiểm tra lưới nhịp (chỉ ở đây, học sinh không nghe tiếng này)
        </label>
      </div>
    </div>
  );
};
