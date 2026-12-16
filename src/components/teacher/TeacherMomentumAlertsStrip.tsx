import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Copy, Flame, RefreshCw } from 'lucide-react';
import {
  buildTeacherZaloNudgeMessage,
  classifyStudentMomentumAlerts,
  momentumService,
  type StudentMomentumTelemetry,
} from '../../services/modules/momentumService';

interface TeacherMomentumAlertsStripProps {
  selectedClassId?: string;
  onSelectStudent?: (studentId: string) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const TeacherMomentumAlertsStrip: React.FC<TeacherMomentumAlertsStripProps> = ({
  selectedClassId = 'all',
  onSelectStudent,
  onNotify,
}) => {
  const [rows, setRows] = useState<StudentMomentumTelemetry[]>([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const loadAlerts = async () => {
    setLoading(true);
    try {
      const data = await momentumService.fetchTeacherMomentumAlerts(3);
      setRows(data);
    } catch {
      // Non-blocking advisory strip
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAlerts();
  }, []);

  const scopedRows = useMemo(() => {
    if (!selectedClassId || selectedClassId === 'all') return rows;
    return rows.filter((r) => (r.class_ids ?? []).includes(selectedClassId));
  }, [rows, selectedClassId]);

  const alerts = useMemo(() => classifyStudentMomentumAlerts(scopedRows, 3), [scopedRows]);
  const criticalCount = alerts.filter((a) => a.severity === 'critical').length;

  if (!loading && alerts.length === 0) {
    return null;
  }

  const visibleAlerts = expanded ? alerts : alerts.slice(0, 3);

  return (
    <section
      aria-label="Cảnh báo giữ nhịp học tập"
      className="atelier-panel p-3.5 sm:p-4 space-y-2.5 border border-[var(--atelier-edge)] bg-[var(--atelier-sheet)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[var(--atelier-citrus)] text-[var(--atelier-ink)] shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-[var(--atelier-ink)]">
                Cảnh báo Giữ nhịp Học tập ({alerts.length} học viên cần nhắc)
              </h3>
              {criticalCount > 0 ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--atelier-danger-soft)] text-[var(--atelier-danger)]">
                  {criticalCount} ưu tiên gấp
                </span>
              ) : null}
            </div>
            <p className="text-xs text-[var(--atelier-muted)]">
              Tổng hợp tự động từ lịch sử 8 phân hệ, tồn thẻ FSRS, bài sửa và kỹ năng tái phạm.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void loadAlerts()}
            disabled={loading}
            className="atelier-button px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
            title="Cập nhật cảnh báo giữ nhịp"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
          {alerts.length > 3 ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="atelier-button px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
            >
              <span>{expanded ? 'Thu gọn' : `Xem tất cả (${alerts.length})`}</span>
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {visibleAlerts.map((alert) => (
          <div
            key={alert.studentId}
            className="rounded-xl border border-[var(--atelier-rule)] bg-white p-3 flex flex-col justify-between gap-2"
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectStudent?.(alert.studentId)}
                  className="text-sm font-bold text-[var(--atelier-ink)] hover:underline text-left truncate"
                >
                  {alert.studentName}
                </button>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--atelier-muted)] shrink-0">
                  <Flame className="w-3 h-3 text-amber-500" />
                  {alert.telemetry.current_streak_days}d
                </span>
              </div>
              <ul className="space-y-0.5 text-xs text-[var(--atelier-muted)]">
                {alert.reasons.slice(0, 2).map((reason) => (
                  <li key={reason} className="truncate">
                    • {reason}
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--atelier-sky-soft)]">
              <span className="text-[11px] text-[var(--atelier-muted)]">
                14 ngày: {alert.telemetry.active_days_last_14d}/14 buổi
              </span>
              <button
                type="button"
                onClick={() => {
                  const text = buildTeacherZaloNudgeMessage(alert);
                  navigator.clipboard?.writeText(text).then(() => {
                    onNotify?.(`Đã copy tin nhắn nhắc học cho ${alert.studentName}!`, 'success');
                  });
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--atelier-ink)] hover:underline"
              >
                <Copy className="w-3 h-3" />
                <span>Copy nhắc Zalo</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
