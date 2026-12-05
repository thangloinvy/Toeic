import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Lock,
  PenTool,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  PROGRESS_STATUS_META,
  StudentWritingHubPayload,
  StudentWritingHubTaskItem,
  WRITING_TASK_TYPE_LABELS,
  WritingSubmissionRecord,
} from '../../types';
import { writingService } from '../../services/modules/writingService';
import { StudentWritingRoom } from './StudentWritingRoom';
import { WritingRewriteAndDiffView } from './WritingRewriteAndDiffView';

interface StudentWritingTabProps {
  student: { id: string; name: string };
  pin: string;
  isPreviewMode?: boolean;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const StudentWritingTab: React.FC<StudentWritingTabProps> = ({
  student,
  pin,
  isPreviewMode = false,
  onNotify,
}) => {
  const [hub, setHub] = useState<StudentWritingHubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeWriteTask, setActiveWriteTask] =
    useState<StudentWritingHubTaskItem | null>(null);
  const [activeReviewTask, setActiveReviewTask] =
    useState<StudentWritingHubTaskItem | null>(null);

  const loadHub = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await writingService.getStudentWritingHub(pin, {
        isPreview: isPreviewMode,
        studentId: student.id,
      });
      setHub(payload);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể tải danh sách bài Writing.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [pin, isPreviewMode, student.id, onNotify]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const handleSubmissionUpdated = (updated: WritingSubmissionRecord) => {
    setHub((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === updated.task_id ? { ...t, submission: updated } : t
        ),
      };
    });
    setActiveReviewTask((prev) =>
      prev && prev.id === updated.task_id ? { ...prev, submission: updated } : prev
    );
  };

  if (activeWriteTask) {
    return (
      <StudentWritingRoom
        task={activeWriteTask}
        studentId={student.id}
        pinCode={pin}
        isPreviewMode={isPreviewMode}
        onExit={() => setActiveWriteTask(null)}
        onSubmitted={(sub) => {
          handleSubmissionUpdated(sub);
          setActiveWriteTask(null);
          setActiveReviewTask({ ...activeWriteTask, submission: sub });
        }}
        onNotify={onNotify}
      />
    );
  }

  if (activeReviewTask && activeReviewTask.submission) {
    return (
      <WritingRewriteAndDiffView
        task={activeReviewTask}
        submission={activeReviewTask.submission}
        errorTags={hub?.error_tags ?? []}
        studentId={student.id}
        pinCode={pin}
        viewerRole="student"
        isPreviewMode={isPreviewMode}
        onBack={() => setActiveReviewTask(null)}
        onRewriteSubmitted={handleSubmissionUpdated}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
            <PenTool className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Phòng Luyện Viết IELTS Writing · Khóa Paste & Chấm 7 Mã Màu
            </h2>
            <p className="text-xs text-slate-500">
              Làm bài trực tiếp trên trình duyệt (tự lưu nháp mỗi 3 giây), xem nhận xét bôi màu và sửa lỗi Bản 2.
            </p>
          </div>
        </div>
        {isPreviewMode ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
            <Eye className="w-3.5 h-3.5" /> Chế độ Xem thử (Zero-Write)
          </span>
        ) : null}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          Đang tải danh sách bài Writing...
        </div>
      ) : !hub || hub.tasks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <PenTool className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="text-sm font-bold text-slate-700">
            Chưa có bài Writing nào được giao
          </div>
          <p className="text-xs text-slate-500">
            Giáo viên sẽ giao đề IELTS Task 1 / Task 2 tại đây.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {hub.tasks.map((task) => {
            const sub = task.submission;
            const status = sub?.workflow_status ?? 'not_started';
            const meta = PROGRESS_STATUS_META[status];
            const overallBand = sub?.criteria_scores?.overall_band;
            const redoNeeded = status === 'needs_redo';

            return (
              <div
                key={task.id}
                className={`bg-white border rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-4 ${
                  redoNeeded ? 'border-amber-300 ring-1 ring-amber-200' : 'border-slate-200'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      {WRITING_TASK_TYPE_LABELS[task.task_type]}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900">{task.title}</h3>
                  <p className="text-xs text-slate-600 line-clamp-3">
                    {task.prompt_text}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Edit3 className="w-3.5 h-3.5" /> Tối thiểu {task.min_words} từ
                    </span>
                    {task.time_limit_minutes ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> {task.time_limit_minutes} phút
                      </span>
                    ) : null}
                    {task.strict_no_paste ? (
                      <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                        <Lock className="w-3.5 h-3.5" /> Khóa Paste
                      </span>
                    ) : null}
                  </div>

                  {redoNeeded ? (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                      <div>
                        <span className="font-bold">Cần sửa bài (Bản 2): </span>
                        Giáo viên đã chấm và đánh dấu{' '}
                        <span className="font-bold">{sub?.annotations?.length ?? 0} lỗi</span>. Hãy vào xem nhận xét và hoàn thành Bản 2!
                      </div>
                    </div>
                  ) : null}

                  {overallBand !== undefined ? (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Band đánh giá: {overallBand.toFixed(1)}</span>
                    </div>
                  ) : null}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  {!sub || status === 'not_started' ? (
                    <button
                      type="button"
                      onClick={() => setActiveWriteTask(task)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>Bắt đầu viết bài (Bản 1)</span>
                    </button>
                  ) : redoNeeded ? (
                    <button
                      type="button"
                      onClick={() => setActiveReviewTask(task)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Xem lỗi & Viết lại Bản 2</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveReviewTask(task)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {status === 'completed'
                          ? 'Xem kết quả & Đối chiếu'
                          : 'Xem Bản 1 đã nộp'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
