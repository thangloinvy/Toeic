import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Copy, Flame } from 'lucide-react';
import {
  buildTeacherZaloNudgeMessage,
  classifyStudentMomentumAlerts,
  momentumService,
  type StudentMomentumTelemetry,
} from '../../services/modules/momentumService';
import { Avatar, AvatarFallback } from '../ui/avatar';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { SpotlightCard } from '../ui/magic';

interface TeacherMomentumAlertsStripProps {
  selectedClassId?: string;
  onSelectStudent?: (studentId: string) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function getStudentInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'HS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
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
      className="fc-panel p-3.5 sm:p-4 space-y-3 border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/25 shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">
                Cảnh báo Giữ nhịp Học tập ({alerts.length} học viên cần nhắc)
              </h3>
              {criticalCount > 0 ? (
                <Badge className="bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25 text-[11px] font-bold">
                  {criticalCount} ưu tiên gấp
                </Badge>
              ) : null}
            </div>
            <p className="text-xs text-[var(--fc-ui-muted)]">
              Tổng hợp tự động từ lịch sử 8 phân hệ, tồn thẻ FSRS, bài sửa và kỹ năng tái phạm.
            </p>
          </div>
        </div>

        {alerts.length > 3 ? (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setExpanded((v) => !v)}
              className="h-8 rounded-xl bg-white border-[var(--fc-ui-divider)] text-xs font-semibold"
            >
              <span>{expanded ? 'Thu gọn' : `Xem tất cả (${alerts.length})`}</span>
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </Button>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {visibleAlerts.map((alert) => {
          const isCritical = alert.severity === 'critical';
          return (
            <SpotlightCard
              key={alert.studentId}
              tone={isCritical ? 'rose' : 'amber'}
              className="rounded-xl bg-[var(--fc-ui-paper)] p-3 flex flex-col"
            >
              <div className="flex flex-col justify-between gap-2.5 h-full">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar size="sm" className="border border-[var(--fc-ui-divider)] bg-white">
                        <AvatarFallback
                          className={
                            isCritical
                              ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] font-bold text-[10px]'
                              : 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-bold text-[10px]'
                          }
                        >
                          {getStudentInitials(alert.studentName)}
                        </AvatarFallback>
                      </Avatar>
                      <button
                        type="button"
                        onClick={() => onSelectStudent?.(alert.studentId)}
                        className="text-sm font-bold text-[var(--fc-ui-text)] hover:underline text-left truncate"
                      >
                        {alert.studentName}
                      </button>
                    </div>
                    <Badge
                      variant="secondary"
                      className="bg-white border border-[var(--fc-ui-divider)] text-[11px] font-semibold text-[var(--fc-ui-muted)] tabular-nums shrink-0"
                    >
                      <Flame className="w-3 h-3 text-fc-pending" />
                      {alert.telemetry.current_streak_days}d
                    </Badge>
                  </div>
                  <ul className="space-y-0.5 text-xs text-[var(--fc-ui-muted)]">
                    {alert.reasons.slice(0, 2).map((reason) => (
                      <li key={reason} className="truncate">
                        • {reason}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--fc-ui-divider)]/70">
                  <span className="text-[11px] text-[var(--fc-ui-muted)] tabular-nums">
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
                    className="inline-flex items-center gap-1 rounded-lg bg-white border border-[var(--fc-ui-divider)] px-2 py-1 text-[11px] font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] transition-colors"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy nhắc Zalo</span>
                  </button>
                </div>
              </div>
            </SpotlightCard>
          );
        })}
      </div>
    </section>
  );
};
