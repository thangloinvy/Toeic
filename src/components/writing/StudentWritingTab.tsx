import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  MessageSquareHeart,
  PenTool,
  RotateCcw,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import {
  PROGRESS_STATUS_META,
  StructureClinicSubmissionRecord,
  StudentFeedbackNotificationRecord,
  StudentStructureClinicItem,
  StudentWritingHubPayload,
  StudentWritingHubTaskItem,
  WRITING_TASK_TYPE_LABELS,
  WritingSubmissionRecord,
} from '../../types';
import { writingService } from '../../services/modules/writingService';
import { structureClinicService } from '../../services/modules/structureClinicService';
import { StudentWritingRoom } from './StudentWritingRoom';
import { WritingRewriteAndDiffView } from './WritingRewriteAndDiffView';
import { formatCleanClinicTitle } from '../../utils/studentUnifiedTasks';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const StudentStructureClinicPlayer = lazyWithRetry(
  () =>
    import('./clinic/StudentStructureClinicPlayer').then((m) => ({
      default: m.StudentStructureClinicPlayer,
    })),
  'StudentStructureClinicPlayer',
);

interface StudentWritingTabProps {
  student: { id: string; name: string };
  pin: string;
  initialSection?: 'essays' | 'clinic';
  initialTaskId?: string | null;
  focusFeedbackToken?: number;
  initialClinicId?: string | null;
  feedbackNotifications?: StudentFeedbackNotificationRecord[];
  onFeedbackReceiptUpdated?: (record: StudentFeedbackNotificationRecord) => void;
  onInitialClinicConsumed?: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const StudentWritingTab: React.FC<StudentWritingTabProps> = ({
  student,
  pin,
  initialSection,
  initialTaskId = null,
  focusFeedbackToken = 0,
  initialClinicId,
  feedbackNotifications = [],
  onFeedbackReceiptUpdated,
  onInitialClinicConsumed,
  onNotify,
}) => {
  const [section, setSection] = useState<'essays' | 'clinic'>(
    initialSection ?? 'essays'
  );
  const [hub, setHub] = useState<StudentWritingHubPayload | null>(null);
  const [clinics, setClinics] = useState<StudentStructureClinicItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeWriteTask, setActiveWriteTask] =
    useState<StudentWritingHubTaskItem | null>(null);
  const [activeReviewTask, setActiveReviewTask] =
    useState<StudentWritingHubTaskItem | null>(null);
  const [activeClinic, setActiveClinic] =
    useState<StudentStructureClinicItem | null>(null);

  const loadHub = useCallback(async () => {
    setLoading(true);
    try {
      const [payload, clinicPayload] = await Promise.all([
        writingService.getStudentWritingHub(pin, {
          studentId: student.id,
        }),
        structureClinicService
          .getStudentStructureClinics(pin, {
            studentId: student.id,
          })
          .catch(() => null),
      ]);
      setHub(payload);
      if (clinicPayload) {
        setClinics(clinicPayload.clinics ?? []);
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể tải danh sách bài Writing.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [pin, student.id, onNotify]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  useEffect(() => {
    if (!initialSection && !initialClinicId && !initialTaskId) return;
    if (initialSection) setSection(initialSection);
    if (initialClinicId && clinics.length > 0) {
      const found = clinics.find((c) => c.id === initialClinicId);
      if (found) {
        setSection('clinic');
        setActiveClinic(found);
        setActiveReviewTask(null);
        setActiveWriteTask(null);
        onInitialClinicConsumed?.();
      }
      return;
    }
    if (initialTaskId && hub?.tasks && hub.tasks.length > 0) {
      const foundTask = hub.tasks.find((t) => t.id === initialTaskId);
      if (foundTask) {
        setSection('essays');
        setActiveClinic(null);
        if (foundTask.submission) {
          setActiveWriteTask(null);
          setActiveReviewTask(foundTask);
        } else {
          setActiveReviewTask(null);
          setActiveWriteTask(foundTask);
        }
        onInitialClinicConsumed?.();
      }
      return;
    }
    if (initialSection && !initialClinicId && !initialTaskId) {
      onInitialClinicConsumed?.();
    }
  }, [
    initialSection,
    initialClinicId,
    initialTaskId,
    focusFeedbackToken,
    clinics,
    hub?.tasks,
    onInitialClinicConsumed,
  ]);

  const pendingClinicsCount = useMemo(
    () =>
      clinics.filter((c) => {
        const st = c.submission?.workflow_status ?? 'not_started';
        return st === 'not_started' || st === 'needs_redo';
      }).length,
    [clinics]
  );

  const handleClinicSubmitted = (savedSub: StructureClinicSubmissionRecord) => {
    setClinics((prev) =>
      prev.map((c) =>
        c.id === savedSub.clinic_id ? { ...c, submission: savedSub } : c
      )
    );
    setActiveClinic((prev) =>
      prev && prev.id === savedSub.clinic_id
        ? { ...prev, submission: savedSub }
        : prev
    );
  };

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
      <div className="max-w-[1380px] mx-auto px-0 sm:px-4 lg:px-10 pt-1 sm:pt-6 pb-10">
        <StudentWritingRoom
          task={activeWriteTask}
          studentId={student.id}
          studentName={student.name}
          pinCode={pin}
          onExit={() => setActiveWriteTask(null)}
          onSubmitted={(sub) => {
            handleSubmissionUpdated(sub);
            setActiveWriteTask(null);
            setActiveReviewTask({ ...activeWriteTask, submission: sub });
          }}
          onNotify={onNotify}
        />
      </div>
    );
  }

  if (activeReviewTask && activeReviewTask.submission) {
    const matchedWritingNotif =
      feedbackNotifications.find(
        (n) =>
          n.module_type === 'writing' &&
          (n.source_id === activeReviewTask.submission?.id ||
            n.container_id === activeReviewTask.id)
      ) ?? null;
    return (
      <div className="max-w-[1380px] mx-auto px-0 sm:px-4 lg:px-10 pt-1 sm:pt-6 pb-10">
        <WritingRewriteAndDiffView
          task={activeReviewTask}
          submission={activeReviewTask.submission}
          errorTags={hub?.error_tags ?? []}
          studentId={student.id}
          pinCode={pin}
          viewerRole="student"
          feedbackNotification={matchedWritingNotif}
          onFeedbackReceiptUpdated={onFeedbackReceiptUpdated}
          onBack={() => setActiveReviewTask(null)}
          onRewriteSubmitted={handleSubmissionUpdated}
          onNotify={onNotify}
        />
      </div>
    );
  }

  if (activeClinic) {
    const matchedClinicNotif =
      feedbackNotifications.find(
        (n) =>
          n.module_type === 'structure_clinic' &&
          (n.source_id === activeClinic.id ||
            n.container_id === activeClinic.id ||
            n.section_key === activeClinic.submission?.id)
      ) ?? null;
    return (
      <Suspense
        fallback={
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            Đang mở Phòng khám Cấu trúc 4 chặng...
          </div>
        }
      >
        <StudentStructureClinicPlayer
          clinic={activeClinic}
          student={student}
          pinCode={pin}
          feedbackNotification={matchedClinicNotif}
          onFeedbackReceiptUpdated={onFeedbackReceiptUpdated}
          onBack={() => setActiveClinic(null)}
          onSubmitted={handleClinicSubmitted}
          onNotify={onNotify}
        />
      </Suspense>
    );
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[var(--atelier-rule)] rounded-2xl p-4 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[var(--atelier-dark)] text-white flex items-center justify-center shrink-0">
            <PenTool className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2
              className="text-base sm:text-xl font-semibold text-slate-900 leading-snug"
              style={{ fontFamily: 'var(--atelier-font-display)' }}
            >
              Phòng Luyện Viết IELTS Writing &amp; Phòng khám Cấu trúc
            </h2>
            <p className="text-xs sm:text-sm text-[var(--atelier-muted)] mt-1 leading-relaxed">
              Làm bài viết luận 2 bản và luyện Phiếu Củng Cố Cấu Trúc 4 chặng theo lộ trình cá nhân.
            </p>
          </div>
        </div>

        <Tabs
          value={section}
          onValueChange={(val) => setSection(val as 'essays' | 'clinic')}
          className="w-full lg:w-auto lg:shrink-0 min-w-0"
        >
          <TabsList className="grid grid-cols-2 w-full lg:inline-flex lg:w-fit h-auto min-h-[44px] bg-[var(--atelier-inset)] border border-[var(--atelier-rule)] p-1 rounded-xl gap-1">
            <TabsTrigger
              value="essays"
              className="h-auto min-h-[36px] px-2 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold gap-1.5 min-w-0 data-[state=active]:bg-white data-[state=active]:text-slate-900"
            >
              <PenTool className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden truncate">Bài luận ({hub?.tasks.length ?? 0})</span>
              <span className="hidden sm:inline">Bài luận Writing ({hub?.tasks.length ?? 0})</span>
            </TabsTrigger>
            <TabsTrigger
              value="clinic"
              className="h-auto min-h-[36px] px-2 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold gap-1.5 min-w-0 data-[state=active]:bg-white data-[state=active]:text-slate-900"
            >
              <Stethoscope className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden truncate">Phòng khám ({clinics.length})</span>
              <span className="hidden sm:inline">Phòng khám Cấu trúc ({clinics.length})</span>
              {pendingClinicsCount > 0 ? (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold shrink-0">
                  {pendingClinicsCount}
                </span>
              ) : null}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {section === 'clinic' ? (
        loading ? (
          <div className="bg-white border border-[var(--atelier-rule)] rounded-2xl p-10 text-center text-sm text-[var(--atelier-muted)]">
            Đang tải Phiếu Cấu trúc...
          </div>
        ) : clinics.length === 0 ? (
          <div className="bg-white border border-[var(--atelier-rule)] rounded-2xl p-10 text-center space-y-2 shadow-xs">
            <Stethoscope className="w-8 h-8 text-indigo-500 mx-auto" />
            <div className="text-sm font-bold text-slate-800">
              Chưa có Phiếu Củng Cố Cấu Trúc nào được giao
            </div>
            <p className="text-xs text-[var(--atelier-muted)]">
              Khi giáo viên giao phiếu ôn lại cấu trúc hay/câu dễ sai, phiếu sẽ xuất hiện ngay tại đây.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {clinics.map((clinic) => {
              const sub = clinic.submission;
              const status = sub?.workflow_status ?? 'not_started';
              const meta = PROGRESS_STATUS_META[status];
              const redo = status === 'needs_redo';
              return (
                <div
                  key={clinic.id}
                  className={`bg-white border rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-4 ${
                    redo ? 'border-rose-300 ring-1 ring-rose-200' : 'border-slate-200'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                        <Stethoscope className="w-3 h-3" /> {clinic.cefr_or_band}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-extrabold text-[var(--ux-ink)]">
                        {formatCleanClinicTitle(clinic)}
                      </h3>
                      {clinic.target_structure &&
                      !clinic.title
                        .toLowerCase()
                        .includes(clinic.target_structure.trim().toLowerCase()) ? (
                        <div className="text-xs font-mono font-bold text-indigo-700 mt-0.5">
                          Cụm trọng tâm: {clinic.target_structure}
                        </div>
                      ) : null}
                    </div>

                    <p className="text-base text-slate-800 leading-relaxed line-clamp-2">
                      {clinic.theory_guide.core_meaning_vi}
                    </p>

                    {clinic.teacher_personal_note ? (
                      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-sm sm:text-base text-amber-950 flex items-start gap-2.5 leading-relaxed">
                        <MessageSquareHeart className="w-4 h-4 text-amber-700 shrink-0 mt-1" />
                        <span className="line-clamp-2">
                          {clinic.teacher_personal_note}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-end pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setActiveClinic(clinic)}
                      className={`w-full sm:w-auto justify-center min-h-[48px] inline-flex items-center gap-2 px-5 py-3 rounded-xl text-base font-bold text-white ${
                        redo
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : status === 'not_started'
                            ? 'bg-teal-600 hover:bg-teal-700'
                            : 'bg-slate-900 hover:bg-slate-800'
                      }`}
                    >
                      <Stethoscope className="w-4 h-4" />
                      <span>
                        {redo
                          ? 'Sửa lại câu Chặng 4'
                          : status === 'not_started'
                            ? 'Bắt đầu học 4 chặng →'
                            : 'Xem lại bài đã nộp'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : loading ? (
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

                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">{task.title}</h3>
                  <p className="text-base text-slate-800 leading-relaxed line-clamp-3">
                    {task.prompt_text}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 text-sm text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <Edit3 className="w-4 h-4" /> Tối thiểu {task.min_words} từ
                    </span>
                    {task.time_limit_minutes ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-4 h-4" /> {task.time_limit_minutes} phút
                      </span>
                    ) : null}
                  </div>

                  {redoNeeded ? (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-sm sm:text-base text-amber-950 flex items-start gap-2.5 leading-relaxed">
                      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
                      <div>
                        <span className="font-bold">Cần sửa bài (Bản 2): </span>
                        Giáo viên đã chấm và đánh dấu{' '}
                        <span className="font-bold">{sub?.annotations?.length ?? 0} lỗi</span>. Hãy vào xem nhận xét và hoàn thành Bản 2!
                      </div>
                    </div>
                  ) : null}

                  {overallBand !== undefined ? (
                    <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-sm sm:text-base font-bold text-emerald-900">
                      <Sparkles className="w-4 h-4" />
                      <span>Band đánh giá: {overallBand.toFixed(1)}</span>
                    </div>
                  ) : null}
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  {!sub || status === 'not_started' ? (
                    <button
                      type="button"
                      onClick={() => setActiveWriteTask(task)}
                      className="w-full sm:w-auto justify-center min-h-[48px] inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 text-white text-base font-bold hover:bg-indigo-700"
                    >
                      <PenTool className="w-4 h-4" />
                      <span>Bắt đầu viết bài (Bản 1)</span>
                    </button>
                  ) : redoNeeded ? (
                    <button
                      type="button"
                      onClick={() => setActiveReviewTask(task)}
                      className="w-full sm:w-auto justify-center min-h-[48px] inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-600 text-white text-base font-bold hover:bg-amber-700"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Xem lỗi &amp; Viết lại Bản 2</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveReviewTask(task)}
                      className="w-full sm:w-auto justify-center min-h-[48px] inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-900 text-white text-base font-bold hover:bg-slate-800"
                    >
                      <CheckCircle2 className="w-4 h-4" />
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
