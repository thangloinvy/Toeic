import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  Flame,
  Layers,
  Mic,
  PenTool,
  RotateCcw,
  Sparkles,
  Stethoscope,
  Zap,
} from 'lucide-react';
import {
  StudentHubAssignmentItem,
  StudentSpeakingHubTaskItem,
  StudentStructureClinicItem,
  StudentWritingHubTaskItem,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
} from '../../types';
import { writingService } from '../../services/modules/writingService';
import { speakingService } from '../../services/modules/speakingService';
import { speedReadingService } from '../../services/modules/speedReadingService';
import { structureClinicService } from '../../services/modules/structureClinicService';
import { formatCleanClinicTitle } from '../../utils/studentUnifiedTasks';

interface StudentTodayMissionProps {
  studentId: string;
  pin: string;
  isPreviewMode?: boolean;
  assignments: StudentHubAssignmentItem[];
  dueVocabCount: number;
  activeErrorCount: number;
  onOpenExam: (code: string, options?: { preview?: boolean }) => void;
  onOpenStructureClinic?: (clinicId: string) => void;
  onSelectTab: (
    tab:
      | 'assignments'
      | 'insights'
      | 'srs'
      | 'arcade'
      | 'reading'
      | 'speed-reading'
      | 'writing'
      | 'speaking'
  ) => void;
}

interface MissionItem {
  id: string;
  kind: 'exam' | 'writing' | 'structure_clinic' | 'speaking' | 'speed_reading';
  title: string;
  dueAt: string | null;
  note?: string | null;
  isRedo: boolean;
  onStart: () => void;
}

const KIND_BADGE: Record<
  MissionItem['kind'],
  { label: string; icon: React.ComponentType<{ className?: string }>; cls: string }
> = {
  exam: { label: 'Đề thi', icon: FileCheck2, cls: 'bg-slate-100 text-slate-700' },
  writing: { label: 'Writing', icon: PenTool, cls: 'bg-indigo-50 text-indigo-700' },
  structure_clinic: {
    label: 'Cấu trúc câu',
    icon: Stethoscope,
    cls: 'bg-teal-50 text-teal-800',
  },
  speaking: { label: 'Speaking', icon: Mic, cls: 'bg-rose-50 text-rose-700' },
  speed_reading: { label: 'Đọc nhanh', icon: Zap, cls: 'bg-amber-50 text-amber-800' },
};

export const StudentTodayMission: React.FC<StudentTodayMissionProps> = ({
  studentId,
  pin,
  isPreviewMode = false,
  assignments,
  dueVocabCount,
  activeErrorCount,
  onOpenExam,
  onOpenStructureClinic,
  onSelectTab,
}) => {
  const [writingTasks, setWritingTasks] = useState<StudentWritingHubTaskItem[]>([]);
  const [clinicItems, setClinicItems] = useState<StudentStructureClinicItem[]>([]);
  const [speakingTasks, setSpeakingTasks] = useState<StudentSpeakingHubTaskItem[]>([]);
  const [speedTasks, setSpeedTasks] = useState<SpeedReadingTaskRecord[]>([]);
  const [speedAttempts, setSpeedAttempts] = useState<SpeedReadingAttemptRecord[]>(
    []
  );

  useEffect(() => {
    if (!studentId || !pin) return;
    let active = true;
    Promise.all([
      writingService
        .getStudentWritingHub(pin, { isPreview: isPreviewMode, studentId })
        .catch(() => null),
      speakingService
        .getStudentSpeakingHub(pin, { isPreview: isPreviewMode, studentId })
        .catch(() => null),
      speedReadingService
        .getStudentSpeedReadingHub(pin, { isPreview: isPreviewMode, studentId })
        .catch(() => null),
      structureClinicService
        .getStudentStructureClinics(pin, { isPreview: isPreviewMode, studentId })
        .catch(() => null),
    ]).then(([wHub, spkHub, srHub, scHub]) => {
      if (!active) return;
      if (wHub) setWritingTasks(wHub.tasks ?? []);
      if (spkHub) setSpeakingTasks(spkHub.tasks ?? []);
      if (srHub) {
        setSpeedTasks(srHub.assigned_tasks ?? []);
        setSpeedAttempts(srHub.attempts ?? []);
      }
      if (scHub) {
        setClinicItems(scHub.clinics ?? []);
      }
    });
    return () => {
      active = false;
    };
  }, [studentId, pin, isPreviewMode]);

  const { redoItems, todoItems } = useMemo(() => {
    const redos: MissionItem[] = [];
    const todos: MissionItem[] = [];

    // 1. Standard Exams
    for (const a of assignments) {
      if (a.status && a.status !== 'published') continue;
      const st =
        a.progress_status ??
        (a.latest_submission
          ? a.latest_submission.status === 'needs_redo'
            ? 'needs_redo'
            : a.latest_submission.status === 'reviewed'
              ? 'completed'
              : 'submitted_pending'
          : 'not_started');

      if (st === 'needs_redo') {
        redos.push({
          id: `exam-${a.id}`,
          kind: 'exam',
          title: a.title,
          dueAt: a.due_at ?? null,
          note: a.redo_note || a.latest_submission?.redo_note || null,
          isRedo: true,
          onStart: () => onOpenExam(a.code, { preview: isPreviewMode }),
        });
      } else if (st === 'not_started') {
        todos.push({
          id: `exam-${a.id}`,
          kind: 'exam',
          title: a.title,
          dueAt: a.due_at ?? null,
          isRedo: false,
          onStart: () => onOpenExam(a.code, { preview: isPreviewMode }),
        });
      }
    }

    // 2. Writing
    for (const wt of writingTasks) {
      const st = wt.submission?.workflow_status ?? 'not_started';
      if (st === 'needs_redo') {
        redos.push({
          id: `wt-${wt.id}`,
          kind: 'writing',
          title: wt.title,
          dueAt: wt.due_at ?? null,
          note:
            wt.submission?.teacher_overall_feedback ||
            `Giáo viên đã đánh dấu ${wt.submission?.annotations?.length ?? 0} lỗi cần sửa ở Bản 2.`,
          isRedo: true,
          onStart: () => onSelectTab('writing'),
        });
      } else if (st === 'not_started') {
        todos.push({
          id: `wt-${wt.id}`,
          kind: 'writing',
          title: wt.title,
          dueAt: wt.due_at ?? null,
          isRedo: false,
          onStart: () => onSelectTab('writing'),
        });
      }
    }

    // 2b. Structure Clinics (4-stage sentence clinic)
    for (const sc of clinicItems) {
      const st = sc.submission?.workflow_status ?? 'not_started';
      if (st === 'needs_redo') {
        redos.push({
          id: `sc-${sc.id}`,
          kind: 'structure_clinic',
          title: formatCleanClinicTitle(sc),
          dueAt: sc.due_at ?? null,
          note:
            sc.submission?.teacher_feedback ||
            sc.teacher_personal_note ||
            'Giáo viên yêu cầu chỉnh sửa lại câu tự đặt ở Chặng 4.',
          isRedo: true,
          onStart: () =>
            onOpenStructureClinic
              ? onOpenStructureClinic(sc.id)
              : onSelectTab('writing'),
        });
      } else if (st === 'not_started') {
        todos.push({
          id: `sc-${sc.id}`,
          kind: 'structure_clinic',
          title: formatCleanClinicTitle(sc),
          dueAt: sc.due_at ?? null,
          note: sc.teacher_personal_note ?? null,
          isRedo: false,
          onStart: () =>
            onOpenStructureClinic
              ? onOpenStructureClinic(sc.id)
              : onSelectTab('writing'),
        });
      }
    }

    // 3. Speaking & Shadowing
    for (const sp of speakingTasks) {
      const st = sp.submission?.workflow_status ?? 'not_started';
      if (st === 'needs_redo') {
        redos.push({
          id: `spk-${sp.id}`,
          kind: 'speaking',
          title: sp.title,
          dueAt: sp.due_at ?? null,
          note:
            sp.submission?.teacher_overall_feedback ||
            `Nghe lại ${sp.submission?.timestamp_notes?.length ?? 0} mốc giây sửa lỗi và thu âm lại.`,
          isRedo: true,
          onStart: () => onSelectTab('speaking'),
        });
      } else if (st === 'not_started') {
        todos.push({
          id: `spk-${sp.id}`,
          kind: 'speaking',
          title: sp.title,
          dueAt: sp.due_at ?? null,
          isRedo: false,
          onStart: () => onSelectTab('speaking'),
        });
      }
    }

    // 4. Speed Reading
    const completedSrIds = new Set(speedAttempts.map((a) => a.task_id));
    for (const sr of speedTasks) {
      if (!completedSrIds.has(sr.id)) {
        todos.push({
          id: `sr-${sr.id}`,
          kind: 'speed_reading',
          title: sr.title,
          dueAt: sr.due_at ?? null,
          isRedo: false,
          onStart: () => onSelectTab('speed-reading'),
        });
      }
    }

    todos.sort((a, b) => {
      if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt);
      if (a.dueAt) return -1;
      if (b.dueAt) return 1;
      return 0;
    });

    return { redoItems: redos, todoItems: todos };
  }, [
    assignments,
    writingTasks,
    clinicItems,
    speakingTasks,
    speedTasks,
    speedAttempts,
    isPreviewMode,
    onOpenExam,
    onOpenStructureClinic,
    onSelectTab,
  ]);

  const nowMs = Date.now();

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-indigo-600" />
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
            Nhiệm vụ của em hôm nay
          </h2>
        </div>
        <span className="text-sm font-bold text-slate-700">
          {redoItems.length + todoItems.length} bài chờ hoàn thành
        </span>
      </div>

      {/* Khối 1: Cần làm lại (Redo) */}
      {redoItems.length > 0 ? (
        <div className="bg-rose-50/90 border-2 border-rose-300 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-base font-extrabold text-rose-950">
            <RotateCcw className="w-5 h-5 text-rose-600 shrink-0" />
            <span>
              Giáo viên yêu cầu sửa lại ({redoItems.length} bài Redo)
            </span>
          </div>
          <div className="space-y-2.5">
            {redoItems.map((item) => {
              const badge = KIND_BADGE[item.kind];
              return (
                <div
                  key={item.id}
                  className="bg-white border-2 border-rose-200 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-lg text-sm font-bold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      <span className="text-base font-bold text-slate-900">
                        {item.title}
                      </span>
                    </div>
                    {item.note ? (
                      <p className="text-sm sm:text-base text-rose-900 leading-relaxed line-clamp-2">
                        Lời nhắn GV: {item.note}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={item.onStart}
                    className="min-h-[48px] px-5 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-base font-bold shrink-0 inline-flex items-center justify-center gap-2"
                  >
                    <span>Sửa ngay</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Khối 2: Bài tập được giao cần hoàn thành */}
      <div className="bg-white border-2 border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <div className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Clock className="w-5 h-5 text-indigo-600" />
            <span>Bài tập được giao cần hoàn thành ({todoItems.length})</span>
          </div>
        </div>

        {todoItems.length === 0 ? (
          <div className="py-4 px-4 rounded-xl bg-emerald-50 border border-emerald-200 text-base text-emerald-950 flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>
              Tuyệt vời! Em đã hoàn thành tất cả bài tập được giao ở mọi kỹ năng.
            </span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {todoItems.slice(0, 6).map((item) => {
              const badge = KIND_BADGE[item.kind];
              const Icon = badge.icon;
              const dueMs = item.dueAt ? new Date(item.dueAt).getTime() : NaN;
              const isOverdue = !Number.isNaN(dueMs) && nowMs > dueMs;

              return (
                <div
                  key={item.id}
                  className="p-3.5 sm:p-4 rounded-xl border-2 border-slate-200 hover:border-indigo-300 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-sm font-bold ${badge.cls}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{badge.label}</span>
                      </span>
                      {isOverdue ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-sm font-bold">
                          <AlertTriangle className="w-3.5 h-3.5" /> Quá hạn
                        </span>
                      ) : null}
                      <span className="text-base font-bold text-slate-900">
                        {item.title}
                      </span>
                    </div>
                    {item.dueAt ? (
                      <div
                        className={`text-sm ${
                          isOverdue
                            ? 'text-rose-800 font-bold'
                            : 'text-slate-700'
                        }`}
                      >
                        Hạn nộp:{' '}
                        {new Date(item.dueAt).toLocaleString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          day: '2-digit',
                          month: '2-digit',
                        })}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={item.onStart}
                    className="min-h-[48px] px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-base font-bold shrink-0 inline-flex items-center justify-center gap-2"
                  >
                    <span>Làm ngay</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Khối 3: Luyện tập mỗi ngày */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => onSelectTab('srs')}
          className="min-h-[64px] text-left bg-white border-2 border-slate-200 hover:border-indigo-400 rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3 transition-colors"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="text-base font-extrabold text-slate-900">
                Ôn Từ vựng SRS
              </div>
              <div className="text-sm text-slate-700">
                {dueVocabCount > 0
                  ? `${dueVocabCount} thẻ đến hạn ôn hôm nay`
                  : 'Đã ôn hết thẻ đến hạn hôm nay'}
              </div>
            </div>
          </div>
          <ArrowRight className="w-5 h-5 text-slate-500 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('insights')}
          className="min-h-[64px] text-left bg-white border-2 border-slate-200 hover:border-indigo-400 rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3 transition-colors"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <div className="text-base font-extrabold text-slate-900">
                Luyện câu hay sai
              </div>
              <div className="text-sm text-slate-700">
                {activeErrorCount > 0
                  ? `${activeErrorCount} câu yếu cần củng cố`
                  : 'Chưa còn câu yếu tồn đọng'}
              </div>
            </div>
          </div>
          <ArrowRight className="w-5 h-5 text-slate-500 shrink-0" />
        </button>
      </div>
    </section>
  );
};
