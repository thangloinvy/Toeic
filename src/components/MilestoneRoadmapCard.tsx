import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Flag,
  Flame,
  Gauge,
  Layers,
  Lock,
  Plus,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  MilestoneId,
  ProgressCalculationResult,
  StudentScoreCheckpointType,
} from '../types';
import { pickStudentNextActions } from '../utils/progressEngine';
import { ConfirmModal } from './ui/ConfirmModal';

interface MilestoneRoadmapCardProps {
  result: ProgressCalculationResult;
  viewerRole: 'teacher' | 'student';
  isPreviewMode?: boolean;
  onOpenUpdateModal?: (tab: 'session' | 'config') => void;
  onCopyZalo?: () => void;
  onDeleteCheckpoint?: (checkpointId: string) => Promise<void> | void;
  onNavigateAction?: (target: string) => void;
}

const CHECKPOINT_TYPE_LABELS: Record<StudentScoreCheckpointType, string> = {
  baseline: 'Baseline',
  mini_test: 'Mini-test',
  half_test: 'Half-test',
  full_test: 'Full Test',
  teacher_eval: 'Đánh giá GV',
};

export const MilestoneRoadmapCard: React.FC<MilestoneRoadmapCardProps> = ({
  result,
  viewerRole,
  isPreviewMode = false,
  onOpenUpdateModal,
  onCopyZalo,
  onDeleteCheckpoint,
  onNavigateAction,
}) => {
  const {
    summary,
    totalPercent,
    pillars,
    milestones,
    currentMilestone,
    nextMilestone,
    gateChecklistsByMilestone,
    redFlags,
    isMilestoneHeld,
    holdReason,
    antiPrematureCapActive,
    antiPrematureCapMessage,
  } = result;
  const profile = summary.student_profile;

  const [selectedStationId, setSelectedStationId] = useState<MilestoneId>(
    nextMilestone?.id ?? currentMilestone.id
  );
  const [showCheckpoints, setShowCheckpoints] = useState<boolean>(
    summary.checkpoints.length > 0 && summary.checkpoints.length <= 5
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedStudentPillar, setExpandedStudentPillar] = useState<string | null>(null);

  const selectedMilestone = useMemo(
    () => milestones.find((m) => m.id === selectedStationId) ?? currentMilestone,
    [milestones, selectedStationId, currentMilestone]
  );
  const selectedGateCriteria =
    gateChecklistsByMilestone[selectedMilestone.id] ?? [];

  const studentNextActions = useMemo(
    () => pickStudentNextActions(result),
    [result]
  );

  // ============================================================================
  // GIAO DIỆN HỌC SINH (/student)
  // ============================================================================
  if (viewerRole === 'student') {
    return (
      <section className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
        {/* Header thân thiện + % + Mốc hiện tại */}
        <div className="bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 px-5 py-4 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide">
                  <Trophy className="w-3.5 h-3.5 text-amber-300" />
                  Lộ trình cá nhân · Buổi {profile.completed_sessions}/{profile.total_sessions}
                </span>
                {isPreviewMode ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-200/40 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100">
                    Chế độ xem thử (Chỉ đọc)
                  </span>
                ) : null}
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold mt-1.5 tracking-tight">
                Hành trình chinh phục {profile.target_score}+ của {profile.name}
              </h2>
              <p className="text-xs text-blue-100 mt-0.5">
                Đích đứng hiện tại: <strong className="text-white">{currentMilestone.title}</strong> ({currentMilestone.thresholdPercent}%)
                {nextMilestone ? ` → Mục tiêu kế tiếp: ${nextMilestone.shortName} (${nextMilestone.thresholdPercent}%)` : ''}
              </p>
            </div>

            <div className="flex items-center gap-3 bg-white/15 backdrop-blur-sm rounded-2xl px-4 py-2.5 border border-white/20">
              <div className="text-right">
                <span className="block text-[10px] uppercase tracking-wider text-blue-100 font-semibold">
                  Tiến độ tổng
                </span>
                <span className="text-2xl sm:text-3xl font-black leading-none tabular-nums">
                  {totalPercent.toFixed(1)}%
                </span>
              </div>
              {isMilestoneHeld ? (
                <span className="inline-flex items-center gap-1 rounded-xl bg-amber-500/90 px-2.5 py-1 text-[11px] font-bold text-white">
                  <Lock className="w-3 h-3" /> Giữ mốc
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Thanh đường ray 5 trạm trực quan + highlight 600+ và 650 */}
          <div>
            <div className="flex items-center justify-between text-xs text-slate-600 mb-2">
              <span className="font-semibold">
                Điểm hiện tại: <strong className="text-slate-900">{pillars.scorePillar.effectiveScore}đ</strong>
                {' '}· Xuất phát {pillars.scorePillar.baselineTotal}đ
              </span>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                  Mốc {profile.target_score}+ (Thi đạt)
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                  Mốc {profile.buffer_target_score} (An toàn tuyệt đối)
                </span>
              </div>
            </div>

            <div className="relative h-3 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-200/80">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 via-indigo-500 to-emerald-500 transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(2, totalPercent))}%` }}
              />
              {/* Vạch ngưỡng 70% (Mốc 600+) */}
              <div
                className="absolute top-0 bottom-0 border-r-2 border-dashed border-emerald-700/70"
                style={{ left: '70%' }}
                title={`Ngưỡng ${profile.target_score}đ`}
              />
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mt-3">
              {milestones.map((m) => {
                const isReached = totalPercent >= m.thresholdPercent && !(m.id === 'M5' && antiPrematureCapActive);
                const isCurrent = currentMilestone.id === m.id;
                const isSelected = selectedMilestone.id === m.id;
                const isTargetHighlight = m.id === 'M3' || m.id === 'M5';
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedStationId(m.id)}
                    className={`text-left rounded-xl p-2.5 border transition-all ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/15'
                        : isCurrent
                        ? 'border-blue-300 bg-blue-50/40'
                        : isReached
                        ? 'border-emerald-200 bg-emerald-50/30'
                        : isTargetHighlight
                        ? 'border-amber-200 bg-amber-50/30'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold text-slate-900">{m.id} · {m.thresholdPercent}%</span>
                      {isReached ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] font-semibold text-slate-700 mt-1 line-clamp-1">
                      {m.id === 'M3'
                        ? `Đạt ${profile.target_score}+`
                        : m.id === 'M5'
                        ? `Khóa ${profile.buffer_target_score}+`
                        : m.shortName.replace(/^Mốc \d+ · /, '')}
                    </p>
                    <p className="text-[10px] text-slate-500 line-clamp-1">{m.targetScoreMin}đ+</p>
                  </button>
                );
              })}
            </div>
          </div>

          {antiPrematureCapActive && antiPrematureCapMessage ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{antiPrematureCapMessage}</span>
            </div>
          ) : null}

          {/* 4 thanh nhỏ để học sinh bấm xem ghi điểm từ đâu */}
          <div>
            <p className="text-xs font-bold text-slate-700 mb-2">
              Em đang ghi điểm từ đâu? <span className="font-normal text-slate-500">(Bấm vào từng thẻ để xem chi tiết)</span>
            </p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {[
                {
                  key: 'score',
                  label: 'Điểm kiểm tra',
                  value: pillars.scorePillar.score,
                  max: pillars.scorePillar.max,
                  color: 'bg-blue-600',
                  detail: `Điểm quy đổi hiện tại: ${pillars.scorePillar.effectiveScore}đ (Xuất phát ${pillars.scorePillar.baselineTotal}đ → Đích ${pillars.scorePillar.bufferTargetScore}đ).`,
                },
                {
                  key: 'cbt',
                  label: 'Tốc độ & Kỹ năng',
                  value: pillars.cbtSkillsPillar.score,
                  max: pillars.cbtSkillsPillar.max,
                  color: 'bg-indigo-600',
                  detail: `Part 5 TB: ${
                    pillars.cbtSkillsPillar.part5AvgSeconds !== null
                      ? `${pillars.cbtSkillsPillar.part5AvgSeconds}s/câu`
                      : 'Chưa có'
                  } · Khoanh đại: ${pillars.cbtSkillsPillar.globalLuckyGuessRate}%.`,
                },
                {
                  key: 'errors',
                  label: 'Sửa câu yếu',
                  value: pillars.errorBankPillar.score,
                  max: pillars.errorBankPillar.max,
                  color: 'bg-emerald-600',
                  detail: `Đã chinh phục ${pillars.errorBankPillar.rawMasteredRatio} trong Kho Câu yếu.`,
                },
                {
                  key: 'habits',
                  label: 'Từ vựng & Đọc sách',
                  value: pillars.habitsPillar.score,
                  max: pillars.habitsPillar.max,
                  color: 'bg-amber-500',
                  detail: `SRS mức ≥2: ${pillars.habitsPillar.masteredVocabCount}/${pillars.habitsPillar.vocabGoalCount} từ · Gravity: ${
                    pillars.habitsPillar.gravityRecentAccuracy !== null
                      ? `${pillars.habitsPillar.gravityRecentAccuracy}%`
                      : 'Chưa chơi'
                  }${
                    pillars.habitsPillar.readingTotalSections > 0
                      ? ` · Đọc sách: ${pillars.habitsPillar.readingCompletedSections}/${pillars.habitsPillar.readingTotalSections} mục`
                      : ''
                  }.`,
                },
              ].map((item) => {
                const pct = Math.min(100, Math.round((item.value / Math.max(1, item.max)) * 100));
                const isOpen = expandedStudentPillar === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setExpandedStudentPillar(isOpen ? null : item.key)}
                    className={`text-left rounded-xl border p-3 transition-all ${
                      isOpen
                        ? 'border-indigo-300 bg-indigo-50/40'
                        : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                      <span>{item.label}</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {item.value.toFixed(1)}/{item.max}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 mt-2 overflow-hidden">
                      <div className={`h-full rounded-full ${item.color}`} style={{ width: `${pct}%` }} />
                    </div>
                    {isOpen ? (
                      <p className="text-[11px] text-slate-600 mt-2 leading-relaxed">{item.detail}</p>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hộp "3 việc nhỏ để mở khóa Mốc tiếp theo" */}
          <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/60 p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  3 việc nhỏ để mở khóa {nextMilestone ? nextMilestone.shortName : 'Mốc 5 · 100%'}
                </h3>
              </div>
              {isPreviewMode ? (
                <span className="text-[11px] text-slate-500">Chế độ xem trước · chỉ đọc</span>
              ) : null}
            </div>

            {studentNextActions.length === 0 ? (
              <p className="text-xs text-emerald-700 font-medium">
                Tuyệt vời! Em đã hoàn tất toàn bộ các đầu việc chính cho chặng này.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {studentNextActions.map((step) => (
                  <div
                    key={step.id}
                    className="rounded-xl border border-white bg-white shadow-xs p-3 flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-900 leading-snug">{step.title}</p>
                      <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">{step.detail}</p>
                    </div>
                    {onNavigateAction ? (
                      <button
                        type="button"
                        onClick={() => onNavigateAction(step.actionTarget)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 transition-colors"
                      >
                        {step.ctaLabel}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  // ============================================================================
  // GIAO DIỆN GIÁO VIÊN (TeacherAnalyticsTab)
  // ============================================================================
  return (
    <section className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 space-y-5">
      {/* 1. Header tiến độ tổng + 3 nút thao tác nhanh */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="flex items-start sm:items-center gap-4">
          <div className="rounded-2xl bg-indigo-600 text-white px-4 py-3 text-center shrink-0 min-w-[96px] shadow-sm">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-indigo-100">
              Tiến độ tổng
            </span>
            <span className="text-2xl sm:text-3xl font-black tabular-nums leading-tight">
              {totalPercent.toFixed(1)}%
            </span>
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                {currentMilestone.shortName} ({currentMilestone.thresholdPercent}%)
              </span>
              {nextMilestone ? (
                <span className="text-xs font-medium text-slate-600">
                  → Đang hướng tới <strong className="text-slate-900">{nextMilestone.shortName}</strong>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                  <Trophy className="w-3.5 h-3.5" /> Đã mở khóa Mốc 5 (100%)
                </span>
              )}
              {isMilestoneHeld ? (
                <span
                  title={holdReason || undefined}
                  className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-300 px-2.5 py-0.5 text-xs font-bold text-rose-800"
                >
                  <ShieldAlert className="w-3.5 h-3.5" /> Đang giữ mốc · Cần gỡ cờ đỏ
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                Buổi {profile.completed_sessions} / {profile.total_sessions}
              </span>
              <span>
                Hiện tại: <strong className="text-slate-900">{pillars.scorePillar.effectiveScore}đ</strong>
              </span>
              <span>
                Mục tiêu thi thật: <strong className="text-emerald-700">{profile.target_score}đ</strong>
              </span>
              <span>
                Vùng đệm an toàn: <strong className="text-indigo-700">{profile.buffer_target_score}đ</strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenUpdateModal ? (
            <>
              <button
                type="button"
                onClick={() => onOpenUpdateModal('session')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3.5 py-2 transition-colors shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Ghi nhận Buổi học & Điểm Mốc
              </button>
              <button
                type="button"
                onClick={() => onOpenUpdateModal('config')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3 py-2 transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5" />
                Cài đặt Mục tiêu
              </button>
            </>
          ) : null}
          {onCopyZalo ? (
            <button
              type="button"
              onClick={onCopyZalo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold px-3 py-2 transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy tóm tắt tiến độ gửi Zalo
            </button>
          ) : null}
        </div>
      </div>

      {/* 2. Thanh Đường ray 5 Cột mốc (0% -> 100%) + Ngưỡng 600đ tại 70% */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span className="font-semibold text-slate-700">
            Đường ray 5 Cột mốc (Bấm từng trạm để kiểm tra Tiêu chí qua cổng)
          </span>
          {antiPrematureCapActive && antiPrematureCapMessage ? (
            <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
              <Lock className="w-3.5 h-3.5" /> {antiPrematureCapMessage}
            </span>
          ) : null}
        </div>

        {/* Thanh progress tỷ lệ chuẩn */}
        <div className="relative pt-5 pb-2">
          {/* Ghi chú vạch đứt Ngưỡng mục tiêu tại 70% */}
          <div
            className="absolute top-0 -translate-x-1/2 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5 whitespace-nowrap"
            style={{ left: '70%' }}
          >
            Ngưỡng {profile.target_score}đ
          </div>

          <div className="relative h-3.5 w-full rounded-full bg-slate-100 border border-slate-200 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500 transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(1.5, totalPercent))}%` }}
            />
            <div
              className="absolute top-0 bottom-0 border-r-2 border-dashed border-emerald-700"
              style={{ left: '70%' }}
            />
          </div>
        </div>

        {/* 6 trạm tương tác 0%, 20%, 45%, 70%, 90%, 100% */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {milestones.map((m) => {
            const isSelected = selectedStationId === m.id;
            const isCurrent = currentMilestone.id === m.id;
            const isPassed =
              totalPercent >= m.thresholdPercent &&
              !(m.id === 'M5' && antiPrematureCapActive);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedStationId(m.id)}
                className={`text-left rounded-xl border p-2.5 transition-all ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/15'
                    : isCurrent
                    ? 'border-blue-300 bg-blue-50/40'
                    : isPassed
                    ? 'border-emerald-200 bg-emerald-50/30 hover:bg-emerald-50/50'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-extrabold text-slate-900">
                    {m.id} · {m.thresholdPercent}%
                  </span>
                  {isPassed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                  )}
                </div>
                <p className="text-xs font-bold text-slate-800 mt-1 line-clamp-1">
                  {m.shortName.replace(/^Mốc \d+ · /, '')}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{m.scoreRangeLabel}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">{m.suggestedSessionLabel}</p>
              </button>
            );
          })}
        </div>

        {/* Bảng Tiêu chí qua cổng (Gate Criteria) của mốc đang chọn */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                Tiêu chí qua cổng · {selectedMilestone.title} ({selectedMilestone.thresholdPercent}%)
              </h4>
              <p className="text-xs text-slate-600 mt-0.5">{selectedMilestone.breakthroughSummary}</p>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              {selectedGateCriteria.filter((c) => c.passed).length}/{selectedGateCriteria.length} tiêu chí đạt
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {selectedGateCriteria.map((criterion) => (
              <div
                key={criterion.id}
                className={`rounded-lg border px-3 py-2 flex items-start gap-2.5 ${
                  criterion.passed
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : 'border-slate-200 bg-white'
                }`}
              >
                {criterion.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-800 leading-snug">{criterion.label}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Hiện tại: <strong className="text-slate-800">{criterion.currentText}</strong> · Đích:{' '}
                    <span className="font-medium text-indigo-700">{criterion.targetText}</span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Lưới 4 Thẻ Trọng số (4-Pillar Breakdown) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {/* Trụ cột 1: Điểm quy đổi */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Trophy className="w-4 h-4 text-blue-600" />
              Điểm quy đổi
            </span>
            <span className="text-sm font-extrabold text-blue-700 tabular-nums">
              {pillars.scorePillar.score.toFixed(1)} / 40%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-600"
              style={{ width: `${Math.min(100, (pillars.scorePillar.score / 40) * 100)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            {pillars.scorePillar.effectiveScore}đ / {pillars.scorePillar.bufferTargetScore}đ ·{' '}
            {pillars.scorePillar.effectiveSourceLabel}
          </p>
        </div>

        {/* Trụ cột 2: Tốc độ & Kỹ năng CBT */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Gauge className="w-4 h-4 text-indigo-600" />
              Tốc độ & Kỹ năng CBT
            </span>
            <span className="text-sm font-extrabold text-indigo-700 tabular-nums">
              {pillars.cbtSkillsPillar.score.toFixed(1)} / 25%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-600"
              style={{ width: `${Math.min(100, (pillars.cbtSkillsPillar.score / 25) * 100)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            P5 TB: <strong>{pillars.cbtSkillsPillar.part5AvgSeconds !== null ? `${pillars.cbtSkillsPillar.part5AvgSeconds}s` : 'N/A'}</strong> ·
            RC thực: P5 {pillars.cbtSkillsPillar.part5RealAccuracy ?? 0}% / P7 {pillars.cbtSkillsPillar.part7RealAccuracy ?? 0}% ·
            LC: {pillars.cbtSkillsPillar.listeningRealAccuracy ?? 0}% · Khoanh đại: {pillars.cbtSkillsPillar.globalLuckyGuessRate}%
          </p>
        </div>

        {/* Trụ cột 3: Dọn Error Bank */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Layers className="w-4 h-4 text-emerald-600" />
              Dọn Error Bank
            </span>
            <span className="text-sm font-extrabold text-emerald-700 tabular-nums">
              {pillars.errorBankPillar.score.toFixed(1)} / 20%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600"
              style={{ width: `${Math.min(100, (pillars.errorBankPillar.score / 20) * 100)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            {pillars.errorBankPillar.rawMasteredRatio} (mẫu số sàn {pillars.errorBankPillar.denominator})
          </p>
        </div>

        {/* Trụ cột 4: Thói quen tự học */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Flame className="w-4 h-4 text-amber-500" />
              Thói quen tự học
            </span>
            <span className="text-sm font-extrabold text-amber-700 tabular-nums">
              {pillars.habitsPillar.score.toFixed(1)} / 15%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full rounded-full bg-amber-500"
              style={{ width: `${Math.min(100, (pillars.habitsPillar.score / 15) * 100)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            SRS ≥2: <strong>{pillars.habitsPillar.masteredVocabCount}/{pillars.habitsPillar.vocabGoalCount}</strong> ·
            Gravity: <strong>{pillars.habitsPillar.gravityRecentAccuracy !== null ? `${pillars.habitsPillar.gravityRecentAccuracy}%` : 'Chưa chơi'}</strong>
            {pillars.habitsPillar.readingTotalSections > 0
              ? ` · Đọc: ${pillars.habitsPillar.readingCompletedSections}/${pillars.habitsPillar.readingTotalSections}`
              : ' · (Chưa giao sách, gộp sang SRS)'}
          </p>
        </div>
      </div>

      {/* 4. Dải cảnh báo Cờ đỏ (chỉ hiển thị khi redFlags.length > 0) */}
      {redFlags.length > 0 ? (
        <div className="space-y-2">
          {redFlags.map((flag) => {
            const isBlocking = flag.severity === 'blocking';
            return (
              <div
                key={flag.id}
                className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                  isBlocking
                    ? 'border-rose-200 bg-rose-50 text-rose-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {isBlocking ? (
                    <Flag className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold">{flag.title}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          isBlocking
                            ? 'bg-rose-600 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {isBlocking ? 'Chặn thăng mốc' : 'Cảnh báo sớm'}
                      </span>
                    </div>
                    <p className="text-xs mt-0.5">{flag.teacherMessage}</p>
                  </div>
                </div>
                {onNavigateAction ? (
                  <button
                    type="button"
                    onClick={() => onNavigateAction(flag.actionTarget)}
                    className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isBlocking
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : 'bg-amber-600 hover:bg-amber-700 text-white'
                    }`}
                  >
                    {flag.actionLabel}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {/* 5. Lịch sử Điểm Mốc (Checkpoints Timeline mini) */}
      <div className="border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => setShowCheckpoints((prev) => !prev)}
          className="w-full flex items-center justify-between text-xs font-bold text-slate-700 hover:text-indigo-700 py-1"
        >
          <span className="inline-flex items-center gap-1.5">
            <BookOpenCheck className="w-4 h-4 text-indigo-600" />
            Lịch sử Điểm Mốc đã ghi nhận ({summary.checkpoints.length})
          </span>
          {showCheckpoints ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showCheckpoints ? (
          summary.checkpoints.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              Chưa có bài Kiểm tra chốt mốc nào. Nhấn <strong>+ Ghi nhận Buổi học & Điểm Mốc</strong> khi học sinh hoàn thành Mini-test, Half-test hoặc Full Test.
            </p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-left">
                    <th className="py-2 pr-3 font-semibold">Loại</th>
                    <th className="py-2 pr-3 font-semibold">Tên mốc</th>
                    <th className="py-2 pr-3 font-semibold">Buổi</th>
                    <th className="py-2 pr-3 font-semibold">LC / RC</th>
                    <th className="py-2 pr-3 font-semibold">Tổng & Xu hướng</th>
                    <th className="py-2 pr-3 font-semibold">Ghi chú</th>
                    {onDeleteCheckpoint ? <th className="py-2 text-right font-semibold">Xóa</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.checkpoints.map((cp, idx) => {
                    const prev = summary.checkpoints[idx + 1];
                    const delta = prev ? cp.total_score - prev.total_score : null;
                    const luckyInvalid =
                      cp.lucky_guess_rate !== null &&
                      cp.lucky_guess_rate !== undefined &&
                      cp.lucky_guess_rate > 25;
                    return (
                      <tr key={cp.id} className="hover:bg-slate-50/70">
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {CHECKPOINT_TYPE_LABELS[cp.checkpoint_type] ?? cp.checkpoint_type}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-semibold text-slate-800">
                          {cp.title}
                          {luckyInvalid ? (
                            <span className="ml-1.5 inline-flex rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              Khoanh đại {cp.lucky_guess_rate}% (không tính đạt)
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3 text-slate-600 whitespace-nowrap">
                          {cp.session_number ? `Buổi ${cp.session_number}` : '—'}
                        </td>
                        <td className="py-2 pr-3 text-slate-700 tabular-nums whitespace-nowrap">
                          {cp.listening_score} / {cp.reading_score}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <span className="font-extrabold text-slate-900 tabular-nums">
                            {cp.total_score}đ
                          </span>
                          {delta !== null ? (
                            <span
                              className={`ml-1.5 inline-flex items-center gap-0.5 text-[11px] font-bold ${
                                delta > 0
                                  ? 'text-emerald-600'
                                  : delta < 0
                                  ? 'text-rose-600'
                                  : 'text-slate-500'
                              }`}
                            >
                              {delta > 0 ? (
                                <TrendingUp className="w-3 h-3" />
                              ) : delta < 0 ? (
                                <TrendingDown className="w-3 h-3" />
                              ) : null}
                              {delta > 0 ? `+${delta}đ` : `${delta}đ`}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3 text-slate-500 max-w-[220px] truncate">
                          {cp.note || '—'}
                        </td>
                        {onDeleteCheckpoint ? (
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(cp.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                              aria-label="Xóa điểm mốc"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </div>

      <ConfirmModal
        open={Boolean(confirmDeleteId)}
        title="Xóa bản ghi Điểm Mốc?"
        message="Bản ghi kiểm tra chốt mốc này sẽ bị xóa khỏi lịch sử tiến độ của học sinh."
        confirmLabel="Xóa bản ghi"
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={async () => {
          const targetId = confirmDeleteId;
          setConfirmDeleteId(null);
          if (targetId && onDeleteCheckpoint) {
            await onDeleteCheckpoint(targetId);
          }
        }}
      />
    </section>
  );
};
