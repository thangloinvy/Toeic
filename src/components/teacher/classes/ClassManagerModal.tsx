import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckSquare,
  Copy,
  Edit3,
  ExternalLink,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Users,
} from 'lucide-react';
import {
  ALL_STUDENT_TRACKS,
  CLASS_COLOR_OPTIONS,
  ClassMemberRecord,
  ClassRecord,
  StudentRecord,
  StudentTrackId,
  TRACK_META,
  getClassColorOption,
} from '../../../types';
import { classTrackService } from '../../../services/modules/classTrackService';
import { buildStudentHubLink } from '../../../utils/routing';
import { ConfirmModal } from '../../ui/ConfirmModal';
import { Modal } from '../../ui/Modal';

interface ClassManagerModalProps {
  open: boolean;
  onClose: () => void;
  teacherId: string;
  classes: ClassRecord[];
  classMembers: ClassMemberRecord[];
  students: StudentRecord[];
  onReloadWorkspace: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const PRIMARY_TRACK_OPTIONS: Array<{
  id: ClassRecord['primary_track'];
  label: string;
}> = [
  { id: 'toeic', label: 'TOEIC' },
  { id: 'ielts', label: 'IELTS' },
  { id: 'thptqg', label: 'THPT Quốc gia' },
  { id: 'communication', label: 'Giao tiếp' },
  { id: 'general', label: 'Đa mục tiêu / Tổng hợp' },
];

export const ClassManagerModal: React.FC<ClassManagerModalProps> = ({
  open,
  onClose,
  teacherId,
  classes,
  classMembers,
  students,
  onReloadWorkspace,
  onNotify,
}) => {
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [primaryTrack, setPrimaryTrack] = useState<ClassRecord['primary_track']>('toeic');
  const [supportedTracks, setSupportedTracks] = useState<StudentTrackId[]>(['toeic']);
  const [color, setColor] = useState('indigo');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [demoLoading, setDemoLoading] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<ClassRecord | null>(null);

  const realStudents = useMemo(
    () => students.filter((s) => !s.is_demo_account),
    [students]
  );
  const demoStudent = useMemo(
    () => students.find((s) => s.is_demo_account) ?? null,
    [students]
  );

  const startCreateNew = () => {
    setEditingClassId(null);
    setName('');
    setDescription('');
    setPrimaryTrack('toeic');
    setSupportedTracks(['toeic']);
    setColor('indigo');
    setSelectedStudentIds([]);
  };

  const startEditClass = (cls: ClassRecord) => {
    setEditingClassId(cls.id);
    setName(cls.name);
    setDescription(cls.description ?? '');
    setPrimaryTrack(cls.primary_track);
    setSupportedTracks(
      cls.supported_tracks.length > 0 ? cls.supported_tracks : ['toeic']
    );
    setColor(cls.color || 'indigo');
    const memberIds = classMembers
      .filter((m) => m.class_id === cls.id)
      .map((m) => m.student_id);
    setSelectedStudentIds(memberIds);
  };

  useEffect(() => {
    if (open && !editingClassId && classes.length > 0 && !name) {
      // Keep fresh form unless user picks a class
    }
  }, [open, editingClassId, classes.length, name]);

  const toggleSupportedTrack = (track: StudentTrackId) => {
    setSupportedTracks((prev) =>
      prev.includes(track) ? prev.filter((t) => t !== track) : [...prev, track]
    );
  };

  const toggleMember = (studentId: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(studentId)
        ? prev.filter((id) => id !== studentId)
        : [...prev, studentId]
    );
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('Vui lòng nhập tên lớp học.', 'error');
      return;
    }
    setSaving(true);
    try {
      const tracksToSave: StudentTrackId[] =
        supportedTracks.length > 0
          ? supportedTracks
          : primaryTrack === 'general'
          ? ['toeic']
          : [primaryTrack];
      const saved = await classTrackService.upsertClass(teacherId, {
        id: editingClassId ?? undefined,
        name,
        description,
        primary_track: primaryTrack,
        supported_tracks: tracksToSave,
        color,
      });
      await classTrackService.setClassMembers(saved.id, selectedStudentIds);
      await onReloadWorkspace();
      onNotify(
        editingClassId
          ? `Đã cập nhật lớp "${saved.name}".`
          : `Đã tạo lớp "${saved.name}" (${selectedStudentIds.length} học sinh).`,
        'success'
      );
      if (!editingClassId) {
        startCreateNew();
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể lưu lớp học.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    try {
      await classTrackService.archiveClass(
        archiveTarget.id,
        !archiveTarget.is_archived
      );
      await onReloadWorkspace();
      onNotify(
        archiveTarget.is_archived
          ? `Đã khôi phục lớp "${archiveTarget.name}".`
          : `Đã lưu trữ lớp "${archiveTarget.name}".`,
        'success'
      );
      setArchiveTarget(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể đổi trạng thái lớp.',
        'error'
      );
    }
  };

  const handleCreateOrOpenDemo = async () => {
    setDemoLoading(true);
    try {
      const stu = await classTrackService.createOrGetDemoStudent(teacherId);
      await onReloadWorkspace();
      const hubUrl = buildStudentHubLink();
      window.open(hubUrl, '_blank', 'noopener,noreferrer');
      onNotify(
        `Đã mở Cổng Học sinh — đăng nhập bằng mã PIN Thử nghiệm: ${stu.pin_code}`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể tạo HS Thử nghiệm.',
        'error'
      );
    } finally {
      setDemoLoading(false);
    }
  };

  const handleCopyDemoPin = async () => {
    if (!demoStudent) return;
    try {
      await navigator.clipboard.writeText(demoStudent.pin_code);
      onNotify(`Đã copy mã PIN Thử nghiệm: ${demoStudent.pin_code}`, 'success');
    } catch {
      onNotify(`Mã PIN Thử nghiệm là: ${demoStudent.pin_code}`, 'info');
    }
  };

  const handleConfirmResetDemo = async () => {
    if (!demoStudent) return;
    setDemoLoading(true);
    try {
      const res = await classTrackService.resetDemoStudentHistory(demoStudent.id);
      await onReloadWorkspace();
      setConfirmResetOpen(false);
      onNotify(
        `Đã dọn sạch tài khoản Demo: ${res.deleted_submissions} bài nộp, ${res.deleted_error_bank} lỗi, ${res.deleted_games} game, ${res.deleted_reading} bài đọc.`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể reset tài khoản Demo.',
        'error'
      );
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Quản lý Lớp học & Tài khoản Học sinh Thử nghiệm"
        subtitle="Tổ chức nhiều lớp học (TOEIC, IELTS, THPT QG, Giao tiếp) và gán học sinh vào nhiều lớp song song."
        maxWidthClass="max-w-5xl"
      >
        <div className="space-y-5">
          {/* Dedicated Demo Student Account Card */}
          <div className="bg-violet-50 border border-violet-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-700" />
                <span className="text-sm font-semibold text-violet-950">
                  Tài khoản Học sinh Thử nghiệm (Demo thật trên Supabase)
                </span>
                {demoStudent && (
                  <span className="px-2 py-0.5 text-[11px] font-mono font-bold bg-white text-violet-800 border border-violet-300 rounded">
                    PIN: {demoStudent.pin_code}
                  </span>
                )}
              </div>
              <p className="text-xs text-violet-800">
                Dùng để giáo viên đóng vai học sinh làm bài, chơi game từ vựng, kiểm tra lộ trình đa mục tiêu trên DB thật mà <strong>không làm sai lệch thống kê lớp thật</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {demoStudent && (
                <button
                  type="button"
                  onClick={handleCopyDemoPin}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white text-violet-800 border border-violet-200 hover:bg-violet-100"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy PIN
                </button>
              )}
              <button
                type="button"
                disabled={demoLoading}
                onClick={handleCreateOrOpenDemo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-violet-700 text-white hover:bg-violet-800 disabled:opacity-50"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {demoStudent ? 'Mở Cổng HS Thử nghiệm' : 'Tạo & Mở HS Thử nghiệm'}
              </button>
              {demoStudent && (
                <button
                  type="button"
                  disabled={demoLoading}
                  onClick={() => setConfirmResetOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset sạch dữ liệu Demo
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Class list */}
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Danh sách lớp ({classes.length})
                </h4>
                <button
                  type="button"
                  onClick={startCreateNew}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tạo lớp mới
                </button>
              </div>

              {classes.length === 0 ? (
                <div className="p-6 border border-dashed border-slate-200 rounded-xl text-center text-xs text-slate-500">
                  Chưa có lớp nào. Điền thông tin ở khung bên phải để tạo lớp đầu tiên.
                </div>
              ) : (
                <div className="space-y-2 max-h-[380px] overflow-y-auto clean-scroll pr-1">
                  {classes.map((cls) => {
                    const colorOpt = getClassColorOption(cls.color);
                    const memberCount = classMembers.filter(
                      (m) =>
                        m.class_id === cls.id &&
                        realStudents.some((s) => s.id === m.student_id)
                    ).length;
                    const isEditing = editingClassId === cls.id;
                    return (
                      <div
                        key={cls.id}
                        className={`p-3 rounded-xl border transition-colors ${
                          isEditing
                            ? 'border-indigo-500 bg-indigo-50/40'
                            : cls.is_archived
                            ? 'border-slate-200 bg-slate-50 opacity-70'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorOpt.dotClass}`}
                              />
                              <span className="text-sm font-semibold text-slate-900 truncate">
                                {cls.name}
                              </span>
                              {cls.is_archived && (
                                <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-200 text-slate-700">
                                  Lưu trữ
                                </span>
                              )}
                            </div>
                            {cls.description && (
                              <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                                {cls.description}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-1 mt-2">
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                                <Users className="w-3 h-3" />
                                {memberCount} HS
                              </span>
                              {cls.supported_tracks.map((tr) => {
                                const meta = TRACK_META[tr];
                                return (
                                  <span
                                    key={tr}
                                    className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${meta.badgeClass}`}
                                  >
                                    {meta.shortLabel}
                                  </span>
                                );
                              })}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditClass(cls)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50"
                              title="Chỉnh sửa lớp & danh sách học sinh"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setArchiveTarget(cls)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-700 hover:bg-amber-50"
                              title={cls.is_archived ? 'Khôi phục lớp' : 'Lưu trữ lớp'}
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Create / Edit class form */}
            <form
              onSubmit={handleSaveClass}
              className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900">
                  {editingClassId ? 'Chỉnh sửa lớp học' : 'Tạo lớp học mới'}
                </h4>
                {editingClassId && (
                  <button
                    type="button"
                    onClick={startCreateNew}
                    className="text-xs text-slate-500 hover:text-slate-800 underline"
                  >
                    Chuyển sang tạo mới
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tên lớp học *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="VD: Lớp TOEIC 650 Tối 2-4-6"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mục tiêu chính
                  </label>
                  <select
                    value={primaryTrack}
                    onChange={(e) => {
                      const val = e.target.value as ClassRecord['primary_track'];
                      setPrimaryTrack(val);
                      if (val !== 'general' && !supportedTracks.includes(val)) {
                        setSupportedTracks((prev) => [...prev, val]);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {PRIMARY_TRACK_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mô tả ngắn (lịch học, trình độ)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="VD: 19h30 - 21h00 | Nền tảng + Luyện đề ETS"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Các chương trình học trong lớp
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_STUDENT_TRACKS.map((tr) => {
                      const checked = supportedTracks.includes(tr);
                      const meta = TRACK_META[tr];
                      return (
                        <button
                          key={tr}
                          type="button"
                          onClick={() => toggleSupportedTrack(tr)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                            checked
                              ? `${meta.badgeClass} ring-1 ring-offset-1 ring-indigo-300`
                              : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {checked ? '✓ ' : ''}
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Màu nhận diện
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {CLASS_COLOR_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setColor(opt.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border ${
                          color === opt.id
                            ? `${opt.pillClass} ring-2 ring-indigo-400 font-semibold`
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full ${opt.dotClass}`} />
                        {opt.label.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    Thành viên lớp ({selectedStudentIds.length}/{realStudents.length} HS thật)
                  </label>
                  <div className="flex gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSelectedStudentIds(realStudents.map((s) => s.id))}
                      className="text-indigo-600 hover:underline"
                    >
                      Chọn tất cả
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedStudentIds([])}
                      className="text-slate-500 hover:underline"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[150px] overflow-y-auto clean-scroll bg-white border border-slate-200 rounded-lg p-2">
                  {realStudents.length === 0 ? (
                    <p className="text-xs text-slate-400 p-2 col-span-2">
                      Chưa có học sinh nào.
                    </p>
                  ) : (
                    realStudents.map((stu) => {
                      const checked = selectedStudentIds.includes(stu.id);
                      return (
                        <button
                          key={stu.id}
                          type="button"
                          onClick={() => toggleMember(stu.id)}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-xs border transition-colors ${
                            checked
                              ? 'bg-indigo-50 border-indigo-300 text-indigo-900 font-medium'
                              : 'bg-slate-50 border-transparent text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            {checked ? (
                              <CheckSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <span className="truncate">{stu.name}</span>
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 ml-1">
                            {stu.pin_code}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving
                    ? 'Đang lưu...'
                    : editingClassId
                    ? 'Lưu thay đổi lớp'
                    : 'Tạo lớp học'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={confirmResetOpen}
        title="Reset toàn bộ dữ liệu Học sinh Thử nghiệm?"
        message="Thao tác này chỉ xóa bài nộp, lỗi Error Bank, điểm game từ vựng và bài đọc của riêng tài khoản Thử nghiệm (Demo). Dữ liệu của tất cả học sinh thật được giữ nguyên 100%."
        confirmLabel={demoLoading ? 'Đang xóa...' : 'Xóa sạch dữ liệu Demo'}
        onConfirm={handleConfirmResetDemo}
        onCancel={() => setConfirmResetOpen(false)}
      />

      <ConfirmModal
        open={Boolean(archiveTarget)}
        title={
          archiveTarget?.is_archived ? 'Khôi phục lớp học?' : 'Lưu trữ lớp học?'
        }
        message={
          archiveTarget?.is_archived
            ? `Lớp "${archiveTarget?.name}" sẽ xuất hiện lại trên thanh lọc lớp.`
            : `Lớp "${archiveTarget?.name}" sẽ được ẩn khỏi thanh lọc nhanh (không xóa học sinh hay bài nộp cũ).`
        }
        confirmLabel={archiveTarget?.is_archived ? 'Khôi phục' : 'Lưu trữ'}
        variant="primary"
        onConfirm={handleConfirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />
    </>
  );
};
