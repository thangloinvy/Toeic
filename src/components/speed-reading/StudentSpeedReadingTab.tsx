import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Clock,
  PlayCircle,
  Zap,
} from 'lucide-react';
import {
  SPEED_READING_MODE_META,
  SpeedReadingAttemptContext,
  SpeedReadingTaskRecord,
  StudentSpeedReadingHubPayload,
  TRACK_META,
} from '../../types';
import { speedReadingService } from '../../services/modules/speedReadingService';
import { getActiveSequence } from '../../utils/speedReadingEngine';
import { groupSpeedReadingTasks, getSpeedReadingTaskStatus } from '../../utils/studentSpeedReadingTasks';
import { SpeedReadingPlayer } from './SpeedReadingPlayer';
import { SpeedReadingProgressChart } from './SpeedReadingProgressChart';

interface StudentSpeedReadingTabProps {
  student: { id: string; name: string };
  pin: string;
  initialTaskId?: string | null;
  onInitialTaskConsumed?: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const StudentSpeedReadingTab: React.FC<StudentSpeedReadingTabProps> = ({
  student,
  pin,
  initialTaskId = null,
  onInitialTaskConsumed,
  onNotify,
}) => {
  const [payload, setPayload] = useState<StudentSpeedReadingHubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [activeTask, setActiveTask] = useState<{
    task: SpeedReadingTaskRecord;
    context: SpeedReadingAttemptContext;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    speedReadingService
      .getStudentSpeedReadingHub(pin, {
        studentId: student.id,
      })
      .then((res) => {
        if (active) setPayload(res);
      })
      .catch((err) => {
        const msg =
          err instanceof Error ? err.message : 'Không thể tải Trạm Đọc nhanh.';
        if (active) setLoadError(msg);
        onNotify?.(msg, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pin, student.id, reloadTick]);

  const { assignedTasks, selfPracticeTasks } = useMemo(() => groupSpeedReadingTasks(payload), [payload]);

  useEffect(() => {
    if (!initialTaskId || !payload) return;
    const hwMatch = assignedTasks.find((t) => t.id === initialTaskId);
    if (hwMatch) {
      setActiveTask({ task: hwMatch, context: 'homework' });
      onInitialTaskConsumed?.();
      return;
    }
    const selfMatch = selfPracticeTasks.find((t) => t.id === initialTaskId);
    if (selfMatch) {
      setActiveTask({ task: selfMatch, context: 'self_practice' });
      onInitialTaskConsumed?.();
    }
  }, [initialTaskId, payload, assignedTasks, selfPracticeTasks, onInitialTaskConsumed]);

  if (activeTask) {
    return (
      <SpeedReadingPlayer
        task={activeTask.task}
        studentId={student.id}
        studentName={student.name}
        pinCode={pin}
        attemptContext={activeTask.context}
        onExit={() => setActiveTask(null)}
        onAttemptSaved={(attempt) => {
          setPayload((prev) =>
            prev ? { ...prev, attempts: [...prev.attempts, attempt] } : prev
          );
        }}
        onNotify={onNotify}
      />
    );
  }

  if (loading) {
    return (
      <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-sm text-[var(--fc-ui-muted)]">
        Đang mở Trạm Luyện Đọc Nhanh...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="bg-white border border-[var(--fc-study-error)]/30 rounded-2xl p-8 text-center space-y-3">
        <div className="text-sm font-bold text-[var(--fc-study-error)]">
          Chưa tải được danh sách bài Đọc nhanh
        </div>
        <p className="text-xs text-[var(--fc-study-error)] max-w-md mx-auto">{loadError}</p>
        <button
          type="button"
          onClick={() => setReloadTick((t) => t + 1)}
          className="fc-press-btn inline-flex min-h-[44px] items-center gap-1.5 px-4 py-2 rounded-[10px] bg-[var(--fc-study-error)] hover:opacity-90 text-white text-xs font-bold"
        >
          Thử lại
        </button>
      </div>
    );
  }

  const attempts = payload?.attempts ?? [];

  const renderTaskCard = (
    task: SpeedReadingTaskRecord,
    context: SpeedReadingAttemptContext
  ) => {
    const seq = getActiveSequence(task.enabled_modes);
    const trackMeta = TRACK_META[task.track] ?? TRACK_META.general;
    const { bestWpm, submitted, actionLabel } = getSpeedReadingTaskStatus(
      attempts, task.id, context
    );
    const isAssigned = context === 'homework';

    return (
      <li
        key={`${context}-${task.id}`}
        className="bg-white border border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-primary)]/45 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors"
      >
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${trackMeta.badgeClass}`}
              >
                {trackMeta.label}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[var(--fc-study-workspace)] text-[var(--fc-ui-muted)] border border-[var(--fc-ui-divider)] text-[11px] font-bold">
                {task.cefr_level}
              </span>
            </div>

            {isAssigned && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-[var(--fc-study-selected)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-primary)]">
                  Giáo viên giao
                </span>
                {submitted && (
                  <span className="rounded-md bg-[var(--fc-study-success-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-success-ink)]">
                    Đã nộp
                  </span>
                )}
              </div>
            )}
          </div>

          {bestWpm > 0 && (
            <div>
              <span className="inline-block rounded-full border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[var(--fc-study-success-ink)]">
                Kỷ lục: {bestWpm} WPM
              </span>
            </div>
          )}

          <div>
            <h3
              className="text-base font-semibold text-[var(--fc-ui-text)]"
              style={{ fontFamily: 'var(--fc-font-display)' }}
            >
              {task.title}
            </h3>
            {task.topic && (
              <div className="text-xs text-[var(--fc-ui-muted)] mt-0.5">{task.topic}</div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--fc-ui-muted)]">
            <span>
              <b className="text-[var(--fc-ui-text)]">{task.word_count}</b> từ
            </span>
            <span>•</span>
            <span>
              Mục tiêu: <b className="text-[var(--fc-ui-text)]">{task.pacer_config?.target_wpm ?? 220} WPM</b>
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {seq.map((m, idx) => (
              <span
                key={m}
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${SPEED_READING_MODE_META[m].badgeClass}`}
              >
                {idx + 1}. {SPEED_READING_MODE_META[m].shortLabel}
              </span>
            ))}
          </div>

          {isAssigned && task.due_at && (
            <div className="inline-flex items-center gap-1 text-[11px] text-[var(--fc-study-pending)] font-medium">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              Hạn: {new Date(task.due_at).toLocaleString('vi-VN')}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setActiveTask({ task, context })}
          className="fc-press-btn w-full min-h-[48px] py-2.5 rounded-[10px] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
        >
          <PlayCircle className="w-4 h-4" aria-hidden="true" />
          <span>{actionLabel}</span>
        </button>
      </li>
    );
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4" aria-labelledby="student-speed-reading-title">
        <div className="flex items-center gap-2">
          <Zap className="h-5 w-5 text-[var(--fc-study-primary)]" aria-hidden="true" />
          <h2
            id="student-speed-reading-title"
            className="text-xl font-semibold text-[var(--fc-ui-text)]"
            style={{ fontFamily: 'var(--fc-font-display)' }}
          >
            Đọc nhanh
          </h2>
        </div>

        {assignedTasks.length > 0 && (
          <ul aria-label="Bài giáo viên giao" className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {assignedTasks.map((task) => renderTaskCard(task, 'homework'))}
          </ul>
        )}

        {selfPracticeTasks.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">Tự luyện thêm</h3>
              <span className="text-xs text-[var(--fc-ui-muted)]">Không bắt buộc</span>
            </div>
            <ul aria-label="Bài tự luyện thêm" className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {selfPracticeTasks.map((task) => renderTaskCard(task, 'self_practice'))}
            </ul>
          </div>
        )}

        {assignedTasks.length === 0 && selfPracticeTasks.length === 0 && (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--fc-ui-divider)] bg-white p-6 text-center text-sm text-[var(--fc-ui-muted)]">
            <BookOpen className="h-4 w-4 text-[var(--fc-ui-muted)]" aria-hidden="true" />
            <span>Chưa có bài Đọc nhanh.</span>
          </div>
        )}
      </section>

      <SpeedReadingProgressChart attempts={attempts} />
    </div>
  );
};
