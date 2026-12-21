import React, { useEffect, useState } from 'react';
import { CheckSquare, Save, Square, Target } from 'lucide-react';
import {
  ALL_STUDENT_TRACKS,
  ClassMemberRecord,
  ClassRecord,
  StudentRecord,
  StudentTrackId,
  TRACK_META,
  TrackTargets,
  getClassColorOption,
  isTestStudentAccount,
} from '../../../types';
import { classTrackService } from '../../../services/modules/classTrackService';
import { generateUniqueSixDigitStudentPin } from '../../../utils/pinGenerator';
import { Modal } from '../../ui/Modal';

interface StudentTrackProfileModalProps {
  open: boolean;
  onClose: () => void;
  teacherId: string;
  student: StudentRecord | null;
  classes: ClassRecord[];
  classMembers: ClassMemberRecord[];
  onSaved: (student: StudentRecord) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const StudentTrackProfileModal: React.FC<StudentTrackProfileModalProps> = ({
  open,
  onClose,
  teacherId,
  student,
  classes,
  classMembers,
  onSaved,
  onNotify,
}) => {
  const [name, setName] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [activeTracks, setActiveTracks] = useState<StudentTrackId[]>(['toeic']);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);

  // Track-specific goals (nullable baseline & current so real students never get fake scores)
  const [toeicBaseline, setToeicBaseline] = useState<string>('');
  const [toeicCurrent, setToeicCurrent] = useState<string>('');
  const [toeicL, setToeicL] = useState<string>('');
  const [toeicR, setToeicR] = useState<string>('');
  const [toeicTarget, setToeicTarget] = useState(600);

  const [ieltsBaseline, setIeltsBaseline] = useState<string>('');
  const [ieltsCurrent, setIeltsCurrent] = useState<string>('');
  const [ieltsTarget, setIeltsTarget] = useState(6.5);
  const [ieltsL, setIeltsL] = useState<string>('');
  const [ieltsR, setIeltsR] = useState<string>('');
  const [ieltsW, setIeltsW] = useState<string>('');
  const [ieltsS, setIeltsS] = useState<string>('');

  const [thptBaseline, setThptBaseline] = useState<string>('');
  const [thptCurrent, setThptCurrent] = useState<string>('');
  const [thptTarget, setThptTarget] = useState(8.5);

  const [commLevel, setCommLevel] = useState('A2/B1');
  const [commGoal, setCommGoal] = useState('Phản xạ giao tiếp công sở');
  const [isTestStudent, setIsTestStudent] = useState(false);

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (student) {
      setName(student.name);
      setPinCode(student.pin_code);
      setIsTestStudent(isTestStudentAccount(student));
      const tracks =
        student.active_tracks && student.active_tracks.length > 0
          ? student.active_tracks
          : (['toeic'] as StudentTrackId[]);
      setActiveTracks(tracks);

      const memberClassIds = classMembers
        .filter((m) => m.student_id === student.id)
        .map((m) => m.class_id);
      setSelectedClassIds(memberClassIds);

      const tt = student.track_targets ?? {};
      const bs = student.baseline_scores ?? {};
      const cs = student.current_scores ?? {};

      const legacyToeicTotal =
        (student.current_listening ?? 0) + (student.current_reading ?? 0);
      const resolvedToeicCur =
        cs.toeic ??
        (tt.toeic?.current_l !== undefined || tt.toeic?.current_r !== undefined
          ? (tt.toeic?.current_l ?? 0) + (tt.toeic?.current_r ?? 0)
          : legacyToeicTotal > 0
            ? legacyToeicTotal
            : null);

      setToeicBaseline(bs.toeic != null ? String(bs.toeic) : '');
      setToeicCurrent(resolvedToeicCur != null && resolvedToeicCur > 0 ? String(resolvedToeicCur) : '');
      setToeicL(
        tt.toeic?.current_l != null
          ? String(tt.toeic.current_l)
          : student.current_listening > 0
            ? String(student.current_listening)
            : ''
      );
      setToeicR(
        tt.toeic?.current_r != null
          ? String(tt.toeic.current_r)
          : student.current_reading > 0
            ? String(student.current_reading)
            : ''
      );
      setToeicTarget(tt.toeic?.target ?? student.target_score ?? 600);

      setIeltsBaseline(bs.ielts != null ? String(bs.ielts) : '');
      const curIelts = cs.ielts ?? tt.ielts?.current_overall ?? null;
      setIeltsCurrent(curIelts != null && curIelts > 0 ? String(curIelts) : '');
      setIeltsTarget(tt.ielts?.target_overall ?? 6.5);
      setIeltsL(tt.ielts?.listening != null ? String(tt.ielts.listening) : '');
      setIeltsR(tt.ielts?.reading != null ? String(tt.ielts.reading) : '');
      setIeltsW(tt.ielts?.writing != null ? String(tt.ielts.writing) : '');
      setIeltsS(tt.ielts?.speaking != null ? String(tt.ielts.speaking) : '');

      setThptBaseline(bs.thptqg != null ? String(bs.thptqg) : '');
      const curThpt = cs.thptqg ?? tt.thptqg?.current_score ?? null;
      setThptCurrent(curThpt != null && curThpt > 0 ? String(curThpt) : '');
      setThptTarget(tt.thptqg?.target_score ?? 8.5);

      setCommLevel(tt.communication?.current_level ?? 'A2/B1');
      setCommGoal(tt.communication?.target_goal ?? 'Phản xạ giao tiếp công sở');
    } else {
      setName('');
      setPinCode(generateUniqueSixDigitStudentPin());
      setActiveTracks(['toeic']);
      setSelectedClassIds([]);
      setToeicBaseline('');
      setToeicCurrent('');
      setToeicL('');
      setToeicR('');
      setToeicTarget(600);
      setIeltsBaseline('');
      setIeltsCurrent('');
      setIeltsTarget(6.5);
      setIeltsL('');
      setIeltsR('');
      setIeltsW('');
      setIeltsS('');
      setThptBaseline('');
      setThptCurrent('');
      setThptTarget(8.5);
      setCommLevel('A2/B1');
      setCommGoal('Phản xạ giao tiếp công sở');
      setIsTestStudent(false);
    }
  }, [open, student, classMembers]);

  const toggleTrack = (track: StudentTrackId) => {
    setActiveTracks((prev) => {
      if (prev.includes(track)) {
        return prev.length > 1 ? prev.filter((t) => t !== track) : prev;
      }
      return [...prev, track];
    });
  };

  const toggleClass = (classId: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !pinCode.trim()) {
      onNotify('Vui lòng nhập đầy đủ Tên học sinh và mã PIN.', 'error');
      return;
    }

    setSaving(true);
    try {
      const parseNullableNum = (val: string): number | null => {
        if (!val.trim()) return null;
        const n = Number(val);
        return Number.isFinite(n) ? n : null;
      };

      const baselineScores: Partial<Record<StudentTrackId, number | null>> = {};
      const currentScores: Partial<Record<StudentTrackId, number | null>> = {};
      const trackTargets: TrackTargets = {};

      const tBase = parseNullableNum(toeicBaseline);
      const tCurInput = parseNullableNum(toeicCurrent);
      const tL = parseNullableNum(toeicL);
      const tR = parseNullableNum(toeicR);
      const tEffectiveCur =
        tCurInput ?? (tL !== null || tR !== null ? (tL ?? 0) + (tR ?? 0) : null);
      const persistL =
        tL ?? (tEffectiveCur !== null ? Math.round(tEffectiveCur / 2 / 5) * 5 : 0);
      const persistR =
        tR ?? (tEffectiveCur !== null ? Math.max(0, tEffectiveCur - persistL) : 0);

      if (activeTracks.includes('toeic')) {
        if (tBase !== null) baselineScores.toeic = tBase;
        if (tEffectiveCur !== null) currentScores.toeic = tEffectiveCur;
        trackTargets.toeic = {
          ...(tL !== null ? { current_l: tL } : {}),
          ...(tR !== null ? { current_r: tR } : {}),
          target: toeicTarget,
        };
      }
      if (activeTracks.includes('ielts')) {
        const iBase = parseNullableNum(ieltsBaseline);
        const iCur = parseNullableNum(ieltsCurrent);
        if (iBase !== null) baselineScores.ielts = iBase;
        if (iCur !== null) currentScores.ielts = iCur;
        trackTargets.ielts = {
          ...(iCur !== null ? { current_overall: iCur } : {}),
          target_overall: ieltsTarget,
          ...(parseNullableNum(ieltsL) !== null ? { listening: parseNullableNum(ieltsL)! } : {}),
          ...(parseNullableNum(ieltsR) !== null ? { reading: parseNullableNum(ieltsR)! } : {}),
          ...(parseNullableNum(ieltsW) !== null ? { writing: parseNullableNum(ieltsW)! } : {}),
          ...(parseNullableNum(ieltsS) !== null ? { speaking: parseNullableNum(ieltsS)! } : {}),
        };
      }
      if (activeTracks.includes('thptqg')) {
        const thBase = parseNullableNum(thptBaseline);
        const thCur = parseNullableNum(thptCurrent);
        if (thBase !== null) baselineScores.thptqg = thBase;
        if (thCur !== null) currentScores.thptqg = thCur;
        trackTargets.thptqg = {
          ...(thCur !== null ? { current_score: thCur } : {}),
          target_score: thptTarget,
        };
      }
      if (activeTracks.includes('communication')) {
        trackTargets.communication = {
          current_level: commLevel,
          target_goal: commGoal,
        };
      }

      const saved = await classTrackService.updateStudentTracksAndProfile(teacherId, {
        id: student?.id,
        name,
        pin_code: pinCode,
        current_listening: persistL,
        current_reading: persistR,
        target_score: toeicTarget,
        active_tracks: activeTracks,
        track_targets: trackTargets,
        baseline_scores: baselineScores,
        current_scores: currentScores,
        is_demo_account: isTestStudent,
        is_test_student: isTestStudent,
        isTestStudent,
      });

      await classTrackService.setStudentClasses(saved.id, selectedClassIds);
      await onSaved(saved);
      onNotify(
        student
          ? `Đã cập nhật hồ sơ đa mục tiêu của ${saved.name}.`
          : `Đã thêm học sinh ${saved.name} (PIN: ${saved.pin_code}).`,
        'success'
      );
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể lưu hồ sơ học sinh.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const activeClasses = classes.filter((c) => !c.is_archived);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        student
          ? `Hồ sơ & Lộ trình học: ${student.name}`
          : 'Thêm Học sinh & Lộ trình Đa mục tiêu'
      }
      subtitle="Học sinh có thể học song song nhiều mục tiêu (VD: IELTS + Giao tiếp) và tham gia nhiều lớp cùng lúc."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-fc-text mb-1">
              Họ tên học sinh *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Nguyễn Minh Anh"
              className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-fc-text mb-1">
              Mã PIN Hub *
            </label>
            <input
              type="text"
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value.toUpperCase())}
              placeholder="VD: 1234"
              className="w-full px-3 py-2 text-sm font-mono uppercase border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
              required
            />
          </div>
        </div>

        {/* Test Student Flag Toggle */}
        <div
          className={`p-3 rounded-xl border transition-colors ${
            isTestStudent
              ? 'bg-fc-selected border-fc-selected-border'
              : 'bg-[var(--fc-study-workspace)]/80 border-[var(--fc-ui-divider)]'
          }`}
        >
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={isTestStudent}
              onChange={(e) => setIsTestStudent(e.target.checked)}
              className="mt-0.5 rounded border-fc-control text-fc-primary focus:ring-fc-primary"
            />
            <div className="space-y-1 text-xs">
              <div className="flex flex-wrap items-center gap-1.5 font-bold text-[var(--fc-ui-text)]">
                <span className="px-1.5 py-0.5 rounded bg-[var(--fc-study-primary)] text-white text-[10px] font-extrabold">
                  [TEST]
                </span>
                <span>Đánh dấu là Tài khoản Học sinh Test (isTestStudent)</span>
              </div>
              <p className="text-[11px] text-[var(--fc-study-pending)] leading-relaxed">
                ⚠️ Chỉ bật cho tài khoản thử nghiệm riêng của Giáo viên. Học sinh Test mở được mọi đề không cần gán lớp, được loại khỏi thống kê lớp thật và có thể bị xóa sạch bài làm qua nút Reset.
              </p>
            </div>
          </label>
        </div>

        {/* Classes membership */}
        <div>
          <label className="block text-xs font-medium text-fc-text mb-1.5">
            Thuộc các lớp học ({selectedClassIds.length})
          </label>
          {activeClasses.length === 0 ? (
            <p className="text-xs text-fc-muted italic">
              Chưa tạo lớp nào (có thể tạo lớp ở nút "Quản lý Lớp").
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {activeClasses.map((cls) => {
                const checked = selectedClassIds.includes(cls.id);
                const opt = getClassColorOption(cls.color);
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => toggleClass(cls.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                      checked
                        ? `${opt.pillClass} ring-1 ring-fc-primary`
                        : 'bg-[var(--fc-study-workspace)] text-fc-muted border-[var(--fc-ui-divider)] hover:bg-fc-workspace'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-3.5 h-3.5" />
                    ) : (
                      <Square className="w-3.5 h-3.5 opacity-60" />
                    )}
                    {cls.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Active tracks */}
        <div>
          <label className="block text-xs font-medium text-fc-text mb-1.5">
            Mục tiêu đang theo học (chọn ít nhất 1)
          </label>
          <div className="flex flex-wrap gap-2">
            {ALL_STUDENT_TRACKS.map((tr) => {
              const active = activeTracks.includes(tr);
              const meta = TRACK_META[tr];
              return (
                <button
                  key={tr}
                  type="button"
                  onClick={() => toggleTrack(tr)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    active
                      ? `${meta.badgeClass} ring-1 ring-offset-1 ring-fc-primary`
                      : 'bg-white text-fc-muted border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Dynamic Goal Blocks */}
        <div className="space-y-3 pt-1">
          {activeTracks.includes('toeic') && (
            <div className="p-3 rounded-xl border border-fc-selected-border bg-fc-selected/50 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-fc-pressed">
                <Target className="w-3.5 h-3.5" />
                Mục tiêu TOEIC (Thang 990)
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-fc-muted mb-0.5">
                    Điểm đầu vào (Baseline)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={990}
                    step={5}
                    placeholder="Chưa test"
                    value={toeicBaseline}
                    onChange={(e) => setToeicBaseline(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-fc-selected-border rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-fc-muted mb-0.5">
                    Điểm hiện tại
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={990}
                    step={5}
                    placeholder="Chưa có"
                    value={toeicCurrent}
                    onChange={(e) => setToeicCurrent(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-fc-selected-border rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-fc-muted mb-0.5">
                    Điểm mục tiêu (Target)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={990}
                    step={5}
                    value={toeicTarget}
                    onChange={(e) => setToeicTarget(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-fc-selected-border rounded-lg tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-fc-selected-border">
                <div>
                  <label className="block text-[10.5px] text-fc-muted mb-0.5">
                    Listening hiện tại (tuỳ chọn)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={495}
                    step={5}
                    placeholder="0"
                    value={toeicL}
                    onChange={(e) => setToeicL(e.target.value)}
                    className="w-full px-2.5 py-1 text-xs bg-white border border-fc-selected-border/70 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] text-fc-muted mb-0.5">
                    Reading hiện tại (tuỳ chọn)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={495}
                    step={5}
                    placeholder="0"
                    value={toeicR}
                    onChange={(e) => setToeicR(e.target.value)}
                    className="w-full px-2.5 py-1 text-xs bg-white border border-fc-selected-border/70 rounded-lg tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTracks.includes('ielts') && (
            <div className="p-3 rounded-xl border border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)]/50 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--fc-study-error)]">
                <Target className="w-3.5 h-3.5" />
                Mục tiêu IELTS (Band 0.0 - 9.0)
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-fc-muted mb-0.5">
                    Điểm đầu vào (Baseline)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    placeholder="VD: 4.5"
                    value={ieltsBaseline}
                    onChange={(e) => setIeltsBaseline(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-[var(--fc-study-error)]/25 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-fc-muted mb-0.5">
                    Điểm hiện tại
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    placeholder="VD: 5.0"
                    value={ieltsCurrent}
                    onChange={(e) => setIeltsCurrent(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-[var(--fc-study-error)]/25 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-fc-muted mb-0.5">
                    Điểm mục tiêu (Target)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    value={ieltsTarget}
                    onChange={(e) => setIeltsTarget(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-[var(--fc-study-error)]/25 rounded-lg tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2 pt-1 border-t border-fc-error/30">
                <div>
                  <label className="block text-[10.5px] text-fc-muted mb-0.5">L</label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    placeholder="—"
                    value={ieltsL}
                    onChange={(e) => setIeltsL(e.target.value)}
                    className="w-full px-2 py-1 text-xs bg-white border border-[var(--fc-study-error)]/25 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] text-fc-muted mb-0.5">R</label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    placeholder="—"
                    value={ieltsR}
                    onChange={(e) => setIeltsR(e.target.value)}
                    className="w-full px-2 py-1 text-xs bg-white border border-[var(--fc-study-error)]/25 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] text-fc-muted mb-0.5">W</label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    placeholder="—"
                    value={ieltsW}
                    onChange={(e) => setIeltsW(e.target.value)}
                    className="w-full px-2 py-1 text-xs bg-white border border-[var(--fc-study-error)]/25 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] text-fc-muted mb-0.5">S</label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    placeholder="—"
                    value={ieltsS}
                    onChange={(e) => setIeltsS(e.target.value)}
                    className="w-full px-2 py-1 text-xs bg-white border border-[var(--fc-study-error)]/25 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTracks.includes('thptqg') && (
            <div className="p-3 rounded-xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]/50 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--fc-study-success-ink)]">
                <Target className="w-3.5 h-3.5" />
                Mục tiêu THPT Quốc gia (Thang 10)
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-fc-muted mb-0.5">
                    Điểm đầu vào (Baseline)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.25}
                    placeholder="Chưa có"
                    value={thptBaseline}
                    onChange={(e) => setThptBaseline(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-[var(--fc-study-success)]/25 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-fc-muted mb-0.5">
                    Điểm hiện tại
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.25}
                    placeholder="Chưa có"
                    value={thptCurrent}
                    onChange={(e) => setThptCurrent(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-[var(--fc-study-success)]/25 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-fc-muted mb-0.5">
                    Điểm mục tiêu (Target)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.25}
                    value={thptTarget}
                    onChange={(e) => setThptTarget(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-[var(--fc-study-success)]/25 rounded-lg tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTracks.includes('communication') && (
            <div className="p-3 rounded-xl border border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)]/50 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--fc-study-pending)]">
                <Target className="w-3.5 h-3.5" />
                Mục tiêu Giao tiếp / Phát âm
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-fc-muted mb-0.5">
                    Trình độ hiện tại
                  </label>
                  <input
                    type="text"
                    value={commLevel}
                    onChange={(e) => setCommLevel(e.target.value)}
                    placeholder="VD: A2 / B1"
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-[var(--fc-study-pending)]/25 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-fc-muted mb-0.5">
                    Mục tiêu đầu ra
                  </label>
                  <input
                    type="text"
                    value={commGoal}
                    onChange={(e) => setCommGoal(e.target.value)}
                    placeholder="VD: Phỏng vấn xin việc bằng tiếng Anh"
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-[var(--fc-study-pending)]/25 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-fc-divider">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-fc-text bg-white border border-[var(--fc-ui-divider)] rounded-lg hover:bg-[var(--fc-study-workspace)]"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--fc-study-primary)] rounded-lg hover:bg-[var(--fc-study-hover)] disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Đang lưu...' : 'Lưu hồ sơ học sinh'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
