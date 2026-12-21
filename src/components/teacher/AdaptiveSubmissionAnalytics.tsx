import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Filter,
  Headphones,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AssignmentTrack } from '../../types';
import {
  formatSmartDuration,
  ListeningTrapBucket,
  SubmissionDiagnostics,
} from '../../utils/reporting';
import { FcElasticTabs } from '../ui/patterns/FcElasticTabs';

interface AdaptiveSubmissionAnalyticsProps {
  diagnostics: SubmissionDiagnostics;
  selectedTrapKey: string | null;
  onSelectTrap: (trapKey: string | null) => void;
  examTrack?: AssignmentTrack | null;
}

const TONE_BAR_STYLE: Record<
  ListeningTrapBucket['tone'],
  { bar: string; badge: string; ring: string }
> = {
  rose: {
    bar: 'bg-[var(--fc-study-error)]',
    badge: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25',
    ring: 'border-[var(--fc-study-error)]/35 bg-[var(--fc-study-error-bg)]/70',
  },
  amber: {
    bar: 'bg-[var(--fc-study-pending)]',
    badge: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/25',
    ring: 'border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)]/70',
  },
  indigo: {
    bar: 'bg-[var(--fc-study-primary)]',
    badge: 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]',
    ring: 'border-[var(--fc-study-primary)]/45 bg-[var(--fc-study-selected)]/70',
  },
  violet: {
    bar: 'bg-fc-primary',
    badge: 'bg-fc-selected text-fc-hover border-fc-selected-border',
    ring: 'border-fc-selected-border bg-fc-selected/70',
  },
};

export const AdaptiveSubmissionAnalytics: React.FC<
  AdaptiveSubmissionAnalyticsProps
> = ({ diagnostics, selectedTrapKey, onSelectTrap, examTrack }) => {
  const isMixed = diagnostics.examSkillScope === 'mixed';
  const [mixedTab, setMixedTab] = useState<'listening' | 'reading'>('listening');

  const showListeningView =
    diagnostics.examSkillScope === 'listening_only' ||
    (isMixed && mixedTab === 'listening');

  const listeningPartBars = useMemo(
    () => diagnostics.partAccuracy.filter((p) => p.isListening),
    [diagnostics.partAccuracy]
  );

  const isAcademicTrack = examTrack === 'ielts' || examTrack === 'thptqg';

  const paceSubtitle = isAcademicTrack
    ? 'Mục tiêu co giãn theo số câu thực tế (75s/câu Đọc hiểu)'
    : 'Mục tiêu co giãn theo số câu thực tế (P5: 25s · P6: 30s · P7: 55s/câu)';

  return (
    <div className="lg:col-span-7 bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-5 shadow-2xs flex flex-col justify-between gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            {showListeningView ? (
              <Headphones className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" />
            ) : (
              <Clock className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" />
            )}
            <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">
              {showListeningView
                ? 'Bản đồ Chẩn đoán Lỗ hổng & Bẫy Nghe'
                : 'Nhịp độ Đọc (Reading Time-Log) vs Mục tiêu thực tế'}
            </h3>
          </div>
          <p className="text-xs text-fc-muted mt-0.5">
            {showListeningView
              ? 'Độ chính xác theo từng Part Nghe & bấm vào thanh bẫy để lọc câu sai bên dưới'
              : paceSubtitle}
          </p>
        </div>

        {isMixed ? (
          <FcElasticTabs
            size="sm"
            value={mixedTab}
            onChange={(id) => setMixedTab(id)}
            items={[
              { id: 'listening', label: 'Phân tích Bẫy Nghe' },
              { id: 'reading', label: 'Nhịp độ Đọc' },
            ]}
          />
        ) : showListeningView && selectedTrapKey ? (
          <button
            type="button"
            onClick={() => onSelectTrap(null)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] text-[11px] font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)] transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Bỏ lọc bẫy</span>
          </button>
        ) : null}
      </div>

      {/* Body */}
      {showListeningView ? (
        <div className="space-y-4">
          {/* Block 1: Accuracy by Listening Part present in submission */}
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-fc-muted mb-2">
              Độ chính xác theo Part Nghe có trong bài
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {listeningPartBars.map((p) => {
                const barTone =
                  p.percent >= 75
                    ? 'bg-[var(--fc-study-success)]'
                    : p.percent >= 50
                    ? 'bg-[var(--fc-study-pending)]'
                    : 'bg-[var(--fc-study-error)]';
                const textTone =
                  p.percent >= 75
                    ? 'text-[var(--fc-study-success-ink)]'
                    : p.percent >= 50
                    ? 'text-[var(--fc-study-pending)]'
                    : 'text-[var(--fc-study-error)]';
                return (
                  <div
                    key={p.part}
                    className="rounded-xl border border-[var(--fc-ui-divider)]/80 bg-[var(--fc-study-workspace)]/70 px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-bold text-fc-text">{p.label}</span>
                      <span className={`font-bold tabular-nums ${textTone}`}>
                        {p.correct}/{p.total} đúng ({p.percent}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-fc-divider/80 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${barTone}`}
                        style={{ width: `${Math.max(4, p.percent)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Block 2: Clickable Ranked Listening Trap Breakdown */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-fc-muted">
                <Sparkles className="w-3.5 h-3.5 text-fc-primary" />
                <span>Phân bố Bẫy Nghe mắc trong bài</span>
              </div>
              {diagnostics.listeningTrapBreakdown.length > 0 ? (
                <span className="text-[11px] text-fc-muted">
                  Bấm để lọc câu tương ứng
                </span>
              ) : null}
            </div>

            {diagnostics.listeningTrapBreakdown.length === 0 ? (
              <div className="rounded-xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]/70 px-4 py-3 flex items-center gap-2.5 text-xs font-medium text-[var(--fc-study-success-ink)]">
                <CheckCircle2 className="w-4 h-4 text-[var(--fc-study-success)] shrink-0" />
                <span>
                  Xuất sắc — không ghi nhận bẫy nghe hay dao động đáp án nào trong bài làm này.
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                {diagnostics.listeningTrapBreakdown.slice(0, 6).map((trap) => {
                  const isActive = selectedTrapKey === trap.key;
                  const style = TONE_BAR_STYLE[trap.tone];
                  return (
                    <button
                      key={trap.key}
                      type="button"
                      onClick={() => onSelectTrap(isActive ? null : trap.key)}
                      title={`${trap.fullLabel} — bấm để lọc ${trap.count} câu`}
                      className={`w-full text-left rounded-xl border px-3 py-2 transition-all ${
                        isActive
                          ? `${style.ring} ring-2 ring-fc-primary/80 shadow-2xs`
                          : 'border-[var(--fc-ui-divider)]/80 bg-white hover:bg-[var(--fc-study-workspace)] hover:border-fc-control'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-semibold text-fc-text truncate">
                            {trap.label}
                          </span>
                          {isActive ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--fc-study-primary)] text-white text-[10px] font-bold shrink-0">
                              <Filter className="w-2.5 h-2.5" />
                              Đang lọc
                            </span>
                          ) : null}
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold tabular-nums shrink-0 ${style.badge}`}
                        >
                          {trap.count} câu · {trap.pct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-fc-workspace overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${style.bar}`}
                          style={{ width: `${Math.max(8, trap.pct)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Reading Time-Log: Only present Reading Parts with auto-scaled second/minute targets */
        <div className="space-y-3">
          {diagnostics.timeLogComparison.length === 0 ? (
            <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-4 py-8 text-center text-xs text-fc-muted">
              Chưa ghi nhận dữ liệu nhịp độ thời gian cho các câu Reading trong bài này.
            </div>
          ) : (
            <>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={diagnostics.timeLogComparison}
                    margin={{ top: 8, right: 12, left: -6, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#e2e8f0"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 12, fill: '#475569', fontWeight: 600 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => formatSmartDuration(Number(v) || 0)}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px',
                      }}
                      formatter={(value, name) => [
                        formatSmartDuration(Number(value) || 0),
                        name,
                      ]}
                      labelFormatter={(_label, payload) => {
                        const row = payload?.[0]?.payload as
                          | { fullLabel?: string }
                          | undefined;
                        return row?.fullLabel ?? String(_label ?? '');
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="actualSeconds"
                      name="Thực tế làm bài"
                      fill="#4f46e5"
                      radius={[6, 6, 0, 0]}
                      barSize={26}
                    />
                    <Bar
                      dataKey="targetSeconds"
                      name="Mục tiêu theo số câu"
                      fill="#cbd5e1"
                      radius={[6, 6, 0, 0]}
                      barSize={26}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-fc-divider text-xs text-fc-muted">
                <span>
                  Tổng Reading thực tế:{' '}
                  <strong className="text-[var(--fc-ui-text)] tabular-nums">
                    {formatSmartDuration(diagnostics.readingTotalActualSeconds)}
                  </strong>
                </span>
                <span>
                  Chuẩn co giãn theo đề:{' '}
                  <strong className="text-[var(--fc-study-primary)] tabular-nums">
                    {formatSmartDuration(diagnostics.readingTotalTargetSeconds)}
                  </strong>
                </span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
