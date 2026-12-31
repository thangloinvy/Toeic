import React from 'react';
import { Flame, LogOut, Maximize2, Minimize2, Pause, Play, Settings, Volume2, VolumeX } from 'lucide-react';
import { type AuditionGraphicsQuality } from '../../../../utils/vocabAuditionEngine';
import { formatAuditionDurationClock } from '../../../../utils/auditionSmartDirector';
import { AUDITION_DANCER_IDENTITY } from '../../../../utils/auditionThemeTokens';
import type { AuditionDuelGaugeState } from '../../../../utils/auditionChoreographyDirector';

interface AuditionPlayHeaderProps {
  setPlaySlot: React.Dispatch<React.SetStateAction<HTMLDivElement | null>>;
  settingsPopoverOpen: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  rivalProfile: { name: string; title: string; perfectProb: number; greatProb: number; coolProb: number; } | null;
  duelGauge: AuditionDuelGaugeState | null;
  studentName: string;
  score: number;
  isFever: boolean;
  combo: number;
  isFinalWindow: boolean;
  rivalScore: number;
  turnNumber: number;
  songClock: { elapsedSec: number; activeDurationSec: number; remainingActiveSec: number; progress: number; };
  settingsPopoverRef: React.RefObject<HTMLDivElement | null>;
  setSettingsPopoverOpen: React.Dispatch<React.SetStateAction<boolean>>;
  QUALITY_OPTIONS: readonly { id: AuditionGraphicsQuality; label: string; hint: string; }[];
  setGraphicsQuality: React.Dispatch<React.SetStateAction<AuditionGraphicsQuality>>;
  graphicsQuality: AuditionGraphicsQuality;
  appReduceMotion: boolean;
  handleToggleReduceMotion: () => void;
  setMusicMuted: React.Dispatch<React.SetStateAction<boolean>>;
  musicMuted: boolean;
  musicVolume: number;
  setMusicVolume: React.Dispatch<React.SetStateAction<number>>;
  sfxVolume: number;
  setSfxVolume: React.Dispatch<React.SetStateAction<number>>;
  ttsVolume: number;
  setTtsVolume: React.Dispatch<React.SetStateAction<number>>;
  isOutro: boolean;
  handleTogglePause: () => void;
  paused: boolean;
  toggleFullscreen: () => void;
  isFullscreen: boolean;
  handleRequestExitMidSong: () => void;
}

export function AuditionPlayHeader({ setPlaySlot, settingsPopoverOpen, inputRef, rivalProfile, duelGauge, studentName, score, isFever,
  combo, isFinalWindow, rivalScore, turnNumber, songClock, settingsPopoverRef,
  setSettingsPopoverOpen, QUALITY_OPTIONS, setGraphicsQuality, graphicsQuality, appReduceMotion,
  handleToggleReduceMotion, setMusicMuted, musicMuted, musicVolume, setMusicVolume, sfxVolume,
  setSfxVolume, ttsVolume, setTtsVolume, isOutro, handleTogglePause, paused, toggleFullscreen,
  isFullscreen, handleRequestExitMidSong }: AuditionPlayHeaderProps) {
  return (
    <div className="relative min-h-0 w-full h-full overflow-hidden">
      <div
        ref={setPlaySlot}
        className="w-full h-full"
        data-audition-stage-slot="playing"
        onClick={() => {
          if (!settingsPopoverOpen) {
            inputRef.current?.focus({ preventScroll: true });
          }
        }}
      />

    {/* TOP BAR: ONE Unified VS Tug-of-War Score Card + 4 Sleek Controls */}
    <div className="absolute top-2.5 left-3 right-3 sm:top-3 sm:left-4 sm:right-4 z-20 flex items-start justify-between gap-2 pointer-events-none">
      {/* Top-Left Unified Score / VS Tug-of-War Card */}
      <div className="pointer-events-auto rounded-2xl bg-[var(--fc-audition-bg)]/80 backdrop-blur-md border border-white/[0.09] px-3 py-1.5 sm:py-2 w-[min(300px,calc(100vw-164px))] sm:w-[330px] shadow-lg overflow-hidden">
        {rivalProfile && duelGauge ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div
                  className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider truncate max-w-[92px] sm:max-w-[110px]"
                  style={{ color: AUDITION_DANCER_IDENTITY.player.hex }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: AUDITION_DANCER_IDENTITY.player.hex }}
                  />
                  <span className="truncate">{studentName}</span>
                </div>
                <div className="audition-num text-base sm:text-lg font-bold text-white leading-tight">
                  {score.toLocaleString('vi-VN')}
                </div>
              </div>

              <div className="flex flex-col items-center shrink-0">
                {isFever ? (
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[var(--fc-audition-perfect)]/18 border border-[var(--fc-audition-perfect)]/55 text-xs font-black uppercase text-[var(--fc-audition-perfect)] audition-num">
                    <Flame className="w-3 h-3 text-[var(--fc-audition-perfect)]" />
                    {combo}x · FEVER
                  </span>
                ) : combo > 0 ? (
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[var(--fc-audition-primary)]/22 border border-[var(--fc-audition-primary)]/45 text-xs font-black uppercase text-[var(--fc-audition-primary-soft)] audition-num">
                    <Flame className="w-3 h-3 text-[var(--fc-audition-perfect)]" />
                    {combo}x
                  </span>
                ) : isFinalWindow ? (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--fc-audition-perfect)]/18 border border-[var(--fc-audition-perfect)]/55 text-xs font-black uppercase text-[var(--fc-audition-perfect)]">
                    ⚡ FINISH
                  </span>
                ) : (
                  <span className="text-xs font-black uppercase tracking-widest text-white/40">
                    VS
                  </span>
                )}
              </div>

              <div className="min-w-0 text-right">
                <div
                  className="flex items-center justify-end gap-1 text-xs font-bold uppercase tracking-wider truncate max-w-[92px] sm:max-w-[110px]"
                  style={{ color: AUDITION_DANCER_IDENTITY.rival.hex }}
                >
                  <span className="truncate">{rivalProfile.name}</span>
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: AUDITION_DANCER_IDENTITY.rival.hex }}
                  />
                </div>
                <div
                  className="audition-num text-base sm:text-lg font-bold leading-tight"
                  style={{ color: 'var(--fc-audition-error-soft)' }}
                >
                  {rivalScore.toLocaleString('vi-VN')}
                </div>
              </div>
            </div>

            {/* Sleek 6px VS Tug-of-War Gauge */}
            <div className="mt-1.5 relative h-1.5 w-full rounded-full bg-white/10 overflow-hidden flex">
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${duelGauge.playerPct}%`,
                  backgroundColor: AUDITION_DANCER_IDENTITY.player.hex,
                }}
              />
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${duelGauge.rivalPct}%`,
                  backgroundColor: AUDITION_DANCER_IDENTITY.rival.hex,
                }}
              />
              <div
                aria-hidden="true"
                className="absolute top-0 bottom-0 w-0.5 bg-white transition-all duration-300"
                style={{ left: `${duelGauge.playerPct}%`, transform: 'translateX(-50%)' }}
              />
            </div>

            <div className="mt-1 flex items-center justify-between text-xs font-bold text-slate-300 audition-num">
              <span>
                Lượt {turnNumber}
                {isFinalWindow ? (
                  <span className="ml-1.5 text-[var(--fc-audition-perfect)]">⚡ Finish</span>
                ) : null}
              </span>
              <span className="text-slate-200">
                {formatAuditionDurationClock(songClock.elapsedSec)} /{' '}
                {formatAuditionDurationClock(songClock.activeDurationSec)}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div
                  className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider truncate"
                  style={{ color: AUDITION_DANCER_IDENTITY.player.hex }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: AUDITION_DANCER_IDENTITY.player.hex }}
                  />
                  <span className="truncate">{studentName} · Lượt {turnNumber}</span>
                </div>
                <div className="audition-num text-lg font-bold text-white leading-tight">
                  {score.toLocaleString('vi-VN')}
                </div>
              </div>
              <div className="flex flex-col items-end gap-0.5 shrink-0">
                {isFever ? (
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[var(--fc-audition-perfect)]/18 border border-[var(--fc-audition-perfect)]/55 text-xs font-black uppercase text-[var(--fc-audition-perfect)] audition-num">
                    <Flame className="w-3 h-3 text-[var(--fc-audition-perfect)]" />
                    {combo}x · FEVER
                  </span>
                ) : combo > 0 ? (
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[var(--fc-audition-primary)]/22 border border-[var(--fc-audition-primary)]/45 text-xs font-black uppercase text-[var(--fc-audition-primary-soft)] audition-num">
                    <Flame className="w-3 h-3 text-[var(--fc-audition-perfect)]" />
                    {combo}x
                  </span>
                ) : isFinalWindow ? (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--fc-audition-perfect)]/18 border border-[var(--fc-audition-perfect)]/55 text-xs font-black uppercase text-[var(--fc-audition-perfect)]">
                    ⚡ FINISH
                  </span>
                ) : null}
                <span className="text-xs font-bold text-slate-300 audition-num">
                  {formatAuditionDurationClock(songClock.elapsedSec)} /{' '}
                  {formatAuditionDurationClock(songClock.activeDurationSec)}
                </span>
              </div>
            </div>
          </>
        )}

        {/* Hairline 2px song progress bar along bottom edge of score card */}
        <div className="mt-1.5 -mx-3 -mb-2 h-0.5 w-[calc(100%+1.5rem)] bg-white/10 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[var(--fc-audition-primary)] to-[var(--fc-audition-key)] transition-all duration-300"
            style={{ width: `${Math.round(songClock.progress * 100)}%` }}
          />
        </div>
      </div>

      {/* Top-Right: 4 Sleek Controls (Settings ⚙, Pause, Fullscreen, Exit) */}
      <div className="flex items-center gap-1.5 pointer-events-auto">
        <div ref={settingsPopoverRef} className="relative">
          <button
            type="button"
            onClick={() => setSettingsPopoverOpen((open) => !open)}
            aria-label="Cài đặt sân khấu & âm thanh"
            aria-expanded={settingsPopoverOpen}
            className={`inline-flex items-center justify-center min-h-11 min-w-11 p-2 rounded-xl backdrop-blur-md border transition-colors ${
              settingsPopoverOpen
                ? 'bg-[var(--fc-audition-primary)]/25 border-[var(--fc-audition-primary)]/60 text-white'
                : 'bg-[var(--fc-audition-bg)]/75 border-white/[0.10] text-slate-200 hover:bg-[var(--fc-audition-surface-2)] hover:text-white'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>

          {settingsPopoverOpen ? (
            <div
              data-audition-settings-popover="true"
              className="audition-panel absolute right-0 mt-2 w-72 shadow-2xl space-y-3 z-40"
            >
              <div className="space-y-1.5">
                <div className="audition-section-title text-xs uppercase tracking-wider text-[var(--fc-audition-muted)]">
                  Đồ họa sân khấu
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-[var(--fc-radius-option)] bg-[var(--fc-audition-bg)]/80 border border-[var(--fc-audition-border)] p-1 text-xs font-bold">
                  {QUALITY_OPTIONS.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setGraphicsQuality(q.id)}
                      className={`min-h-[36px] px-2 py-1 rounded-[var(--fc-radius-button)] transition-colors ${
                        graphicsQuality === q.id
                          ? 'bg-[var(--fc-audition-primary)] text-[var(--fc-audition-text)]'
                          : 'text-[var(--fc-audition-muted)] hover:text-[var(--fc-audition-text)]'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-[var(--fc-audition-border)] pt-2.5">
                <button
                  type="button"
                  data-testid="audition-reduce-motion-toggle"
                  aria-pressed={appReduceMotion}
                  onClick={handleToggleReduceMotion}
                  className={`audition-btn w-full justify-between ${
                    appReduceMotion ? 'audition-btn--accent' : 'audition-btn--secondary'
                  }`}
                >
                  <span>Giảm chuyển động</span>
                  <span className="text-xs font-bold">{appReduceMotion ? 'BẬT' : 'TẮT'}</span>
                </button>
              </div>

              <div className="space-y-2 border-t border-[var(--fc-audition-border)] pt-2.5 text-xs font-bold text-[var(--fc-audition-text)]">
                <div className="flex items-center justify-between">
                  <span>Âm thanh</span>
                  <button
                    type="button"
                    onClick={() => setMusicMuted((m) => !m)}
                    aria-label={musicMuted ? 'Bật nhạc nền' : 'Tắt nhạc nền'}
                    className="audition-btn audition-btn--secondary min-h-[36px] px-2.5 text-xs"
                  >
                    {musicMuted ? (
                      <>
                        <VolumeX className="w-3.5 h-3.5 text-[var(--fc-audition-error)]" />
                        <span>Đã tắt</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-[var(--fc-audition-key)]" />
                        <span>Đang bật</span>
                      </>
                    )}
                  </button>
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between text-xs text-[var(--fc-audition-muted)]">
                    <span>Nhạc nền</span>
                    <span className="audition-num">{Math.round(musicVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(musicVolume * 100)}
                    onChange={(e) => setMusicVolume(Number(e.target.value) / 100)}
                    aria-label="Âm lượng nhạc nền"
                    className="w-full accent-[var(--fc-audition-primary)]"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-xs text-[var(--fc-audition-muted)]">
                    <span>Hiệu ứng (SFX)</span>
                    <span className="audition-num">{Math.round(sfxVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(sfxVolume * 100)}
                    onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
                    aria-label="Âm lượng hiệu ứng"
                    className="w-full accent-[var(--fc-audition-primary)]"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-xs text-[var(--fc-audition-muted)]">
                    <span>Đọc từ vựng</span>
                    <span className="audition-num">{Math.round(ttsVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(ttsVolume * 100)}
                    onChange={(e) => setTtsVolume(Number(e.target.value) / 100)}
                    aria-label="Âm lượng giọng đọc từ vựng"
                    className="w-full accent-[var(--fc-audition-primary)]"
                  />
                </label>
              </div>
            </div>
          ) : null}
        </div>

        <button
          type="button"
          disabled={isOutro}
          onClick={handleTogglePause}
          aria-label={paused ? 'Tiếp tục' : 'Tạm dừng'}
          className="min-h-11 min-w-11 justify-center inline-flex items-center p-2 rounded-xl bg-[var(--fc-audition-bg)]/75 backdrop-blur-md border border-white/[0.10] text-slate-200 hover:bg-[var(--fc-audition-surface-2)] hover:text-white disabled:opacity-45"
        >
          {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? 'Thu nhỏ màn hình' : 'Toàn màn hình'}
          className="min-h-11 min-w-11 justify-center inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[var(--fc-audition-bg)]/75 hover:bg-[var(--fc-audition-surface-2)] backdrop-blur-md border border-white/[0.10] text-xs font-bold text-slate-200 hover:text-white transition-colors"
        >
          {isFullscreen ? (
            <>
              <Minimize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Thu nhỏ</span>
            </>
          ) : (
            <>
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Toàn màn hình</span>
            </>
          )}
        </button>

        <button
          type="button"
          disabled={isOutro}
          onClick={handleRequestExitMidSong}
          aria-label="Thoát giữa bài hát"
          className="inline-flex min-h-11 min-w-11 justify-center items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-[var(--fc-audition-bg)]/75 hover:bg-[var(--fc-audition-error)]/20 backdrop-blur-md border border-white/[0.10] hover:border-[var(--fc-audition-error)]/50 text-xs font-bold text-slate-200 hover:text-[var(--fc-audition-error-soft)] transition-colors disabled:opacity-45"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Thoát</span>
        </button>
      </div>
    </div>
    </div>
  );
}
