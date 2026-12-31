import React from 'react';
import { Layers, Music2, Settings, SlidersHorizontal, Volume2, X, Zap } from 'lucide-react';
import { type AuditionGraphicsQuality } from '../../../../utils/vocabAuditionEngine';

interface AuditionLobbySettingsProps {
  lobbySettingsOpen: boolean;
  setLobbySettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  QUALITY_OPTIONS: readonly { id: AuditionGraphicsQuality; label: string; hint: string; }[];
  setGraphicsQuality: React.Dispatch<React.SetStateAction<AuditionGraphicsQuality>>;
  graphicsQuality: AuditionGraphicsQuality;
  ttsVolume: number;
  setTtsVolume: React.Dispatch<React.SetStateAction<number>>;
  musicVolume: number;
  setMusicVolume: React.Dispatch<React.SetStateAction<number>>;
  sfxVolume: number;
  setSfxVolume: React.Dispatch<React.SetStateAction<number>>;
  offsetMs: number;
  setOffsetMs: React.Dispatch<React.SetStateAction<number>>;
  onChangeSourceMode: ((mode: "due_or_weak" | "all") => void) | undefined;
  sourceMode: "due_or_weak" | "all" | undefined;
  dueOrWeakCount: number | undefined;
  appReduceMotion: boolean;
  handleToggleReduceMotion: () => void;
  setProgressiveEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  progressiveEnabled: boolean;
}

export function AuditionLobbySettings({ lobbySettingsOpen, setLobbySettingsOpen, QUALITY_OPTIONS, setGraphicsQuality, graphicsQuality,
  ttsVolume, setTtsVolume, musicVolume, setMusicVolume, sfxVolume, setSfxVolume, offsetMs,
  setOffsetMs, onChangeSourceMode, sourceMode, dueOrWeakCount, appReduceMotion,
  handleToggleReduceMotion, setProgressiveEnabled, progressiveEnabled }: AuditionLobbySettingsProps) {
  return (
    <>
      {lobbySettingsOpen ? (
        <div
          data-audition-lobby-settings="true"
          onClick={() => setLobbySettingsOpen(false)}
          className="absolute inset-0 z-30 flex items-center justify-center bg-[var(--fc-audition-bg)]/80 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="audition-panel w-full max-w-md sm:p-5 shadow-2xl space-y-3.5 max-h-[90%] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="audition-section-title flex items-center gap-2">
                <Settings className="w-4 h-4 text-[var(--fc-audition-primary)]" />
                <span>Cài đặt</span>
              </h3>
              <button
                type="button"
                onClick={() => setLobbySettingsOpen(false)}
                aria-label="Đóng cài đặt"
                className="audition-btn audition-btn--secondary min-h-11 min-w-11 p-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Graphics Quality */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300 flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-[var(--fc-audition-primary)]" />
                <span>Chất lượng đồ họa</span>
              </label>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--fc-audition-bg)]/70 border border-white/[0.08] p-1">
                {QUALITY_OPTIONS.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setGraphicsQuality(q.id)}
                    title={q.hint}
                    className={`py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      graphicsQuality === q.id
                        ? 'bg-[var(--fc-audition-primary)] text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Volume Sliders */}
            <div className="space-y-2.5 border-t border-white/[0.08] pt-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                  <Volume2 className="w-3.5 h-3.5 text-[var(--fc-audition-key)]" />
                  <span>Giọng đọc từ: <span className="audition-num">{Math.round(ttsVolume * 100)}%</span></span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTtsVolume((v) => (v > 0.01 ? 0 : 0.35))}
                    className={`px-2 py-0.5 rounded-md text-xs font-bold border ${
                      ttsVolume > 0.01
                        ? 'bg-[var(--fc-audition-primary)]/22 border-[var(--fc-audition-primary)]/50 text-[var(--fc-audition-primary-soft)]'
                        : 'bg-white/5 border-white/[0.10] text-slate-400'
                    }`}
                  >
                    {ttsVolume > 0.01 ? 'BẬT' : 'TẮT'}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(ttsVolume * 100)}
                    onChange={(e) => setTtsVolume(Number(e.target.value) / 100)}
                    aria-label="Chỉnh âm lượng giọng đọc từ"
                    className="w-24 accent-[var(--fc-audition-primary)]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                  <Music2 className="w-3.5 h-3.5 text-[var(--fc-audition-primary)]" />
                  <span>Nhạc nền: <span className="audition-num">{Math.round(musicVolume * 100)}%</span></span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(musicVolume * 100)}
                  onChange={(e) => setMusicVolume(Number(e.target.value) / 100)}
                  aria-label="Chỉnh âm lượng nhạc nền"
                  className="w-36 accent-[var(--fc-audition-primary)]"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                  <Zap className="w-3.5 h-3.5 text-[var(--fc-audition-perfect)]" />
                  <span>Hiệu ứng: <span className="audition-num">{Math.round(sfxVolume * 100)}%</span></span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(sfxVolume * 100)}
                  onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
                  aria-label="Chỉnh âm lượng hiệu ứng"
                  className="w-36 accent-[var(--fc-audition-primary)]"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-slate-300" />
                  <span>Bù trễ Bluetooth: <span className="audition-num">{offsetMs >= 0 ? `+${offsetMs}` : offsetMs} ms</span></span>
                </span>
                <input
                  type="range"
                  min={-200}
                  max={200}
                  step={20}
                  value={offsetMs}
                  onChange={(e) => setOffsetMs(Number(e.target.value))}
                  aria-label="Chỉnh độ trễ âm thanh Bluetooth"
                  className="w-32 accent-[var(--fc-audition-primary)]"
                />
              </div>
            </div>

            {/* Optional Vocab Source Mode */}
            {onChangeSourceMode && sourceMode ? (
              <div className="space-y-1.5 border-t border-white/[0.08] pt-3">
                <span className="text-xs font-bold text-slate-300">Nguồn từ vựng</span>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--fc-audition-bg)]/70 border border-white/[0.08] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => onChangeSourceMode('due_or_weak')}
                    className={`py-1.5 rounded-lg font-bold transition-colors ${
                      sourceMode === 'due_or_weak'
                        ? 'bg-[var(--fc-audition-primary)] text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Từ cần ôn {typeof dueOrWeakCount === 'number' ? `(${dueOrWeakCount})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeSourceMode('all')}
                    className={`py-1.5 rounded-lg font-bold transition-colors ${
                      sourceMode === 'all'
                        ? 'bg-[var(--fc-audition-primary)] text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Tất cả từ đã học
                  </button>
                </div>
              </div>
            ) : null}

            {/* Progressive Word Ramp & Reduced Motion */}
            <div className="border-t border-[var(--fc-audition-border)] pt-3 space-y-2">
              <button
                type="button"
                data-testid="audition-lobby-reduce-motion-toggle"
                aria-pressed={appReduceMotion}
                onClick={handleToggleReduceMotion}
                className={`audition-btn w-full justify-between ${
                  appReduceMotion ? 'audition-btn--accent' : 'audition-btn--secondary'
                }`}
              >
                <span>Giảm chuyển động (giữ tín hiệu nhịp)</span>
                <span className="text-xs font-bold">{appReduceMotion ? 'BẬT' : 'TẮT'}</span>
              </button>
              <button
                type="button"
                onClick={() => setProgressiveEnabled((v) => !v)}
                className={`audition-btn w-full justify-start text-left text-xs whitespace-normal py-2 ${
                  progressiveEnabled ? 'audition-btn--accent' : 'audition-btn--secondary'
                }`}
              >
                {progressiveEnabled
                  ? '⚡ Tăng dần: 1 chữ → cụm (tiền tố · gốc từ · hậu tố) → Full từ (BẬT)'
                  : 'Gõ cả từ ngay từ lượt 1 (Nhấn để bật tăng dần)'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setLobbySettingsOpen(false)}
              className="audition-btn audition-btn--primary w-full"
            >
              Xong
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
