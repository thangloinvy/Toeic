import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Compass,
  Mic,
  Settings2,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import {
  TRACK_META,
  type ProgressCalculationResult,
  type StudentTrackId,
} from '../types';
import { calculateMultiTrackProgress } from '../utils/progressEngine';
import {
  buildStudentTrackGoals,
  resolveStudentActiveTracks,
  type StudentGoalClassHint,
  type StudentGoalInput,
} from '../utils/studentGoalProfile';
import { MilestoneRoadmapCard } from './MilestoneRoadmapCard';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { StudyMascotHeading } from './mascots/StudyMascotHeading';
import { hasMeasuredRoadmapImprovement } from '../utils/roadmapMascotProgress';

export interface MultiTrackRoadmapSectionProps {
  student:
    | (StudentGoalInput & {
        id?: string;
        name?: string;
        completed_sessions?: number;
        total_sessions?: number;
      })
    | null
    | undefined;
  enrolledClasses?: readonly StudentGoalClassHint[];
  progressResult: ProgressCalculationResult | null;
  viewerRole: 'student' | 'teacher';
  completedTasksCount?: number;
  writingCompletedCount?: number;
  speakingCompletedCount?: number;
  clinicCompletedCount?: number;
  recentExamAccuracyPct?: number | null;
  onOpenUpdateModal?: (tab: 'session' | 'config') => void;
  onOpenTrackProfileModal?: () => void;
  onCopyZalo?: () => void;
  onDeleteCheckpoint?: (checkpointId: string) => Promise<void> | void;
  onNavigateAction?: (target: string) => void;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export const MultiTrackRoadmapSection: React.FC<MultiTrackRoadmapSectionProps> = ({
  student,
  enrolledClasses,
  progressResult,
  viewerRole,
  completedTasksCount = 0,
  writingCompletedCount = 0,
  speakingCompletedCount = 0,
  clinicCompletedCount = 0,
  recentExamAccuracyPct = null,
  onOpenUpdateModal,
  onOpenTrackProfileModal,
  onCopyZalo,
  onDeleteCheckpoint,
  onNavigateAction,
}) => {
  const activeTracks = useMemo(
    () => resolveStudentActiveTracks(student, enrolledClasses),
    [student, enrolledClasses]
  );

  const trackGoals = useMemo(
    () => buildStudentTrackGoals(student, enrolledClasses),
    [student, enrolledClasses]
  );

  const activeTracksKey = activeTracks.join(',');
  const studentKey = student?.id ?? '';

  const [selectedTrack, setSelectedTrack] = useState<StudentTrackId>(
    () => activeTracks[0] ?? 'toeic'
  );

  useEffect(() => {
    setSelectedTrack(activeTracks[0] ?? 'toeic');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentKey, activeTracksKey]);

  const activeGoal =
    trackGoals.find((g) => g.track === selectedTrack) ?? trackGoals[0];

  const learnerName = student?.name?.trim() || 'Học viên';
  const completedSessions = student?.completed_sessions ?? 0;
  const totalSessions = student?.total_sessions ?? 30;

  const ieltsProgress = useMemo(() => {
    if (selectedTrack !== 'ielts' || !activeGoal) return null;
    const targetBand = activeGoal.targetNumeric ?? 6.5;
    const baselineBand =
      activeGoal.baselineNumeric ??
      Math.max(3.5, Number((targetBand - 1.5).toFixed(1)));
    const currentBand = activeGoal.currentNumeric ?? baselineBand;

    if (progressResult) {
      return calculateMultiTrackProgress({
        track: 'ielts',
        summary: progressResult.summary,
        ielts: {
          baselineBand,
          currentBand,
          targetBand,
          listeningBand: activeGoal.ieltsSkills?.listening ?? null,
          readingBand: activeGoal.ieltsSkills?.reading ?? null,
          writingBand: activeGoal.ieltsSkills?.writing ?? null,
          speakingBand: activeGoal.ieltsSkills?.speaking ?? null,
          writingCompletedCount,
          speakingCompletedCount,
        },
      });
    }

    const span = Math.max(0.5, targetBand - baselineBand);
    const scorePillarPercent = Math.min(
      40,
      Math.max(0, Number((((currentBand - baselineBand) / span) * 40).toFixed(2)))
    );
    const skillsPillarPercent = Math.min(
      25,
      Number(
        (
          (Math.min(1, currentBand / Math.max(1, targetBand)) * 20) +
          Math.min(5, ((writingCompletedCount + speakingCompletedCount) / 8) * 5)
        ).toFixed(2)
      )
    );
    return {
      track: 'ielts' as const,
      totalPercent: Number((scorePillarPercent + skillsPillarPercent).toFixed(1)),
      scorePillarPercent,
      skillsPillarPercent,
      remediationPillarPercent: 0,
      habitsPillarPercent: 0,
      headline: `IELTS Band ${currentBand.toFixed(1)} / ${targetBand.toFixed(1)}`,
      redFlags: [],
    };
  }, [
    selectedTrack,
    activeGoal,
    progressResult,
    writingCompletedCount,
    speakingCompletedCount,
  ]);

  const thptProgress = useMemo(() => {
    if (selectedTrack !== 'thptqg' || !activeGoal) return null;
    const targetScore = activeGoal.targetNumeric ?? 8.5;
    const baselineScore =
      activeGoal.baselineNumeric ??
      Math.max(4.0, Number((targetScore - 1.5).toFixed(1)));
    const currentScore = activeGoal.currentNumeric ?? baselineScore;

    if (progressResult) {
      return calculateMultiTrackProgress({
        track: 'thptqg',
        summary: progressResult.summary,
        thptqg: {
          baselineScore,
          currentScore,
          targetScore,
          clinicCompletedCount,
          recentExamAccuracyPct,
        },
      });
    }

    const span = Math.max(0.5, targetScore - baselineScore);
    const scorePillarPercent = Math.min(
      40,
      Math.max(0, Number((((currentScore - baselineScore) / span) * 40).toFixed(2)))
    );
    const examAccNorm =
      typeof recentExamAccuracyPct === 'number'
        ? Math.min(1, Math.max(0, recentExamAccuracyPct / 100))
        : Math.min(1, currentScore / 10);
    const skillsPillarPercent = Number(
      Math.min(25, examAccNorm * 18 + Math.min(7, (clinicCompletedCount / 6) * 7)).toFixed(2)
    );
    return {
      track: 'thptqg' as const,
      totalPercent: Number((scorePillarPercent + skillsPillarPercent).toFixed(1)),
      scorePillarPercent,
      skillsPillarPercent,
      remediationPillarPercent: 0,
      habitsPillarPercent: 0,
      headline: `THPT QG ${currentScore.toFixed(1)} / ${targetScore.toFixed(1)}`,
      redFlags: [],
    };
  }, [selectedTrack, activeGoal, progressResult, clinicCompletedCount, recentExamAccuracyPct]);

  if (!activeGoal) return null;

  return (
    <div className="space-y-4">
      {viewerRole === 'student' && <StudyMascotHeading surface="roadmap" roadmapImproved={hasMeasuredRoadmapImprovement(activeGoal, progressResult?.summary.checkpoints)} />}
      {/* Multi-goal switcher when student pursues 2+ learning tracks */}
      {trackGoals.length > 1 && (
        <div
          data-testid="multi-track-goal-switcher"
          className="bg-white border border-[var(--atelier-rule)] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--atelier-muted)]">
            <Compass className="w-4 h-4 text-indigo-600 shrink-0" aria-hidden="true" />
            <span>Mục tiêu theo hệ học ({trackGoals.length}):</span>
          </div>

          <Tabs
            value={activeGoal.track}
            onValueChange={(val) => setSelectedTrack(val as StudentTrackId)}
            className="w-auto"
          >
            <TabsList className="bg-[var(--atelier-inset)] border border-[var(--atelier-rule)] p-1 rounded-xl h-auto flex-wrap">
              {trackGoals.map((goal) => {
                const meta = TRACK_META[goal.track];
                return (
                  <TabsTrigger
                    key={goal.track}
                    value={goal.track}
                    className="rounded-lg px-3 py-1.5 text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-[var(--atelier-ink)] data-[state=active]:shadow-xs"
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                    <span>{goal.compactBadge}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>
        </div>
      )}

      {/* TOEIC Track -> Classic 5-station MilestoneRoadmapCard */}
      {activeGoal.track === 'toeic' && progressResult ? (
        <MilestoneRoadmapCard
          result={progressResult}
          viewerRole={viewerRole}
          completedTasksCount={completedTasksCount}
          onOpenUpdateModal={onOpenUpdateModal}
          onCopyZalo={onCopyZalo}
          onDeleteCheckpoint={onDeleteCheckpoint}
          onNavigateAction={onNavigateAction}
        />
      ) : null}

      {/* IELTS Track Roadmap */}
      {activeGoal.track === 'ielts' && ieltsProgress ? (
        <section
          data-testid="track-roadmap-ielts"
          className="bg-white border border-[var(--atelier-rule)] rounded-2xl shadow-xs overflow-hidden"
        >
          <div className="relative bg-[var(--atelier-dark)] px-5 py-5 text-white border-b border-slate-700/60">
            <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-[var(--atelier-accent)]" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-indigo-200">
                    <Trophy className="w-3.5 h-3.5 text-amber-300" />
                    {completedSessions > 0
                      ? `Lộ trình IELTS · Buổi ${completedSessions}/${totalSessions}`
                      : `Lộ trình IELTS · ${completedTasksCount} bài đã xong`}
                  </span>
                </div>
                <h2
                  className="text-xl sm:text-2xl font-medium mt-2 tracking-tight text-white"
                  style={{ fontFamily: 'var(--atelier-font-display)' }}
                >
                  Hành trình chinh phục IELTS {activeGoal.targetLabel} của {learnerName}
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  Hiện tại:{' '}
                  <strong className="text-white">
                    {activeGoal.currentLabel ?? 'Đang cập nhật'}
                  </strong>
                  {activeGoal.baselineNumeric
                    ? ` (Xuất phát Band ${activeGoal.baselineNumeric.toFixed(1)})`
                    : ''}{' '}
                  → Mục tiêu: <strong className="text-white">{activeGoal.targetLabel}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {viewerRole === 'teacher' && onOpenTrackProfileModal ? (
                  <button
                    type="button"
                    onClick={onOpenTrackProfileModal}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 px-3 py-2 text-xs font-semibold text-white transition-colors"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>Sửa mục tiêu hệ học</span>
                  </button>
                ) : null}

                <div className="bg-white/10 rounded-2xl px-4 py-2.5 border border-white/15 text-right">
                  <span className="block text-[10px] uppercase tracking-wider text-indigo-200 font-semibold">
                    Tiến độ tổng
                  </span>
                  <span className="text-2xl sm:text-3xl font-bold leading-none tabular-nums text-white">
                    {ieltsProgress.totalPercent.toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-5 space-y-5">
            {/* 4-skill mini badges if configured */}
            {(activeGoal.ieltsSkills?.listening ||
              activeGoal.ieltsSkills?.reading ||
              activeGoal.ieltsSkills?.writing ||
              activeGoal.ieltsSkills?.speaking) && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[var(--atelier-muted)] mr-1">
                  Thành phần Band hiện tại:
                </span>
                {[
                  { label: 'Listening', val: activeGoal.ieltsSkills?.listening },
                  { label: 'Reading', val: activeGoal.ieltsSkills?.reading },
                  { label: 'Writing', val: activeGoal.ieltsSkills?.writing },
                  { label: 'Speaking', val: activeGoal.ieltsSkills?.speaking },
                ]
                  .filter((s) => typeof s.val === 'number' && s.val > 0)
                  .map((s) => (
                    <span
                      key={s.label}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--atelier-paper)] border border-[var(--atelier-rule)] font-semibold text-slate-800 tabular-nums"
                    >
                      <span className="text-[var(--atelier-muted)]">{s.label}</span>
                      <span className="text-indigo-700 font-bold">{s.val!.toFixed(1)}</span>
                    </span>
                  ))}
              </div>
            )}

            {/* Progress bar */}
            <div className="relative h-2.5 w-full rounded-full bg-[var(--atelier-inset)] overflow-hidden border border-[var(--atelier-rule)]">
              <div
                className="h-full rounded-full bg-[var(--atelier-accent)] transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(3, ieltsProgress.totalPercent))}%` }}
              />
            </div>

            {/* 4 Pillars */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  label: 'Tăng trưởng Band IELTS',
                  val: ieltsProgress.scorePillarPercent,
                  max: 40,
                  color: 'bg-rose-600',
                  note: ieltsProgress.headline,
                },
                {
                  label: 'Kỹ năng 4 chiều & Output',
                  val: ieltsProgress.skillsPillarPercent,
                  max: 25,
                  color: 'bg-indigo-600',
                  note: `${writingCompletedCount} bài Writing · ${speakingCompletedCount} bài Speaking`,
                },
                {
                  label: 'Sửa câu yếu & Chuyển giao',
                  val: ieltsProgress.remediationPillarPercent,
                  max: 20,
                  color: 'bg-emerald-600',
                  note: 'Vá lỗi cũ & làm đúng bài mới',
                },
                {
                  label: 'Từ vựng SRS & Đọc mở rộng',
                  val: ieltsProgress.habitsPillarPercent,
                  max: 15,
                  color: 'bg-amber-500',
                  note: 'Duy trì nhịp ôn tập đều đặn',
                },
              ].map((pillar) => {
                const ratio = clampPct((pillar.val / pillar.max) * 100);
                return (
                  <div
                    key={pillar.label}
                    className="rounded-xl border border-[var(--atelier-rule)] bg-[var(--atelier-paper)] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800">{pillar.label}</span>
                      <span className="font-bold text-slate-900 tabular-nums shrink-0">
                        {pillar.val.toFixed(1)}/{pillar.max}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white border border-[var(--atelier-rule)] overflow-hidden">
                      <div className={`h-full rounded-full ${pillar.color}`} style={{ width: `${ratio}%` }} />
                    </div>
                    <p className="text-[11px] text-[var(--atelier-muted)]">{pillar.note}</p>
                  </div>
                );
              })}
            </div>

            {ieltsProgress.redFlags.length > 0 && (
              <div className="space-y-2">
                {ieltsProgress.redFlags.map((rf) => (
                  <div
                    key={rf.id}
                    className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      <strong>{rf.title}:</strong>{' '}
                      {viewerRole === 'teacher' ? rf.teacherMessage : rf.studentMessage}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* THPT QG Track Roadmap */}
      {activeGoal.track === 'thptqg' && thptProgress ? (
        <section
          data-testid="track-roadmap-thptqg"
          className="bg-white border border-[var(--atelier-rule)] rounded-2xl shadow-xs overflow-hidden"
        >
          <div className="relative bg-[var(--atelier-dark)] px-5 py-5 text-white border-b border-slate-700/60">
            <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-emerald-500" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-emerald-200">
                    <Trophy className="w-3.5 h-3.5 text-amber-300" />
                    {completedSessions > 0
                      ? `Lộ trình THPT Quốc gia · Buổi ${completedSessions}/${totalSessions}`
                      : `Lộ trình THPT Quốc gia · ${completedTasksCount} bài đã xong`}
                  </span>
                </div>
                <h2
                  className="text-xl sm:text-2xl font-medium mt-2 tracking-tight text-white"
                  style={{ fontFamily: 'var(--atelier-font-display)' }}
                >
                  Hành trình chinh phục THPT QG {activeGoal.targetLabel} của {learnerName}
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  Hiện tại:{' '}
                  <strong className="text-white">
                    {activeGoal.currentLabel ?? 'Đang cập nhật'}
                  </strong>
                  {activeGoal.baselineNumeric
                    ? ` (Xuất phát ${activeGoal.baselineNumeric.toFixed(1)}/10)`
                    : ''}{' '}
                  → Mục tiêu: <strong className="text-white">{activeGoal.targetLabel}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {viewerRole === 'teacher' && onOpenTrackProfileModal ? (
                  <button
                    type="button"
                    onClick={onOpenTrackProfileModal}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 px-3 py-2 text-xs font-semibold text-white transition-colors"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>Sửa mục tiêu hệ học</span>
                  </button>
                ) : null}

                <div className="bg-white/10 rounded-2xl px-4 py-2.5 border border-white/15 text-right">
                  <span className="block text-[10px] uppercase tracking-wider text-emerald-200 font-semibold">
                    Tiến độ tổng
                  </span>
                  <span className="text-2xl sm:text-3xl font-bold leading-none tabular-nums text-white">
                    {thptProgress.totalPercent.toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <div className="relative h-2.5 w-full rounded-full bg-[var(--atelier-inset)] overflow-hidden border border-[var(--atelier-rule)]">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(3, thptProgress.totalPercent))}%` }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  label: 'Thang điểm 0–10 THPT QG',
                  val: thptProgress.scorePillarPercent,
                  max: 40,
                  color: 'bg-emerald-600',
                  note: thptProgress.headline,
                },
                {
                  label: 'Chính xác đề thi & Clinic',
                  val: thptProgress.skillsPillarPercent,
                  max: 25,
                  color: 'bg-indigo-600',
                  note: `${clinicCompletedCount} phiếu Cấu trúc đã xong`,
                },
                {
                  label: 'Vá lỗ hổng Ngữ pháp & Đọc',
                  val: thptProgress.remediationPillarPercent,
                  max: 20,
                  color: 'bg-blue-600',
                  note: 'Ôn câu yếu đến mức Làm chủ',
                },
                {
                  label: 'Từ vựng SRS & Đọc hiểu',
                  val: thptProgress.habitsPillarPercent,
                  max: 15,
                  color: 'bg-amber-500',
                  note: 'Giữ nhịp học đều mỗi tuần',
                },
              ].map((pillar) => {
                const ratio = clampPct((pillar.val / pillar.max) * 100);
                return (
                  <div
                    key={pillar.label}
                    className="rounded-xl border border-[var(--atelier-rule)] bg-[var(--atelier-paper)] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800">{pillar.label}</span>
                      <span className="font-bold text-slate-900 tabular-nums shrink-0">
                        {pillar.val.toFixed(1)}/{pillar.max}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white border border-[var(--atelier-rule)] overflow-hidden">
                      <div className={`h-full rounded-full ${pillar.color}`} style={{ width: `${ratio}%` }} />
                    </div>
                    <p className="text-[11px] text-[var(--atelier-muted)]">{pillar.note}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      {/* Communication & Reflex Track Roadmap */}
      {activeGoal.track === 'communication' ? (
        <section
          data-testid="track-roadmap-communication"
          className="bg-white border border-[var(--atelier-rule)] rounded-2xl shadow-xs overflow-hidden"
        >
          <div className="relative bg-[var(--atelier-dark)] px-5 py-5 text-white border-b border-slate-700/60">
            <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-amber-400" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-amber-200">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    {completedSessions > 0
                      ? `Lộ trình Giao tiếp · Buổi ${completedSessions}/${totalSessions}`
                      : `Lộ trình Giao tiếp · ${completedTasksCount} hoạt động đã xong`}
                  </span>
                </div>
                <h2
                  className="text-xl sm:text-2xl font-medium mt-2 tracking-tight text-white"
                  style={{ fontFamily: 'var(--atelier-font-display)' }}
                >
                  Hành trình Giao tiếp &amp; Phản xạ của {learnerName}
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  Trình độ hiện tại:{' '}
                  <strong className="text-white">
                    {activeGoal.currentLabel ?? 'Đang đánh giá'}
                  </strong>{' '}
                  → Mục tiêu:{' '}
                  <strong className="text-amber-200">{activeGoal.targetLabel}</strong>
                </p>
              </div>

              {viewerRole === 'teacher' && onOpenTrackProfileModal ? (
                <button
                  type="button"
                  onClick={onOpenTrackProfileModal}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 px-3 py-2 text-xs font-semibold text-white transition-colors"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Sửa mục tiêu hệ học</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-xl border border-[var(--atelier-rule)] bg-[var(--atelier-paper)] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Mic className="w-4 h-4 text-amber-600" />
                <span>Speaking &amp; Shadowing</span>
              </div>
              <p className="text-lg font-extrabold text-slate-900 tabular-nums">
                {speakingCompletedCount} bài thu âm
              </p>
              <p className="text-[11px] text-[var(--atelier-muted)]">
                Luyện ngữ điệu, phát âm và phản xạ trả lời tự nhiên.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--atelier-rule)] bg-[var(--atelier-paper)] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Target className="w-4 h-4 text-indigo-600" />
                <span>Từ vựng phản xạ (SRS)</span>
              </div>
              <p className="text-lg font-extrabold text-slate-900 tabular-nums">
                {progressResult?.summary.vocab_habit_summary.mastered_vocab_count ?? 0}/
                {progressResult?.summary.student_profile.vocab_goal_count ?? 200} từ
              </p>
              <p className="text-[11px] text-[var(--atelier-muted)]">
                Nhớ nhanh cụm từ thực tế để bật nói ngay trong hội thoại.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--atelier-rule)] bg-[var(--atelier-paper)] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <BookOpen className="w-4 h-4 text-emerald-600" />
                <span>Đọc mở rộng &amp; Nhịp học</span>
              </div>
              <p className="text-lg font-extrabold text-slate-900 tabular-nums">
                {progressResult?.summary.reading_habit_summary.completed_sections_count ?? 0} mục đọc
              </p>
              <p className="text-[11px] text-[var(--atelier-muted)]">
                {progressResult?.summary.cbt_metrics.submissions_last_14_days
                  ? `Đã hoàn thành ${progressResult.summary.cbt_metrics.submissions_last_14_days} bài trong 14 ngày gần đây.`
                  : 'Duy trì nghe + đọc mẫu câu hằng ngày.'}
              </p>
            </div>
          </div>

          <div className="px-5 pb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--atelier-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
              Mục tiêu trọng tâm: <strong className="text-slate-800">{activeGoal.targetLabel}</strong>
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" /> Đang đồng bộ lộ trình Giao tiếp
            </span>
          </div>
        </section>
      ) : null}
    </div>
  );
};
