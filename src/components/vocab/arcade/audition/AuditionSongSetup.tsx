import React from 'react';
import { Clock, Gamepad2, Maximize2, Pause, Play, Swords } from 'lucide-react';
import type { VocabCardRecord } from '../../../../types';
import {
  AUDITION_SPEED_PROFILES,
  AUDITION_TRACKS,
  type AuditionBattleMode,
  type AuditionPaceMode,
  type AuditionPromptMode,
  type AuditionTrackId,
  type AuditionTrackSpec,
} from '../../../../utils/vocabAuditionEngine';
import { formatAuditionDurationClock } from '../../../../utils/auditionSmartDirector';
import { AUDITION_DANCER_IDENTITY, AUDITION_THEME } from '../../../../utils/auditionThemeTokens';
import type { AuditionSpeedProfile } from '../../../../utils/vocabAuditionEngine';
import type { AuditionAvatarPreset } from '../../../../utils/vrmDanceChoreography';
import type { AuditionSongDurationPlan } from '../../../../utils/auditionMusicMath';

interface AuditionSongSetupProps {
  audioFallbackBanner: React.JSX.Element | null;
  allTracks: AuditionTrackSpec[];
  teacherTracks: AuditionTrackSpec[];
  trackId: AuditionTrackId;
  previewingTrackId: string | null;
  hasExplicitTrackPrefRef: React.RefObject<boolean>;
  setTrackId: React.Dispatch<React.SetStateAction<AuditionTrackId>>;
  handleToggleTrackPreview: (targetTrack: AuditionTrackSpec) => void;
  setPromptMode: React.Dispatch<React.SetStateAction<AuditionPromptMode>>;
  promptMode: AuditionPromptMode;
  speedProfile: AuditionSpeedProfile;
  paceMode: AuditionPaceMode;
  setPaceMode: React.Dispatch<React.SetStateAction<AuditionPaceMode>>;
  battleMode: AuditionBattleMode;
  setBattleMode: React.Dispatch<React.SetStateAction<AuditionBattleMode>>;
  rivalAvatar: AuditionAvatarPreset | null;
  rivalProfile: { name: string; title: string; perfectProb: number; greatProb: number; coolProb: number; } | null;
  track: AuditionTrackSpec;
  lobbySongPlan: AuditionSongDurationPlan;
  weakReadyCount: number;
  poolCards: VocabCardRecord[];
  musicLoadFraction: number | null;
  handleStartGame: () => Promise<void>;
  isFullscreen: boolean;
  enterFullscreen: () => void;
}

export function AuditionSongSetup({ audioFallbackBanner, allTracks, teacherTracks, trackId, previewingTrackId, hasExplicitTrackPrefRef,
  setTrackId, handleToggleTrackPreview, setPromptMode, promptMode, speedProfile, paceMode,
  setPaceMode, battleMode, setBattleMode, rivalAvatar, rivalProfile, track, lobbySongPlan,
  weakReadyCount, poolCards, musicLoadFraction, handleStartGame, isFullscreen, enterFullscreen }: AuditionSongSetupProps) {
  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Scrollable Song & Difficulty Area */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
        {audioFallbackBanner}
        {/* 1. Song List */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
              Chọn bài hát
            </span>
            <span className="text-xs font-bold text-slate-400 audition-num">
              {allTracks.length} bài
            </span>
          </div>

          <div className="space-y-1.5">
            {teacherTracks.map((t) => {
              const selected = t.id === trackId;
              const isPreviewing = previewingTrackId === t.id;
              return (
                <div
                  key={t.id}
                  className={`px-2.5 py-2 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                    selected
                      ? 'bg-[var(--fc-audition-primary)]/18 border-[var(--fc-audition-primary)]/70'
                      : 'bg-[var(--fc-audition-surface-2)]/55 border-white/[0.07] hover:bg-[var(--fc-audition-surface-2)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      hasExplicitTrackPrefRef.current = true;
                      setTrackId(t.id);
                    }}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-white truncate">
                        {t.title}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-full text-xs font-bold shrink-0 bg-[var(--fc-audition-primary)]/25 text-[var(--fc-audition-primary-soft)] border border-[var(--fc-audition-primary)]/35">
                        Nhạc lớp
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 truncate audition-num">
                      {t.vibe} · {t.bpm} BPM
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleTrackPreview(t)}
                    aria-label={isPreviewing ? `Dừng nghe thử ${t.title}` : `Nghe thử ${t.title}`}
                    className={`p-1.5 rounded-lg shrink-0 transition-colors ${
                      isPreviewing
                        ? 'bg-[var(--fc-audition-primary)] text-white'
                        : 'bg-white/[0.08] hover:bg-white/[0.14] text-slate-200'
                    }`}
                  >
                    {isPreviewing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                </div>
              );
            })}

            {AUDITION_TRACKS.map((t) => {
              const selected = t.id === trackId;
              const isPreviewing = previewingTrackId === t.id;
              return (
                <div
                  key={t.id}
                  className={`px-2.5 py-2 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                    selected
                      ? 'bg-[var(--fc-audition-primary)]/18 border-[var(--fc-audition-primary)]/70'
                      : 'bg-[var(--fc-audition-surface-2)]/55 border-white/[0.07] hover:bg-[var(--fc-audition-surface-2)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      hasExplicitTrackPrefRef.current = true;
                      setTrackId(t.id);
                    }}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-white truncate">
                        {t.title}
                      </span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs font-bold bg-[var(--fc-audition-bg)]/75 text-slate-200 border border-white/[0.08] shrink-0 audition-num">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: t.accentHex }}
                        />
                        {t.bpm} BPM
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 truncate">
                      {t.vibe} · {t.difficultyLabel}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleTrackPreview(t)}
                    aria-label={isPreviewing ? `Dừng nghe thử ${t.title}` : `Nghe thử ${t.title}`}
                    className={`p-1.5 rounded-lg shrink-0 transition-colors ${
                      isPreviewing
                        ? 'bg-[var(--fc-audition-primary)] text-white'
                        : 'bg-white/[0.08] hover:bg-white/[0.14] text-slate-200'
                    }`}
                  >
                    {isPreviewing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* 2. Compact Word Recall Mode */}
        <div className="space-y-1.5">
          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
            Độ khó nhớ từ
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setPromptMode('full_visible')}
              className={`p-2 rounded-xl border text-center transition-all ${
                promptMode === 'full_visible'
                  ? 'bg-[var(--fc-audition-primary)]/22 border-[var(--fc-audition-primary)]/75 text-white'
                  : 'bg-[var(--fc-audition-surface-2)]/55 border-white/[0.07] text-slate-300 hover:bg-[var(--fc-audition-surface-2)]'
              }`}
            >
              <div className="text-xs font-extrabold leading-tight">Nhìn chữ</div>
              <div className="text-xs font-bold text-slate-300 mt-0.5 audition-num">×0.45 ★</div>
            </button>
            <button
              type="button"
              onClick={() => setPromptMode('warmup_hint')}
              className={`p-2 rounded-xl border text-center transition-all ${
                promptMode === 'warmup_hint'
                  ? 'bg-[var(--fc-audition-primary)]/22 border-[var(--fc-audition-primary)]/75 text-white'
                  : 'bg-[var(--fc-audition-surface-2)]/55 border-white/[0.07] text-slate-300 hover:bg-[var(--fc-audition-surface-2)]'
              }`}
            >
              <div className="text-xs font-extrabold leading-tight">Gợi ý ?</div>
              <div className="text-xs font-bold text-slate-200 mt-0.5 audition-num">×1.0 ★</div>
            </button>
            <button
              type="button"
              onClick={() => setPromptMode('battle_recall')}
              className={`p-2 rounded-xl border text-center transition-all ${
                promptMode === 'battle_recall'
                  ? 'bg-[var(--fc-audition-primary)]/22 border-[var(--fc-audition-primary)]/75 text-white'
                  : 'bg-[var(--fc-audition-surface-2)]/55 border-white/[0.07] text-slate-300 hover:bg-[var(--fc-audition-surface-2)]'
              }`}
            >
              <div className="text-xs font-extrabold leading-tight">Ẩn chữ</div>
              <div className="text-xs font-bold text-[var(--fc-audition-perfect)] mt-0.5 audition-num">×1.5 ★</div>
            </button>
          </div>
        </div>

        {/* 3. Speed & Opponent */}
        <div className="grid grid-cols-1 gap-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-300">Tốc độ</span>
              <span className="font-bold text-[var(--fc-audition-perfect)] audition-num">
                Điểm x{speedProfile.scoreMultiplier}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1 rounded-xl bg-[var(--fc-audition-bg)]/70 border border-white/[0.08] p-0.5">
              {(['ultra_slow', 'relaxed', 'normal', 'fast', 'crazy'] as const).map((pid) => {
                const prof = AUDITION_SPEED_PROFILES[pid];
                const active = paceMode === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    data-audition-pace-option={pid}
                    aria-pressed={active}
                    onClick={() => setPaceMode(pid)}
                    className={`py-1.5 px-1 rounded-lg text-xs font-extrabold transition-all whitespace-nowrap ${
                      active
                        ? 'bg-[var(--fc-audition-primary)] text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {prof.label.split(' · ')[0]}
                  </button>
                );
              })}
            </div>
            <div className="text-xs text-slate-300 truncate">
              {speedProfile.orbHint}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-xs font-bold text-slate-300 flex items-center gap-1">
              <Swords className="w-3 h-3" style={{ color: AUDITION_DANCER_IDENTITY.rival.hex }} />
              <span>Đối thủ</span>
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--fc-audition-bg)]/70 border border-white/[0.08] p-0.5">
              {(
                [
                  { id: 'solo', label: 'Solo' },
                  { id: 'rival_rookie', label: 'Minji' },
                  { id: 'rival_dancer', label: 'Kai' },
                  { id: 'rival_idol', label: 'Sora' },
                ] as const
              ).map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  aria-pressed={battleMode === bm.id}
                  data-audition-rival-option={bm.id}
                  onClick={() => setBattleMode(bm.id)}
                  className={`py-1.5 rounded-lg text-xs font-extrabold transition-all border ${
                    battleMode === bm.id
                      ? bm.id === 'solo'
                        ? 'bg-[var(--fc-audition-primary)] border-[var(--fc-audition-primary)] text-white'
                        : 'bg-[var(--fc-audition-rival)]/22 border-[var(--fc-audition-rival)]/60 text-[var(--fc-audition-error-soft)]'
                      : 'border-transparent text-slate-300 hover:text-white'
                  }`}
                >
                  {bm.label}
                </button>
              ))}
            </div>
            <div
              data-audition-rival-summary="true"
              className="flex items-center gap-1.5 text-xs text-slate-300 pt-0.5 truncate"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor:
                    rivalAvatar?.themeColor ?? AUDITION_THEME.primary,
                }}
              />
              <span className="truncate">
                {rivalProfile
                  ? `${rivalProfile.name} · ${rivalProfile.title}`
                  : 'Tự luyện một mình · Không có đối thủ'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* PINNED ABOVE-THE-FOLD PLAY NOW FOOTER */}
      <div className="shrink-0 border-t border-white/[0.08] p-3.5 bg-[var(--fc-audition-bg)]/85 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-300 audition-num">
          <span className="truncate text-white font-sans">{track.title}</span>
          <span className="shrink-0 inline-flex items-center gap-1 text-slate-300">
            <Clock className="w-3 h-3" />
            ~{formatAuditionDurationClock(lobbySongPlan.activeDurationSec)} · {weakReadyCount}/{poolCards.length} từ cần ôn
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-audition-play-now="true"
            disabled={musicLoadFraction !== null}
            onClick={() => void handleStartGame()}
            className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[var(--fc-audition-primary)] hover:bg-[var(--fc-audition-primary-deep)] text-white text-sm font-black tracking-wide transition-colors disabled:opacity-70 disabled:cursor-wait"
          >
            <Gamepad2 className="w-4 h-4" />
            <span>
              {musicLoadFraction !== null
                ? `Đang tải nhạc ${Math.round(musicLoadFraction * 100)}%...`
                : 'CHƠI NGAY'}
            </span>
          </button>

          {!isFullscreen ? (
            <button
              type="button"
              disabled={musicLoadFraction !== null}
              onClick={() => {
                enterFullscreen();
                void handleStartGame();
              }}
              title="Chơi Toàn màn hình"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-2xl bg-[var(--fc-audition-surface-2)] hover:bg-[var(--fc-audition-surface-hover)] border border-white/[0.10] text-slate-100 text-xs font-extrabold transition-colors disabled:opacity-50 shrink-0"
            >
              <Maximize2 className="w-4 h-4" />
              <span className="hidden sm:inline">Toàn màn</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
