import React from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Clock,
  EyeOff,
  Keyboard,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { WritingTelemetry } from '../../types';

interface WritingIntegrityPanelProps {
  telemetry: WritingTelemetry;
  wordCount: number;
  title?: string;
}

export const WritingIntegrityPanel: React.FC<WritingIntegrityPanelProps> = ({
  telemetry,
  wordCount,
  title = 'Bảng Kiểm Tra Trung Thực & Nhịp Gõ Phím (Anti-AI)',
}) => {
  const risk = telemetry.ai_risk_level ?? 'low';
  const editPct = Math.round((telemetry.edit_ratio ?? 0) * 1000) / 10;
  const activeMin = Math.floor((telemetry.active_typing_seconds ?? 0) / 60);
  const activeSec = Math.round((telemetry.active_typing_seconds ?? 0) % 60);

  const badgeConfig =
    risk === 'high'
      ? {
          bg: 'bg-fc-error-bg border-fc-error/30 text-fc-error',
          pill: 'bg-fc-error text-white',
          label: 'Cảnh báo Đỏ · Nguy cơ AI / Chép bài cao',
          Icon: AlertOctagon,
        }
      : risk === 'medium'
      ? {
          bg: 'bg-fc-pending-bg border-fc-pending/30 text-fc-pending',
          pill: 'bg-fc-mark text-fc-text',
          label: 'Cảnh báo Vàng · Cần rà soát hành vi',
          Icon: AlertTriangle,
        }
      : {
          bg: 'bg-fc-success-bg border-fc-success/30 text-fc-success-ink',
          pill: 'bg-fc-success text-white',
          label: 'Tín hiệu Xanh · Tự viết tự nhiên',
          Icon: ShieldCheck,
        };

  const RiskIcon = badgeConfig.Icon;

  return (
    <div className={`rounded-2xl border p-4 space-y-3.5 ${badgeConfig.bg}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold">
          <RiskIcon className="w-4 h-4 shrink-0" />
          <span>{title}</span>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${badgeConfig.pill}`}
        >
          {badgeConfig.label}
        </span>
      </div>

      {/* Telemetry Metric Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
        <div className="bg-white/90 rounded-xl border border-fc-divider/80 p-2.5">
          <div className="text-[10px] text-fc-muted flex items-center gap-1">
            <Clock className="w-3 h-3" /> Thời gian thực viết
          </div>
          <div className="font-extrabold text-fc-text mt-0.5 tabular-nums">
            {activeMin}p {activeSec}s ({wordCount} từ)
          </div>
        </div>

        <div className="bg-white/90 rounded-xl border border-fc-divider/80 p-2.5">
          <div className="text-[10px] text-fc-muted flex items-center gap-1">
            <Keyboard className="w-3 h-3" /> Tỷ lệ xóa/sửa
          </div>
          <div
            className={`font-extrabold mt-0.5 tabular-nums ${
              wordCount >= 150 && editPct < 3 ? 'text-fc-error' : 'text-fc-text'
            }`}
          >
            {editPct}% ({telemetry.backspace_delete_count} Backspace)
          </div>
        </div>

        <div className="bg-white/90 rounded-xl border border-fc-divider/80 p-2.5">
          <div className="text-[10px] text-fc-muted flex items-center gap-1">
            <ShieldAlert className="w-3 h-3" /> Chặn Paste / Drop
          </div>
          <div
            className={`font-extrabold mt-0.5 tabular-nums ${
              telemetry.blocked_paste_count > 0 ? 'text-fc-error' : 'text-fc-text'
            }`}
          >
            {telemetry.blocked_paste_count} lần chặn
          </div>
        </div>

        <div className="bg-white/90 rounded-xl border border-fc-divider/80 p-2.5">
          <div className="text-[10px] text-fc-muted flex items-center gap-1">
            <Activity className="w-3 h-3" /> Burst / Auto-fill
          </div>
          <div
            className={`font-extrabold mt-0.5 tabular-nums ${
              telemetry.burst_insert_events > 0 ? 'text-fc-error' : 'text-fc-text'
            }`}
          >
            {telemetry.burst_insert_events} sự kiện
          </div>
        </div>

        <div className="bg-white/90 rounded-xl border border-fc-divider/80 p-2.5">
          <div className="text-[10px] text-fc-muted flex items-center gap-1">
            <EyeOff className="w-3 h-3" /> Rời tab thi
          </div>
          <div
            className={`font-extrabold mt-0.5 tabular-nums ${
              telemetry.tab_switch_count >= 3 ? 'text-fc-pending' : 'text-fc-text'
            }`}
          >
            {telemetry.tab_switch_count} lần ({telemetry.away_seconds}s)
          </div>
        </div>
      </div>

      {/* Reasons */}
      {telemetry.ai_risk_reasons && telemetry.ai_risk_reasons.length > 0 && (
        <ul className="bg-white/90 rounded-xl border border-fc-error/30 p-3 text-xs text-fc-error space-y-1">
          {telemetry.ai_risk_reasons.map((r, idx) => (
            <li key={idx}>• {r}</li>
          ))}
        </ul>
      )}

      {/* Minute-by-minute WPM buckets chart */}
      {telemetry.wpm_buckets && telemetry.wpm_buckets.length > 0 && (
        <div className="bg-white/95 rounded-xl border border-fc-divider/80 p-3 space-y-1.5">
          <div className="text-[11px] font-bold text-fc-text">
            Biểu đồ nhịp độ gõ phím theo từng phút (WPM / phút)
          </div>
          <div className="h-[130px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={telemetry.wpm_buckets.map((b) => ({
                  ...b,
                  label: `Phút ${b.minute}`,
                }))}
                margin={{ top: 4, right: 12, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--fc-study-divider)" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--fc-study-muted)' }} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--fc-study-muted)' }} />
                <Tooltip
                  contentStyle={{ borderRadius: '8px', fontSize: '11px' }}
                  formatter={(v: unknown) => [`${v} WPM`, 'Nhịp gõ']}
                />
                <Bar dataKey="wpm" fill="var(--fc-study-primary)" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
};
