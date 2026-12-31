import React from 'react';
import { Check, Music2, Zap } from 'lucide-react';
import type { VocabCardRecord } from '../../../../types';
import {
  AUDITION_SWEET_SPOT,
  type AuditionCharSlot,
  type AuditionFailureFeedback,
  type AuditionGrade,
  type AuditionIntroState,
  type AuditionTurnPlan,
  type TurnBeatBudget,
} from '../../../../utils/vocabAuditionEngine';
import { AUDITION_CHUNK_LABELS, type AuditionChunkKind } from '../../../../utils/auditionWordChunks';
import type { AuditionPromptStateInfo } from '../../../../utils/vocabAuditionEngine';

const GRADE_STYLE: Record<AuditionGrade, string> = {
  PERFECT: 'bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)]',
  GREAT: 'bg-[var(--fc-audition-key)] text-[var(--fc-audition-bg)]',
  COOL: 'bg-[var(--fc-audition-primary)] text-white',
  BAD: 'bg-slate-600/85 text-slate-100',
  MISS: 'bg-[var(--fc-audition-error)] text-white',
};

const CHUNK_STYLE: Record<AuditionChunkKind, { target: string; label: string }> = {
  prefix: { target: 'border-transparent bg-transparent', label: 'text-slate-300/85' },
  root: { target: 'border-transparent bg-transparent', label: 'text-slate-300/85' },
  suffix: { target: 'border-transparent bg-transparent', label: 'text-slate-300/85' },
  syllable: { target: 'border-transparent bg-transparent', label: 'text-slate-300/85' },
  word: { target: 'border-transparent bg-transparent', label: 'text-slate-300/85' },
};

interface AuditionLearningDeckProps {
  settingsPopoverOpen: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  audioFallbackBanner: React.JSX.Element | null;
  introState: AuditionIntroState;
  handleSkipIntro: () => void;
  introGoFlash: boolean;
  isOutro: boolean;
  lastCallout: { id: number; grade: AuditionGrade; points: number; perfectChain: number; isFinishMove: boolean; revealedWord?: string | undefined; failure?: AuditionFailureFeedback | undefined; timingHint?: "Hơi sớm" | "Hơi muộn" | undefined; } | null;
  turnPromptState: AuditionPromptStateInfo;
  wrongKeyFeedback: { keyChar: string; nonce: number; } | null;
  currentTurnPlan: AuditionTurnPlan;
  stageBpm: number;
  turnNumber: number;
  currentBudget: TurnBeatBudget;
  beatCountBadgeRef: React.RefObject<HTMLSpanElement | null>;
  currentCard: VocabCardRecord;
  contextSentence: string;
  charSlots: AuditionCharSlot[];
  renderKeycap: (slot: AuditionCharSlot, idx: number) => React.JSX.Element;
  goldenZoneStartPct: number;
  goldenZoneWidthPct: number;
  orbFillRef: React.RefObject<HTMLDivElement | null>;
  orbRef: React.RefObject<HTMLDivElement | null>;
  paused: boolean;
  resolveTurn: (reason: "space" | "timeout") => void;
  typedInput: string;
  setInputFocused: React.Dispatch<React.SetStateAction<boolean>>;
  isComposingRef: React.RefObject<boolean>;
  isIntroRef: React.RefObject<boolean>;
  processAuditionSequence: (rawChars: string, startingTyped: string) => void;
  setTypedInput: React.Dispatch<React.SetStateAction<string>>;
  isOutroRef: React.RefObject<boolean>;
  inputFocused: boolean;
}

export function AuditionLearningDeck({ settingsPopoverOpen, inputRef, audioFallbackBanner, introState, handleSkipIntro, introGoFlash,
  isOutro, lastCallout, turnPromptState, wrongKeyFeedback, currentTurnPlan, stageBpm, turnNumber,
  currentBudget, beatCountBadgeRef, currentCard, contextSentence, charSlots, renderKeycap,
  goldenZoneStartPct, goldenZoneWidthPct, orbFillRef, orbRef, paused, resolveTurn, typedInput,
  setInputFocused, isComposingRef, isIntroRef, processAuditionSequence, setTypedInput, isOutroRef,
  inputFocused }: AuditionLearningDeckProps) {
  return (
    <div
      data-audition-deck="true"
      onClick={() => {
        if (!settingsPopoverOpen) {
          inputRef.current?.focus({ preventScroll: true });
        }
      }}
      className="min-h-0 h-full flex flex-col bg-[var(--fc-audition-bg)] border-t border-white/[0.08] px-3 py-1.5 sm:px-5 sm:py-2.5 overflow-y-auto"
    >
      <div className="w-full max-w-3xl mx-auto my-auto space-y-1.5 sm:space-y-2">
      {audioFallbackBanner}
      {/* Fixed-height status / callout strip (zero vertical layout shift) */}
      <div className="min-h-[26px] flex items-center justify-center">
      {introState.isIntro ? (
        <div
          data-audition-intro="active"
          className="flex items-center justify-center gap-3 rounded-xl bg-[var(--fc-audition-primary)]/15 border border-[var(--fc-audition-primary)]/35 px-3 py-1"
        >
          <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[var(--fc-audition-primary-soft)]">
            <Music2 className="w-3.5 h-3.5 animate-pulse" />
            <span>NHẠC CHỜ · {Math.max(1, Math.ceil(introState.remainingBeats))} PHÁCH</span>
          </div>
          <div
            key={introState.countdownLabel ?? 'cnt'}
            className={`audition-num text-lg font-bold tracking-widest uppercase leading-none ${
              introState.countdownLabel === 'GO!'
                ? 'text-[var(--fc-audition-perfect)] animate-bounce'
                : 'text-white'
            }`}
          >
            {introState.countdownLabel}
          </div>
          {introState.countdownLabel !== 'GO!' ? (
            <button
              type="button"
              onClick={handleSkipIntro}
              className="px-2.5 py-0.5 rounded-full bg-white/12 hover:bg-white/20 border border-white/[0.12] text-xs font-extrabold text-white transition-colors"
            >
              Bỏ qua nhạc chờ →
            </button>
          ) : null}
        </div>
      ) : !introState.isIntro && introGoFlash ? (
        <span className="px-4 py-0.5 rounded-full bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)] text-xs font-black tracking-widest uppercase animate-bounce">
          GO! LÊN NHẠC!
        </span>
      ) : isOutro ? (
        <div
          data-audition-outro="active"
          className="px-4 py-0.5 rounded-full bg-[var(--fc-audition-perfect)]/18 border border-[var(--fc-audition-perfect)]/45 text-xs font-black text-[var(--fc-audition-perfect)]"
        >
          🎵 Đang kết bài... Đang tổng hợp thống kê...
        </div>
      ) : lastCallout ? (
        <div key={lastCallout.id} className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
          <span
            className={`audition-num px-3 py-0.5 rounded-full text-xs sm:text-sm font-bold tracking-wider uppercase ${GRADE_STYLE[lastCallout.grade]}`}
          >
            {lastCallout.grade}
            {lastCallout.grade === 'PERFECT' && lastCallout.perfectChain > 1
              ? ` x${lastCallout.perfectChain}!`
              : ''}
            {lastCallout.points > 0 ? ` +${lastCallout.points}` : ''}
          </span>
          {lastCallout.timingHint ? (
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-audition-perfect)]/15 border border-[var(--fc-audition-perfect)]/45 text-xs font-bold text-[var(--fc-audition-perfect-soft)]">
              {lastCallout.timingHint}
            </span>
          ) : null}
          {lastCallout.failure ? (
            <span
              data-audition-failure-category={lastCallout.failure.category}
              data-audition-failure-code={lastCallout.failure.code}
              className={`px-2.5 py-0.5 rounded-full border text-xs font-extrabold ${
                lastCallout.failure.category === 'spelling'
                  ? 'bg-[var(--fc-audition-error)]/15 border-[var(--fc-audition-error)]/50 text-[var(--fc-audition-error-soft)]'
                  : 'bg-[var(--fc-audition-perfect)]/15 border-[var(--fc-audition-perfect)]/45 text-[var(--fc-audition-perfect-soft)]'
              }`}
            >
              {lastCallout.failure.categoryTag} · {lastCallout.failure.label}
              <span className="hidden sm:inline font-semibold opacity-85">
                {' '}· {lastCallout.failure.detail}
              </span>
            </span>
          ) : null}
          {lastCallout.revealedWord ? (
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-audition-surface)] border border-white/[0.12] text-xs font-bold text-slate-200">
              Đáp án: <span className="text-[var(--fc-audition-perfect)] audition-num">{lastCallout.revealedWord}</span>
            </span>
          ) : null}
        </div>
      ) : (
        <div
          data-audition-prompt-state={turnPromptState.phase}
          className="flex flex-wrap items-center justify-center gap-2"
        >
          {turnPromptState.phase === 'hit_space' ? (
            <span className="inline-flex items-center gap-1 px-3.5 py-0.5 rounded-full bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)] text-xs font-black tracking-wide animate-pulse">
              <Zap className="w-3.5 h-3.5" />
              <span>{turnPromptState.label}</span>
            </span>
          ) : turnPromptState.phase === 'wait_yellow' ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[var(--fc-audition-primary)]/20 border border-[var(--fc-audition-primary)]/45 text-xs font-extrabold text-[var(--fc-audition-primary-soft)]">
              <Check className="w-3 h-3 text-[var(--fc-audition-key)]" />
              <span>Đã gõ đủ · {turnPromptState.label}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[var(--fc-audition-surface)] border border-white/[0.09] text-xs font-bold text-slate-200">
              <span>{turnPromptState.label}</span>
            </span>
          )}
          {wrongKeyFeedback && turnPromptState.phase === 'typing' ? (
            <span
              key={wrongKeyFeedback.nonce}
              className="px-2.5 py-0.5 rounded-full bg-[var(--fc-audition-error)]/15 border border-[var(--fc-audition-error)]/50 text-xs font-extrabold text-[var(--fc-audition-error-soft)]"
            >
              Sai phím &ldquo;{wrongKeyFeedback.keyChar}&rdquo;
            </span>
          ) : null}
        </div>
      )}
      </div>

      {/* 3-ROW CONTENT */}
      <div className="space-y-1.5 sm:space-y-2">
        {/* ROW 1: Compact inline pill + beat badge + concise Meaning */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              {introState.isIntro ? (
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-audition-primary)]/20 border border-[var(--fc-audition-primary)]/40 font-bold uppercase tracking-wide text-[var(--fc-audition-primary-soft)]">
                  Intro Khởi Động
                </span>
              ) : (
                <span
                  className={`px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wide whitespace-nowrap ${
                    currentTurnPlan.isFinishMove
                      ? 'bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)]'
                      : 'bg-[var(--fc-audition-primary)]/18 border border-[var(--fc-audition-primary)]/35 text-[var(--fc-audition-primary-soft)]'
                  }`}
                >
                  {currentTurnPlan.isFinishMove
                    ? '⚡ Finish Move · x2'
                    : currentTurnPlan.isFullWord
                      ? `Lv.${currentTurnPlan.stageLevel} · Full từ`
                      : currentTurnPlan.isChunked
                        ? `Lv.${currentTurnPlan.stageLevel} · Gõ cụm ${currentTurnPlan.chunkSummary}`
                        : `Lv.${currentTurnPlan.stageLevel} · ${currentTurnPlan.requiredLetters}/${currentTurnPlan.totalLetters} phím`}
                </span>
              )}
            </div>

            <span className="shrink-0 font-bold text-[var(--fc-audition-muted)] audition-num whitespace-nowrap text-xs sm:text-sm">
              {Math.round(stageBpm)} BPM ·{' '}
              {introState.isIntro ? (
                <span>Còn {Math.max(1, Math.ceil(introState.remainingBeats))} phách</span>
              ) : (
                <span key={`beat-badge-${turnNumber}-${currentBudget.totalBeats}`} ref={beatCountBadgeRef}>
                  Phách 1/{currentBudget.totalBeats}
                </span>
              )}
            </span>
          </div>

          {introState.isIntro ? (
            <div className="text-sm sm:text-base font-extrabold text-slate-100 text-center leading-tight">
              Cảm nhận nhịp trống — sẵn sàng gõ khi hiện GO!
            </div>
          ) : (
            <>
              <div className="text-sm sm:text-base md:text-lg font-extrabold text-white text-center leading-tight line-clamp-2">
                {currentCard.toeic_meaning}
              </div>
              {wrongKeyFeedback ? (
                <div className="text-xs font-extrabold text-[var(--fc-audition-error-soft)] text-center">
                  Sai phím &ldquo;{wrongKeyFeedback.keyChar}&rdquo; — giữ nguyên các chữ đã đúng, thử lại ô đang sáng
                </div>
              ) : contextSentence ? (
                <p className="hidden [@media(min-height:680px)]:block text-xs text-slate-400 text-center truncate italic">
                  {contextSentence}
                </p>
              ) : null}
            </>
          )}
        </div>

        {/* ROW 2: Crisp Character Keycaps */}
        {introState.isIntro ? (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(['READY', '3', '2', '1'] as const).map((stepLabel, idx) => {
              const isActiveStep = introState.countdownLabel === stepLabel;
              return (
                <span
                  key={stepLabel}
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center audition-num text-xs font-bold transition-all select-none ${
                    isActiveStep
                      ? 'bg-[var(--fc-audition-perfect)] border-white text-[var(--fc-audition-bg)] scale-110'
                      : idx === 0
                        ? 'bg-[var(--fc-audition-primary)]/20 border-[var(--fc-audition-primary)]/45 text-[var(--fc-audition-primary-soft)]'
                        : 'bg-[var(--fc-audition-surface)] border-white/[0.10] text-slate-300'
                  }`}
                >
                  {idx === 0 ? '♪' : stepLabel}
                </span>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-wrap items-end justify-center gap-x-2 gap-y-1">
            {(() => {
              const chunks = currentTurnPlan.chunks ?? [];
              const useGroups =
                chunks.length > 1 && (currentTurnPlan.isChunked || currentTurnPlan.isFullWord);
              if (!useGroups) {
                return charSlots.map((slot, idx) =>
                  slot.char === ' ' ? (
                    <div key={idx} className="w-3" aria-hidden="true" />
                  ) : (
                    renderKeycap(slot, idx)
                  )
                );
              }
              const targetSet = new Set(currentTurnPlan.targetChunkIndices ?? []);
              return chunks.map((chunk, ci) => {
                const inChunk = charSlots
                  .map((slot, idx) => ({ slot, idx }))
                  .filter(({ slot }) => slot.chunkIndex === ci && slot.char !== ' ');
                if (inChunk.length === 0) return null;
                const isTargetChunk = targetSet.has(ci);
                const style = CHUNK_STYLE[chunk.kind];
                return (
                  <div
                    key={`chunk-${ci}`}
                    data-chunk-kind={chunk.kind}
                    data-chunk-target={isTargetChunk ? 'true' : 'false'}
                    className={`flex flex-col items-center gap-0.5 rounded-2xl border px-1.5 pt-0.5 pb-1 ${
                      isTargetChunk ? style.target : 'border-transparent opacity-70'
                    }`}
                  >
                    <span
                      className={`text-xs font-bold uppercase tracking-wider ${
                        chunk.kind === 'word' ? 'invisible' : style.label
                      }`}
                    >
                      {AUDITION_CHUNK_LABELS[chunk.kind]}
                    </span>
                    <div className="flex items-center gap-1">
                      {inChunk.map(({ slot, idx }) => renderKeycap(slot, idx))}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        )}

        {/* ROW 3: Single Beat Bar + inline SPACE button + Smart Invisible Desktop Input */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <div
              data-testid="audition-visual-beat-cue"
              data-beat-phase={turnPromptState.phase}
              aria-hidden="true"
              title="Tín hiệu nhịp thị giác"
              className="audition-visual-beat-cue"
            >
              <Music2 className="w-4 h-4" />
            </div>
            <div className="relative flex-1 min-w-0 h-8 sm:h-9 rounded-full bg-[var(--fc-audition-surface)] border border-[var(--fc-audition-border)] overflow-visible flex items-center px-1">
              {/* Beat division ticks along single sweep */}
              {Array.from({ length: Math.min(12, currentBudget.measures) }).map((_, idx) => {
                const count = Math.min(12, currentBudget.measures);
                if (idx === 0) return null;
                return (
                  <div
                    key={idx}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2 bottom-2 w-px bg-white/10"
                    style={{ left: `${(idx / count) * 100}%` }}
                  />
                );
              })}
              {/* Outer GOOD zone (48% .. 98%) */}
              <div
                className="absolute top-1 bottom-1 rounded-full bg-[var(--fc-audition-primary)]/14 border border-[var(--fc-audition-primary)]/25"
                style={{ left: '48%', width: '50%' }}
              />
              {/* Golden PERFECT target zone sized to active speed profile */}
              <div
                className={`absolute top-0.5 bottom-0.5 rounded-full bg-[var(--fc-audition-perfect)]/28 border border-[var(--fc-audition-perfect)]/80 transition-all ${
                  turnPromptState.phase === 'hit_space'
                    ? 'brightness-115'
                    : ''
                }`}
                style={{
                  left: `${goldenZoneStartPct}%`,
                  width: `${goldenZoneWidthPct}%`,
                }}
              />
              {/* Clean vertical target hairline (no confusing percentage text) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 -translate-x-1/2 w-0.5 bg-[var(--fc-audition-perfect)]"
                style={{ left: `${AUDITION_SWEET_SPOT * 100}%` }}
              />
              {/* Beat progress trail */}
              <div
                ref={orbFillRef}
                className="absolute left-0 top-2 bottom-2 rounded-full opacity-60"
                style={{
                  width: '0%',
                  background: 'linear-gradient(90deg, color-mix(in srgb, var(--fc-audition-primary) 35%, transparent), var(--fc-audition-primary))',
                }}
              />
              {/* Gliding Audition Beat Orb */}
              <div
                ref={orbRef}
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-6 rounded-full border-2 border-white transition-all ${
                  turnPromptState.phase === 'hit_space'
                    ? 'bg-[var(--fc-audition-perfect)] scale-110'
                    : turnPromptState.phase === 'wait_yellow'
                      ? 'bg-emerald-300'
                      : 'bg-[var(--fc-audition-key)]'
                }`}
                style={{ left: '0%' }}
              />
            </div>

            <button
              type="button"
              disabled={paused || introState.isIntro || isOutro}
              onClick={() => resolveTurn('space')}
              className={`min-h-[34px] sm:min-h-[38px] px-3.5 sm:px-4 rounded-xl font-black text-xs uppercase tracking-wide inline-flex items-center justify-center gap-1.5 transition-all shrink-0 disabled:opacity-50 ${
                turnPromptState.phase === 'hit_space'
                  ? 'bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)] scale-[1.03] animate-pulse'
                  : turnPromptState.phase === 'wait_yellow'
                    ? 'bg-[var(--fc-audition-primary)]/20 border border-[var(--fc-audition-primary)]/45 text-[var(--fc-audition-primary-soft)]'
                    : 'bg-[var(--fc-audition-surface-2)] hover:bg-[var(--fc-audition-surface-hover)] text-slate-200 border border-white/[0.10]'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>
                {isOutro
                  ? 'KẾT BÀI'
                  : introState.isIntro
                    ? 'CHỜ...'
                    : turnPromptState.phase === 'hit_space'
                      ? 'SPACE!'
                      : turnPromptState.phase === 'wait_yellow'
                        ? 'Chờ...'
                        : 'SPACE'}
              </span>
            </button>
          </div>

          {/* Smart Invisible Input on fine-pointer desktop; compact visible input on touch screens */}
          <input
            ref={inputRef}
            type="text"
            value={typedInput}
            disabled={paused || introState.isIntro || isOutro}
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label="Gõ các phím được tô sáng theo thứ tự"
            placeholder={
              introState.isIntro
                ? 'Chờ GO! để bắt đầu gõ...'
                : turnPromptState.label
            }
            onFocus={() => setInputFocused(true)}
            onBlur={() => setInputFocused(false)}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              if (isIntroRef.current) return;
              const val = e.currentTarget.value;
              if (val.length > typedInput.length) {
                processAuditionSequence(val.slice(typedInput.length), typedInput);
              }
            }}
            onChange={(e) => {
              if (isIntroRef.current) return;
              const nextVal = e.target.value;
              if (isComposingRef.current) {
                setTypedInput(nextVal);
                return;
              }
              if (nextVal.length < typedInput.length) {
                setTypedInput(nextVal);
                return;
              }
              const added = nextVal.startsWith(typedInput)
                ? nextVal.slice(typedInput.length)
                : nextVal;
              processAuditionSequence(added, typedInput);
            }}
            onKeyDown={(e) => {
              if (paused || isIntroRef.current || isOutroRef.current) {
                if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                }
                return;
              }
              if (e.code === 'Space' || e.key === ' ') {
                e.preventDefault();
                resolveTurn('space');
              } else if (e.key === 'Enter') {
                e.preventDefault();
                resolveTurn('space');
              }
            }}
            className="w-full px-3 py-2 rounded-xl bg-[var(--fc-audition-surface)] border border-white/[0.12] text-sm font-bold text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--fc-audition-key)] [@media(hover:hover)_and_(pointer:fine)]:sr-only"
          />

          {!inputFocused && !introState.isIntro && !isOutro && !paused && !settingsPopoverOpen ? (
            <div className="hidden [@media(hover:hover)_and_(pointer:fine)]:flex justify-center">
              <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] text-xs font-semibold text-slate-300">
                Bấm vào đây để tiếp tục gõ bàn phím
              </span>
            </div>
          ) : null}
        </div>
      </div>
      </div>
    </div>
  );
}
