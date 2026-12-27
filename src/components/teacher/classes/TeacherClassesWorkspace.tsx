import type { ProgressSource, OpenStudentProgress } from '../inbox/useClassProgress';
import { StudentProgressShortcut } from './StudentProgressShortcut';
import '../teacherContextWorkbench.css';
import { matchesProgressTrack } from '../../../utils/classProgressMatrix';
import { normalizeInboxSearchText } from '../../../utils/inboxClassifier';
import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  BarChart3,
  CheckSquare,
  Copy,
  Edit3,
  KeyRound,
  Plus,
  RotateCcw,
  Save,
  Search,
  Square,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  ALL_STUDENT_TRACKS,
  AssignmentTrack,
  CLASS_COLOR_OPTIONS,
  ClassMemberRecord,
  ClassRecord,
  StudentRecord,
  StudentTrackId,
  TRACK_META,
  TrackTargets,
  WorkspaceSnapshot,
  getClassColorOption,
  isTestStudentAccount,
} from '../../../types';
import {
  buildClassRosterZaloMessage,
  classTrackService,
  generateUniquePin,
} from '../../../services/modules/classTrackService';
import { ConfirmModal } from '../../ui/ConfirmModal';
import { Modal } from '../../ui/Modal';
import { FilteredEmptyBanner } from '../layout/FilteredEmptyBanner';
import { StudentTrackProfileModal } from './StudentTrackProfileModal';
import { TestStudentControlCard } from './TestStudentControlCard';
import { VisitActivityPanel, VisitChip, useTeacherVisitSummary } from './VisitActivityPanel';
import { buildStudentTrackGoals } from '../../../utils/studentGoalProfile';

interface TeacherClassesWorkspaceProps {
  teacherId: string;
  classes: ClassRecord[];
  classMembers: ClassMemberRecord[];
  students: StudentRecord[];
  progressSource: ProgressSource;
  onOpenProgress: OpenStudentProgress;
  pendingCountByStudentId?: Map<string, number>;
  selectedClassId: string | 'all';
  selectedTrack: AssignmentTrack | 'all';
  onSelectClass: (id: string | 'all') => void;
  onClearFilters: () => void;
  onWorkspacePatch: (updater: (prev: WorkspaceSnapshot) => WorkspaceSnapshot) => void;
  onReloadWorkspace: () => Promise<void>;
  onRefreshModules?: () => void;
  onJumpToStudentAnalytics: (studentId: string) => void;
  onOpenPendingForStudent?: (studentId: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const PRIMARY_TRACK_OPTIONS: Array<{
  id: ClassRecord['primary_track'];
  label: string;
}> = [
  { id: 'ielts', label: 'IELTS' },
  { id: 'thptqg', label: 'THPT Quốc gia' },
  { id: 'toeic', label: 'TOEIC' },
  { id: 'communication', label: 'Giao tiếp' },
  { id: 'general', label: 'Tổng quát' },
];

export const TeacherClassesWorkspace: React.FC<TeacherClassesWorkspaceProps> = ({
  teacherId,
  classes,
  classMembers,
  students,
  progressSource,
  onOpenProgress,
  pendingCountByStudentId,
  selectedClassId,
  selectedTrack,
  onSelectClass,
  onClearFilters,
  onWorkspacePatch,
  onReloadWorkspace,
  onRefreshModules,
  onJumpToStudentAnalytics,
  onOpenPendingForStudent,
  onNotify,
}) => {
  const [showArchived, setShowArchived] = useState(false);
  const profileRef = useRef<HTMLElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [rosterSearch, setRosterSearch] = useState('');
  const [profilePreviewId,setProfilePreviewId] = useState<string | null>(null);
  const visitSummary = useTeacherVisitSummary();
  const [focusedVisitStudentId, setFocusedVisitStudentId] = useState<string | null>(null);
  const visitPanelRef = useRef<HTMLElement | null>(null);

  // Create / Edit Class Modal
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [cName, setCName] = useState('');
  const [cPrimaryTrack, setCPrimaryTrack] =
    useState<ClassRecord['primary_track']>('ielts');
  const [cSupportedTracks, setCSupportedTracks] = useState<StudentTrackId[]>([
    'ielts',
  ]);
  const [cColor, setCColor] = useState('indigo');
  const [cScheduleNote, setCScheduleNote] = useState('');
  const [cDefaultTarget, setCDefaultTarget] = useState('');
  const [cMemberIds, setCMemberIds] = useState<string[]>([]);
  const [savingClass, setSavingClass] = useState(false);

  // Confirm delete class
  const [deleteClassTarget, setDeleteClassTarget] =
    useState<ClassRecord | null>(null);

  // Add Single Student Modal (with Class picker right inside form)
  const [singleStudentModalOpen, setSingleStudentModalOpen] = useState(false);
  const [sName, setSName] = useState('');
  const [sPin, setSPin] = useState('');
  const [sClassIds, setSClassIds] = useState<string[]>([]);
  const [sActiveTracks, setSActiveTracks] = useState<StudentTrackId[]>(['toeic']);
  const [sTargetScore, setSTargetScore] = useState(600);
  const [sBaselineByTrack, setSBaselineByTrack] = useState<
    Partial<Record<StudentTrackId, string>>
  >({});
  const [sCurrentByTrack, setSCurrentByTrack] = useState<
    Partial<Record<StudentTrackId, string>>
  >({});
  const [sTargetByTrack, setSTargetByTrack] = useState<
    Partial<Record<StudentTrackId, string>>
  >({ toeic: '600', ielts: '6.5', thptqg: '8.5' });
  const [savingSingleStudent, setSavingSingleStudent] = useState(false);

  // 10-Second Bulk Add Students
  const [bulkNamesText, setBulkNamesText] = useState('');
  const [bulkAdding, setBulkAdding] = useState(false);

  // Assign Existing Students Modal
  const [assignExistingOpen, setAssignExistingOpen] = useState(false);
  const [assignMemberIds, setAssignMemberIds] = useState<string[]>([]);
  const [savingAssign, setSavingAssign] = useState(false);

  // Edit Student Multi-Track & PIN modal
  const [trackProfileStudent, setTrackProfileStudent] =
    useState<StudentRecord | null>(null);

  const realStudents = useMemo(
    () => students.filter((s) => !isTestStudentAccount(s)),
    [students]
  );

  const visibleClasses = useMemo(() => {
    return classes.filter((c) => {
      if (!showArchived && c.is_archived) return false;
      return matchesProgressTrack(c, selectedTrack);
    });
  }, [classes, showArchived, selectedTrack]);

  const focusedClass = useMemo(() => {
    if (selectedClassId !== 'all') {
      return visibleClasses.find((c) => c.id === selectedClassId) ?? null;
    }
    return visibleClasses.find((c) => !c.is_archived) ?? visibleClasses[0] ?? null;
  }, [selectedClassId, visibleClasses]);

  const membersByClass = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const m of classMembers) {
      const list = map.get(m.class_id) ?? [];
      list.push(m.student_id);
      map.set(m.class_id, list);
    }
    return map;
  }, [classMembers]);

  const classMap = useMemo(
    () => new Map(classes.map((c) => [c.id, c])),
    [classes]
  );

  const rosterStudents = useMemo(() => {
    const q = normalizeInboxSearchText(rosterSearch);
    const basePool =
      selectedClassId !== 'all'
        ? realStudents.filter((s) =>
            (membersByClass.get(selectedClassId) ?? []).includes(s.id)
          )
        : realStudents;

    return basePool.filter((s) => {
      if (selectedTrack !== 'all' && selectedTrack !== 'speed_reading') {
        const sTracks = s.active_tracks ?? ['toeic'];
        if (!sTracks.includes(selectedTrack as StudentTrackId)) return false;
      }
      if (q) {
        return (
          normalizeInboxSearchText(s.name).includes(q) ||
          s.pin_code.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [realStudents, selectedClassId, selectedTrack, membersByClass, rosterSearch]);

  const profilePreview = rosterStudents.find(stu=>stu.id===profilePreviewId) ?? rosterStudents[0];
  const parsedBulkNames = useMemo(
    () =>
      bulkNamesText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    [bulkNamesText]
  );

  // ---------------- Class Modal Handlers ----------------
  const openCreateClass = () => {
    setEditingClassId(null);
    setCName('');
    const initTrack: ClassRecord['primary_track'] =
      selectedTrack !== 'all' && selectedTrack !== 'speed_reading'
        ? selectedTrack
        : 'ielts';
    setCPrimaryTrack(initTrack);
    setCSupportedTracks(
      initTrack === 'toeic' ||
        initTrack === 'ielts' ||
        initTrack === 'thptqg' ||
        initTrack === 'communication'
        ? [initTrack]
        : ['ielts', 'toeic']
    );
    setCColor('indigo');
    setCScheduleNote('');
    setCDefaultTarget('');
    setCMemberIds([]);
    setClassModalOpen(true);
  };

  const openEditClass = (cls: ClassRecord) => {
    setEditingClassId(cls.id);
    setCName(cls.name);
    setCPrimaryTrack(cls.primary_track);
    setCSupportedTracks(
      cls.supported_tracks.length > 0 ? cls.supported_tracks : ['toeic']
    );
    setCColor(cls.color || 'indigo');
    setCScheduleNote(cls.schedule_note ?? '');
    setCDefaultTarget(cls.default_target_label ?? '');
    setCMemberIds(membersByClass.get(cls.id) ?? []);
    setClassModalOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) {
      onNotify('Vui lòng nhập Tên lớp học.', 'error');
      return;
    }
    setSavingClass(true);
    try {
      const saved = await classTrackService.upsertClass(teacherId, {
        id: editingClassId ?? undefined,
        name: cName.trim(),
        description: null,
        primary_track: cPrimaryTrack,
        supported_tracks:
          cSupportedTracks.length > 0 ? cSupportedTracks : ['toeic'],
        color: cColor,
        schedule_note: cScheduleNote.trim() || null,
        default_target_label: cDefaultTarget.trim() || null,
      });

      await classTrackService.setClassMembers(saved.id, cMemberIds);

      // Instant local state patch (Zero F5 needed!)
      onWorkspacePatch((prev) => {
        const prevClasses = prev.classes ?? [];
        const exists = prevClasses.some((c) => c.id === saved.id);
        const nextClasses = exists
          ? prevClasses.map((c) => (c.id === saved.id ? saved : c))
          : [...prevClasses, saved];
        const remainingMembers = (prev.classMembers ?? []).filter(
          (m) => m.class_id !== saved.id
        );
        const nowIso = new Date().toISOString();
        const addedMembers: ClassMemberRecord[] = cMemberIds.map((sid) => ({
          id: `cm-${saved.id}-${sid}`,
          class_id: saved.id,
          student_id: sid,
          joined_at: nowIso,
        }));
        return {
          ...prev,
          classes: nextClasses,
          classMembers: [...remainingMembers, ...addedMembers],
        };
      });

      if (!editingClassId) {
        onSelectClass(saved.id);
      }
      setClassModalOpen(false);
      onNotify(
        editingClassId
          ? `Đã cập nhật lớp "${saved.name}".`
          : `Đã tạo lớp "${saved.name}" và đồng bộ thanh Lớp học!`,
        'success'
      );
      void onReloadWorkspace();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể lưu lớp học.',
        'error'
      );
    } finally {
      setSavingClass(false);
    }
  };

  const handleToggleArchive = async (cls: ClassRecord) => {
    const nextArchived = !cls.is_archived;
    try {
      await classTrackService.archiveClass(cls.id, nextArchived);
      onWorkspacePatch((prev) => ({
        ...prev,
        classes: (prev.classes ?? []).map((c) =>
          c.id === cls.id ? { ...c, is_archived: nextArchived } : c
        ),
      }));
      onNotify(
        nextArchived
          ? `Đã lưu trữ lớp "${cls.name}".`
          : `Đã mở lại lớp "${cls.name}".`,
        'info'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể đổi trạng thái lớp.',
        'error'
      );
    }
  };

  const handleConfirmDeleteClass = async () => {
    if (!deleteClassTarget) return;
    try {
      await classTrackService.deleteClass(deleteClassTarget.id);
      const removedId = deleteClassTarget.id;
      onWorkspacePatch((prev) => ({
        ...prev,
        classes: (prev.classes ?? []).filter((c) => c.id !== removedId),
        classMembers: (prev.classMembers ?? []).filter(
          (m) => m.class_id !== removedId
        ),
      }));
      if (selectedClassId === removedId) {
        onSelectClass('all');
      }
      onNotify(`Đã xóa lớp "${deleteClassTarget.name}".`, 'info');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể xóa lớp học.',
        'error'
      );
    } finally {
      setDeleteClassTarget(null);
    }
  };

  // ---------------- Single Student Modal ----------------
  const openAddSingleStudent = () => {
    const existingSet = new Set(
      students.map((s) => s.pin_code.trim().toUpperCase())
    );
    setSName('');
    setSPin(generateUniquePin(existingSet));
    const defaultClsIds =
      selectedClassId !== 'all'
        ? [selectedClassId]
        : focusedClass
          ? [focusedClass.id]
          : [];
    setSClassIds(defaultClsIds);
    const defaultTracks: StudentTrackId[] =
      focusedClass && focusedClass.supported_tracks.length > 0
        ? focusedClass.supported_tracks
        : ['toeic'];
    setSActiveTracks(defaultTracks);
    setSTargetScore(600);
    setSBaselineByTrack({});
    setSCurrentByTrack({});
    setSTargetByTrack({ toeic: '600', ielts: '6.5', thptqg: '8.5' });
    setSingleStudentModalOpen(true);
  };

  const handleSaveSingleStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim() || !sPin.trim()) {
      onNotify('Vui lòng nhập Tên học sinh và Mã PIN.', 'error');
      return;
    }
    setSavingSingleStudent(true);
    try {
      const parsedBaseline: Partial<Record<StudentTrackId, number | null>> = {};
      const parsedCurrent: Partial<Record<StudentTrackId, number | null>> = {};
      const parsedTargets: TrackTargets = {};
      const effTracks = sActiveTracks.length > 0 ? sActiveTracks : (['toeic'] as StudentTrackId[]);

      const parseNum = (v?: string): number | null => {
        if (!v || !v.trim()) return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      };

      for (const tr of effTracks) {
        const bVal = parseNum(sBaselineByTrack[tr]);
        const cVal = parseNum(sCurrentByTrack[tr]);
        const tVal = parseNum(sTargetByTrack[tr]);
        if (bVal !== null) parsedBaseline[tr] = bVal;
        if (cVal !== null) parsedCurrent[tr] = cVal;
        if (tr === 'toeic') {
          parsedTargets.toeic = {
            target: tVal ?? (Number(sTargetScore) || 600),
          };
        } else if (tr === 'ielts') {
          parsedTargets.ielts = {
            ...(cVal !== null ? { current_overall: cVal } : {}),
            target_overall: tVal ?? 6.5,
          };
        } else if (tr === 'thptqg') {
          parsedTargets.thptqg = {
            ...(cVal !== null ? { current_score: cVal } : {}),
            target_score: tVal ?? 8.5,
          };
        }
      }

      const toeicCurTotal = parsedCurrent.toeic ?? 0;
      const toeicHalfL = toeicCurTotal > 0 ? Math.round(toeicCurTotal / 2 / 5) * 5 : 0;
      const toeicHalfR = toeicCurTotal > 0 ? Math.max(0, toeicCurTotal - toeicHalfL) : 0;

      const savedStu = await classTrackService.updateStudentTracksAndProfile(
        teacherId,
        {
          name: sName.trim(),
          pin_code: sPin.trim().toUpperCase(),
          current_listening: toeicHalfL,
          current_reading: toeicHalfR,
          target_score:
            parsedTargets.toeic?.target ?? (Number(sTargetScore) || 600),
          active_tracks: effTracks,
          track_targets: parsedTargets,
          baseline_scores: parsedBaseline,
          current_scores: parsedCurrent,
          is_demo_account: false,
        }
      );

      if (sClassIds.length > 0) {
        await classTrackService.setStudentClasses(savedStu.id, sClassIds);
      }

      const nowIso = new Date().toISOString();
      onWorkspacePatch((prev) => ({
        ...prev,
        students: [...prev.students, savedStu],
        classMembers: [
          ...(prev.classMembers ?? []),
          ...sClassIds.map((cid) => ({
            id: `cm-${cid}-${savedStu.id}`,
            class_id: cid,
            student_id: savedStu.id,
            joined_at: nowIso,
          })),
        ],
      }));

      setSingleStudentModalOpen(false);
      onNotify(
        `Đã thêm học sinh "${savedStu.name}"!`,
        'success'
      );
      void onReloadWorkspace();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể thêm học sinh.',
        'error'
      );
    } finally {
      setSavingSingleStudent(false);
    }
  };

  // ---------------- Bulk Add Students in 10s ----------------
  const handleBulkAddToFocusedClass = async () => {
    if (!focusedClass) {
      onNotify('Hãy tạo hoặc chọn 1 Lớp học trước khi nhập danh sách.', 'error');
      return;
    }
    if (parsedBulkNames.length === 0) {
      onNotify('Hãy dán danh sách tên học sinh (mỗi dòng 1 tên).', 'error');
      return;
    }
    setBulkAdding(true);
    try {
      const { createdStudents, createdMembers } =
        await classTrackService.bulkCreateStudentsForClass(teacherId, {
          classRecord: focusedClass,
          rawNames: parsedBulkNames,
          existingPinCodes: students.map((s) => s.pin_code),
        });

      onWorkspacePatch((prev) => ({
        ...prev,
        students: [...prev.students, ...createdStudents],
        classMembers: [...(prev.classMembers ?? []), ...createdMembers],
      }));

      setBulkNamesText('');
      onNotify(
        `Đã tạo ${createdStudents.length} học sinh mới, cấp PIN riêng và xếp vào lớp "${focusedClass.name}"!`,
        'success'
      );
      void onReloadWorkspace();
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Không thể nhập hàng loạt học sinh.',
        'error'
      );
    } finally {
      setBulkAdding(false);
    }
  };

  // ---------------- Copy Zalo Roster ----------------
  const handleCopyClassRosterZalo = async () => {
    if (!focusedClass) return;
    const memberIds = new Set(membersByClass.get(focusedClass.id) ?? []);
    const classStudents = realStudents.filter((s) => memberIds.has(s.id));
    if (classStudents.length === 0) {
      onNotify('Lớp này chưa có học sinh để xuất danh sách.', 'info');
      return;
    }
    const text = buildClassRosterZaloMessage({
      className: focusedClass.name,
      scheduleNote: focusedClass.schedule_note,
      students: classStudents,
    });
    try {
      await navigator.clipboard.writeText(text);
      onNotify(
        `Đã sao chép danh sách ${classStudents.length} học sinh và liên kết đăng nhập. Không kèm PIN.`,
        'success'
      );
    } catch {
      onNotify('Không copy được, hãy kiểm tra quyền clipboard.', 'error');
    }
  };

  // ---------------- Assign Existing Students ----------------
  const openAssignExisting = () => {
    if (!focusedClass) return;
    setAssignMemberIds(membersByClass.get(focusedClass.id) ?? []);
    setAssignExistingOpen(true);
  };

  const handleSaveAssignExisting = async () => {
    if (!focusedClass) return;
    setSavingAssign(true);
    try {
      await classTrackService.setClassMembers(focusedClass.id, assignMemberIds);
      const nowIso = new Date().toISOString();
      onWorkspacePatch((prev) => ({
        ...prev,
        classMembers: [
          ...(prev.classMembers ?? []).filter(
            (m) => m.class_id !== focusedClass.id
          ),
          ...assignMemberIds.map((sid) => ({
            id: `cm-${focusedClass.id}-${sid}`,
            class_id: focusedClass.id,
            student_id: sid,
            joined_at: nowIso,
          })),
        ],
      }));
      setAssignExistingOpen(false);
      onNotify(`Đã cập nhật thành viên lớp "${focusedClass.name}".`, 'success');
      void onReloadWorkspace();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể gán học sinh vào lớp.',
        'error'
      );
    } finally {
      setSavingAssign(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--fc-study-primary)] text-white flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-[var(--fc-ui-text)]">
              Không gian Lớp học &amp; Học viên
            </h1>
            <p className="text-xs text-fc-muted">
              Tạo lớp, nhập danh sách học sinh và cấp PIN tự động. Chỉ gửi mã đăng nhập riêng cho từng em.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
              showArchived
                ? 'bg-fc-rail text-white border-fc-rail'
                : 'bg-white text-fc-muted border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
            }`}
          >
            {showArchived ? 'Đang hiện lớp lưu trữ' : 'Hiện lớp lưu trữ'}
          </button>
          <button
            type="button"
            onClick={openAddSingleStudent}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-text hover:bg-[var(--fc-study-workspace)]"
          >
            <UserPlus className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
            <span>+ Thêm lẻ Học sinh</span>
          </button>
          <button
            type="button"
            onClick={openCreateClass}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--fc-study-primary)] text-white text-xs font-semibold hover:bg-[var(--fc-study-hover)]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Tạo Lớp mới</span>
          </button>
        </div>
      </div>

      {/* Dedicated Test Student Control Card (1-Touch QA) */}
      <TestStudentControlCard
        teacherId={teacherId}
        students={students}
        onReloadWorkspace={onReloadWorkspace}
        onRefreshModules={onRefreshModules}
        onEditStudent={(stu) => setTrackProfileStudent(stu)}
        onNotify={onNotify}
      />

      {/* Classes Cards Grid */}
      {visibleClasses.length === 0 ? (
        <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-8 text-center space-y-3">
          <Users className="w-8 h-8 text-fc-selected-border mx-auto" />
          <div className="text-sm font-semibold text-fc-text">
            {selectedTrack !== 'all'
              ? 'Chưa có lớp học thuộc hệ đào tạo đang chọn'
              : 'Chưa có lớp học nào'}
          </div>
          <p className="text-xs text-fc-muted max-w-md mx-auto">
            Bấm "+ Tạo Lớp mới" để phân nhóm học sinh theo lớp (VD: IELTS 6.5 Tối 2-4-6, THPT QG 12A) và mở tính năng nhập học sinh hàng loạt.
          </p>
          <button
            type="button"
            onClick={openCreateClass}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--fc-study-primary)] text-white text-xs font-semibold hover:bg-[var(--fc-study-hover)]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tạo Lớp học đầu tiên</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visibleClasses.map((cls) => {
            const colorOpt = getClassColorOption(cls.color);
            const memberCount = (membersByClass.get(cls.id) ?? []).filter((sid) =>
              realStudents.some((rs) => rs.id === sid)
            ).length;
            const isSelected = selectedClassId === cls.id;

            return (
              <div
                key={cls.id}
                className={`bg-white border rounded-2xl p-4 flex flex-col justify-between gap-3 transition-all ${
                  isSelected
                    ? 'border-fc-primary ring-2 ring-fc-selected-border'
                    : 'border-[var(--fc-ui-divider)]/80 hover:border-fc-control'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorOpt.dotClass}`}
                      />
                      <h3 className="text-sm font-bold text-[var(--fc-ui-text)] truncate">
                        {cls.name}
                      </h3>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-fc-workspace text-fc-text shrink-0 tabular-nums">
                      {memberCount} HS
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] font-semibold">
                      {cls.primary_track === 'general'
                        ? 'Tổng quát'
                        : TRACK_META[cls.primary_track]?.shortLabel}
                    </span>
                    {cls.default_target_label ? (
                      <span className="px-2 py-0.5 rounded bg-fc-workspace text-fc-text font-medium">
                        Mục tiêu: {cls.default_target_label}
                      </span>
                    ) : null}
                    {cls.is_archived ? (
                      <span className="px-2 py-0.5 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-medium">
                        Lưu trữ
                      </span>
                    ) : null}
                  </div>

                  {cls.schedule_note ? (
                    <div className="text-xs text-fc-muted">
                      Lịch: {cls.schedule_note}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-fc-divider">
                  <button
                    type="button"
                    onClick={() => onSelectClass(isSelected ? 'all' : cls.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'bg-[var(--fc-study-primary)] text-white'
                        : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
                    }`}
                  >
                    {isSelected ? 'Đang lọc lớp này ✓' : 'Chọn xem lớp'}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditClass(cls)}
                      className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-fc-muted hover:bg-fc-workspace hover:text-fc-text"
                      title="Sửa thông tin & thành viên lớp"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleArchive(cls)}
                      className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-fc-muted hover:bg-fc-workspace hover:text-fc-text"
                      title={cls.is_archived ? 'Mở lại lớp' : 'Lưu trữ lớp'}
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteClassTarget(cls)}
                      className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-fc-muted hover:bg-[var(--fc-study-error-bg)] hover:text-[var(--fc-study-error)]"
                      title="Xóa lớp học"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Focused Class Quick Tools: 10-Second Bulk Add + Copy Roster Zalo */}
      {focusedClass ? (
        <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fc-divider pb-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--fc-ui-text)]">
                Thao tác nhanh cho lớp: {focusedClass.name}
              </h2>
              <p className="text-xs text-fc-muted">
                Dán danh sách tên học sinh để tạo tài khoản + mã PIN tự động, hoặc chọn học sinh sẵn có để xếp vào lớp.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openAssignExisting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-text hover:bg-[var(--fc-study-workspace)]"
              >
                <Users className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                <span>Xếp học sinh sẵn có vào lớp</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyClassRosterZalo()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-xs font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Sao chép danh sách lớp (không kèm PIN)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-8">
              <label className="block text-xs font-semibold text-fc-text mb-1.5">
                Nhập Học sinh Hàng loạt trong 10 giây (mỗi dòng 1 họ tên)
              </label>
              <textarea
                rows={4}
                value={bulkNamesText}
                onChange={(e) => setBulkNamesText(e.target.value)}
                placeholder={'Nguyễn Minh Anh\nTrần Quốc Bảo\nLê Gia Hân'}
                className="w-full px-3 py-2 text-xs bg-[var(--fc-study-workspace)]/70 border border-[var(--fc-ui-divider)] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]/20"
              />
            </div>
            <div className="lg:col-span-4 flex flex-col justify-between gap-2.5 bg-[var(--fc-study-workspace)]/80 border border-[var(--fc-ui-divider)]/80 rounded-xl p-3.5">
              <div className="text-xs text-fc-muted space-y-1">
                <div>
                  • Số học sinh nhận diện:{' '}
                  <strong className="text-[var(--fc-ui-text)] tabular-nums">
                    {parsedBulkNames.length}
                  </strong>
                </div>
                <div>• Mã PIN 4 số: tự sinh không trùng</div>
                <div>
                  • Hệ đào tạo gắn tự động:{' '}
                  <strong className="text-[var(--fc-study-primary)]">
                    {focusedClass.primary_track.toUpperCase()}
                  </strong>
                </div>
              </div>
              <button
                type="button"
                disabled={bulkAdding || parsedBulkNames.length === 0}
                onClick={() => void handleBulkAddToFocusedClass()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--fc-study-primary)] text-white text-xs font-semibold hover:bg-[var(--fc-study-hover)] disabled:opacity-50"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>
                  {bulkAdding
                    ? 'Đang tạo hàng loạt...'
                    : `Tạo ${parsedBulkNames.length} HS & Xếp vào lớp`}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <VisitActivityPanel
        panelRef={visitPanelRef}
        rows={visitSummary.rows}
        loading={visitSummary.loading}
        error={visitSummary.error}
        onReload={() => void visitSummary.reload()}
        selectedClassId={selectedClassId}
        focusedStudentId={focusedVisitStudentId}
        onFocusedStudentChange={setFocusedVisitStudentId}
      />

      {/* Roster Table */}
      <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-fc-divider flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--fc-ui-text)]">
              Danh sách Học viên ({rosterStudents.length})
            </h2>
            <p className="text-xs text-fc-muted">
              {selectedClassId !== 'all' ? classMap.get(selectedClassId)?.name : 'Tất cả lớp'}
              {' · '}{selectedTrack === 'all' || selectedTrack === 'speed_reading' ? 'Tất cả hệ' : TRACK_META[selectedTrack].label}
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              ref={searchInput}
              aria-label="Tìm tên hoặc mã PIN"
              value={rosterSearch}
              onChange={(e) => setRosterSearch(e.target.value)}
              placeholder="Tìm tên hoặc mã PIN..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-lg focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {rosterStudents.length === 0 && rosterSearch.trim() ? (
          <div className="p-5 text-sm">
            <p role="status">Không tìm thấy học viên phù hợp trong danh sách này.</p>
            {(selectedClassId !== 'all' || selectedTrack !== 'all') && (
              <button type="button" className="mr-4 min-h-11 font-semibold text-fc-pressed"
                onClick={() => { onClearFilters(); searchInput.current?.focus(); }}>
                Tìm trên tất cả lớp và hệ
              </button>
            )}
            <button type="button" className="min-h-11 font-semibold text-fc-pressed"
              onClick={() => { setRosterSearch(''); searchInput.current?.focus(); }}>Xóa tìm kiếm</button>
          </div>
        ) : rosterStudents.length === 0 ? (
          <div className="p-5">
            <FilteredEmptyBanner
              selectedClassId={selectedClassId}
              selectedTrack={selectedTrack}
              classes={classes}
              entityLabel="học viên"
              onResetFilters={onClearFilters}
            />
            {selectedClassId === 'all' && selectedTrack === 'all' ? (
              <div className="py-8 text-center text-xs text-fc-muted">
                Chưa có học viên nào. Bấm "+ Thêm lẻ Học sinh" hoặc dán danh sách ở khung nhập nhanh phía trên.
              </div>
            ) : null}
          </div>
        ) : (
          <div className="fc-context-workbench fc-context-workbench--roster">
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--fc-study-workspace)]/80 border-b border-[var(--fc-ui-divider)]/80 text-fc-muted text-left">
                  <th className="py-2.5 px-4 font-semibold">Học viên</th>
                  <th className="py-2.5 px-3 font-semibold">Mã PIN</th>
                  <th className="py-2.5 px-3 font-semibold">Lớp tham gia</th>
                  <th className="py-2.5 px-3 font-semibold">Hệ &amp; Mục tiêu</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-fc-divider">
                {rosterStudents.map((stu) => {
                  const stuClasses = classMembers
                    .filter((m) => m.student_id === stu.id)
                    .map((m) => classMap.get(m.class_id))
                    .filter((c): c is ClassRecord => Boolean(c && !c.is_archived));
                  const goals = buildStudentTrackGoals(stu, stuClasses);

                  return (
                    <tr key={stu.id} className="hover:bg-[var(--fc-study-workspace)]/60">
                      <td className="py-3 px-4 font-semibold text-[var(--fc-ui-text)]">
                        <div className="flex flex-wrap items-center gap-2">
                          <button type="button" className="fc-context-workbench__select text-left" aria-pressed={profilePreview?.id===stu.id} onClick={() => {
                            setProfilePreviewId(stu.id);
                            if (window.matchMedia('(max-width: 1150px)').matches) {
                              requestAnimationFrame(() => profileRef.current?.focus());
                            }
                          }}>{stu.name}</button>
                          <VisitChip
                            row={visitSummary.byStudent.get(stu.id)}
                            onClick={() => {
                              setFocusedVisitStudentId(stu.id);
                              window.requestAnimationFrame(() =>
                                visitPanelRef.current?.scrollIntoView({
                                  behavior: 'smooth',
                                  block: 'start',
                                })
                              );
                            }}
                          />
                          {(pendingCountByStudentId?.get(stu.id) ?? 0) > 0 ? (
                            <button
                              type="button"
                              onClick={() => onOpenPendingForStudent?.(stu.id)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] hover:bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)] text-[11px] font-extrabold tabular-nums transition-colors"
                              title="Bấm để mở danh sách bài chưa chấm của học viên này"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--fc-study-error)]" />
                              <span>{pendingCountByStudentId!.get(stu.id)} bài chưa chấm</span>
                            </button>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="inline-flex flex-wrap items-center gap-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            aria-label={'Sao chép PIN riêng của ' + stu.name}
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(stu.pin_code);
                                onNotify(`Đã sao chép PIN. Chỉ gửi riêng cho ${stu.name}.`, 'success');
                              } catch {
                                onNotify('Không thể sao chép PIN. Hãy kiểm tra quyền truy cập bảng nhớ tạm.', 'error');
                              }
                            }}
                            className="inline-flex min-h-9 items-center gap-1 px-2 py-0.5 rounded bg-fc-workspace hover:bg-fc-divider font-semibold text-fc-text"
                            title="Bấm để copy PIN"
                          >
                            <KeyRound className="w-3 h-3 text-fc-muted" />
                            <span>Sao chép PIN</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void import('../../../services/dataService')
                                .then(({ dataService }) => dataService.issueStudentQuickLoginLink(stu.id))
                                .then((res) => {
                                  const msg = `Chào ${stu.name}, em bấm trực tiếp vào link này để vào Cổng Tự Học Fluency Coach (hiệu lực 7 ngày, không cần nhập PIN):\n${res.url}`;
                                  return navigator.clipboard.writeText(msg).then(() => {
                                    onNotify(`Đã copy Link đăng nhập 1-chạm (7 ngày) cho ${stu.name}!`, 'success');
                                  });
                                })
                                .catch((err) =>
                                  onNotify(
                                    err instanceof Error ? err.message : 'Không tạo được link đăng nhập 1-chạm.',
                                    'error'
                                  )
                                );
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-fc-selected-border bg-fc-selected hover:bg-fc-selected-border text-[11px] font-semibold text-fc-pressed"
                            title="Tạo & copy link đăng nhập 1-chạm (hiệu lực 7 ngày)"
                          >
                            <span>Link 1-chạm</span>
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        {stuClasses.length === 0 ? (
                          <span className="text-fc-muted">Chưa xếp lớp</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {stuClasses.map((c) => {
                              const opt = getClassColorOption(c.color);
                              return (
                                <span
                                  key={c.id}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-workspace text-fc-text text-[11px] font-medium"
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`}
                                  />
                                  <span>{c.name}</span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1">
                          {goals.map((g) => (
                            <span
                              key={g.track}
                              title={g.shortBadge}
                              className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                                TRACK_META[g.track]?.badgeClass ??
                                'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]'
                              }`}
                            >
                              {g.compactBadge}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setTrackProfileStudent(stu)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[var(--fc-ui-divider)] text-fc-text font-semibold hover:bg-[var(--fc-study-workspace)]"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Sửa / Đổi lớp</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onJumpToStudentAnalytics(stu.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] font-semibold hover:bg-[var(--fc-study-selected)]"
                        >
                          <BarChart3 className="w-3 h-3" />
                          <span>Hồ sơ</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {profilePreview && <aside ref={profileRef} tabIndex={-1} className="fc-context-workbench__detail" aria-label="Hồ sơ học viên đang chọn" data-testid="roster-profile-preview"><span className="fc-context-workbench__kicker">HỒ SƠ · {selectedClassId==='all'?'Tất cả lớp':classMap.get(selectedClassId)?.name}</span><h3>{profilePreview.name}</h3>
            <StudentProgressShortcut key={profilePreview.id} source={progressSource} studentId={profilePreview.id}
              selectedClassId={selectedClassId} onOpen={onOpenProgress} />
            <h4>Hoạt động gần đây</h4><VisitChip row={visitSummary.byStudent.get(profilePreview.id)} onClick={()=>{setFocusedVisitStudentId(profilePreview.id);visitPanelRef.current?.scrollIntoView({block:'start'});}}/><div className="flex flex-wrap gap-2"><button type="button" className="fc-button min-h-11 px-3" onClick={()=>setTrackProfileStudent(profilePreview)}>Chuyển lớp</button><button type="button" className="fc-button min-h-11 px-3" onClick={()=>onJumpToStudentAnalytics(profilePreview.id)}>Xem lộ trình</button></div></aside>}
          </div>
        )}
      </div>

      {/* Create / Edit Class Modal */}
      <Modal
        open={classModalOpen}
        onClose={() => setClassModalOpen(false)}
        title={editingClassId ? 'Chỉnh sửa Lớp học' : 'Tạo Lớp học mới'}
        subtitle="Thiết lập hệ đào tạo, lịch học và chọn danh sách học sinh thuộc lớp."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveClass} className="space-y-3.5 max-h-[75vh] overflow-y-auto pr-1 clean-scroll">
          <div>
            <label className="block text-xs font-semibold text-fc-text mb-1">
              Tên lớp học *
            </label>
            <input
              type="text"
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="VD: IELTS 6.5 Tối 2-4-6"
              className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-xl"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Hệ đào tạo chính
              </label>
              <select
                value={cPrimaryTrack}
                onChange={(e) => {
                  const val = e.target.value as ClassRecord['primary_track'];
                  setCPrimaryTrack(val);
                  if (val !== 'general' && !cSupportedTracks.includes(val as StudentTrackId)) {
                    setCSupportedTracks((prev) => [...prev, val as StudentTrackId]);
                  }
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-xl font-semibold"
              >
                {PRIMARY_TRACK_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Mục tiêu đầu ra mặc định
              </label>
              <input
                type="text"
                value={cDefaultTarget}
                onChange={(e) => setCDefaultTarget(e.target.value)}
                placeholder="VD: IELTS 6.5+ / TOEIC 650+"
                className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Lịch học / Ghi chú lớp
              </label>
              <input
                type="text"
                value={cScheduleNote}
                onChange={(e) => setCScheduleNote(e.target.value)}
                placeholder="VD: Thứ 2-4-6 · 19:30–21:00"
                className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Màu chấm nhận diện
              </label>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {CLASS_COLOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCColor(opt.id)}
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center ${
                      cColor === opt.id
                        ? 'border-[var(--fc-study-primary)] ring-2 ring-fc-selected-border'
                        : 'border-[var(--fc-ui-divider)]'
                    }`}
                    title={opt.label}
                  >
                    <span className={`w-3.5 h-3.5 rounded-full ${opt.dotClass}`} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-fc-text mb-1">
              Học viên trong lớp ({cMemberIds.length} đã chọn)
            </label>
            <div className="max-h-40 overflow-y-auto border border-[var(--fc-ui-divider)] rounded-xl p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 clean-scroll">
              {realStudents.length === 0 ? (
                <div className="text-xs text-fc-muted p-2 col-span-2">
                  Chưa có học viên nào. Sau khi tạo lớp bạn có thể dùng khung "Nhập Học sinh Hàng loạt" ngay bên dưới.
                </div>
              ) : (
                realStudents.map((stu) => {
                  const checked = cMemberIds.includes(stu.id);
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      onClick={() =>
                        setCMemberIds((prev) =>
                          checked
                            ? prev.filter((id) => id !== stu.id)
                            : [...prev, stu.id]
                        )
                      }
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left border ${
                        checked
                          ? 'bg-[var(--fc-study-selected)] border-[var(--fc-study-selected-border)] text-[var(--fc-ui-text)] font-semibold'
                          : 'bg-white border-[var(--fc-ui-divider)] text-fc-text'
                      }`}
                    >
                      {checked ? (
                        <CheckSquare className="w-3.5 h-3.5 text-[var(--fc-study-primary)] shrink-0" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-fc-muted shrink-0" />
                      )}
                      <span className="truncate">{stu.name}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-fc-divider">
            <button
              type="button"
              onClick={() => setClassModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-muted"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingClass}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] text-white text-xs font-semibold hover:bg-[var(--fc-study-hover)] disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingClass ? 'Đang lưu...' : 'Lưu Lớp học'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Single Student Modal (with inline Class selector) */}
      <Modal
        open={singleStudentModalOpen}
        onClose={() => setSingleStudentModalOpen(false)}
        title="Thêm mới Học viên"
        subtitle="Tự động cấp mã PIN và xếp thẳng vào lớp đã chọn."
      >
        <form onSubmit={handleSaveSingleStudent} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Họ và tên học sinh *
              </label>
              <input
                type="text"
                required
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="VD: Nguyễn Bảo Ngọc"
                className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Mã PIN *
              </label>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  required
                  maxLength={8}
                  value={sPin}
                  onChange={(e) => setSPin(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono font-bold border border-[var(--fc-ui-divider)] rounded-xl"
                />
                <button
                  type="button"
                  onClick={() =>
                    setSPin(
                      generateUniquePin(
                        new Set(students.map((s) => s.pin_code.toUpperCase()))
                      )
                    )
                  }
                  className="p-2 rounded-xl border border-[var(--fc-ui-divider)] text-fc-muted hover:bg-[var(--fc-study-workspace)]"
                  title="Sinh PIN mới"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {classes.filter((c) => !c.is_archived).length > 0 ? (
            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Xếp vào Lớp học
              </label>
              <div className="flex flex-wrap gap-1.5">
                {classes
                  .filter((c) => !c.is_archived)
                  .map((c) => {
                    const checked = sClassIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          setSClassIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== c.id)
                              : [...prev, c.id]
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                          checked
                            ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                            : 'bg-white text-fc-text border-[var(--fc-ui-divider)]'
                        }`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
              </div>
            </div>
          ) : null}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Hệ đào tạo đang học
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ALL_STUDENT_TRACKS.map((tr) => {
                  const active = sActiveTracks.includes(tr);
                  return (
                    <button
                      key={tr}
                      type="button"
                      onClick={() =>
                        setSActiveTracks((prev) =>
                          active
                            ? prev.length > 1
                              ? prev.filter((x) => x !== tr)
                              : prev
                            : [...prev, tr]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                        active
                          ? 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-primary)]/45'
                          : 'bg-white text-fc-muted border-[var(--fc-ui-divider)]'
                      }`}
                    >
                      {TRACK_META[tr].shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {sActiveTracks
              .filter((tr) => tr !== 'communication')
              .map((tr) => {
                const isIelts = tr === 'ielts';
                const isThpt = tr === 'thptqg';
                const step = isIelts ? 0.5 : isThpt ? 0.25 : 5;
                const max = isIelts ? 9 : isThpt ? 10 : 990;
                return (
                  <div
                    key={tr}
                    className="p-3 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] space-y-2"
                  >
                    <div className="text-xs font-bold text-fc-text">
                      Lộ trình {TRACK_META[tr].shortLabel}
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-fc-muted mb-0.5">
                          Điểm đầu vào (Baseline)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={max}
                          step={step}
                          placeholder="Chưa có"
                          value={sBaselineByTrack[tr] ?? ''}
                          onChange={(e) =>
                            setSBaselineByTrack((prev) => ({
                              ...prev,
                              [tr]: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-fc-muted mb-0.5">
                          Điểm hiện tại
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={max}
                          step={step}
                          placeholder="Chưa test"
                          value={sCurrentByTrack[tr] ?? ''}
                          onChange={(e) =>
                            setSCurrentByTrack((prev) => ({
                              ...prev,
                              [tr]: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-fc-muted mb-0.5">
                          Điểm mục tiêu (Target)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={max}
                          step={step}
                          value={sTargetByTrack[tr] ?? ''}
                          onChange={(e) => {
                            setSTargetByTrack((prev) => ({
                              ...prev,
                              [tr]: e.target.value,
                            }));
                            if (tr === 'toeic') {
                              setSTargetScore(Number(e.target.value) || 600);
                            }
                          }}
                          className="w-full px-2.5 py-1.5 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-fc-divider">
            <button
              type="button"
              onClick={() => setSingleStudentModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-muted"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingSingleStudent}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] text-white text-xs font-semibold hover:bg-[var(--fc-study-hover)] disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingSingleStudent ? 'Đang tạo...' : 'Lưu Học viên'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign Existing Students Modal */}
      <Modal
        open={assignExistingOpen}
        onClose={() => setAssignExistingOpen(false)}
        title={`Xếp học sinh sẵn có vào lớp "${focusedClass?.name ?? ''}"`}
        subtitle="Tích chọn hoặc bỏ chọn học sinh để cập nhật danh sách lớp chỉ với 1 click."
      >
        <div className="space-y-3">
          <div className="max-h-72 overflow-y-auto space-y-1.5 clean-scroll">
            {realStudents.map((stu) => {
              const checked = assignMemberIds.includes(stu.id);
              return (
                <button
                  key={stu.id}
                  type="button"
                  onClick={() =>
                    setAssignMemberIds((prev) =>
                      checked
                        ? prev.filter((id) => id !== stu.id)
                        : [...prev, stu.id]
                    )
                  }
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs border ${
                    checked
                      ? 'bg-[var(--fc-study-selected)] border-[var(--fc-study-selected-border)] text-[var(--fc-ui-text)] font-semibold'
                      : 'bg-white border-[var(--fc-ui-divider)] text-fc-text'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-[var(--fc-study-primary)]" />
                    ) : (
                      <Square className="w-4 h-4 text-fc-muted" />
                    )}
                    <span>{stu.name}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-fc-divider">
            <button
              type="button"
              onClick={() => setAssignExistingOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-muted"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={savingAssign}
              onClick={() => void handleSaveAssignExisting()}
              className="px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] text-white text-xs font-semibold hover:bg-[var(--fc-study-hover)] disabled:opacity-50"
            >
              {savingAssign ? 'Đang lưu...' : 'Cập nhật danh sách lớp'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Edit Student Multi-Track & Class Profile */}
      <StudentTrackProfileModal
        open={Boolean(trackProfileStudent)}
        onClose={() => setTrackProfileStudent(null)}
        teacherId={teacherId}
        student={trackProfileStudent}
        classes={classes}
        classMembers={classMembers}
        onSaved={async (updatedStu) => {
          onWorkspacePatch((prev) => ({
            ...prev,
            students: prev.students.map((s) =>
              s.id === updatedStu.id ? updatedStu : s
            ),
          }));
          await onReloadWorkspace();
        }}
        onNotify={onNotify}
      />

      <ConfirmModal
        open={Boolean(deleteClassTarget)}
        onCancel={() => setDeleteClassTarget(null)}
        onConfirm={() => void handleConfirmDeleteClass()}
        title="Xóa lớp học này?"
        message={`Xóa lớp "${deleteClassTarget?.name ?? ''}"? Hồ sơ học sinh bên trong vẫn được giữ nguyên (chỉ gỡ liên kết khỏi lớp này).`}
        confirmLabel="Xóa lớp"
        variant="danger"
      />
    </div>
  );
};
