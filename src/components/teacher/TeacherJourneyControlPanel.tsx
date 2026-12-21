import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Flag,
  Pin,
  PinOff,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  TRACK_META,
  type AssignmentRecord,
  type ComputedJourneyRailView,
  type JourneyActionType,
  type JourneyGateCheckState,
  type PinnedWeeklyGoalView,
  type ProgressCalculationResult,
  type StudentJourneyRailRecord,
  type TeacherJourneySuggestion,
} from '../../types';
import { journeyRailsService } from '../../services/modules/journeyRailsService';
import { buildJourneyZaloSummary } from '../../utils/journeyRailsEngine';
import type { StudentTrackGoalItem } from '../../utils/studentGoalProfile';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';

export interface TeacherJourneyControlPanelProps {
  studentId: string;
  studentName: string;
  activeGoal: StudentTrackGoalItem;
  trackGoals: readonly StudentTrackGoalItem[];
  onSelectTrack?: (track: StudentTrackGoalItem['track']) => void;
  rails: readonly ComputedJourneyRailView[];
  pinnedGoal: PinnedWeeklyGoalView | null;
  suggestions: readonly TeacherJourneySuggestion[];
  assignments?: readonly AssignmentRecord[];
  progressResult?: ProgressCalculationResult | null;
  teacherId?: string;
  onJourneyRailsChange?: (rails: StudentJourneyRailRecord[]) => void;
  onOpenUpdateModal?: (tab: 'session' | 'config') => void;
  onOpenTrackProfileModal?: () => void;
  onDeleteCheckpoint?: (checkpointId: string) => Promise<void> | void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const ACTION_TYPE_OPTIONS: Array<{ value: JourneyActionType | ''; label: string }> = [
  { value: '', label: 'Không gắn nút' },
  { value: 'exam', label: 'Bài tập / Đề đã giao' },
  { value: 'error_redo', label: 'Kho Câu sai / Sửa lỗi' },
  { value: 'reading', label: 'Đọc mở rộng' },
  { value: 'speed_reading', label: 'Luyện đọc nhanh' },
  { value: 'writing', label: 'Writing Studio' },
  { value: 'speaking', label: 'Speaking Hub' },
  { value: 'srs', label: 'Ôn Từ vựng (SRS)' },
  { value: 'assignments', label: 'Danh sách bài tập' },
];

const GATE_CHECK_BADGE: Record<
  JourneyGateCheckState,
  { label: string; className: string }
> = {
  none: { label: 'Đang luyện', className: 'bg-fc-workspace text-fc-text border-[var(--fc-ui-divider)]' },
  ready_check_1: { label: 'Sẵn sàng Check 1', className: 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]' },
  check_1_passed: { label: 'Check 1/2 đạt', className: 'bg-fc-selected text-fc-pressed border-fc-selected-border' },
  consistency_due: { label: 'Đến hạn Check 2', className: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/30' },
  check_2_failed: { label: 'Cần sửa lại Check 2', className: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25' },
  mastered: { label: 'Ổn định mục tiêu', className: 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25' },
};

const PRIORITY_META: Record<
  TeacherJourneySuggestion['priority'],
  { label: string; badgeClass: string; borderClass: string }
> = {
  high: {
    label: 'Ưu tiên cao',
    badgeClass: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25',
    borderClass: 'border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)]/30',
  },
  medium: {
    label: 'Nên xử lý',
    badgeClass: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/25',
    borderClass: 'border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)]/30',
  },
  low: {
    label: 'Nhắc nhẹ',
    badgeClass: 'bg-fc-workspace text-fc-text border-[var(--fc-ui-divider)]',
    borderClass: 'border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)]',
  },
};

export const TeacherJourneyControlPanel: React.FC<TeacherJourneyControlPanelProps> = ({
  studentId,
  studentName,
  activeGoal,
  trackGoals,
  onSelectTrack,
  rails,
  pinnedGoal,
  suggestions,
  assignments = [],
  progressResult,
  teacherId,
  onJourneyRailsChange,
  onOpenUpdateModal,
  onOpenTrackProfileModal,
  onDeleteCheckpoint,
  onNotify,
}) => {
  const [selectedRailKey, setSelectedRailKey] = useState<string>(rails[0]?.railKey ?? '');
  const [saving, setSaving] = useState(false);

  // Weekly goal inline editor state
  const [goalDraft, setGoalDraft] = useState('');
  const [actionTypeDraft, setActionTypeDraft] = useState<JourneyActionType | ''>('');
  const [actionIdDraft, setActionIdDraft] = useState('');
  const [actionLabelDraft, setActionLabelDraft] = useState('');

  useEffect(() => {
    if (rails.length > 0 && !rails.some((r) => r.railKey === selectedRailKey)) {
      setSelectedRailKey(rails[0].railKey);
    }
  }, [rails, selectedRailKey]);

  useEffect(() => {
    if (pinnedGoal) {
      setGoalDraft(pinnedGoal.goalText);
      setActionTypeDraft(pinnedGoal.actionType ?? '');
      setActionIdDraft(pinnedGoal.actionId ?? '');
      setActionLabelDraft(pinnedGoal.actionLabel ?? '');
    } else {
      setGoalDraft('');
      setActionTypeDraft('');
      setActionIdDraft('');
      setActionLabelDraft('');
    }
  }, [pinnedGoal?.track, pinnedGoal?.railKey, pinnedGoal?.goalText, activeGoal.track]);

  const activeRail = rails.find((r) => r.railKey === selectedRailKey) ?? rails[0] ?? null;

  const trackAssignments = useMemo(() => {
    return assignments
      .filter((a) => !a.track || a.track === activeGoal.track || a.track === 'speed_reading')
      .slice(0, 30);
  }, [assignments, activeGoal.track]);

  const refreshRails = async () => {
    const fresh = await journeyRailsService.fetchStudentRails(studentId);
    onJourneyRailsChange?.(fresh);
  };

  const handleSaveManualPin = async () => {
    const clean = goalDraft.trim();
    if (!clean || !activeRail) {
      onNotify?.('Vui lòng nhập nội dung mốc nhỏ tuần này.', 'error');
      return;
    }
    setSaving(true);
    try {
      const fresh = await journeyRailsService.pinWeeklyGoal({
        studentId,
        track: activeGoal.track,
        railKey: activeRail.railKey,
        goalText: clean,
        actionType: actionTypeDraft || null,
        actionId: actionTypeDraft === 'exam' ? actionIdDraft || null : null,
        actionLabel: actionLabelDraft.trim() || null,
        currentGate: activeRail.currentGate,
        updatedBy: teacherId ?? null,
      });
      onJourneyRailsChange?.(fresh);
      onNotify?.(`Đã ghim mốc tuần này lên Bản đồ của ${studentName}!`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Không thể ghim mốc tuần này.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClearPin = async () => {
    setSaving(true);
    try {
      const fresh = await journeyRailsService.clearWeeklyGoal(studentId, activeGoal.track);
      onJourneyRailsChange?.(fresh);
      onNotify?.('Đã gỡ mốc tuần này khỏi Bản đồ học sinh.', 'info');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Không thể gỡ mốc tuần này.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePinSuggestion = async (s: TeacherJourneySuggestion) => {
    const targetRail = rails.find((r) => r.railKey === s.railKey);
    setSaving(true);
    try {
      const fresh = await journeyRailsService.pinWeeklyGoal({
        studentId,
        track: activeGoal.track,
        railKey: s.railKey,
        goalText: s.suggestedWeeklyGoal,
        actionType: s.recommendedActionType,
        actionId: null,
        actionLabel: null,
        currentGate: targetRail?.currentGate ?? 1,
        updatedBy: teacherId ?? null,
      });
      onJourneyRailsChange?.(fresh);
      setSelectedRailKey(s.railKey);
      onNotify?.(`Đã ghim gợi ý "${s.railLabel}" làm Mốc tuần này cho ${studentName}!`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Không thể ghim gợi ý.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDismissSuggestion = async (s: TeacherJourneySuggestion) => {
    const targetRail = rails.find((r) => r.railKey === s.railKey);
    setSaving(true);
    try {
      await journeyRailsService.dismissRule({
        studentId,
        track: activeGoal.track,
        railKey: s.railKey,
        ruleKey: s.ruleKey,
        days: 7,
        existingDismissed: targetRail?.record?.dismissed_rules,
        currentGate: targetRail?.currentGate ?? 1,
        updatedBy: teacherId ?? null,
      });
      await refreshRails();
      onNotify?.('Đã tạm ẩn gợi ý này trong 7 ngày.', 'info');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Không thể bỏ qua gợi ý.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMicroGoal = async (idx: 0 | 1 | 2) => {
    if (!activeRail) return;
    const nextGoals: [boolean, boolean, boolean] = [...activeRail.teacherMicroGoals] as [
      boolean,
      boolean,
      boolean,
    ];
    nextGoals[idx] = !nextGoals[idx];
    setSaving(true);
    try {
      await journeyRailsService.upsertRail({
        studentId,
        track: activeGoal.track,
        railKey: activeRail.railKey,
        currentGate: activeRail.currentGate,
        microGoals: nextGoals,
        updatedBy: teacherId ?? null,
      });
      await refreshRails();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Không thể cập nhật bước nhỏ.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleGateCheck = async (checkNumber: 1 | 2, passed: boolean) => {
    if (!activeRail) return;
    setSaving(true);
    try {
      await journeyRailsService.recordGateCheck({
        studentId,
        track: activeGoal.track,
        railKey: activeRail.railKey,
        checkNumber,
        passed,
        currentGate: activeRail.currentGate,
        autoAdvanceOnCheck2: true,
        updatedBy: teacherId ?? null,
      });
      await refreshRails();
      if (checkNumber === 2 && passed && activeRail.currentGate < 5) {
        onNotify?.(
          `Đã xác nhận Check 2 đạt! ${activeRail.label} tự động lên Cổng ${activeRail.currentGate + 1}.`
        );
      } else if (checkNumber === 1 && passed) {
        onNotify?.(`Đã ghi nhận Check 1 đạt cho ${activeRail.label}.`);
      } else {
        onNotify?.(`Đã cập nhật trạng thái kiểm tra Cổng cho ${activeRail.label}.`, 'info');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Không thể lưu Gate Check.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleShiftGate = async (delta: -1 | 1) => {
    if (!activeRail) return;
    const nextGate = Math.max(1, Math.min(5, activeRail.currentGate + delta));
    if (nextGate === activeRail.currentGate) return;
    setSaving(true);
    try {
      await journeyRailsService.advanceGate({
        studentId,
        track: activeGoal.track,
        railKey: activeRail.railKey,
        nextGate,
        updatedBy: teacherId ?? null,
      });
      await refreshRails();
      onNotify?.(`Đã chuyển ${activeRail.label} sang Cổng ${nextGate}/5.`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Không thể đổi Cổng.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyZalo = () => {
    const txt = buildJourneyZaloSummary({
      studentName,
      goalBadge: activeGoal.shortBadge,
      rails,
      pinnedGoal,
    });
    navigator.clipboard?.writeText(txt).then(() => {
      onNotify?.('Đã sao chép Bản đồ hành trình gửi Zalo!');
    });
  };

  const checkpoints = progressResult?.summary.checkpoints ?? [];

  return (
    <section
      data-testid={`teacher-journey-cockpit-${activeGoal.track}`}
      className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl shadow-xs overflow-hidden"
    >
      {/* Header */}
      <div className="bg-[var(--fc-ui-paper)] px-5 py-4 border-b border-[var(--fc-ui-divider)] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${TRACK_META[activeGoal.track].badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${TRACK_META[activeGoal.track].dotClass}`} />
              {activeGoal.shortBadge}
            </span>
            <span className="text-[11px] font-medium text-[var(--fc-ui-muted)]">
              Điều phối hành trình · {studentName}
            </span>
          </div>
          <h2
            className="text-lg sm:text-xl font-semibold text-[var(--fc-ui-text)] tracking-tight"
            style={{ fontFamily: 'var(--fc-font-display)' }}
          >
            Bản đồ năng lực & Gợi ý can thiệp
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {trackGoals.length > 1 && onSelectTrack ? (
            <div data-testid="multi-track-goal-switcher">
              <Tabs
                value={activeGoal.track}
                onValueChange={(val) => onSelectTrack(val as StudentTrackGoalItem['track'])}
                className="w-auto"
              >
                <TabsList className="bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] p-1 rounded-xl h-auto flex-wrap">
                  {trackGoals.map((g) => (
                    <TabsTrigger
                      key={g.track}
                      value={g.track}
                      className="rounded-lg px-2.5 py-1 text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-xs"
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${TRACK_META[g.track].dotClass}`} />
                      <span>{g.compactBadge}</span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>
          ) : null}

          <button
            type="button"
            onClick={handleCopyZalo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-text transition-colors"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Copy Zalo hành trình</span>
          </button>

          {onOpenUpdateModal ? (
            <button
              type="button"
              onClick={() => onOpenUpdateModal('session')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-text transition-colors"
            >
              <span>Buổi & điểm mốc</span>
            </button>
          ) : null}

          {onOpenTrackProfileModal ? (
            <button
              type="button"
              onClick={onOpenTrackProfileModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-semibold transition-colors"
            >
              <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sửa mục tiêu</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="p-5 space-y-6">
        {/* ZONE 1: Status Table */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
            1. Bảng trạng thái đường ray (Bấm 1 dòng để cập nhật nhanh)
          </h3>
          <div className="divide-y divide-[var(--fc-ui-divider)] rounded-xl border border-[var(--fc-ui-divider)] overflow-hidden">
            {rails.map((rail) => {
              const selected = activeRail?.railKey === rail.railKey;
              const badge = GATE_CHECK_BADGE[rail.gateCheckState];
              const isStuck =
                rail.daysSinceProgress !== null &&
                rail.daysSinceProgress >= 14 &&
                rail.unresolvedErrorCount >= 2;
              return (
                <button
                  key={rail.railKey}
                  type="button"
                  onClick={() => setSelectedRailKey(rail.railKey)}
                  className={`w-full text-left px-4 py-3 flex flex-wrap items-center justify-between gap-2 transition-colors ${
                    selected
                      ? 'bg-[var(--fc-study-selected)]/55'
                      : 'bg-white hover:bg-[var(--fc-ui-paper)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        selected ? 'bg-[var(--fc-study-primary)]' : 'bg-fc-control'
                      }`}
                    />
                    <span className="text-sm font-bold text-[var(--fc-ui-text)]">
                      {rail.label}
                    </span>
                    <span className="text-xs font-semibold text-fc-text tabular-nums">
                      Cổng {rail.currentGate}/5 ({rail.gateSpec.stopLabel})
                    </span>
                    <span className="text-xs font-medium text-[var(--fc-ui-muted)] tabular-nums">
                      [{rail.effectiveSubSteps}/3 bước]
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {isStuck ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/30">
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                        Đứng yên {rail.daysSinceProgress}n
                      </span>
                    ) : null}
                    {rail.dominantErrorTag ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25">
                        Lỗi trội: {rail.dominantErrorTag} ({rail.dominantErrorCount})
                      </span>
                    ) : null}
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ZONE 2: Rule-Engine Suggestions + Pinned Weekly Goal Editor */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
              2. Gợi ý can thiệp từ hệ thống ({suggestions.length})
            </h3>
          </div>

          {suggestions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] px-4 py-3 text-xs text-[var(--fc-ui-muted)] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[var(--fc-study-success)] shrink-0" aria-hidden="true" />
              <span>Chưa có cảnh báo điểm nghẽn nổi bật. Bạn vẫn có thể ghim mốc tuần này ở khung bên dưới.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {suggestions.map((s) => {
                const pm = PRIORITY_META[s.priority];
                return (
                  <div
                    key={s.ruleKey}
                    className={`rounded-xl border p-3.5 space-y-2 ${pm.borderClass}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${pm.badgeClass}`}
                        >
                          {pm.label}
                        </span>
                        <span className="text-xs font-bold uppercase tracking-wide text-[var(--fc-ui-text)]">
                          {s.railLabel}
                        </span>
                        <span className="text-sm font-semibold text-[var(--fc-ui-text)]">
                          {s.headline}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-fc-text leading-relaxed">{s.rationale}</p>
                    <p className="text-xs text-[var(--fc-study-primary)] font-medium">
                      Mốc đề xuất: “{s.suggestedWeeklyGoal}”
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handlePinSuggestion(s)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                      >
                        <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Ghim làm “Mốc tuần này” cho HS</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleDismissSuggestion(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] disabled:opacity-60 text-xs font-medium text-fc-text transition-colors"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Bỏ qua 7 ngày</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pinned Weekly Goal Manual Editor */}
          <div className="rounded-xl border border-[var(--fc-study-selected-border)]/80 bg-[var(--fc-study-selected)]/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--fc-study-primary)]">
                <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Mốc nhỏ tuần này hiển thị cho học sinh
                  {pinnedGoal ? ` (đang gắn: ${pinnedGoal.railLabel})` : ''}
                </span>
              </div>
              {pinnedGoal ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleClearPin()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--fc-study-error)] hover:underline disabled:opacity-60"
                >
                  <PinOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Gỡ ghim</span>
                </button>
              ) : null}
            </div>

            <input
              type="text"
              value={goalDraft}
              onChange={(e) => setGoalDraft(e.target.value)}
              placeholder="Ví dụ: Reading — phân biệt chắc FALSE vs. NOT GIVEN ở Passage 1–2."
              className="w-full rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 py-2 text-sm text-[var(--fc-ui-text)] focus:outline-none focus:ring-2 focus:ring-fc-selected-border"
            />

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={actionTypeDraft}
                onChange={(e) => {
                  const val = e.target.value as JourneyActionType | '';
                  setActionTypeDraft(val);
                  if (val !== 'exam') setActionIdDraft('');
                }}
                className="rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 py-1.5 text-xs font-medium text-fc-text"
              >
                {ACTION_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value || 'none'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {actionTypeDraft === 'exam' ? (
                <select
                  value={actionIdDraft}
                  onChange={(e) => setActionIdDraft(e.target.value)}
                  className="rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 py-1.5 text-xs font-medium text-fc-text max-w-[240px]"
                >
                  <option value="">— Chọn bài cụ thể (tùy chọn) —</option>
                  {trackAssignments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              ) : null}

              {actionTypeDraft ? (
                <input
                  type="text"
                  value={actionLabelDraft}
                  onChange={(e) => setActionLabelDraft(e.target.value)}
                  placeholder="Nhãn nút (VD: Luyện ngay)"
                  className="rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 py-1.5 text-xs text-fc-text w-44"
                />
              ) : null}

              <button
                type="button"
                disabled={saving || !goalDraft.trim()}
                onClick={() => void handleSaveManualPin()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-ui-text)] hover:bg-fc-rail disabled:opacity-50 text-white text-xs font-semibold transition-colors ml-auto"
              >
                <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lưu & Ghim cho HS</span>
              </button>
            </div>
          </div>
        </div>

        {/* ZONE 3: 30-second Quick Update for Selected Rail */}
        {activeRail ? (
          <div className="space-y-3 pt-4 border-t border-[var(--fc-ui-divider)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                3. Cập nhật nhanh 30 giây — {activeRail.label} (Cổng {activeRail.currentGate}/5 ·{' '}
                {activeRail.gateSpec.stopLabel})
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {rails.map((r) => (
                  <button
                    key={r.railKey}
                    type="button"
                    onClick={() => setSelectedRailKey(r.railKey)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                      r.railKey === activeRail.railKey
                        ? 'bg-[var(--fc-ui-text)] text-white border-[var(--fc-ui-text)]'
                        : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-ui-paper)]'
                    }`}
                  >
                    {r.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {([0, 1, 2] as const).map((idx) => {
                const teacherDone = activeRail.teacherMicroGoals[idx];
                const autoDone = activeRail.autoMicroGoals[idx];
                const checked = teacherDone || autoDone;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={saving}
                    onClick={() => void handleToggleMicroGoal(idx)}
                    className={`text-left rounded-xl border p-3 flex items-start gap-2.5 transition-colors disabled:opacity-60 ${
                      checked
                        ? 'border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/50'
                        : 'border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-ui-paper)]'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded shrink-0 inline-flex items-center justify-center border ${
                        teacherDone
                          ? 'bg-[var(--fc-study-primary)] border-[var(--fc-study-primary)] text-white'
                          : autoDone
                            ? 'bg-[var(--fc-study-success)] border-fc-success text-white'
                            : 'bg-white border-fc-control'
                      }`}
                    >
                      {checked ? <Check className="w-3 h-3" aria-hidden="true" /> : null}
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <span className="block text-xs font-semibold text-[var(--fc-ui-text)] leading-snug">
                        {activeRail.gateSpec.microGoalLabels[idx]}
                      </span>
                      {autoDone && !teacherDone ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--fc-study-success-ink)]">
                          <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                          Tự động đạt từ bài làm
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleGateCheck(1, true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-fc-selected-border bg-fc-selected hover:bg-fc-selected-border text-fc-pressed text-xs font-semibold disabled:opacity-60"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Đạt Check 1</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleGateCheck(2, true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)] hover:bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] text-xs font-semibold disabled:opacity-60"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {activeRail.currentGate < 5
                      ? `Đạt Check 2 → Lên Cổng ${activeRail.currentGate + 1}`
                      : 'Đạt Check 2 (Ổn định)'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleGateCheck(2, false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)] hover:bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] text-xs font-semibold disabled:opacity-60"
                >
                  <span>Chưa đạt Check 2</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving || activeRail.currentGate <= 1}
                  onClick={() => void handleShiftGate(-1)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-ui-paper)] disabled:opacity-40 text-xs font-semibold text-fc-text"
                >
                  <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Lùi Cổng</span>
                </button>
                <button
                  type="button"
                  disabled={saving || activeRail.currentGate >= 5}
                  onClick={() => void handleShiftGate(1)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-ui-paper)] disabled:opacity-40 text-xs font-semibold text-fc-text"
                >
                  <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Đẩy lên Cổng {Math.min(5, activeRail.currentGate + 1)}</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* Collapsible historical score checkpoints */}
        {checkpoints.length > 0 ? (
          <details className="pt-3 border-t border-[var(--fc-ui-divider)]">
            <summary className="cursor-pointer text-xs font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]">
              Lịch sử điểm mốc đã lưu ({checkpoints.length})
            </summary>
            <div className="mt-3 divide-y divide-[var(--fc-ui-divider)] rounded-xl border border-[var(--fc-ui-divider)] overflow-hidden">
              {checkpoints.map((cp) => (
                <div
                  key={cp.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs bg-white"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-[var(--fc-ui-text)]">{cp.title}</span>
                    <span className="text-[var(--fc-ui-muted)] ml-2">
                      {cp.recorded_at} · L:{cp.listening_score} / R:{cp.reading_score} ({cp.total_score})
                    </span>
                  </div>
                  {onDeleteCheckpoint ? (
                    <button
                      type="button"
                      onClick={() => void onDeleteCheckpoint(cp.id)}
                      className="text-[var(--fc-study-error)] hover:text-[var(--fc-study-error)] p-1 rounded"
                      aria-label={`Xóa mốc ${cp.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </details>
        ) : null}
      </div>
    </section>
  );
};
