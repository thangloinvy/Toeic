import React, { useEffect, useState } from 'react';
import { CalendarCheck2, Minus, Plus, Settings2, Trophy } from 'lucide-react';
import { DEFAULT_ROADMAP_CONFIG } from '../constants/milestoneConfig';
import {
  AddStudentScoreCheckpointInput,
  ProgressCalculationResult,
  StudentRecord,
  StudentRoadmapConfigInput,
  StudentScoreCheckpointType,
} from '../types';
import { Modal } from './ui/Modal';

interface UpdateMilestoneModalProps {
  open: boolean;
  initialTab: 'session' | 'config';
  student: StudentRecord;
  progress: ProgressCalculationResult;
  onClose: () => void;
  onSaveSessionOnly: (completedSessions: number) => Promise<void>;
  onSaveCheckpoint: (payload: AddStudentScoreCheckpointInput) => Promise<void>;
  onSaveConfig: (config: StudentRoadmapConfigInput) => Promise<void>;
}

const CHECKPOINT_TYPE_OPTIONS: Array<{
  value: StudentScoreCheckpointType;
  label: string;
  defaultTitle: string;
}> = [
  { value: 'mini_test', label: 'Mini-test', defaultTitle: 'Mini-test theo dõi mốc' },
  { value: 'half_test', label: 'Half-test 100 câu', defaultTitle: 'Half-test 100 câu' },
  { value: 'full_test', label: 'Full Test 200 câu', defaultTitle: 'Full Test 200 câu' },
  { value: 'teacher_eval', label: 'Đánh giá GV', defaultTitle: 'Đánh giá tiến độ của Giáo viên' },
  { value: 'baseline', label: 'Đầu vào (Baseline)', defaultTitle: 'Đánh giá Đầu vào' },
];

function clampScore(v: number): number {
  if (!Number.isFinite(v)) return 5;
  return Math.max(5, Math.min(495, Math.round(v)));
}

export const UpdateMilestoneModal: React.FC<UpdateMilestoneModalProps> = ({
  open,
  initialTab,
  student,
  progress,
  onClose,
  onSaveSessionOnly,
  onSaveCheckpoint,
  onSaveConfig,
}) => {
  const profile = progress.summary.student_profile;

  const [tab, setTab] = useState<'session' | 'config'>(initialTab);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Tab 1 state: Ghi nhận buổi học & Checkpoint điểm mới
  const [completedSessions, setCompletedSessions] = useState<number>(profile.completed_sessions);
  const [includeCheckpoint, setIncludeCheckpoint] = useState<boolean>(false);
  const [checkpointType, setCheckpointType] = useState<StudentScoreCheckpointType>('mini_test');
  const [title, setTitle] = useState<string>('Mini-test theo dõi mốc');
  const [listeningScore, setListeningScore] = useState<number>(
    profile.current_listening || profile.baseline_listening
  );
  const [readingScore, setReadingScore] = useState<number>(
    profile.current_reading || profile.baseline_reading
  );
  const [luckyGuessRate, setLuckyGuessRate] = useState<string>('');
  const [syncCurrentScore, setSyncCurrentScore] = useState<boolean>(true);
  const [note, setNote] = useState<string>('');

  // Tab 2 state: Cài đặt Mục tiêu
  const [baselineL, setBaselineL] = useState<number>(profile.baseline_listening);
  const [baselineR, setBaselineR] = useState<number>(profile.baseline_reading);
  const [targetScore, setTargetScore] = useState<number>(profile.target_score);
  const [bufferScore, setBufferScore] = useState<number>(profile.buffer_target_score);
  const [targetL, setTargetL] = useState<number>(profile.target_listening);
  const [targetR, setTargetR] = useState<number>(profile.target_reading);
  const [totalSessions, setTotalSessions] = useState<number>(profile.total_sessions);
  const [vocabGoal, setVocabGoal] = useState<number>(profile.vocab_goal_count);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setErrorMsg(null);
    setSaving(false);

    setCompletedSessions(profile.completed_sessions);
    setIncludeCheckpoint(false);
    setCheckpointType('mini_test');
    setTitle(`Mini-test Buổi ${Math.max(1, profile.completed_sessions)}`);
    setListeningScore(
      Math.max(5, profile.current_listening || profile.baseline_listening || DEFAULT_ROADMAP_CONFIG.baseline_listening)
    );
    setReadingScore(
      Math.max(5, profile.current_reading || profile.baseline_reading || DEFAULT_ROADMAP_CONFIG.baseline_reading)
    );
    setLuckyGuessRate('');
    setSyncCurrentScore(true);
    setNote('');

    setBaselineL(profile.baseline_listening);
    setBaselineR(profile.baseline_reading);
    setTargetScore(profile.target_score);
    setBufferScore(profile.buffer_target_score);
    setTargetL(profile.target_listening);
    setTargetR(profile.target_reading);
    setTotalSessions(profile.total_sessions);
    setVocabGoal(profile.vocab_goal_count);
  }, [open, initialTab, student.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleTypeChange = (nextType: StudentScoreCheckpointType) => {
    setCheckpointType(nextType);
    const meta = CHECKPOINT_TYPE_OPTIONS.find((o) => o.value === nextType);
    if (meta) {
      setTitle(
        nextType === 'baseline'
          ? meta.defaultTitle
          : `${meta.defaultTitle} · Buổi ${Math.max(1, completedSessions)}`
      );
    }
  };

  const handleSubmitSessionTab = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      if (includeCheckpoint) {
        const l = clampScore(listeningScore);
        const r = clampScore(readingScore);
        const luckyNum = luckyGuessRate.trim() !== '' ? Number(luckyGuessRate) : null;
        if (luckyNum !== null && (!Number.isFinite(luckyNum) || luckyNum < 0 || luckyNum > 100)) {
          throw new Error('Tỷ lệ khoanh đại phải nằm trong khoảng 0–100%.');
        }
        await onSaveCheckpoint({
          checkpoint_type: checkpointType,
          session_number: completedSessions,
          title: title.trim() || `Checkpoint Buổi ${completedSessions}`,
          listening_score: l,
          reading_score: r,
          lucky_guess_rate: luckyNum,
          is_official_full_test: checkpointType === 'full_test',
          note: note.trim() || null,
          sync_current_score: syncCurrentScore,
          completed_sessions: completedSessions,
        });
      } else {
        await onSaveSessionOnly(Math.max(0, Math.round(completedSessions)));
      }
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu cập nhật lộ trình.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitConfigTab = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const cleanBaselineL = clampScore(baselineL);
      const cleanBaselineR = clampScore(baselineR);
      const cleanTarget = Math.max(200, Math.min(990, Math.round(targetScore || 600)));
      const cleanBuffer = Math.max(cleanTarget, Math.min(990, Math.round(bufferScore || cleanTarget + 50)));
      await onSaveConfig({
        baseline_listening: cleanBaselineL,
        baseline_reading: cleanBaselineR,
        target_score: cleanTarget,
        buffer_target_score: cleanBuffer,
        target_listening: clampScore(targetL),
        target_reading: clampScore(targetR),
        total_sessions: Math.max(1, Math.min(200, Math.round(totalSessions || 30))),
        vocab_goal_count: Math.max(50, Math.min(2000, Math.round(vocabGoal || 200))),
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu cài đặt mục tiêu.');
    } finally {
      setSaving(false);
    }
  };

  const liveSumScore = clampScore(listeningScore) + clampScore(readingScore);
  const liveBaselineTotal = clampScore(baselineL) + clampScore(baselineR);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Cập nhật Lộ trình · ${student.name}`}
      subtitle="Ghi nhận nhanh số buổi học, điểm kiểm tra chốt mốc hoặc điều chỉnh cấu hình mục tiêu."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {/* Tabs chuyển nhanh */}
        <div className="inline-flex rounded-xl bg-fc-workspace p-1 w-full">
          <button
            type="button"
            onClick={() => {
              setTab('session');
              setErrorMsg(null);
            }}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
              tab === 'session'
                ? 'bg-white text-fc-hover shadow-sm'
                : 'text-fc-muted hover:text-fc-text'
            }`}
          >
            <CalendarCheck2 className="w-3.5 h-3.5" />
            Ghi nhận Buổi học & Điểm Mốc
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('config');
              setErrorMsg(null);
            }}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
              tab === 'config'
                ? 'bg-white text-fc-hover shadow-sm'
                : 'text-fc-muted hover:text-fc-text'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Cài đặt Mục tiêu
          </button>
        </div>

        {errorMsg ? (
          <div className="rounded-xl border border-fc-error/30 bg-fc-error-bg px-3.5 py-2.5 text-xs text-fc-error">
            {errorMsg}
          </div>
        ) : null}

        {tab === 'session' ? (
          <form onSubmit={handleSubmitSessionTab} className="space-y-4">
            {/* Bộ đếm nhanh số buổi đã hoàn thành */}
            <div className="rounded-xl border border-fc-divider bg-fc-workspace/70 p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-fc-muted">
                  Số buổi đã hoàn thành
                </p>
                <p className="text-sm text-fc-text mt-0.5">
                  Tổng lộ trình: <span className="font-semibold">{profile.total_sessions} buổi</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCompletedSessions((c) => Math.max(0, c - 1))}
                  className="w-9 h-9 rounded-lg border border-fc-divider bg-white text-fc-text hover:bg-fc-workspace inline-flex items-center justify-center transition-colors"
                  aria-label="Giảm 1 buổi"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={completedSessions}
                  onChange={(e) => setCompletedSessions(Math.max(0, Number(e.target.value) || 0))}
                  className="w-16 text-center rounded-lg border border-fc-divider bg-white px-2 py-1.5 text-base font-bold text-fc-text"
                />
                <button
                  type="button"
                  onClick={() => setCompletedSessions((c) => Math.min(200, c + 1))}
                  className="w-9 h-9 rounded-lg border border-fc-selected-border bg-fc-selected text-fc-hover hover:bg-fc-selected inline-flex items-center justify-center transition-colors"
                  aria-label="Tăng 1 buổi"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Toggle ghi nhận điểm kiểm tra mốc mới */}
            <div className="rounded-xl border border-fc-divider p-4 space-y-3">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-fc-pending" />
                  <span className="text-sm font-semibold text-fc-text">
                    Ghi nhận điểm kiểm tra mốc mới
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={includeCheckpoint}
                  onChange={(e) => setIncludeCheckpoint(e.target.checked)}
                  className="h-4 w-4 rounded border-fc-control text-fc-primary focus:ring-fc-primary"
                />
              </label>

              {includeCheckpoint ? (
                <div className="pt-2 border-t border-fc-divider space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-fc-muted mb-1">
                        Loại bài kiểm tra
                      </label>
                      <select
                        value={checkpointType}
                        onChange={(e) => handleTypeChange(e.target.value as StudentScoreCheckpointType)}
                        className="w-full rounded-lg border border-fc-divider bg-white px-3 py-2 text-sm text-fc-text"
                      >
                        {CHECKPOINT_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-fc-muted mb-1">
                        Tên mốc kiểm tra
                      </label>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="VD: Mini-test Buổi 6"
                        className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm text-fc-text"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="block text-xs font-semibold text-fc-muted mb-1">
                        Listening (5–495)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={495}
                        step={5}
                        value={listeningScore}
                        onChange={(e) => setListeningScore(Number(e.target.value))}
                        className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm font-semibold text-fc-text"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-fc-muted mb-1">
                        Reading (5–495)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={495}
                        step={5}
                        value={readingScore}
                        onChange={(e) => setReadingScore(Number(e.target.value))}
                        className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm font-semibold text-fc-text"
                      />
                    </div>
                    <div className="rounded-lg bg-fc-selected border border-fc-selected-border px-3 py-2 text-center">
                      <span className="block text-[10px] font-semibold uppercase text-fc-primary">
                        Tổng điểm
                      </span>
                      <span className="text-base font-extrabold text-fc-pressed">
                        {liveSumScore}đ
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-fc-muted mb-1">
                        Tỷ lệ khoanh đại % (tùy chọn)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        value={luckyGuessRate}
                        onChange={(e) => setLuckyGuessRate(e.target.value)}
                        placeholder="VD: 8.5"
                        className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm text-fc-text"
                      />
                    </div>
                    <div className="flex items-end pb-1">
                      <label className="flex items-center gap-2 text-xs font-medium text-fc-text cursor-pointer">
                        <input
                          type="checkbox"
                          checked={syncCurrentScore}
                          onChange={(e) => setSyncCurrentScore(e.target.checked)}
                          className="h-4 w-4 rounded border-fc-control text-fc-primary"
                        />
                        Cập nhật luôn điểm hiện tại của học sinh
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-fc-muted mb-1">
                      Ghi chú ngắn (tùy chọn)
                    </label>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="VD: Vượt ngưỡng Part 2, cần giữ Part 5 ≤ 28s"
                      className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm text-fc-text"
                    />
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-fc-text bg-white border border-fc-divider rounded-xl hover:bg-fc-workspace"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-semibold text-white bg-fc-primary rounded-xl hover:bg-fc-hover disabled:opacity-60"
              >
                {saving
                  ? 'Đang lưu...'
                  : includeCheckpoint
                  ? 'Lưu Buổi học & Điểm Mốc'
                  : 'Cập nhật Số buổi'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitConfigTab} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-fc-muted mb-1">
                  Đầu vào Listening
                </label>
                <input
                  type="number"
                  min={5}
                  max={495}
                  step={5}
                  value={baselineL}
                  onChange={(e) => setBaselineL(Number(e.target.value))}
                  className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-fc-muted mb-1">
                  Đầu vào Reading
                </label>
                <input
                  type="number"
                  min={5}
                  max={495}
                  step={5}
                  value={baselineR}
                  onChange={(e) => setBaselineR(Number(e.target.value))}
                  className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div className="rounded-lg bg-fc-workspace border border-fc-divider px-3 py-2 text-center">
                <span className="block text-[10px] font-semibold uppercase text-fc-muted">
                  Tổng Baseline
                </span>
                <span className="text-base font-bold text-fc-text">{liveBaselineTotal}đ</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-fc-muted mb-1">
                  Mục tiêu thi (Target)
                </label>
                <input
                  type="number"
                  min={200}
                  max={990}
                  step={5}
                  value={targetScore}
                  onChange={(e) => setTargetScore(Number(e.target.value))}
                  className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-fc-muted mb-1">
                  Vùng đệm an toàn
                </label>
                <input
                  type="number"
                  min={200}
                  max={990}
                  step={5}
                  value={bufferScore}
                  onChange={(e) => setBufferScore(Number(e.target.value))}
                  className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm font-semibold text-fc-hover"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-fc-muted mb-1">
                  Đích Listening
                </label>
                <input
                  type="number"
                  min={5}
                  max={495}
                  step={5}
                  value={targetL}
                  onChange={(e) => setTargetL(Number(e.target.value))}
                  className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-fc-muted mb-1">
                  Đích Reading
                </label>
                <input
                  type="number"
                  min={5}
                  max={495}
                  step={5}
                  value={targetR}
                  onChange={(e) => setTargetR(Number(e.target.value))}
                  className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm font-semibold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-fc-muted mb-1">
                  Tổng số buổi lộ trình
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={totalSessions}
                  onChange={(e) => setTotalSessions(Number(e.target.value))}
                  className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-fc-muted mb-1">
                  Mục tiêu từ vựng SRS (từ)
                </label>
                <input
                  type="number"
                  min={50}
                  max={2000}
                  step={10}
                  value={vocabGoal}
                  onChange={(e) => setVocabGoal(Number(e.target.value))}
                  className="w-full rounded-lg border border-fc-divider px-3 py-2 text-sm font-semibold"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-fc-text bg-white border border-fc-divider rounded-xl hover:bg-fc-workspace"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-semibold text-white bg-fc-primary rounded-xl hover:bg-fc-hover disabled:opacity-60"
              >
                {saving ? 'Đang lưu...' : 'Lưu Cài đặt Mục tiêu'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
