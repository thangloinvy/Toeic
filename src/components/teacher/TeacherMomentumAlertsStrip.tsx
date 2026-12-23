import React, { useEffect, useId, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Copy, Flame } from 'lucide-react';
import {
  buildTeacherZaloNudgeMessage,
  classifyStudentMomentumAlerts,
  momentumService,
  type StudentMomentumTelemetry,
} from '../../services/modules/momentumService';
import { Avatar, AvatarFallback } from '../ui/avatar';
import { Badge } from '../ui/badge';
import { SpotlightCard } from '../ui/magic';

interface TeacherMomentumAlertsStripProps {
  selectedClassId?: string;
  defaultExpanded?: boolean;
  className?: string;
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
  defaultExpanded = false,
  className = '',
  onSelectStudent,
  onNotify,
}) => {
  const panelId = useId();
  const [rows, setRows] = useState<StudentMomentumTelemetry[]>([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(defaultExpanded);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void momentumService
      .fetchTeacherMomentumAlerts(3)
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch(() => {
        // Non-blocking advisory strip
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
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

  if (loading && alerts.length === 0) {
    return null;
  }

  const previewNames = alerts
    .slice(0, 3)
    .map((a) => a.studentName)
    .join(', ');

  return (
    <section
      aria-label="Cảnh báo giữ nhịp học tập"
      data-testid="momentum-alerts-section"
      className={`rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] overflow-hidden ${className}`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        data-testid="momentum-alerts-toggle"
        onClick={() => setExpanded((v) => !v)}
        className="w-full min-h-11 px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[var(--fc-ui-workspace)]/70 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--fc-study-primary)]"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span
            aria-hidden="true"
            className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] shrink-0"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
          </span>
          <span className="text-sm font-semibold text-[var(--fc-ui-text)] whitespace-nowrap">
            Nhắc học &amp; giữ nhịp
          </span>
          <Badge
            variant="secondary"
            className="bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] text-[11px] font-bold text-[var(--fc-ui-text)] tabular-nums shrink-0"
          >
            {alerts.length} học viên
          </Badge>
          {criticalCount > 0 ? (
            <Badge className="bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25 text-[11px] font-bold shrink-0">
              {criticalCount} gấp
            </Badge>
          ) : null}
          {!expanded && previewNames ? (
            <span className="hidden sm:inline text-xs text-[var(--fc-ui-muted)] truncate min-w-0">
              · {previewNames}
              {alerts.length > 3 ? ` +${alerts.length - 3}` : ''}
            </span>
          ) : null}
        </div>

        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fc-ui-muted)] whitespace-nowrap shrink-0">
          <span className="hidden sm:inline">{expanded ? 'Thu gọn' : 'Mở danh sách'}</span>
          {expanded ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </span>
      </button>

      <div
        id={panelId}
        hidden={!expanded}
        className="border-t border-[var(--fc-ui-divider)] p-3 sm:p-3.5 space-y-2.5 bg-[var(--fc-ui-paper)]/50"
      >
        <p className="text-xs text-[var(--fc-ui-muted)]">
          Tổng hợp tự động từ lịch sử 8 phân hệ, tồn thẻ FSRS, bài sửa và kỹ năng tái phạm.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {alerts.map((alert) => {
            const isCritical = alert.severity === 'critical';
            return (
              <SpotlightCard
                key={alert.studentId}
                tone={isCritical ? 'rose' : 'amber'}
                className="rounded-xl bg-[var(--fc-ui-surface)] p-3 flex flex-col"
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
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-white border border-[var(--fc-ui-divider)] px-2.5 py-1 text-[11px] font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] transition-colors"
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
      </div>
    </section>
  );
};
