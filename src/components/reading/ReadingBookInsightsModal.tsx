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
  pickQuickWarmupWords,
  type BookVaultWordEntry,
} from '../../utils/readingAnalyticsAndVault';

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
  const [bulkSaving, setBulkSaving] = useState(false);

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
    setWarmupActive(false);
  }, [open, initialTab, readOnlyAnalyticsOnly]);

  useEffect(() => {
    if (!open || !warmupActive || warmupSecondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setWarmupSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, warmupActive, warmupSecondsLeft]);

  const analytics = useMemo(
    () => buildBookWpmAccuracySeries(sections, submissions),
    [sections, submissions]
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

  const handleBulkSaveGlossary = async () => {
    if (!onBulkSaveWordsToFlashcards || unsavedVaultEntries.length === 0 || bulkSaving) {
      return;
    }
    setBulkSaving(true);
    try {
      await onBulkSaveWordsToFlashcards(
        unsavedVaultEntries.map((entry) => ({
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
    const picked = pickQuickWarmupWords(vaultEntries, currentSectionId, 5);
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
            {/* 4 KPI summary cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl border border-fc-selected-border bg-fc-selected/70">
                <div className="text-[11px] font-bold uppercase tracking-wide text-fc-hover">
                  WPM trung bình
                </div>
                <div className="mt-1 text-xl font-black text-fc-pressed tabular-nums flex items-center gap-1.5">
                  <Gauge className="w-5 h-5 text-fc-primary" />
                  <span>{analytics.avgWpm > 0 ? analytics.avgWpm : '—'}</span>
                </div>
                <div className="text-[11px] text-fc-pressed/80 mt-0.5">
                  {analytics.timedChaptersCount} mục đã bấm giờ
                </div>
              </div>

              <div className="p-3.5 rounded-2xl border border-fc-success/30 bg-fc-success-bg/70">
                <div className="text-[11px] font-bold uppercase tracking-wide text-fc-success-ink">
                  Xu hướng WPM
                </div>
                <div className="mt-1 text-xl font-black text-fc-success-ink tabular-nums flex items-center gap-1.5">
                  <TrendingUp className="w-5 h-5 text-fc-success" />
                  <span>
                    {analytics.timedChaptersCount >= 2
                      ? `${analytics.wpmDelta >= 0 ? '+' : ''}${analytics.wpmDelta}`
                      : '—'}
                  </span>
                </div>
                <div className="text-[11px] text-fc-success-ink/80 mt-0.5">
                  So với chương bấm giờ đầu
                </div>
              </div>

              <div className="p-3.5 rounded-2xl border border-fc-pending/30 bg-fc-pending-bg/70">
                <div className="text-[11px] font-bold uppercase tracking-wide text-fc-pending">
                  Độ chính xác TB
                </div>
                <div className="mt-1 text-xl font-black text-fc-pending tabular-nums">
                  {analytics.avgAccuracyPct !== null
                    ? `${analytics.avgAccuracyPct}%`
                    : '—'}
                </div>
                <div className="text-[11px] text-fc-pending/80 mt-0.5">
                  Trên các mục chấm tự động
                </div>
              </div>

              <div className="p-3.5 rounded-2xl border border-fc-divider bg-fc-workspace">
                <div className="text-[11px] font-bold uppercase tracking-wide text-fc-muted">
                  Tổng từ đã đọc
                </div>
                <div className="mt-1 text-xl font-black text-fc-text tabular-nums">
                  {analytics.totalWordsRead.toLocaleString('vi-VN')}
                </div>
                <div className="text-[11px] text-fc-muted mt-0.5">
                  Hoàn thành {analytics.completedCount}/{sections.length} mục
                </div>
              </div>
            </div>

            {analytics.points.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-fc-control bg-fc-workspace p-6 text-center text-sm text-fc-muted">
                Chưa có dữ liệu bấm giờ WPM hoặc bài nộp tự động nào cho cuốn sách này. Hãy dùng nút <strong>Bắt đầu đọc</strong> trên khung truyện hoặc nộp bài để vẽ biểu đồ tiến bộ!
              </div>
            ) : (
              <>
                <div className="rounded-2xl border border-fc-divider bg-white p-4">
                  <div className="text-xs font-extrabold text-fc-text mb-3">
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

                {/* Compact per-chapter breakdown */}
                <div className="overflow-x-auto rounded-2xl border border-fc-divider">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-fc-workspace border-b border-fc-divider text-fc-muted">
                        <th className="px-3 py-2 font-bold">Mục / Chương</th>
                        <th className="px-3 py-2 font-bold text-right">Số từ</th>
                        <th className="px-3 py-2 font-bold text-right">Thời gian đọc</th>
                        <th className="px-3 py-2 font-bold text-right">Tốc độ (WPM)</th>
                        <th className="px-3 py-2 font-bold text-right">Độ chính xác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-fc-divider bg-white">
                      {analytics.points.map((pt) => (
                        <tr key={pt.sectionId}>
                          <td className="px-3 py-2 font-semibold text-fc-text">
                            {pt.title}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-fc-muted">
                            {pt.wordCount || '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-fc-muted">
                            {pt.readingDurationSeconds > 0
                              ? formatReadingDuration(pt.readingDurationSeconds)
                              : '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold text-fc-hover">
                            {pt.wpm > 0 ? `${pt.wpm} WPM` : '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold text-fc-success-ink">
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
                  className="rounded-xl border border-fc-control bg-white px-2.5 py-1.5 text-xs font-semibold text-fc-text"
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
                {onBulkSaveWordsToFlashcards && unsavedVaultEntries.length > 0 ? (
                  <button
                    type="button"
                    disabled={bulkSaving}
                    onClick={() => void handleBulkSaveGlossary()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-fc-primary hover:bg-fc-hover text-xs font-extrabold text-white shadow-xs disabled:opacity-60"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {bulkSaving
                        ? 'Đang lưu vào SRS...'
                        : `Lưu nhanh tất cả ${unsavedVaultEntries.length} từ vào Kho SRS`}
                    </span>
                  </button>
                ) : null}
                {vaultEntries.length > 0 ? (
                  <button
                    type="button"
                    onClick={startQuickWarmup}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-fc-pending-bg hover:bg-fc-mark border border-fc-pending/30 text-xs font-extrabold text-fc-pending"
                  >
                    <Zap className="w-4 h-4 text-fc-pending" />
                    <span>Ôn nhanh 60s (5 từ)</span>
                  </button>
                ) : null}
              </div>
            </div>

            {filteredVault.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-fc-control bg-fc-workspace p-6 text-center text-sm text-fc-muted">
                Không có từ vựng nào phù hợp bộ lọc hiện tại.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1 clean-scroll">
                {filteredVault.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-fc-divider bg-white p-3 space-y-1.5 hover:border-fc-selected-border transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-extrabold text-fc-text">
                            {entry.word}
                          </span>
                          <button
                            type="button"
                            onClick={() => void speakEnglishWord(entry.word)}
                            className="p-1 rounded-full hover:bg-fc-selected text-fc-primary"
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
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-selected hover:bg-fc-selected-border border border-fc-selected-border text-[10px] font-bold text-fc-hover shrink-0"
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
