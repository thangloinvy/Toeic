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
} from '../../../types';
import { classTrackService } from '../../../services/modules/classTrackService';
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

  // Track-specific goals
  const [toeicL, setToeicL] = useState(250);
  const [toeicR, setToeicR] = useState(200);
  const [toeicTarget, setToeicTarget] = useState(650);

  const [ieltsCurrent, setIeltsCurrent] = useState(5.0);
  const [ieltsTarget, setIeltsTarget] = useState(6.5);
  const [ieltsL, setIeltsL] = useState(5.5);
  const [ieltsR, setIeltsR] = useState(5.5);
  const [ieltsW, setIeltsW] = useState(5.0);
  const [ieltsS, setIeltsS] = useState(5.0);

  const [thptCurrent, setThptCurrent] = useState(6.5);
  const [thptTarget, setThptTarget] = useState(8.5);

  const [commLevel, setCommLevel] = useState('A2 (Cơ bản)');
  const [commGoal, setCommGoal] = useState('Phản xạ giao tiếp công sở');

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (student) {
      setName(student.name);
      setPinCode(student.pin_code);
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
      setToeicL(tt.toeic?.current_l ?? student.current_listening ?? 250);
      setToeicR(tt.toeic?.current_r ?? student.current_reading ?? 200);
      setToeicTarget(tt.toeic?.target ?? student.target_score ?? 650);

      setIeltsCurrent(tt.ielts?.current_overall ?? 5.0);
      setIeltsTarget(tt.ielts?.target_overall ?? 6.5);
      setIeltsL(tt.ielts?.listening ?? 5.5);
      setIeltsR(tt.ielts?.reading ?? 5.5);
      setIeltsW(tt.ielts?.writing ?? 5.0);
      setIeltsS(tt.ielts?.speaking ?? 5.0);

      setThptCurrent(tt.thptqg?.current_score ?? 6.5);
      setThptTarget(tt.thptqg?.target_score ?? 8.5);

      setCommLevel(tt.communication?.current_level ?? 'A2 (Cơ bản)');
      setCommGoal(tt.communication?.target_goal ?? 'Phản xạ giao tiếp công sở');
    } else {
      setName('');
      setPinCode(String(Math.floor(1000 + Math.random() * 9000)));
      setActiveTracks(['toeic']);
      setSelectedClassIds([]);
      setToeicL(250);
      setToeicR(200);
      setToeicTarget(650);
      setIeltsCurrent(5.0);
      setIeltsTarget(6.5);
      setIeltsL(5.5);
      setIeltsR(5.5);
      setIeltsW(5.0);
      setIeltsS(5.0);
      setThptCurrent(6.5);
      setThptTarget(8.5);
      setCommLevel('A2 (Cơ bản)');
      setCommGoal('Phản xạ giao tiếp công sở');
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
      const trackTargets: TrackTargets = {};
      if (activeTracks.includes('toeic')) {
        trackTargets.toeic = {
          current_l: toeicL,
          current_r: toeicR,
          target: toeicTarget,
        };
      }
      if (activeTracks.includes('ielts')) {
        trackTargets.ielts = {
          current_overall: ieltsCurrent,
          target_overall: ieltsTarget,
          listening: ieltsL,
          reading: ieltsR,
          writing: ieltsW,
          speaking: ieltsS,
        };
      }
      if (activeTracks.includes('thptqg')) {
        trackTargets.thptqg = {
          current_score: thptCurrent,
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
        current_listening: toeicL,
        current_reading: toeicR,
        target_score: toeicTarget,
        active_tracks: activeTracks,
        track_targets: trackTargets,
        is_demo_account: student?.is_demo_account ?? false,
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
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Họ tên học sinh *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Nguyễn Minh Anh"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mã PIN Hub *
            </label>
            <input
              type="text"
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value.toUpperCase())}
              placeholder="VD: 1234"
              className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              required
            />
          </div>
        </div>

        {/* Classes membership */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Thuộc các lớp học ({selectedClassIds.length})
          </label>
          {activeClasses.length === 0 ? (
            <p className="text-xs text-slate-400 italic">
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
                        ? `${opt.pillClass} ring-1 ring-indigo-400`
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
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
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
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
                      ? `${meta.badgeClass} ring-1 ring-offset-1 ring-indigo-400`
                      : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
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
            <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/50 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
                <Target className="w-3.5 h-3.5" />
                Mục tiêu TOEIC (Thang 990)
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">
                    Listening hiện tại
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={495}
                    step={5}
                    value={toeicL}
                    onChange={(e) => setToeicL(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-blue-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">
                    Reading hiện tại
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={495}
                    step={5}
                    value={toeicR}
                    onChange={(e) => setToeicR(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-blue-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">
                    Mục tiêu tổng
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={990}
                    step={5}
                    value={toeicTarget}
                    onChange={(e) => setToeicTarget(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-blue-200 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTracks.includes('ielts') && (
            <div className="p-3 rounded-xl border border-rose-200 bg-rose-50/50 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-900">
                <Target className="w-3.5 h-3.5" />
                Mục tiêu IELTS (Band 0.0 - 9.0)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">
                    Hiện tại
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    value={ieltsCurrent}
                    onChange={(e) => setIeltsCurrent(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1.5 text-sm bg-white border border-rose-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">
                    Target
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    value={ieltsTarget}
                    onChange={(e) => setIeltsTarget(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1.5 text-sm bg-white border border-rose-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">L</label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    value={ieltsL}
                    onChange={(e) => setIeltsL(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1.5 text-sm bg-white border border-rose-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">R</label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    value={ieltsR}
                    onChange={(e) => setIeltsR(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1.5 text-sm bg-white border border-rose-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">W</label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    value={ieltsW}
                    onChange={(e) => setIeltsW(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1.5 text-sm bg-white border border-rose-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">S</label>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    step={0.5}
                    value={ieltsS}
                    onChange={(e) => setIeltsS(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1.5 text-sm bg-white border border-rose-200 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTracks.includes('thptqg') && (
            <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                <Target className="w-3.5 h-3.5" />
                Mục tiêu THPT Quốc gia (Thang 10)
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">
                    Điểm hiện tại
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.2}
                    value={thptCurrent}
                    onChange={(e) => setThptCurrent(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-emerald-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">
                    Điểm mục tiêu
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.2}
                    value={thptTarget}
                    onChange={(e) => setThptTarget(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-emerald-200 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTracks.includes('communication') && (
            <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                <Target className="w-3.5 h-3.5" />
                Mục tiêu Giao tiếp / Phát âm
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">
                    Trình độ hiện tại
                  </label>
                  <input
                    type="text"
                    value={commLevel}
                    onChange={(e) => setCommLevel(e.target.value)}
                    placeholder="VD: A2 / B1"
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-amber-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-0.5">
                    Mục tiêu đầu ra
                  </label>
                  <input
                    type="text"
                    value={commGoal}
                    onChange={(e) => setCommGoal(e.target.value)}
                    placeholder="VD: Phỏng vấn xin việc bằng tiếng Anh"
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-amber-200 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Đang lưu...' : 'Lưu hồ sơ học sinh'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
