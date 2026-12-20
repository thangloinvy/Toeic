import React from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Coins,
  Flame,
  Layers,
  LogOut,
  Minimize2,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  formatTimingOffsetLabel,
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

const BUCKET_META = [
  {
    key: 'urgent' as const,
    title: 'Cần ôn gấp',
    subtitle: 'Trượt hoặc gõ sai nhiều lần',
    cardClass: 'bg-rose-50/90 border-rose-200',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    titleClass: 'text-rose-900',
    emptyText: 'Không có từ nào bị trượt nặng!',
  },
  {
    key: 'weak' as const,
    title: 'Còn yếu',
    subtitle: 'Cần gõ chắc nhịp & chính tả hơn',
    cardClass: 'bg-amber-50/90 border-amber-200',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
    titleClass: 'text-amber-900',
    emptyText: 'Không có từ ở mức trung bình yếu.',
  },
  {
    key: 'mastered' as const,
    title: 'Vừa thuộc',
    subtitle: 'Gõ chuẩn nhịp & ít lỗi phím',
    cardClass: 'bg-emerald-50/90 border-emerald-200',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    titleClass: 'text-emerald-900',
    emptyText: 'Hãy hoàn thành thêm lượt chuẩn để ghi nhận từ thuộc.',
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

  const headline = !isCompleted
    ? '⏸️ Đã dừng giữa bài hát — Thống kê nhanh'
    : rivalName
      ? score > (rivalScore ?? 0)
        ? `🏆 Chiến thắng ${rivalName}!`
        : score === (rivalScore ?? 0)
          ? `🤝 Hòa điểm cùng ${rivalName}!`
          : `🔥 Chưa vượt qua ${rivalName} — Thử lại ngay!`
      : '✨ Hoàn thành trọn bài Audition 3D!';

  const maxTrendScore = Math.max(
    score,
    ...report.comparison.recentPoints.map((p) => p.score),
    1000
  );

  return (
    <div
      data-audition-report="true"
      className={isFullscreen ? 'max-w-5xl mx-auto w-full space-y-4 pb-6' : 'space-y-4'}
    >
      {/* Section 1: Overview Hero */}
      <div className="rounded-2xl bg-gradient-to-br from-[#0b1028] via-[#1a1548] to-[#0f172a] border border-indigo-500/30 text-white p-5 sm:p-6 shadow-lg space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
                Audition 3D · {trackTitle} ({bpm} BPM)
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border ${
                  isCompleted
                    ? 'bg-emerald-400/20 border-emerald-300/50 text-emerald-200'
                    : 'bg-amber-400/20 border-amber-300/50 text-amber-200'
                }`}
              >
                {isCompleted ? 'Trọn bài hát' : 'Thoát giữa bài · Không tính kỷ lục'}
              </span>
              {isCompleted && isNewPersonalBest ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-300 text-slate-950 text-[10.5px] font-black">
                  <Sparkles className="w-3 h-3" />
                  KỶ LỤC MỚI!
                </span>
              ) : null}
            </div>
            <h3 className="text-xl sm:text-2xl font-black">{headline}</h3>
            {!isCompleted ? (
              <p className="text-xs text-amber-100/90">
                Dữ liệu từ vựng em đã gõ vẫn được lưu để bài sau ưu tiên ôn các từ còn yếu.
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {rivalName ? (
              <div className="flex items-center gap-3 rounded-xl bg-white/10 border border-white/15 px-3.5 py-2 text-xs font-bold tabular-nums">
                <span className="text-amber-300">
                  {studentName}: {score.toLocaleString('vi-VN')}
                </span>
                <span className="text-white/40">vs</span>
                <span className="text-pink-300">
                  {rivalName}: {(rivalScore ?? 0).toLocaleString('vi-VN')}
                </span>
              </div>
            ) : null}
            {isFullscreen && onExitFullscreen ? (
              <button
                type="button"
                onClick={onExitFullscreen}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Thu nhỏ</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onBackToArcade}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/35 text-xs font-bold text-rose-100"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Thoát</span>
            </button>
          </div>
        </div>

        {/* Core Score & Duration Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <div className="text-[10.5px] font-bold text-cyan-200 inline-flex items-center gap-1">
              <Award className="w-3.5 h-3.5" />
              Tổng điểm
            </div>
            <div className="text-xl font-black text-white tabular-nums mt-0.5">
              {score.toLocaleString('vi-VN')} đ
            </div>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <div className="text-[10.5px] font-bold text-emerald-200">Độ chính xác</div>
            <div className="text-xl font-black text-emerald-300 tabular-nums mt-0.5">
              {report.accuracy}%{' '}
              <span className="text-[11px] font-semibold text-white/70">
                ({report.totalTurns} lượt)
              </span>
            </div>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <div className="text-[10.5px] font-bold text-amber-200 inline-flex items-center gap-1">
              <Flame className="w-3.5 h-3.5" />
              Combo / Perfect Chain
            </div>
            <div className="text-xl font-black text-amber-300 tabular-nums mt-0.5">
              x{maxCombo}{' '}
              <span className="text-[11px] font-semibold text-white/70">
                (P×{maxPerfectChain})
              </span>
            </div>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <div className="text-[10.5px] font-bold text-indigo-200 inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              Thời gian nhảy
            </div>
            <div className="text-xl font-black text-white tabular-nums mt-0.5">
              {durationLabel}
            </div>
          </div>
        </div>

        {/* Grade Counts */}
        <div className="grid grid-cols-5 gap-2 text-center text-xs tabular-nums">
          <div className="rounded-xl bg-amber-400/15 border border-amber-300/30 p-2">
            <div className="text-[10px] font-bold text-amber-200">PERFECT</div>
            <div className="text-base sm:text-lg font-black text-amber-300">
              {report.gradeCounts.PERFECT}
            </div>
          </div>
          <div className="rounded-xl bg-cyan-400/15 border border-cyan-300/30 p-2">
            <div className="text-[10px] font-bold text-cyan-200">GREAT</div>
            <div className="text-base sm:text-lg font-black text-cyan-300">
              {report.gradeCounts.GREAT}
            </div>
          </div>
          <div className="rounded-xl bg-emerald-400/15 border border-emerald-300/30 p-2">
            <div className="text-[10px] font-bold text-emerald-200">COOL</div>
            <div className="text-base sm:text-lg font-black text-emerald-300">
              {report.gradeCounts.COOL}
            </div>
          </div>
          <div className="rounded-xl bg-slate-400/15 border border-slate-300/30 p-2">
            <div className="text-[10px] font-bold text-slate-200">BAD</div>
            <div className="text-base sm:text-lg font-black text-slate-200">
              {report.gradeCounts.BAD}
            </div>
          </div>
          <div className="rounded-xl bg-rose-500/20 border border-rose-400/30 p-2">
            <div className="text-[10px] font-bold text-rose-200">MISS</div>
            <div className="text-base sm:text-lg font-black text-rose-300">
              {report.gradeCounts.MISS}
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: 3 Word Mastery Buckets + Flashcard CTA */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-extrabold text-slate-900">
              Phân loại mức độ thuộc từ trong trận ({report.wordRows.length} từ)
            </h4>
            <p className="text-xs text-slate-500">
              Những từ ở nhóm Cần ôn gấp / Còn yếu sẽ được ưu tiên xuất hiện nhiều hơn ở các bài nhạc sau.
            </p>
          </div>
          {wordsToReview.length > 0 && onReviewMissedInFlashcard ? (
            <button
              type="button"
              onClick={() => onReviewMissedInFlashcard(wordsToReview)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Ôn ngay {wordsToReview.length} từ yếu bằng Flashcard</span>
            </button>
          ) : null}
        </div>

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
                    <div className={`text-xs font-extrabold ${b.titleClass}`}>
                      {b.title}
                    </div>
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
                        className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-800 shadow-2xs"
                      >
                        {row.word}
                        {row.wrongKeyCount > 0 ? (
                          <span className="ml-1 text-[10px] font-extrabold text-rose-600">
                            · {row.wrongKeyCount} lỗi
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
      </div>

      {/* Section 3 & 5: Chunk-Type Error Analysis + Session-over-Session Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          data-audition-chunk-stats="true"
          className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Layers className="w-4 h-4 text-indigo-600" />
            <span>Phân tích theo cụm từ (Tiền tố · Gốc từ · Hậu tố · Âm tiết)</span>
          </div>

          {report.chunkBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500">Chưa có dữ liệu lượt gõ để phân tích cụm.</p>
          ) : (
            <div className="space-y-2.5">
              {report.chunkBreakdown.map((cs) => (
                <div key={cs.kind} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">{cs.label}</span>
                    <span className="text-slate-600 tabular-nums">
                      Chuẩn {cs.accuracyPct}% ({cs.attempts - cs.errors}/{cs.attempts} lượt)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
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
              <span>Các cụm từ vựng đều đạt độ chính xác tốt!</span>
            </div>
          ) : null}
        </div>

        <div
          data-audition-session-comparison="true"
          className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <TrendingUp className="w-4 h-4 text-pink-600" />
              <span>So sánh tiến bộ với các lần nhảy trước</span>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              {report.comparison.previousCount} trận trọn bài trước
            </span>
          </div>

          {report.comparison.previousCount === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
              Đây là mốc khởi đầu Audition 3D của em! Chơi thêm các bài nhạc tiếp theo để xem biểu đồ tăng điểm và độ chính xác theo từng trận.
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
                    const heightPct = Math.max(
                      12,
                      Math.round((pt.score / maxTrendScore) * 100)
                    );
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
                                ? 'bg-gradient-to-t from-pink-600 to-indigo-500'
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
      </div>

      {/* Section 4: Per-Word Breakdown Table */}
      <div
        data-audition-word-table="true"
        className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs"
      >
        <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-extrabold text-slate-900">
            Bảng chi tiết từng từ vừa nhảy ({report.wordRows.length} từ)
          </h4>
          <span className="text-[11px] text-slate-500">
            Hiển thị phím bấm nhầm và độ lệch nhịp so với điểm vàng
          </span>
        </div>

        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Từ vựng &amp; Nghĩa</th>
                <th className="px-3 py-2.5 font-semibold">Số lượt &amp; Cụm</th>
                <th className="px-3 py-2.5 font-semibold">Kết quả từng lượt</th>
                <th className="px-3 py-2.5 font-semibold">Phím bấm nhầm</th>
                <th className="px-4 py-2.5 font-semibold">Độ lệch nhịp</th>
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
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-rose-700">
                    {row.wrongKeys.length > 0 ? row.wrongKeys.join(', ') : 'Không sai'}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap tabular-nums text-slate-700 font-semibold">
                    {formatTimingOffsetLabel(row.avgTimingOffsetMs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {typeof coinsAwarded === 'number' ? (
          coinsAwarded > 0 || streakBonus > 0 ? (
            <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs sm:text-sm font-extrabold">
              <Coins className="w-4 h-4 text-amber-500" />
              <span>
                Thưởng ván này: +{coinsAwarded.toLocaleString('vi-VN')} ★
                {streakBonus > 0 ? ` (+${streakBonus} ★ chuỗi ngày!)` : ''}
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold">
              <Coins className="w-4 h-4 text-slate-400" />
              <span>
                {starRewardReason === 'daily_cap'
                  ? '0 ★ · Đã đạt trần 60 ★ Game hôm nay (ôn Flashcard để nhận thêm!)'
                  : starRewardReason === 'low_accuracy'
                    ? '0 ★ · Cần độ chính xác ≥ 60% để nhận Sao Từ Vựng'
                    : starRewardReason === 'incomplete'
                      ? '0 ★ · Thoát giữa bài không cộng Sao Từ Vựng'
                      : '0 ★ ván này'}
              </span>
            </div>
          )
        ) : (
          <div />
        )}
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          {onOpenShop ? (
            <button
              type="button"
              onClick={onOpenShop}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-extrabold shadow-sm transition-all"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Mở Cửa hàng</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={onPlayAgain}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-600 to-indigo-600 hover:brightness-110 text-white text-xs sm:text-sm font-extrabold shadow-sm transition-all"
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
    </div>
  );
};
