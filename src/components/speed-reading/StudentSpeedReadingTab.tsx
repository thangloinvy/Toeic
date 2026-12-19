import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Clock,
  PlayCircle,
  Sparkles,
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

  useEffect(() => {
    if (!initialTaskId || !payload) return;
    const hwMatch = payload.assigned_tasks.find((t) => t.id === initialTaskId);
    if (hwMatch) {
      setActiveTask({ task: hwMatch, context: 'homework' });
      onInitialTaskConsumed?.();
      return;
    }
    const selfMatch = payload.self_practice_tasks.find((t) => t.id === initialTaskId);
    if (selfMatch) {
      setActiveTask({ task: selfMatch, context: 'self_practice' });
      onInitialTaskConsumed?.();
    }
  }, [initialTaskId, payload, onInitialTaskConsumed]);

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
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
        Đang mở Trạm Luyện Đọc Nhanh...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-3">
        <div className="text-sm font-bold text-rose-800">
          Chưa tải được danh sách bài Đọc nhanh
        </div>
        <p className="text-xs text-rose-700 max-w-md mx-auto">{loadError}</p>
        <button
          type="button"
          onClick={() => setReloadTick((t) => t + 1)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
        >
          Thử lại
        </button>
      </div>
    );
  }

  const assignedTasks = payload?.assigned_tasks ?? [];
  const selfPracticeTasks = payload?.self_practice_tasks ?? [];
  const attempts = payload?.attempts ?? [];

  const renderTaskCard = (
    task: SpeedReadingTaskRecord,
    context: SpeedReadingAttemptContext
  ) => {
    const seq = getActiveSequence(task.enabled_modes);
    const trackMeta = TRACK_META[task.track] ?? TRACK_META.general;
    const taskAttempts = attempts.filter((a) => a.task_id === task.id);
    const bestWpm =
      taskAttempts.length > 0
        ? Math.max(
            ...taskAttempts
              .filter((a) => !a.is_suspicious_wpm)
              .map((a) => a.wpm_score ?? a.pacer_max_wpm ?? 0)
          )
        : 0;

    return (
      <div
        key={`${context}-${task.id}`}
        className="bg-white border border-slate-200 hover:border-indigo-300 rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-2xs transition-all"
      >
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${trackMeta.badgeClass}`}
              >
                {trackMeta.label}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold">
                {task.cefr_level}
              </span>
            </div>

            {bestWpm > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 tabular-nums">
                Kỷ lục: {bestWpm} WPM
              </span>
            )}
          </div>

          <div>
            <h3 className="text-base font-extrabold text-slate-900">{task.title}</h3>
            {task.topic && (
              <div className="text-xs text-slate-500 mt-0.5">{task.topic}</div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span>
              <b>{task.word_count}</b> từ
            </span>
            <span>•</span>
            <span>
              Mục tiêu: <b>{task.pacer_config?.target_wpm ?? 220} WPM</b>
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

          {task.due_at && (
            <div className="inline-flex items-center gap-1 text-[11px] text-amber-800 font-medium">
              <Clock className="w-3.5 h-3.5" />
              Hạn: {new Date(task.due_at).toLocaleString('vi-VN')}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setActiveTask({ task, context })}
          className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
        >
          <PlayCircle className="w-4 h-4" />
          <span>{taskAttempts.length > 0 ? 'Luyện lại tăng tốc' : 'Bắt đầu luyện đọc'}</span>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Dual-axis WPM + Comprehension chart */}
      <SpeedReadingProgressChart attempts={attempts} />

      {/* Assigned Homework */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-indigo-600" />
          <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
            Bài Đọc nhanh Giáo viên giao ({assignedTasks.length})
          </h2>
        </div>

        {assignedTasks.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
            Hiện chưa có bài Đọc nhanh bắt buộc nào được giao cho lớp/cá nhân em.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {assignedTasks.map((t) => renderTaskCard(t, 'homework'))}
          </div>
        )}
      </section>

      {/* Self-Practice Hub */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-600" />
          <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
            Khu Tự luyện Đọc nhanh ({selfPracticeTasks.length})
          </h2>
        </div>

        {selfPracticeTasks.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <BookOpen className="w-4 h-4 text-slate-400" />
            <span>Chưa có bài mở tự luyện thêm.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {selfPracticeTasks.map((t) => renderTaskCard(t, 'self_practice'))}
          </div>
        )}
      </section>
    </div>
  );
};
