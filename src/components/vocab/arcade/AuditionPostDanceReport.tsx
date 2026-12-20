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
  PERFECT: 'bg-amber-400/25 text-amber-900 border-amber-300',
  GREAT: 'bg-cyan-400/25 text-cyan-900 border-cyan-300',
  COOL: 'bg-emerald-400/25 text-emerald-900 border-emerald-300',
  BAD: 'bg-slate-200 text-slate-800 border-slate-300',
  MISS: 'bg-rose-100 text-rose-800 border-rose-300',
};

const TENDENCY_META: Record<
  AuditionGameSkillSummary['timingTendency'],
  { label: string; className: string }
> = {
  on_beat: { label: 'Chuẩn nhịp', className: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  early: { label: 'Hay bấm sớm', className: 'bg-amber-100 text-amber-900 border-amber-200' },
  late: { label: 'Hay bấm trễ', className: 'bg-sky-100 text-sky-900 border-sky-200' },
  none: { label: 'Chưa đủ mẫu', className: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const BUCKET_META = [
  {
    key: 'urgent' as const,
    title: 'Cần ôn gấp',
    subtitle: 'Chưa gõ đúng chính tả / trượt từ',
    cardClass: 'bg-rose-50/90 border-rose-200',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    titleClass: 'text-rose-900',
    emptyText: 'Không có từ nào bị sai chính tả nặng!',
  },
  {
    key: 'weak' as const,
    title: 'Cần luyện thêm',
    subtitle: 'Còn nhầm phím hoặc lúc đúng lúc sai',
    cardClass: 'bg-amber-50/90 border-amber-200',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
    titleClass: 'text-amber-900',
    emptyText: 'Không có từ ở nhóm cần luyện thêm.',
  },
  {
    key: 'mastered' as const,
    title: 'Đã nhớ từ',
    subtitle: 'Gõ đúng chính tả ổn định',
    cardClass: 'bg-emerald-50/90 border-emerald-200',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    titleClass: 'text-emerald-900',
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
      <div className="rounded-2xl bg-gradient-to-br from-[#080B18] via-[#111633] to-[#0B1024] border border-[#7357FF]/30 text-white p-5 sm:p-6 shadow-lg space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#30E6FF]">
                Fluency Coach · Audition 3D · {trackTitle} ({bpm} BPM)
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border ${
                  isCompleted
                    ? 'bg-emerald-400/18 border-emerald-300/45 text-emerald-200'
                    : 'bg-[#FFD166]/18 border-[#FFD166]/45 text-[#FFE5A3]'
                }`}
              >
                {isCompleted ? 'Trọn bài hát' : 'Thoát giữa bài · Không tính kỷ lục'}
              </span>
              {showNewPbBadge ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FFD166] text-[#080B18] text-[10.5px] font-black">
                  <Sparkles className="w-3 h-3" />
                  KỶ LỤC MỚI!
                </span>
              ) : null}
            </div>
            <h3 className="text-lg sm:text-2xl font-black leading-snug">{headline}</h3>
            {!isCompleted ? (
              <p className="text-xs text-[#FFE5A3]/90">
                Dữ liệu từ vựng em đã gõ vẫn được lưu để bài sau ưu tiên ôn các từ còn yếu.
              </p>
            ) : (
              <p className="text-xs text-slate-300">
                Báo cáo tách riêng <b className="text-emerald-300">khả năng nhớ từ</b> và{' '}
                <b className="text-[#30E6FF]">kỹ năng bắt nhịp</b> để em biết chính xác cần luyện gì.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {rivalName ? (
              <div className="flex items-center gap-3 rounded-xl bg-white/[0.06] border border-white/[0.10] px-3.5 py-2 text-xs font-bold audition-num">
                <span className="text-[#30E6FF]">
                  {studentName}: {score.toLocaleString('vi-VN')}
                </span>
                <span className="text-white/40">vs</span>
                <span className="text-[#FF6B9D]">
                  {rivalName}: {(rivalScore ?? 0).toLocaleString('vi-VN')}
                </span>
              </div>
            ) : null}
            {isFullscreen && onExitFullscreen ? (
              <button
                type="button"
                onClick={onExitFullscreen}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/[0.12] text-xs font-bold text-white"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Thu nhỏ</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onBackToArcade}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FF5277]/18 hover:bg-[#FF5277]/30 border border-[#FF5277]/40 text-xs font-bold text-[#FFB3C4]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Thoát</span>
            </button>
          </div>
        </div>
      </div>

      {/* Group 1: Kỹ năng tiếng Anh */}
      <section
        data-audition-report-group="english"
        className="bg-white border border-emerald-200/80 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 inline-flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </span>
            <div>
              <h4 className="text-sm sm:text-base font-black text-slate-900">
                1. Kỹ năng tiếng Anh
              </h4>
              <p className="text-xs text-slate-500">
                Đánh giá thuần chính tả và trí nhớ từ vựng (không bị trừ bởi lỗi bấm Space lệch nhịp)
              </p>
            </div>
          </div>

          {wordsToReview.length > 0 && onReviewMissedInFlashcard ? (
            <button
              type="button"
              onClick={() => onReviewMissedInFlashcard(wordsToReview)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-xs transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Ôn ngay {wordsToReview.length} từ cần ôn bằng Flashcard</span>
            </button>
          ) : null}
        </div>

        {/* 3 English KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3">
            <div className="text-[11px] font-bold text-emerald-800">Chính xác chính tả</div>
            <div className="text-2xl font-bold text-emerald-900 audition-num mt-0.5">
              {report.englishSkill.spellingAccuracyPct}%
            </div>
            <div className="text-[11px] text-emerald-700/90 audition-num">
              {report.englishSkill.spellingCorrectTurns}/{report.totalTurns} lượt gõ đúng chữ
              {report.englishSkill.cleanSpellingTurns !== report.englishSkill.spellingCorrectTurns
                ? ` (${report.englishSkill.cleanSpellingTurns} không nhầm phím)`
                : ''}
            </div>
          </div>
          <div className="rounded-xl bg-teal-50/70 border border-teal-200 p-3">
            <div className="text-[11px] font-bold text-teal-800">Từ đã nhớ</div>
            <div className="text-2xl font-bold text-teal-900 audition-num mt-0.5">
              {report.englishSkill.rememberedWordsCount}{' '}
              <span className="text-xs font-semibold text-teal-700">
                / {report.wordRows.length} từ
              </span>
            </div>
            <div className="text-[11px] text-teal-700/90">
              Gõ đúng chính tả ổn định trong bài
            </div>
          </div>
          <div className="rounded-xl bg-rose-50/70 border border-rose-200 p-3">
            <div className="text-[11px] font-bold text-rose-800">Từ cần ôn</div>
            <div className="text-2xl font-bold text-rose-900 audition-num mt-0.5">
              {report.englishSkill.reviewWordsCount}{' '}
              <span className="text-xs font-semibold text-rose-700">từ</span>
            </div>
            <div className="text-[11px] text-rose-700/90">
              Ưu tiên xuất hiện nhiều hơn ở bài sau
            </div>
          </div>
        </div>

        {/* Reassurance banner when student knows words but missed Space timing */}
        {report.englishSkill.timingOnlyMissWords.length > 0 ? (
          <div className="rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-xs text-sky-900 flex items-start gap-2">
            <Music className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
            <span>
              Em đã gõ đúng chữ nhưng bấm SPACE lệch nhịp ở{' '}
              <b>{report.englishSkill.timingOnlyMissWords.length} từ</b>:{' '}
              <b>{report.englishSkill.timingOnlyMissWords.join(', ')}</b>. Các từ này vẫn được tính là{' '}
              <b>em đã nhớ chính tả</b>!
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
                className={`rounded-xl border p-3.5 space-y-2 ${b.cardClass}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className={`text-xs font-extrabold ${b.titleClass}`}>{b.title}</div>
                    <div className="text-[10.5px] text-slate-600">{b.subtitle}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[11px] font-black tabular-nums ${b.badgeClass}`}
                  >
                    {list.length}
                  </span>
                </div>

                {list.length === 0 ? (
                  <p className="text-[11px] text-slate-500 italic">{b.emptyText}</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {list.map((row) => (
                      <span
                        key={row.wordKey}
                        title={row.meaning}
                        className="inline-flex flex-wrap items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-800 shadow-2xs"
                      >
                        <span>{row.word}</span>
                        {row.wrongKeyCount > 0 ? (
                          <span className="text-[10px] font-extrabold text-rose-600">
                            · {row.wrongKeyCount} lỗi
                          </span>
                        ) : null}
                        {row.timingMissCount > 0 ? (
                          <span className="px-1.5 py-0.2 rounded bg-sky-100 text-sky-800 text-[9.5px] font-bold">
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
          className="rounded-xl bg-slate-50/80 border border-slate-200 p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-slate-900">
            <Layers className="w-4 h-4 text-indigo-600" />
            <span>Phân tích chính tả theo cụm từ (Tiền tố · Gốc từ · Hậu tố · Âm tiết)</span>
          </div>

          {report.chunkBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500">Chưa có dữ liệu lượt gõ để phân tích cụm.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {report.chunkBreakdown.map((cs) => (
                <div key={cs.kind} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">{cs.label}</span>
                    <span className="text-slate-600 tabular-nums">
                      Chuẩn {cs.accuracyPct}% ({cs.attempts - cs.errors}/{cs.attempts} lượt)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        cs.accuracyPct >= 85
                          ? 'bg-emerald-500'
                          : cs.accuracyPct >= 65
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                      }`}
                      style={{ width: `${cs.accuracyPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {weakestChunk ? (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Em dễ vấp nhất ở cụm <b>{weakestChunk.label}</b> ({weakestChunk.errors}/
                {weakestChunk.attempts} lượt có lỗi). Lần sau hãy đọc nhẩm kỹ phần{' '}
                <b>{weakestChunk.label.toLowerCase()}</b> trước khi gõ nhé!
              </span>
            </div>
          ) : report.chunkBreakdown.length > 0 ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>Các cụm từ vựng đều đạt độ chính xác chính tả tốt!</span>
            </div>
          ) : null}
        </div>
      </section>

      {/* Group 2: Kỹ năng chơi game */}
      <section
        data-audition-report-group="game"
        className="bg-white border border-indigo-200/80 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 inline-flex items-center justify-center shrink-0">
              <Gamepad2 className="w-4 h-4" />
            </span>
            <div>
              <h4 className="text-sm sm:text-base font-black text-slate-900">
                2. Kỹ năng chơi game
              </h4>
              <p className="text-xs text-slate-500">
                Điểm số, độ bắt nhịp SPACE, chuỗi Perfect và thời gian nhảy
              </p>
            </div>
          </div>
          <span className={`px-2.5 py-1 rounded-full border text-[11px] font-extrabold ${tendency.className}`}>
            Xu hướng nhịp: {tendency.label}
            {report.gameSkill.avgTimingOffsetMs !== null
              ? ` (${formatTimingOffsetLabel(report.gameSkill.avgTimingOffsetMs)})`
              : ''}
          </span>
        </div>

        {/* 4 Game KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl bg-[#080B18] border border-white/[0.08] text-white p-3">
            <div className="text-[10.5px] font-bold text-[#FFD166] inline-flex items-center gap-1">
              <Award className="w-3.5 h-3.5" />
              Tổng điểm
            </div>
            <div className="audition-num text-xl font-bold text-white mt-0.5">
              {score.toLocaleString('vi-VN')} đ
            </div>
          </div>
          <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3">
            <div className="text-[10.5px] font-bold text-indigo-800">Khả năng bắt nhịp</div>
            <div className="audition-num text-xl font-bold text-indigo-900 mt-0.5">
              {report.gameSkill.rhythmAccuracyPct}%
            </div>
            <div className="text-[10.5px] text-indigo-700 audition-num">
              {report.gameSkill.onBeatHits}/{report.totalTurns} lượt trúng nhịp
            </div>
          </div>
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
            <div className="text-[10.5px] font-bold text-amber-800 inline-flex items-center gap-1">
              <Flame className="w-3.5 h-3.5" />
              Combo / Perfect Chain
            </div>
            <div className="audition-num text-xl font-bold text-amber-900 mt-0.5">
              x{maxCombo}{' '}
              <span className="text-[11px] font-semibold text-amber-700">
                (P×{maxPerfectChain})
              </span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[10.5px] font-bold text-slate-600 inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              Thời gian nhảy
            </div>
            <div className="audition-num text-xl font-bold text-slate-900 mt-0.5">
              {durationLabel}
            </div>
          </div>
        </div>

        {/* 5-grade strip + MISS cause breakdown */}
        <div className="space-y-2">
          <div className="grid grid-cols-5 gap-2 text-center text-xs audition-num">
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-2">
              <div className="text-[10px] font-bold text-amber-800">PERFECT</div>
              <div className="text-base sm:text-lg font-black text-amber-700">
                {report.gradeCounts.PERFECT}
              </div>
            </div>
            <div className="rounded-xl bg-cyan-50 border border-cyan-200 p-2">
              <div className="text-[10px] font-bold text-cyan-800">GREAT</div>
              <div className="text-base sm:text-lg font-black text-cyan-700">
                {report.gradeCounts.GREAT}
              </div>
            </div>
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2">
              <div className="text-[10px] font-bold text-emerald-800">COOL</div>
              <div className="text-base sm:text-lg font-black text-emerald-700">
                {report.gradeCounts.COOL}
              </div>
            </div>
            <div className="rounded-xl bg-slate-100 border border-slate-300 p-2">
              <div className="text-[10px] font-bold text-slate-700">BAD</div>
              <div className="text-base sm:text-lg font-black text-slate-700">
                {report.gradeCounts.BAD}
              </div>
            </div>
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-2">
              <div className="text-[10px] font-bold text-rose-800">MISS</div>
              <div className="text-base sm:text-lg font-black text-rose-700">
                {report.gradeCounts.MISS}
              </div>
            </div>
          </div>

          {report.gradeCounts.MISS > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2 text-xs text-slate-700">
              <span className="font-semibold">Phân tích nguyên nhân MISS:</span>
              <div className="flex flex-wrap items-center gap-3 tabular-nums">
                <span>
                  MISS do chính tả:{' '}
                  <b className="text-rose-700">{report.gameSkill.spellingMissCount}</b>
                </span>
                <span className="text-slate-300">·</span>
                <span>
                  MISS do lệch nhịp:{' '}
                  <b className="text-sky-700">{report.gameSkill.timingOnlyMissCount}</b>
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
          className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm sm:text-base font-black text-slate-900">
              <TrendingUp className="w-4 h-4 text-pink-600" />
              <span>3. Tiến bộ cá nhân</span>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              {report.comparison.previousCount} trận trọn bài trước
            </span>
          </div>

          {report.comparison.previousCount === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600 leading-relaxed">
              Đây là mốc khởi đầu Audition 3D của em!{' '}
              {score === 0
                ? 'Chưa ghi điểm ở lượt làm quen này — lần sau đạt từ 50% chính xác trở lên sẽ xác lập kỷ lục đầu tiên nhé.'
                : 'Chơi thêm các bài nhạc tiếp theo để xem biểu đồ tăng điểm và độ chính xác theo từng trận.'}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-500 font-semibold">So với điểm TB cũ</div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-black tabular-nums">
                    {report.comparison.scoreDeltaVsAvg === null ? (
                      <span className="text-slate-600">Chưa tính (thoát sớm)</span>
                    ) : report.comparison.scoreDeltaVsAvg >= 0 ? (
                      <span className="text-emerald-700 inline-flex items-center gap-1">
                        <TrendingUp className="w-4 h-4" />
                        +{report.comparison.scoreDeltaVsAvg.toLocaleString('vi-VN')} đ
                      </span>
                    ) : (
                      <span className="text-rose-700 inline-flex items-center gap-1">
                        <TrendingDown className="w-4 h-4" />
                        {report.comparison.scoreDeltaVsAvg.toLocaleString('vi-VN')} đ
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-500 font-semibold">
                    So với chính xác TB cũ
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-black tabular-nums">
                    {report.comparison.accuracyDeltaVsAvg === null ? (
                      <span className="text-slate-600">
                        TB cũ: {report.comparison.previousAvgAccuracy ?? '—'}%
                      </span>
                    ) : report.comparison.accuracyDeltaVsAvg >= 0 ? (
                      <span className="text-emerald-700 inline-flex items-center gap-1">
                        <TrendingUp className="w-4 h-4" />
                        +{report.comparison.accuracyDeltaVsAvg}%
                      </span>
                    ) : (
                      <span className="text-rose-700 inline-flex items-center gap-1">
                        <TrendingDown className="w-4 h-4" />
                        {report.comparison.accuracyDeltaVsAvg}%
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {report.comparison.recentPoints.length > 0 ? (
                <div className="flex items-end gap-2 h-24 pt-3 px-2 rounded-xl bg-slate-50 border border-slate-200">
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
                                  ? 'bg-slate-300'
                                  : 'bg-gradient-to-t from-pink-600 to-indigo-500'
                                : 'bg-indigo-200'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span
                          className={`text-[10px] font-bold truncate max-w-full tabular-nums ${
                            pt.isCurrent ? 'text-pink-700' : 'text-slate-500'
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
          {/* Reward Card */}
          <div className="bg-white border border-amber-200 rounded-2xl p-4 space-y-2 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-900">
                <Coins className="w-4 h-4 text-amber-500" />
                <span>Phần thưởng Sao Từ Vựng</span>
              </div>
              {typeof coinsBalance === 'number' ? (
                <span className="text-[11px] font-bold text-slate-600 audition-num">
                  Số dư: <b className="text-amber-700">{coinsBalance.toLocaleString('vi-VN')} ★</b>
                </span>
              ) : null}
            </div>

            {typeof coinsAwarded === 'number' ? (
              coinsAwarded > 0 || streakBonus > 0 ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs sm:text-sm font-bold text-amber-800 audition-num">
                  +{coinsAwarded.toLocaleString('vi-VN')} ★
                  {streakBonus > 0 ? ` (+${streakBonus} ★ thưởng chuỗi ngày!)` : ''}
                </div>
              ) : (
                <div className="rounded-xl bg-slate-100 border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700">
                  {starRewardReason === 'daily_cap'
                    ? '0 ★ · Đã đạt trần 60 ★ Game hôm nay (ôn Flashcard để nhận thêm!)'
                    : starRewardReason === 'low_accuracy'
                      ? '0 ★ · Cần độ chính xác ≥ 60% để nhận Sao Từ Vựng'
                      : starRewardReason === 'incomplete'
                        ? '0 ★ · Thoát giữa bài không cộng Sao Từ Vựng'
                        : '0 ★ ván này'}
                </div>
              )
            ) : (
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-500">
                Đang tính phần thưởng Sao Từ Vựng...
              </div>
            )}
          </div>

          {/* Next Goal Card */}
          <div className="flex-1 bg-gradient-to-br from-indigo-50 to-purple-50 border border-indigo-200 rounded-2xl p-4 space-y-1.5 shadow-xs">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
              <Target className="w-3.5 h-3.5" />
              <span>Mục tiêu tiếp theo</span>
            </div>
            <div className="text-sm font-black text-indigo-950">
              {report.personalProgress.nextGoalTitle}
            </div>
            <p className="text-xs text-indigo-900/80 leading-relaxed">
              {report.personalProgress.nextGoalHint}
            </p>
          </div>
        </div>
      </section>

      {/* Per-Word Breakdown Table (English vs Rhythm separated) */}
      <div
        data-audition-word-table="true"
        className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs"
      >
        <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-extrabold text-slate-900">
            Bảng chi tiết từng từ vừa nhảy ({report.wordRows.length} từ)
          </h4>
          <span className="text-[11px] text-slate-500">
            Tách rõ kết quả chính tả tiếng Anh và nhịp bấm SPACE
          </span>
        </div>

        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Từ vựng &amp; Nghĩa</th>
                <th className="px-3 py-2.5 font-semibold">Số lượt &amp; Cụm</th>
                <th className="px-3 py-2.5 font-semibold">Chính tả</th>
                <th className="px-4 py-2.5 font-semibold">Nhịp Space</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.wordRows.map((row) => (
                <tr key={row.wordKey} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5">
                    <div className="font-extrabold text-slate-900">{row.word}</div>
                    <div className="text-[11px] text-slate-500 max-w-[220px] truncate">
                      {row.meaning}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-bold text-slate-800 tabular-nums">
                      {row.attemptsCount} lượt
                    </div>
                    <div className="text-[10.5px] text-indigo-700 font-medium">
                      {row.chunkLabels.length > 0 ? row.chunkLabels.join(', ') : 'Full từ'}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-black ${
                          row.masteryBucket === 'mastered'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        {row.masteryBucket === 'mastered' ? 'Nhớ từ' : 'Cần ôn'}
                      </span>
                      {row.wrongKeys.length > 0 ? (
                        <span className="font-mono text-[10.5px] text-rose-700">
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
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-black ${GRADE_CHIP[g]}`}
                          >
                            {g}
                          </span>
                        ))}
                      </div>
                      <span className="text-[11px] font-semibold text-slate-600 audition-num whitespace-nowrap">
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

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-end gap-2.5">
        {wordsToReview.length > 0 && onReviewMissedInFlashcard ? (
          <button
            type="button"
            onClick={() => onReviewMissedInFlashcard(wordsToReview)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold shadow-sm transition-all"
          >
            <BookOpen className="w-4 h-4" />
            <span>Ôn {wordsToReview.length} từ bằng Flashcard</span>
          </button>
        ) : null}
        {onOpenShop ? (
          <button
            type="button"
            onClick={onOpenShop}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FFD166] hover:bg-[#FFDC85] text-[#080B18] text-xs sm:text-sm font-extrabold shadow-sm transition-colors"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Mở Cửa hàng</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={onPlayAgain}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#7357FF] hover:bg-[#5B3DF5] text-white text-xs sm:text-sm font-extrabold shadow-sm transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Nhảy bài khác / Chơi lại</span>
        </button>
        <button
          type="button"
          onClick={onBackToArcade}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs sm:text-sm font-bold transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Chọn game khác</span>
        </button>
      </div>
    </div>
  );
};
