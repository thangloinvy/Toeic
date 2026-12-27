import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  Eye,
  Flame,
  Gauge,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Table2,
  TrendingDown,
  TrendingUp,
  Volume2,
  Zap,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { VocabCardRecord } from '../../types';
import type {
  ReadingSectionRecord,
  ReadingSubmissionRecord,
} from '../../types/reading';
import { speakEnglishWord } from '../../utils/vocabStudy';
import { formatReadingDuration } from '../../utils/readingWpmHelper';
import {
  buildBookWpmAccuracySeries,
  extractBookGlossaryEntries,
  MIN_SESSIONS_FOR_WPM_TREND,
  pickQuickWarmupWords,
  type BookVaultWordEntry,
} from '../../utils/readingAnalyticsAndVault';
import { getAttemptDateKey } from '../../utils/transferMasteryEngine';
import {
  resolveProgressTimeRange,
  type ProgressTimePreset,
  type ProgressTimeRange,
} from '../../utils/unifiedStudentProgress';
import { ProgressTimeRangeFilter } from '../student/ProgressTimeRangeFilter';

export type ReadingInsightsTabMode = 'analytics' | 'vault';

interface ReadingBookInsightsModalProps {
  open: boolean;
  onClose: () => void;
  initialTab: ReadingInsightsTabMode;
  bookTitle: string;
  sections: ReadingSectionRecord[];
  submissions: ReadingSubmissionRecord[];
  currentSectionId?: string | null;
  studentVocabCards?: VocabCardRecord[];
  studentName?: string;
  readOnlyAnalyticsOnly?: boolean;
  onSaveWordToFlashcards?: (draft: {
    word: string;
    meaning: string;
    exampleSentence: string;
    sourceLabel: string;
  }) => void;
  onBulkSaveWordsToFlashcards?: (
    entries: Array<{
      word: string;
      meaning: string;
      exampleSentence: string;
      sourceLabel: string;
    }>
  ) => Promise<{ savedCount: number; skippedCount: number } | void>;
}

export const ReadingBookInsightsModal: React.FC<
  ReadingBookInsightsModalProps
> = ({
  open,
  onClose,
  initialTab,
  bookTitle,
  sections,
  submissions,
  currentSectionId = null,
  studentVocabCards = [],
  studentName,
  readOnlyAnalyticsOnly = false,
  onSaveWordToFlashcards,
  onBulkSaveWordsToFlashcards,
}) => {
  const [tab, setTab] = useState<ReadingInsightsTabMode>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [unsavedOnly, setUnsavedOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [analyticsRange, setAnalyticsRange] = useState<ProgressTimeRange>(() =>
    resolveProgressTimeRange(getAttemptDateKey(new Date().toISOString()), '30d')
  );
  const [analyticsViewMode, setAnalyticsViewMode] = useState<'table' | 'chart'>(() =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 767px)').matches
      ? 'table'
      : 'chart'
  );

  // Quick 60s Warmup state
  const [warmupActive, setWarmupActive] = useState(false);
  const [warmupWords, setWarmupWords] = useState<BookVaultWordEntry[]>([]);
  const [warmupIndex, setWarmupIndex] = useState(0);
  const [warmupFlipped, setWarmupFlipped] = useState(false);
  const [warmupRemembered, setWarmupRemembered] = useState(0);
  const [warmupSecondsLeft, setWarmupSecondsLeft] = useState(60);

  useEffect(() => {
    if (!open) return;
    setTab(readOnlyAnalyticsOnly ? 'analytics' : initialTab);
    setSearchQuery('');
    setSectionFilter('all');
    setUnsavedOnly(false);
    setSelectedIds([]);
    setWarmupActive(false);
    const todayKey = getAttemptDateKey(new Date().toISOString());
    const dateKeys = submissions
      .map((s) => s.submitted_at ?? s.reviewed_at ?? s.updated_at ?? null)
      .filter((ts): ts is string => Boolean(ts))
      .map((ts) => getAttemptDateKey(ts))
      .sort();
    const recent30 = resolveProgressTimeRange(todayKey, '30d');
    const hasIn30 = dateKeys.some((dk) => dk >= recent30.startDate && dk <= recent30.endDate);
    if (!hasIn30 && dateKeys.length > 0) {
      setAnalyticsRange(
        resolveProgressTimeRange(todayKey, 'custom', dateKeys[0], dateKeys[dateKeys.length - 1])
      );
    } else {
      setAnalyticsRange(recent30);
    }
  }, [open, initialTab, readOnlyAnalyticsOnly, submissions]);

  useEffect(() => {
    if (!open || !warmupActive || warmupSecondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setWarmupSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, warmupActive, warmupSecondsLeft]);

  const analytics = useMemo(
    () =>
      buildBookWpmAccuracySeries(sections, submissions, {
        startDate: analyticsRange.startDate,
        endDate: analyticsRange.endDate,
      }),
    [sections, submissions, analyticsRange.startDate, analyticsRange.endDate]
  );

  const vaultEntries = useMemo(
    () =>
      readOnlyAnalyticsOnly
        ? []
        : extractBookGlossaryEntries(bookTitle, sections, studentVocabCards),
    [readOnlyAnalyticsOnly, bookTitle, sections, studentVocabCards]
  );

  const vaultSectionOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of vaultEntries) {
      if (e.sectionId && !map.has(e.sectionId)) {
        map.set(e.sectionId, e.sectionTitle);
      }
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [vaultEntries]);

  const filteredVault = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vaultEntries.filter((entry) => {
      if (unsavedOnly && entry.isSavedInFlashcards) return false;
      if (sectionFilter !== 'all' && entry.sectionId !== sectionFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.word.toLowerCase().includes(q) ||
        entry.meaning.toLowerCase().includes(q) ||
        entry.sectionTitle.toLowerCase().includes(q)
      );
    });
  }, [vaultEntries, searchQuery, sectionFilter, unsavedOnly]);

  const unsavedVaultEntries = useMemo(
    () => vaultEntries.filter((entry) => !entry.isSavedInFlashcards),
    [vaultEntries]
  );

  const selected = vaultEntries.filter(entry => selectedIds.includes(entry.id));
  const toSave = selected.length ? selected.filter(entry => !entry.isSavedInFlashcards) : unsavedVaultEntries;
  const hiddenCount = selected.length - filteredVault.filter(entry => selectedIds.includes(entry.id)).length;
  const handleBulkSaveGlossary = async () => {
    if (!onBulkSaveWordsToFlashcards || toSave.length === 0 || bulkSaving) {
      return;
    }
    setBulkSaving(true);
    try {
      await onBulkSaveWordsToFlashcards(
        toSave.map((entry) => ({
          word: entry.word,
          meaning: entry.meaning,
          exampleSentence: entry.exampleSentence,
          sourceLabel: entry.sourceLabel,
        }))
      );
    } finally {
      setBulkSaving(false);
    }
  };

  const startQuickWarmup = () => {
    const picked = selected.length ? selected : pickQuickWarmupWords(vaultEntries, currentSectionId, 5);
    if (picked.length === 0) return;
    setWarmupWords(picked);
    setWarmupIndex(0);
    setWarmupFlipped(false);
    setWarmupRemembered(0);
    setWarmupSecondsLeft(60);
    setWarmupActive(true);
  };

  const advanceWarmup = (remembered: boolean) => {
    if (remembered) {
      setWarmupRemembered((prev) => prev + 1);
    }
    if (warmupIndex + 1 >= warmupWords.length) {
      setWarmupIndex(warmupWords.length);
    } else {
      setWarmupIndex((prev) => prev + 1);
      setWarmupFlipped(false);
    }
  };

  const subtitle = studentName
    ? `Sách: ${bookTitle} • Học viên: ${studentName}`
    : `Sách: ${bookTitle}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        tab === 'analytics'
          ? 'Tiến độ tốc độ đọc (WPM) & Độ chính xác'
          : 'Kho từ vựng theo sách & Ôn nhanh 60 giây'
      }
      subtitle={subtitle}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        {!readOnlyAnalyticsOnly ? (
          <div className="flex flex-wrap gap-2 border-b border-fc-divider pb-3">
            <button
              type="button"
              onClick={() => setTab('analytics')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                tab === 'analytics'
                  ? 'bg-fc-primary text-white shadow-xs'
                  : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>Biểu đồ WPM × Độ chính xác</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('vault')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                tab === 'vault'
                  ? 'bg-fc-primary text-white shadow-xs'
                  : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>Kho từ sách ({vaultEntries.length})</span>
            </button>
          </div>
        ) : null}

        {tab === 'analytics' ? (
          <div className="space-y-4">
            <ProgressTimeRangeFilter
              range={analyticsRange}
              onPresetChange={(preset: ProgressTimePreset) =>
                setAnalyticsRange(
                  resolveProgressTimeRange(
                    getAttemptDateKey(new Date().toISOString()),
                    preset,
                    analyticsRange.startDate,
                    analyticsRange.endDate
                  )
                )
              }
              onCustomChange={(start, end) =>
                setAnalyticsRange(
                  resolveProgressTimeRange(
                    getAttemptDateKey(new Date().toISOString()),
                    'custom',
                    start,
                    end
                  )
                )
              }
              testId="book-analytics-time-filter"
            />

            {/* Synthesis note enforcing >= 3 eligible sessions rule */}
            <p
              data-testid="book-analytics-synthesis"
              className="rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-paper)] px-3.5 py-2.5 text-xs sm:text-sm text-[var(--fc-study-text)]"
            >
              {analytics.wpmTrendReady && analytics.wpmDelta !== null
                ? analytics.wpmTrendStatus === 'improving'
                  ? `Tốc độ đọc tăng +${analytics.wpmDelta} WPM qua ${analytics.eligibleWpmCount} buổi bấm giờ phù hợp.`
                  : analytics.wpmTrendStatus === 'declining'
                    ? `Tốc độ đọc giảm ${Math.abs(analytics.wpmDelta)} WPM qua ${analytics.eligibleWpmCount} buổi bấm giờ phù hợp — nên đọc chậm lại để giữ độ hiểu.`
                    : `Tốc độ đọc ổn định quanh ${analytics.avgWpm} WPM qua ${analytics.eligibleWpmCount} buổi phù hợp.`
                : `Cần tối thiểu ${MIN_SESSIONS_FOR_WPM_TREND} buổi đọc bấm giờ phù hợp để kết luận xu hướng WPM (hiện có ${analytics.eligibleWpmCount}/${MIN_SESSIONS_FOR_WPM_TREND}).`}
            </p>

            {/* 3 standardized KPI cards (BP09 Figma 63:1122) */}
            <div
              data-testid="reading-analytics-kpis"
              className="grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              <div className="p-3.5 rounded-2xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/70">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--fc-study-hover)]">
                  Tốc độ đọc (WPM)
                </div>
                <div className="mt-1 text-xl font-black text-[var(--fc-study-pressed)] tabular-nums flex items-center gap-1.5">
                  <Gauge className="w-5 h-5 text-[var(--fc-study-primary)]" aria-hidden="true" />
                  <span>{analytics.avgWpm > 0 ? analytics.avgWpm : '—'}</span>
                </div>
                <div className="text-[11px] text-[var(--fc-study-muted)] mt-0.5 flex items-center gap-1 tabular-nums">
                  {analytics.wpmTrendReady && analytics.wpmDelta !== null ? (
                    <>
                      {analytics.wpmDelta >= 0 ? (
                        <TrendingUp className="w-3.5 h-3.5 text-[var(--fc-study-success)]" aria-hidden="true" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5 text-[var(--fc-study-error)]" aria-hidden="true" />
                      )}
                      <span>
                        {analytics.wpmDelta >= 0 ? '+' : ''}
                        {analytics.wpmDelta} WPM ({analytics.eligibleWpmCount} buổi)
                      </span>
                    </>
                  ) : (
                    <span>Chưa đủ {MIN_SESSIONS_FOR_WPM_TREND} buổi ({analytics.eligibleWpmCount}/{MIN_SESSIONS_FOR_WPM_TREND})</span>
                  )}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl border border-[var(--fc-study-success)]/30 bg-[var(--fc-study-success-bg)]/70">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--fc-study-success-ink)]">
                  Tỷ lệ hiểu bài
                </div>
                <div className="mt-1 text-xl font-black text-[var(--fc-study-success-ink)] tabular-nums">
                  {analytics.avgAccuracyPct !== null
                    ? `${analytics.avgAccuracyPct}%`
                    : '—'}
                </div>
                <div className="text-[11px] text-[var(--fc-study-success-ink)]/80 mt-0.5">
                  Trên các mục chấm tự động
                </div>
              </div>

              <div className="p-3.5 rounded-2xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)]">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--fc-study-muted)]">
                  Mức hoàn thành
                </div>
                <div className="mt-1 text-xl font-black text-[var(--fc-study-text)] tabular-nums">
                  {analytics.completedCount}/{sections.length} mục
                </div>
                <div className="text-[11px] text-[var(--fc-study-muted)] mt-0.5 tabular-nums">
                  {analytics.totalWordsRead.toLocaleString('vi-VN')} từ đã đọc
                </div>
              </div>
            </div>

            {analytics.points.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-6 text-center text-sm text-[var(--fc-study-muted)]">
                Chưa có dữ liệu bấm giờ WPM hoặc bài nộp tự động trong khoảng thời gian đã chọn.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-end">
                  <div
                    data-testid="book-analytics-view-toggle"
                    role="group"
                    aria-label="Chế độ xem phân tích sách"
                    className="inline-flex items-center rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-0.5 gap-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={analyticsViewMode === 'table'}
                      onClick={() => setAnalyticsViewMode('table')}
                      className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] px-3 text-xs font-semibold ${
                        analyticsViewMode === 'table'
                          ? 'bg-[var(--fc-study-surface)] text-[var(--fc-study-text)] border border-[var(--fc-study-divider)]'
                          : 'text-[var(--fc-study-muted)]'
                      }`}
                    >
                      <Table2 className="w-4 h-4" aria-hidden="true" />
                      <span>Bảng dữ liệu</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={analyticsViewMode === 'chart'}
                      onClick={() => setAnalyticsViewMode('chart')}
                      className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] px-3 text-xs font-semibold ${
                        analyticsViewMode === 'chart'
                          ? 'bg-[var(--fc-study-surface)] text-[var(--fc-study-text)] border border-[var(--fc-study-divider)]'
                          : 'text-[var(--fc-study-muted)]'
                      }`}
                    >
                      <BarChart3 className="w-4 h-4" aria-hidden="true" />
                      <span>Biểu đồ</span>
                    </button>
                  </div>
                </div>

                {analyticsViewMode === 'chart' && (
                  <div
                    data-testid="book-analytics-chart"
                    className="rounded-2xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-surface)] p-4"
                  >
                    <div className="text-xs font-extrabold text-[var(--fc-study-text)] mb-3">
                      Biểu đồ Tốc độ đọc (WPM) × Tỷ lệ làm đúng (%) qua từng chương
                    </div>
                    <div className="w-full h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart
                          data={analytics.points}
                          margin={{ top: 10, right: 16, left: 0, bottom: 5 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--fc-study-divider)" />
                          <XAxis
                            dataKey="shortLabel"
                            tick={{ fontSize: 11, fill: 'var(--fc-study-muted)' }}
                          />
                          <YAxis
                            yAxisId="wpm"
                            orientation="left"
                            tick={{ fontSize: 11, fill: 'var(--fc-study-hover)' }}
                            unit=" wpm"
                          />
                          <YAxis
                            yAxisId="acc"
                            orientation="right"
                            domain={[0, 100]}
                            tick={{ fontSize: 11, fill: 'var(--fc-study-success)' }}
                            unit="%"
                          />
                          <Tooltip
                            formatter={(val, name) =>
                              name === 'Tốc độ đọc (WPM)'
                                ? [`${val ?? 0} WPM`, String(name)]
                                : [`${val ?? 0}%`, String(name)]
                            }
                          />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                          <Bar
                            yAxisId="wpm"
                            dataKey="wpm"
                            name="Tốc độ đọc (WPM)"
                            fill="var(--fc-study-primary)"
                            radius={[6, 6, 0, 0]}
                            barSize={28}
                          />
                          <Line
                            yAxisId="acc"
                            type="monotone"
                            dataKey="accuracyPct"
                            name="Độ chính xác (%)"
                            stroke="var(--fc-study-success)"
                            strokeWidth={2.5}
                            dot={{ r: 4 }}
                            connectNulls
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Compact per-chapter breakdown */}
                <div
                  data-testid="book-analytics-table"
                  className="overflow-x-auto rounded-2xl border border-[var(--fc-study-divider)]"
                >
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[var(--fc-study-workspace)] border-b border-[var(--fc-study-divider)] text-[var(--fc-study-muted)]">
                        <th className="px-3 py-2 font-bold">Mục / Chương</th>
                        <th className="px-3 py-2 font-bold text-right">Số từ</th>
                        <th className="px-3 py-2 font-bold text-right">Thời gian đọc</th>
                        <th className="px-3 py-2 font-bold text-right">Tốc độ (WPM)</th>
                        <th className="px-3 py-2 font-bold text-right">Độ chính xác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--fc-study-divider)] bg-[var(--fc-study-surface)]">
                      {analytics.points.map((pt) => (
                        <tr key={pt.sectionId}>
                          <td className="px-3 py-2 font-semibold text-[var(--fc-study-text)]">
                            {pt.title}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-[var(--fc-study-muted)]">
                            {pt.wordCount || '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-[var(--fc-study-muted)]">
                            {pt.readingDurationSeconds > 0
                              ? formatReadingDuration(pt.readingDurationSeconds)
                              : '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold text-[var(--fc-study-hover)]">
                            {pt.wpm > 0 ? `${pt.wpm} WPM` : '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold text-[var(--fc-study-success-ink)]">
                            {pt.accuracyPct !== null
                              ? `${pt.accuracyPct}% (${pt.autoScore}/${pt.autoTotal})`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        ) : warmupActive ? (
          /* 60-second Quick Warmup Mode */
          <div className="rounded-2xl border border-fc-selected-border bg-fc-selected/50 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-fc-pressed">
                <Flame className="w-4 h-4 text-fc-pending" />
                <span>
                  Ôn nhanh từ vựng truyện • Thẻ{' '}
                  {Math.min(warmupIndex + 1, warmupWords.length)}/{warmupWords.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-white border border-fc-selected-border text-xs font-extrabold text-fc-pressed tabular-nums">
                  ⏱ {warmupSecondsLeft}s
                </span>
                <button
                  type="button"
                  onClick={() => setWarmupActive(false)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-fc-control text-xs font-bold text-fc-text hover:bg-fc-workspace"
                >
                  Quay lại danh sách
                </button>
              </div>
            </div>

            {warmupIndex >= warmupWords.length ? (
              <div className="rounded-2xl bg-white border border-fc-success/30 p-6 text-center space-y-3">
                <CheckCircle2 className="w-10 h-10 text-fc-success mx-auto" />
                <div className="text-base font-extrabold text-fc-text">
                  Hoàn thành phiên ôn nhanh! Nhớ {warmupRemembered}/{warmupWords.length} từ.
                </div>
                <div className="flex justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={startQuickWarmup}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fc-primary hover:bg-fc-hover text-xs font-bold text-white"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Ôn lại lượt mới</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWarmupActive(false)}
                    className="px-4 py-2 rounded-xl border border-fc-control bg-white text-xs font-bold text-fc-text hover:bg-fc-workspace"
                  >
                    Xem kho từ
                  </button>
                </div>
              </div>
            ) : (
              (() => {
                const cur = warmupWords[warmupIndex];
                return (
                  <div className="rounded-2xl bg-white border border-fc-selected-border p-6 space-y-4 shadow-xs text-center">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-fc-muted">
                      {cur.sectionTitle}
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <span className="text-2xl font-black text-fc-text">
                        {cur.word}
                      </span>
                      <button
                        type="button"
                        onClick={() => void speakEnglishWord(cur.word)}
                        className="p-2 rounded-full bg-fc-selected hover:bg-fc-selected-border text-fc-hover"
                        title="Nghe phát âm"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>

                    {warmupFlipped ? (
                      <div className="space-y-2 pt-2 border-t border-fc-divider">
                        <div className="text-sm font-bold text-fc-success-ink">
                          {cur.meaning}
                        </div>
                        {cur.exampleSentence ? (
                          <div className="text-xs italic text-fc-muted max-w-xl mx-auto">
                            &ldquo;{cur.exampleSentence}&rdquo;
                          </div>
                        ) : null}
                        <div className="flex flex-wrap justify-center gap-2 pt-3">
                          <button
                            type="button"
                            onClick={() => advanceWarmup(false)}
                            className="px-4 py-2 rounded-xl bg-fc-pending-bg hover:bg-fc-mark border border-fc-pending/30 text-xs font-bold text-fc-pending"
                          >
                            Cần ôn lại
                          </button>
                          <button
                            type="button"
                            onClick={() => advanceWarmup(true)}
                            className="px-5 py-2 rounded-xl bg-fc-success hover:bg-fc-success-ink text-xs font-bold text-white"
                          >
                            ✓ Đã nhớ
                          </button>
                          {!cur.isSavedInFlashcards && onSaveWordToFlashcards ? (
                            <button
                              type="button"
                              onClick={() =>
                                onSaveWordToFlashcards({
                                  word: cur.word,
                                  meaning: cur.meaning,
                                  exampleSentence: cur.exampleSentence,
                                  sourceLabel: cur.sourceLabel,
                                })
                              }
                              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-fc-selected hover:bg-fc-selected-border border border-fc-selected-border text-xs font-bold text-fc-pressed"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Lưu Flashcard</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ) : (
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => setWarmupFlipped(true)}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-fc-primary hover:bg-fc-hover text-xs font-bold text-white"
                        >
                          <Eye className="w-4 h-4" />
                          <span>Lật xem nghĩa trong sách</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()
            )}
          </div>
        ) : (
          /* Book Word Vault List */
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm từ vựng hoặc nghĩa..."
                    className="w-full rounded-xl border border-fc-control pl-9 pr-3 py-1.5 text-xs text-fc-text focus:outline-none focus:ring-2 focus:ring-fc-primary"
                  />
                </div>
                <select
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value)}
                  className="min-h-11 max-w-full rounded-xl border border-fc-control bg-white px-2.5 py-1.5 text-xs font-semibold text-fc-text"
                >
                  <option value="all">Tất cả chương ({vaultEntries.length})</option>
                  {vaultSectionOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-fc-text cursor-pointer">
                  <input
                    type="checkbox"
                    checked={unsavedOnly}
                    onChange={(e) => setUnsavedOnly(e.target.checked)}
                    className="rounded border-fc-control text-fc-primary"
                  />
                  <span>Chưa lưu Flashcard</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onBulkSaveWordsToFlashcards && toSave.length > 0 ? (
                  <button
                    type="button"
                    disabled={bulkSaving}
                    onClick={() => void handleBulkSaveGlossary()}
                    className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-fc-primary hover:bg-fc-hover text-xs font-extrabold text-white shadow-xs disabled:opacity-60"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {bulkSaving
                        ? 'Đang lưu vào SRS...'
                        : selected.length ? `Lưu ${toSave.length} từ đã chọn vào SRS`
                        : `Lưu nhanh tất cả ${unsavedVaultEntries.length} từ vào Kho SRS`}
                    </span>
                  </button>
                ) : null}
                {vaultEntries.length > 0 ? (
                  <button
                    type="button"
                    onClick={startQuickWarmup}
                    className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-fc-pending-bg hover:bg-fc-mark border border-fc-pending/30 text-xs font-extrabold text-fc-pending"
                  >
                    <Zap className="w-4 h-4 text-fc-pending" />
                    <span>{selected.length ? `Ôn ${selected.length} từ đã chọn` : `Ôn nhanh 60s (${Math.min(5,vaultEntries.length)} từ)`}</span>
                  </button>
                ) : null}
              </div>
            </div>

            {selected.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-fc-text">
                <span role="status">Đã chọn {selected.length} từ{hiddenCount > 0 && ` · ${hiddenCount} từ ngoài bộ lọc`}</span>
                <button type="button" disabled={bulkSaving} onClick={() => setSelectedIds([])}
                  className="min-h-11 text-fc-primary font-semibold">Bỏ chọn</button>
              </div>
            )}
            {filteredVault.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-fc-control bg-fc-workspace p-6 text-center text-sm text-fc-muted">
                Không có từ vựng nào phù hợp bộ lọc hiện tại.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1 clean-scroll">
                {filteredVault.map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-xl border p-3 space-y-1.5 hover:border-fc-selected-border transition-colors ${selectedIds.includes(entry.id)
                      ? 'bg-fc-selected border-fc-primary' : 'border-fc-divider bg-white'}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <label className="inline-flex min-h-11 min-w-11 items-center gap-2 cursor-pointer text-sm font-bold text-fc-text [overflow-wrap:anywhere]">
                            <input type="checkbox" checked={selectedIds.includes(entry.id)} disabled={bulkSaving}
                              className="size-5 shrink-0 accent-[var(--fc-study-primary)]"
                              onChange={e => {
                                const checked = e.target.checked;
                                setSelectedIds(ids => checked ? [...ids, entry.id] : ids.filter(id => id !== entry.id));
                              }} />
                            {entry.word}
                          </label>
                          <button
                            type="button"
                            onClick={() => void speakEnglishWord(entry.word)}
                            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full hover:bg-fc-selected text-fc-primary"
                            title="Nghe phát âm"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="text-[10px] font-bold text-fc-muted">
                          {entry.sectionTitle}
                        </div>
                      </div>

                      {entry.isSavedInFlashcards ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-success-bg border border-fc-success/30 text-[10px] font-bold text-fc-success-ink shrink-0">
                          <Sparkles className="w-3 h-3" />
                          <span>Đã lưu</span>
                        </span>
                      ) : onSaveWordToFlashcards ? (
                        <button
                          type="button"
                          onClick={() =>
                            onSaveWordToFlashcards({
                              word: entry.word,
                              meaning: entry.meaning,
                              exampleSentence: entry.exampleSentence,
                              sourceLabel: entry.sourceLabel,
                            })
                          }
                          className="min-h-11 inline-flex items-center gap-1 px-2 py-0.5 rounded-xl bg-fc-selected hover:bg-fc-selected-border border border-fc-selected-border text-xs font-bold text-fc-hover shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Lưu Flashcard</span>
                        </button>
                      ) : null}
                    </div>

                    <div className="text-xs text-fc-text leading-relaxed">
                      {entry.meaning}
                    </div>
                    {entry.exampleSentence ? (
                      <div className="text-[11px] italic text-fc-muted line-clamp-2">
                        &ldquo;{entry.exampleSentence}&rdquo;
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-fc-divider">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-fc-control text-xs font-bold text-fc-text hover:bg-fc-workspace"
          >
            Đóng
          </button>
        </div>
      </div>
    </Modal>
  );
};
