import React from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Coins,
  Flame,
  Gamepad2,
  Layers,
  LogOut,
  Minimize2,
  Music,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  formatTimingOffsetLabel,
  type AuditionGameSkillSummary,
  type AuditionPostDanceReportData,
} from '../../../utils/auditionSmartDirector';
import type { AuditionGrade } from '../../../utils/vocabAuditionEngine';

interface AuditionPostDanceReportProps {
  report: AuditionPostDanceReportData;
  trackTitle: string;
  bpm: number;
  score: number;
  studentName: string;
  rivalName?: string | null;
  rivalScore?: number | null;
  maxCombo: number;
  maxPerfectChain: number;
  durationLabel: string;
  isCompleted: boolean;
  isNewPersonalBest: boolean;
  coinsAwarded?: number | null;
  streakBonus?: number;
  starRewardReason?: string | null;
  coinsBalance?: number;
  isFullscreen: boolean;
  onExitFullscreen?: () => void;
  onPlayAgain: () => void;
  onOpenShop?: () => void;
  onReviewMissedInFlashcard?: (words: string[]) => void;
  onBackToArcade: () => void;
}

const GRADE_CHIP: Record<AuditionGrade, string> = {
  PERFECT:
    'bg-[var(--fc-audition-perfect)]/20 text-[var(--fc-audition-perfect-soft)] border-[var(--fc-audition-perfect)]/45',
  GREAT:
    'bg-[var(--fc-audition-key)]/20 text-[var(--fc-audition-key)] border-[var(--fc-audition-key)]/45',
  COOL:
    'bg-[var(--fc-audition-success)]/20 text-[var(--fc-audition-success-soft)] border-[var(--fc-audition-success)]/45',
  BAD:
    'bg-white/10 text-[var(--fc-audition-muted)] border-white/20',
  MISS:
    'bg-[var(--fc-audition-error)]/20 text-[var(--fc-audition-error-soft)] border-[var(--fc-audition-error)]/45',
};

const TENDENCY_META: Record<
  AuditionGameSkillSummary['timingTendency'],
  { label: string; className: string }
> = {
  on_beat: {
    label: 'Chuẩn nhịp',
    className:
      'bg-[var(--fc-audition-success)]/18 text-[var(--fc-audition-success-soft)] border-[var(--fc-audition-success)]/40',
  },
  early: {
    label: 'Hay bấm sớm',
    className:
      'bg-[var(--fc-audition-perfect)]/18 text-[var(--fc-audition-perfect-soft)] border-[var(--fc-audition-perfect)]/40',
  },
  late: {
    label: 'Hay bấm trễ',
    className:
      'bg-[var(--fc-audition-key)]/18 text-[var(--fc-audition-key)] border-[var(--fc-audition-key)]/40',
  },
  none: {
    label: 'Chưa đủ mẫu',
    className:
      'bg-white/10 text-[var(--fc-audition-muted)] border-white/15',
  },
};

const BUCKET_META = [
  {
    key: 'urgent' as const,
    title: 'Cần ôn gấp',
    subtitle: 'Chưa gõ đúng chính tả / trượt từ',
    cardClass:
      'bg-[var(--fc-audition-error)]/10 border-[var(--fc-audition-error)]/35',
    badgeClass:
      'bg-[var(--fc-audition-error)]/20 text-[var(--fc-audition-error-soft)] border-[var(--fc-audition-error)]/45',
    titleClass: 'text-[var(--fc-audition-error-soft)]',
    emptyText: 'Không có từ nào bị sai chính tả nặng!',
  },
  {
    key: 'weak' as const,
    title: 'Cần luyện thêm',
    subtitle: 'Còn nhầm phím hoặc lúc đúng lúc sai',
    cardClass:
      'bg-[var(--fc-audition-perfect)]/10 border-[var(--fc-audition-perfect)]/35',
    badgeClass:
      'bg-[var(--fc-audition-perfect)]/20 text-[var(--fc-audition-perfect-soft)] border-[var(--fc-audition-perfect)]/45',
    titleClass: 'text-[var(--fc-audition-perfect-soft)]',
    emptyText: 'Không có từ ở nhóm cần luyện thêm.',
  },
  {
    key: 'mastered' as const,
    title: 'Đã nhớ từ',
    subtitle: 'Gõ đúng chính tả ổn định',
    cardClass:
      'bg-[var(--fc-audition-success)]/10 border-[var(--fc-audition-success)]/35',
    badgeClass:
      'bg-[var(--fc-audition-success)]/20 text-[var(--fc-audition-success-soft)] border-[var(--fc-audition-success)]/45',
    titleClass: 'text-[var(--fc-audition-success-soft)]',
    emptyText: 'Hãy gõ đúng thêm các từ trong bài để ghi nhận từ đã nhớ.',
  },
] as const;

export const AuditionPostDanceReport: React.FC<AuditionPostDanceReportProps> = ({
  report,
  trackTitle,
  bpm,
  score,
  studentName,
  rivalName,
  rivalScore,
  maxCombo,
  maxPerfectChain,
  durationLabel,
  isCompleted,
  isNewPersonalBest,
  coinsAwarded,
  streakBonus = 0,
  starRewardReason,
  coinsBalance,
  isFullscreen,
  onExitFullscreen,
  onPlayAgain,
  onOpenShop,
  onReviewMissedInFlashcard,
  onBackToArcade,
}) => {
  const wordsToReview = [
    ...report.buckets.urgent.map((w) => w.word),
    ...report.buckets.weak.map((w) => w.word),
  ];

  const weakestChunk =
    report.chunkBreakdown.find((c) => c.errors > 0 && c.accuracyPct < 90) ?? null;

  const showNewPbBadge = isCompleted && isNewPersonalBest && score > 0;

  const headline = !isCompleted
    ? '⏸️ Đã dừng giữa bài hát — Thống kê nhanh'
    : score === 0
      ? '🎧 Lượt làm quen — Chưa ghi điểm nào, cùng xem điểm cần cải thiện nhé!'
      : rivalName
        ? score > (rivalScore ?? 0)
          ? `🏆 Chiến thắng ${rivalName}!`
          : score === (rivalScore ?? 0)
            ? `🤝 Hòa điểm cùng ${rivalName}!`
            : `🔥 Chưa vượt qua ${rivalName} — Thử lại ngay!`
        : '✨ Hoàn thành trọn bài Audition 3D!';

  const tendency = TENDENCY_META[report.gameSkill.timingTendency];

  const maxTrendScore = Math.max(
    score,
    ...report.comparison.recentPoints.map((p) => p.score),
    1000
  );

  return (
    <div
      data-audition-report="true"
      className={`audition-theme ${isFullscreen ? 'max-w-5xl mx-auto w-full space-y-4 pb-6' : 'space-y-4'}`}
    >
      {/* Hero Banner */}
      <div className="audition-panel bg-gradient-to-br from-[var(--fc-audition-bg)] via-[var(--fc-audition-surface)] to-[var(--fc-audition-surface-2)] border-[var(--fc-audition-primary)]/40 p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--fc-audition-key)]">
                Audition 3D · {trackTitle} ({bpm} BPM)
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  isCompleted
                    ? 'bg-[var(--fc-audition-success)]/18 border-[var(--fc-audition-success)]/45 text-[var(--fc-audition-success-soft)]'
                    : 'bg-[var(--fc-audition-perfect)]/18 border-[var(--fc-audition-perfect)]/45 text-[var(--fc-audition-perfect-soft)]'
                }`}
              >
                {isCompleted ? 'Trọn bài hát' : 'Thoát giữa bài · Không tính kỷ lục'}
              </span>
              {showNewPbBadge ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)] text-xs font-black">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  KỶ LỤC MỚI!
                </span>
              ) : null}
            </div>
            <h3 className="text-lg sm:text-2xl font-bold leading-snug text-[var(--fc-audition-text)]">
              {headline}
            </h3>
            {!isCompleted ? (
              <p className="text-sm text-[var(--fc-audition-perfect-soft)]">
                Dữ liệu từ vựng em đã gõ vẫn được lưu để bài sau ưu tiên ôn các từ còn yếu.
              </p>
            ) : (
              <p className="text-sm text-[var(--fc-audition-muted)]">
                Báo cáo tách riêng{' '}
                <b className="text-[var(--fc-audition-success-soft)]">khả năng nhớ từ</b> và{' '}
                <b className="text-[var(--fc-audition-key)]">kỹ năng bắt nhịp</b> để em biết rõ cần luyện gì.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {rivalName ? (
              <div className="audition-panel-sub flex items-center gap-3 text-sm font-bold audition-num py-2">
                <span className="text-[var(--fc-audition-player)]">
                  {studentName}: {score.toLocaleString('vi-VN')}
                </span>
                <span className="text-white/40">vs</span>
                <span className="text-[var(--fc-audition-rival)]">
                  {rivalName}: {(rivalScore ?? 0).toLocaleString('vi-VN')}
                </span>
              </div>
            ) : null}
            {isFullscreen && onExitFullscreen ? (
              <button
                type="button"
                onClick={onExitFullscreen}
                className="audition-btn audition-btn--secondary"
              >
                <Minimize2 className="w-4 h-4" aria-hidden="true" />
                <span>Thu nhỏ</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onBackToArcade}
              className="audition-btn audition-btn--danger"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Thoát</span>
            </button>
          </div>
        </div>
      </div>

      {/* Group 1: Kỹ năng tiếng Anh */}
      <section
        data-audition-report-group="english"
        className="audition-panel space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-[var(--fc-audition-success)]/18 text-[var(--fc-audition-success-soft)] border border-[var(--fc-audition-success)]/35 inline-flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h4 className="audition-section-title">1. Kỹ năng tiếng Anh</h4>
              <p className="text-xs sm:text-sm text-[var(--fc-audition-muted)]">
                Đánh giá thuần chính tả và trí nhớ từ vựng (không trừ điểm khi bấm Space lệch nhịp)
              </p>
            </div>
          </div>

          {wordsToReview.length > 0 && onReviewMissedInFlashcard ? (
            <button
              type="button"
              onClick={() => onReviewMissedInFlashcard(wordsToReview)}
              className="audition-btn audition-btn--primary"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              <span>Ôn {wordsToReview.length} từ bằng Flashcard</span>
            </button>
          ) : null}
        </div>

        {/* 3 English KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="audition-panel-sub space-y-1 border-[var(--fc-audition-success)]/30">
            <div className="text-xs font-bold text-[var(--fc-audition-success-soft)]">
              Chính xác chính tả
            </div>
            <div className="text-2xl font-bold text-[var(--fc-audition-text)] audition-num">
              {report.englishSkill.spellingAccuracyPct}%
            </div>
            <div className="text-xs text-[var(--fc-audition-muted)] audition-num">
              {report.englishSkill.spellingCorrectTurns}/{report.totalTurns} lượt gõ đúng
              {report.englishSkill.cleanSpellingTurns !== report.englishSkill.spellingCorrectTurns
                ? ` (${report.englishSkill.cleanSpellingTurns} sạch)`
                : ''}
            </div>
          </div>
          <div className="audition-panel-sub space-y-1 border-[var(--fc-audition-key)]/30">
            <div className="text-xs font-bold text-[var(--fc-audition-key)]">Từ đã nhớ</div>
            <div className="text-2xl font-bold text-[var(--fc-audition-text)] audition-num">
              {report.englishSkill.rememberedWordsCount}{' '}
              <span className="text-sm font-semibold text-[var(--fc-audition-muted)]">
                / {report.wordRows.length} từ
              </span>
            </div>
            <div className="text-xs text-[var(--fc-audition-muted)]">
              Gõ đúng chính tả ổn định
            </div>
          </div>
          <div className="audition-panel-sub space-y-1 border-[var(--fc-audition-error)]/30">
            <div className="text-xs font-bold text-[var(--fc-audition-error-soft)]">
              Từ cần ôn
            </div>
            <div className="text-2xl font-bold text-[var(--fc-audition-text)] audition-num">
              {report.englishSkill.reviewWordsCount}{' '}
              <span className="text-sm font-semibold text-[var(--fc-audition-muted)]">từ</span>
            </div>
            <div className="text-xs text-[var(--fc-audition-muted)]">
              Ưu tiên lặp lại ở bài sau
            </div>
          </div>
        </div>

        {/* Reassurance banner when student knows words but missed Space timing */}
        {report.englishSkill.timingOnlyMissWords.length > 0 ? (
          <div className="audition-panel-sub border-[var(--fc-audition-key)]/35 bg-[var(--fc-audition-key)]/10 text-sm text-[var(--fc-audition-text)] flex items-start gap-2.5">
            <Music className="w-4 h-4 text-[var(--fc-audition-key)] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Em đã gõ đúng chữ nhưng bấm SPACE lệch nhịp ở{' '}
              <b>{report.englishSkill.timingOnlyMissWords.length} từ</b>:{' '}
              <b>{report.englishSkill.timingOnlyMissWords.join(', ')}</b>. Các từ này vẫn được tính là{' '}
              <b>em đã nhớ chính tả</b>.
            </span>
          </div>
        ) : null}

        {/* 3 Word Mastery Buckets */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {BUCKET_META.map((b) => {
            const list = report.buckets[b.key];
            return (
              <div
                key={b.key}
                data-audition-bucket={b.key}
                className={`rounded-xl border p-3.5 space-y-2.5 ${b.cardClass}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className={`text-sm font-bold ${b.titleClass}`}>{b.title}</div>
                    <div className="text-xs text-[var(--fc-audition-muted)]">{b.subtitle}</div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border text-xs font-bold tabular-nums ${b.badgeClass}`}
                  >
                    {list.length}
                  </span>
                </div>

                {list.length === 0 ? (
                  <p className="text-xs text-[var(--fc-audition-muted)] italic">{b.emptyText}</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {list.map((row) => (
                      <span
                        key={row.wordKey}
                        title={row.meaning}
                        className="inline-flex flex-wrap items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-audition-bg)]/80 border border-[var(--fc-audition-border-strong)] text-xs font-bold text-[var(--fc-audition-text)]"
                      >
                        <span>{row.word}</span>
                        {row.wrongKeyCount > 0 ? (
                          <span className="text-xs font-bold text-[var(--fc-audition-error-soft)]">
                            · {row.wrongKeyCount} lỗi
                          </span>
                        ) : null}
                        {row.timingMissCount > 0 ? (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--fc-audition-key)]/18 text-[var(--fc-audition-key)] text-xs font-semibold">
                            lệch nhịp
                          </span>
                        ) : null}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Chunk-Type Error Analysis */}
        <div
          data-audition-chunk-stats="true"
          className="audition-panel-sub space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-[var(--fc-audition-text)]">
            <Layers className="w-4 h-4 text-[var(--fc-audition-primary-soft)]" aria-hidden="true" />
            <span>Phân tích chính tả theo cụm từ</span>
          </div>

          {report.chunkBreakdown.length === 0 ? (
            <p className="text-sm text-[var(--fc-audition-muted)]">
              Chưa có dữ liệu lượt gõ để phân tích cụm.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {report.chunkBreakdown.map((cs) => (
                <div key={cs.kind} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span className="font-bold text-[var(--fc-audition-text)]">{cs.label}</span>
                    <span className="text-[var(--fc-audition-muted)] tabular-nums">
                      {cs.accuracyPct}% ({cs.attempts - cs.errors}/{cs.attempts})
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        cs.accuracyPct >= 85
                          ? 'bg-[var(--fc-audition-success)]'
                          : cs.accuracyPct >= 65
                            ? 'bg-[var(--fc-audition-perfect)]'
                            : 'bg-[var(--fc-audition-error)]'
                      }`}
                      style={{ width: `${cs.accuracyPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {weakestChunk ? (
            <div className="rounded-xl bg-[var(--fc-audition-perfect)]/12 border border-[var(--fc-audition-perfect)]/35 px-3 py-2 text-sm text-[var(--fc-audition-perfect-soft)] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Em dễ vấp nhất ở cụm <b>{weakestChunk.label}</b> ({weakestChunk.errors}/
                {weakestChunk.attempts} lượt lỗi). Lần sau đọc nhẩm kỹ phần{' '}
                <b>{weakestChunk.label.toLowerCase()}</b> trước khi gõ nhé!
              </span>
            </div>
          ) : report.chunkBreakdown.length > 0 ? (
            <div className="rounded-xl bg-[var(--fc-audition-success)]/12 border border-[var(--fc-audition-success)]/35 px-3 py-2 text-sm text-[var(--fc-audition-success-soft)] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Các cụm từ vựng đều đạt độ chính xác chính tả tốt!</span>
            </div>
          ) : null}
        </div>
      </section>

      {/* Group 2: Kỹ năng chơi game */}
      <section
        data-audition-report-group="game"
        className="audition-panel space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-[var(--fc-audition-primary)]/22 text-[var(--fc-audition-primary-soft)] border border-[var(--fc-audition-primary)]/40 inline-flex items-center justify-center shrink-0">
              <Gamepad2 className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h4 className="audition-section-title">2. Kỹ năng chơi game</h4>
              <p className="text-xs sm:text-sm text-[var(--fc-audition-muted)]">
                Điểm số, độ bắt nhịp SPACE, chuỗi Perfect và thời gian nhảy
              </p>
            </div>
          </div>
          <span className={`px-3 py-1 rounded-full border text-xs font-bold ${tendency.className}`}>
            {tendency.label}
            {report.gameSkill.avgTimingOffsetMs !== null
              ? ` (${formatTimingOffsetLabel(report.gameSkill.avgTimingOffsetMs)})`
              : ''}
          </span>
        </div>

        {/* 4 Game KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="audition-panel-sub bg-[var(--fc-audition-bg)] border-[var(--fc-audition-perfect)]/35 space-y-1">
            <div className="text-xs font-bold text-[var(--fc-audition-perfect)] inline-flex items-center gap-1">
              <Award className="w-3.5 h-3.5" aria-hidden="true" />
              Tổng điểm
            </div>
            <div className="audition-num text-xl font-bold text-[var(--fc-audition-text)]">
              {score.toLocaleString('vi-VN')} đ
            </div>
          </div>
          <div className="audition-panel-sub space-y-1">
            <div className="text-xs font-bold text-[var(--fc-audition-primary-soft)]">
              Bắt nhịp
            </div>
            <div className="audition-num text-xl font-bold text-[var(--fc-audition-text)]">
              {report.gameSkill.rhythmAccuracyPct}%
            </div>
            <div className="text-xs text-[var(--fc-audition-muted)] audition-num">
              {report.gameSkill.onBeatHits}/{report.totalTurns} trúng nhịp
            </div>
          </div>
          <div className="audition-panel-sub space-y-1">
            <div className="text-xs font-bold text-[var(--fc-audition-perfect-soft)] inline-flex items-center gap-1">
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
              Combo
            </div>
            <div className="audition-num text-xl font-bold text-[var(--fc-audition-text)]">
              x{maxCombo}{' '}
              <span className="text-xs font-semibold text-[var(--fc-audition-muted)]">
                (P×{maxPerfectChain})
              </span>
            </div>
          </div>
          <div className="audition-panel-sub space-y-1">
            <div className="text-xs font-bold text-[var(--fc-audition-muted)] inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              Thời gian
            </div>
            <div className="audition-num text-xl font-bold text-[var(--fc-audition-text)]">
              {durationLabel}
            </div>
          </div>
        </div>

        {/* 5-grade strip + MISS cause breakdown */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-5 gap-2 text-center audition-num">
            {([
              ['PERFECT', report.gradeCounts.PERFECT],
              ['GREAT', report.gradeCounts.GREAT],
              ['COOL', report.gradeCounts.COOL],
              ['BAD', report.gradeCounts.BAD],
              ['MISS', report.gradeCounts.MISS],
            ] as const).map(([grade, count]) => (
              <div key={grade} className={`rounded-xl border p-2 ${GRADE_CHIP[grade]}`}>
                <div className="text-xs font-bold">{grade}</div>
                <div className="text-lg font-black">{count}</div>
              </div>
            ))}
          </div>

          {report.gradeCounts.MISS > 0 ? (
            <div className="audition-panel-sub flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-[var(--fc-audition-text)]">
                Phân tích nguyên nhân MISS:
              </span>
              <div className="flex flex-wrap items-center gap-3 tabular-nums">
                <span className="text-[var(--fc-audition-muted)]">
                  Chính tả:{' '}
                  <b className="text-[var(--fc-audition-error-soft)]">
                    {report.gameSkill.spellingMissCount}
                  </b>
                </span>
                <span className="text-white/25">·</span>
                <span className="text-[var(--fc-audition-muted)]">
                  Lệch nhịp:{' '}
                  <b className="text-[var(--fc-audition-key)]">
                    {report.gameSkill.timingOnlyMissCount}
                  </b>
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Group 3: Tiến bộ cá nhân */}
      <section
        data-audition-report-group="progress"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4"
      >
        <div
          data-audition-session-comparison="true"
          className="lg:col-span-7 audition-panel space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 audition-section-title">
              <TrendingUp className="w-4 h-4 text-[var(--fc-audition-rival)]" aria-hidden="true" />
              <span>3. Tiến bộ cá nhân</span>
            </div>
            <span className="text-xs font-semibold text-[var(--fc-audition-muted)]">
              {report.comparison.previousCount} trận trước
            </span>
          </div>

          {report.comparison.previousCount === 0 ? (
            <div className="audition-panel-sub text-sm text-[var(--fc-audition-muted)] leading-relaxed">
              Đây là mốc khởi đầu Audition 3D của em!{' '}
              {score === 0
                ? 'Chưa ghi điểm ở lượt làm quen này — lần sau đạt từ 50% chính xác trở lên sẽ xác lập kỷ lục đầu tiên.'
                : 'Chơi thêm các bài nhạc tiếp theo để xem biểu đồ tăng điểm qua từng trận.'}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="audition-panel-sub space-y-1">
                  <div className="text-xs text-[var(--fc-audition-muted)] font-semibold">
                    So với điểm TB cũ
                  </div>
                  <div className="flex items-center gap-1.5 text-sm font-bold tabular-nums">
                    {report.comparison.scoreDeltaVsAvg === null ? (
                      <span className="text-[var(--fc-audition-muted)]">Chưa tính</span>
                    ) : report.comparison.scoreDeltaVsAvg >= 0 ? (
                      <span className="text-[var(--fc-audition-success-soft)] inline-flex items-center gap-1">
                        <TrendingUp className="w-4 h-4" aria-hidden="true" />
                        +{report.comparison.scoreDeltaVsAvg.toLocaleString('vi-VN')} đ
                      </span>
                    ) : (
                      <span className="text-[var(--fc-audition-error-soft)] inline-flex items-center gap-1">
                        <TrendingDown className="w-4 h-4" aria-hidden="true" />
                        {report.comparison.scoreDeltaVsAvg.toLocaleString('vi-VN')} đ
                      </span>
                    )}
                  </div>
                </div>

                <div className="audition-panel-sub space-y-1">
                  <div className="text-xs text-[var(--fc-audition-muted)] font-semibold">
                    So với chính xác TB
                  </div>
                  <div className="flex items-center gap-1.5 text-sm font-bold tabular-nums">
                    {report.comparison.accuracyDeltaVsAvg === null ? (
                      <span className="text-[var(--fc-audition-muted)]">
                        TB cũ: {report.comparison.previousAvgAccuracy ?? '—'}%
                      </span>
                    ) : report.comparison.accuracyDeltaVsAvg >= 0 ? (
                      <span className="text-[var(--fc-audition-success-soft)] inline-flex items-center gap-1">
                        <TrendingUp className="w-4 h-4" aria-hidden="true" />
                        +{report.comparison.accuracyDeltaVsAvg}%
                      </span>
                    ) : (
                      <span className="text-[var(--fc-audition-error-soft)] inline-flex items-center gap-1">
                        <TrendingDown className="w-4 h-4" aria-hidden="true" />
                        {report.comparison.accuracyDeltaVsAvg}%
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {report.comparison.recentPoints.length > 0 ? (
                <div className="audition-panel-sub flex items-end gap-2 h-24 pt-3">
                  {report.comparison.recentPoints.map((pt, idx) => {
                    const heightPct =
                      pt.score <= 0
                        ? 8
                        : Math.max(12, Math.round((pt.score / maxTrendScore) * 100));
                    return (
                      <div
                        key={pt.id + idx}
                        className="flex-1 flex flex-col items-center gap-1 min-w-0"
                        title={`${pt.trackTitle}: ${pt.score.toLocaleString('vi-VN')} đ (${pt.accuracy ?? 0}%)`}
                      >
                        <div className="w-full flex items-end justify-center h-14">
                          <div
                            className={`w-full max-w-[34px] rounded-t-lg transition-all ${
                              pt.isCurrent
                                ? pt.score <= 0
                                  ? 'bg-white/25'
                                  : 'bg-gradient-to-t from-[var(--fc-audition-primary)] to-[var(--fc-audition-key)]'
                                : 'bg-[var(--fc-audition-primary)]/40'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span
                          className={`text-xs font-bold truncate max-w-full tabular-nums ${
                            pt.isCurrent
                              ? 'text-[var(--fc-audition-key)]'
                              : 'text-[var(--fc-audition-muted)]'
                          }`}
                        >
                          {pt.isCurrent ? 'Lần này' : `${pt.accuracy ?? 0}%`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* Reward + Next Goal Column */}
        <div className="lg:col-span-5 flex flex-col gap-3">
          <div className="audition-panel space-y-2.5 border-[var(--fc-audition-perfect)]/35">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--fc-audition-perfect-soft)]">
                <Coins className="w-4 h-4 text-[var(--fc-audition-perfect)]" aria-hidden="true" />
                <span>Sao Từ Vựng</span>
              </div>
              {typeof coinsBalance === 'number' ? (
                <span className="text-xs font-bold text-[var(--fc-audition-muted)] audition-num">
                  Số dư:{' '}
                  <b className="text-[var(--fc-audition-perfect)]">
                    {coinsBalance.toLocaleString('vi-VN')} ★
                  </b>
                </span>
              ) : null}
            </div>

            {typeof coinsAwarded === 'number' ? (
              coinsAwarded > 0 || streakBonus > 0 ? (
                <div className="audition-panel-sub bg-[var(--fc-audition-perfect)]/12 border-[var(--fc-audition-perfect)]/40 text-sm font-bold text-[var(--fc-audition-perfect-soft)] audition-num">
                  +{coinsAwarded.toLocaleString('vi-VN')} ★
                  {streakBonus > 0 ? ` (+${streakBonus} ★ thưởng chuỗi!)` : ''}
                </div>
              ) : (
                <div className="audition-panel-sub text-xs font-semibold text-[var(--fc-audition-muted)]">
                  {starRewardReason === 'daily_cap'
                    ? '0 ★ · Đã đạt trần 60 ★ Game hôm nay'
                    : starRewardReason === 'low_accuracy'
                      ? '0 ★ · Cần độ chính xác ≥ 60% để nhận Sao'
                      : starRewardReason === 'incomplete'
                        ? '0 ★ · Thoát giữa bài không cộng Sao'
                        : '0 ★ ván này'}
                </div>
              )
            ) : (
              <div className="audition-panel-sub text-xs text-[var(--fc-audition-muted)]">
                Đang tính phần thưởng...
              </div>
            )}
          </div>

          <div className="flex-1 audition-panel bg-gradient-to-br from-[var(--fc-audition-primary)]/18 to-[var(--fc-audition-surface-2)] border-[var(--fc-audition-primary)]/40 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--fc-audition-primary-soft)]">
              <Target className="w-4 h-4" aria-hidden="true" />
              <span>Mục tiêu tiếp theo</span>
            </div>
            <div className="text-base font-bold text-[var(--fc-audition-text)]">
              {report.personalProgress.nextGoalTitle}
            </div>
            <p className="text-sm text-[var(--fc-audition-muted)] leading-relaxed">
              {report.personalProgress.nextGoalHint}
            </p>
          </div>
        </div>
      </section>

      {/* Per-Word Breakdown Table */}
      <div
        data-audition-word-table="true"
        className="audition-panel p-0 overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3 bg-[var(--fc-audition-surface-2)] border-b border-[var(--fc-audition-border)] flex flex-wrap items-center justify-between gap-2">
          <h4 className="audition-section-title">
            Chi tiết từng từ ({report.wordRows.length} từ)
          </h4>
          <span className="text-xs text-[var(--fc-audition-muted)]">
            Tách riêng chính tả và nhịp SPACE
          </span>
        </div>

        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-sm text-left">
            <thead className="bg-[var(--fc-audition-bg)]/60 text-[var(--fc-audition-muted)] border-b border-[var(--fc-audition-border)] text-xs">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Từ vựng &amp; Nghĩa</th>
                <th className="px-3 py-2.5 font-semibold">Lượt &amp; Cụm</th>
                <th className="px-3 py-2.5 font-semibold">Chính tả</th>
                <th className="px-4 py-2.5 font-semibold">Nhịp Space</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--fc-audition-border)]">
              {report.wordRows.map((row) => (
                <tr key={row.wordKey} className="hover:bg-white/[0.03]">
                  <td className="px-4 py-2.5">
                    <div className="font-bold text-[var(--fc-audition-text)]">{row.word}</div>
                    <div className="text-xs text-[var(--fc-audition-muted)] max-w-[240px] truncate">
                      {row.meaning}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-bold text-[var(--fc-audition-text)] tabular-nums">
                      {row.attemptsCount} lượt
                    </div>
                    <div className="text-xs text-[var(--fc-audition-primary-soft)] font-medium">
                      {row.chunkLabels.length > 0 ? row.chunkLabels.join(', ') : 'Full từ'}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded border text-xs font-bold ${
                          row.masteryBucket === 'mastered'
                            ? 'bg-[var(--fc-audition-success)]/18 text-[var(--fc-audition-success-soft)] border-[var(--fc-audition-success)]/40'
                            : 'bg-[var(--fc-audition-error)]/18 text-[var(--fc-audition-error-soft)] border-[var(--fc-audition-error)]/40'
                        }`}
                      >
                        {row.masteryBucket === 'mastered' ? 'Nhớ từ' : 'Cần ôn'}
                      </span>
                      {row.wrongKeys.length > 0 ? (
                        <span className="font-mono text-xs text-[var(--fc-audition-error-soft)]">
                          Sai: {row.wrongKeys.join(', ')}
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="flex flex-wrap gap-1">
                        {row.grades.map((g, i) => (
                          <span
                            key={i}
                            className={`px-2 py-0.5 rounded border text-xs font-bold ${GRADE_CHIP[g]}`}
                          >
                            {g}
                          </span>
                        ))}
                      </div>
                      <span className="text-xs font-semibold text-[var(--fc-audition-muted)] audition-num whitespace-nowrap">
                        {formatTimingOffsetLabel(row.avgTimingOffsetMs)}
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Unified Bottom Action Bar (44px buttons, shared radii & spacing) */}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {wordsToReview.length > 0 && onReviewMissedInFlashcard ? (
          <button
            type="button"
            onClick={() => onReviewMissedInFlashcard(wordsToReview)}
            className="audition-btn audition-btn--primary"
          >
            <BookOpen className="w-4 h-4" aria-hidden="true" />
            <span>Ôn {wordsToReview.length} từ bằng Flashcard</span>
          </button>
        ) : null}
        {onOpenShop ? (
          <button
            type="button"
            onClick={onOpenShop}
            className="audition-btn audition-btn--accent"
          >
            <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            <span>Mở Cửa hàng</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={onPlayAgain}
          className="audition-btn audition-btn--primary"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          <span>Nhảy bài khác / Chơi lại</span>
        </button>
        <button
          type="button"
          onClick={onBackToArcade}
          className="audition-btn audition-btn--secondary"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>Chọn game khác</span>
        </button>
      </div>
    </div>
  );
};
