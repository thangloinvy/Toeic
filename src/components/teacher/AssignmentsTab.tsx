import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FlaskConical,
  Folder,
  FolderOpen,
  FolderPlus,
  GripVertical,
  KeyRound,
  LayoutGrid,
  Link2,
  List,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  clearAssignmentBrowserDraft,
  dataService,
  getExamDraftStorageKey,
} from '../../services/dataService';
import {
  ASSIGNMENT_TYPE_LABELS,
  AssignmentFolderRecord,
  AssignmentRecord,
  AssignmentStatus,
  AssignmentTrack,
  DrillPresetConfig,
  ErrorBankRecord,
  ResetAssignmentResult,
  StudentRecord,
  TRACK_META,
  WorkspaceSnapshot,
  getClassColorOption,
  isTestStudentAccount,
} from '../../types';
import {
  computeAssignmentStudentProgress,
  resolveTargetStudentsForAssignment,
} from '../../services/modules/classTrackService';
import { DraftQuestionInput, EditableQuestionDraft } from '../../utils/bulkParser';
import {
  FolderDropZone,
  canMoveFolderToParent,
  computeFolderMovePatch,
  flattenFolderTree,
  getFolderBreadcrumbTrail,
  getFolderSubtreeIds,
} from '../../utils/assignmentFolderTree';
import { buildStudentExamLink } from '../../utils/routing';
import { formatDateVi } from '../../utils/srs';
import { Suspense } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';
import { ModalLoadingSkeleton } from '../ui/Skeleton';
import { ClassroomProgressMatrix } from './classes/ClassroomProgressMatrix';
import type { QuickKeyChangeEntry } from './QuickAnswerKeyAuditModal';
import { ClassWorksheets } from './ClassWorksheets';
import { TeacherVideoAssignments } from './video/TeacherVideoAssignments';

const AssignmentBuilderModal = lazyWithRetry(
  () => import('./AssignmentBuilderModal').then((m) => ({ default: m.AssignmentBuilderModal })),
  'AssignmentBuilderModal',
);
const QuickAnswerKeyAuditModal = lazyWithRetry(
  () =>
    import('./QuickAnswerKeyAuditModal').then((m) => ({
      default: m.QuickAnswerKeyAuditModal,
    })),
  'QuickAnswerKeyAuditModal',
);
import { FilteredEmptyBanner } from './layout/FilteredEmptyBanner';
import {
  LucianBreadcrumb,
  LucianBreadcrumbItem,
  LucianElasticTabs,
  LucianKanbanBoard,
  LucianKanbanCard,
  LucianKanbanColumn,
} from '../ui/lucian';

interface AssignmentsTabProps {
  teacherId: string;
  onOpenWorksheet: (id: string) => void;
  workspace: WorkspaceSnapshot;
  selectedClassId?: string | 'all';
  selectedTrack?: AssignmentTrack | 'all';
  onClearFilters?: () => void;
  onReloadWorkspace?: () => Promise<void>;
  preselectedErrorIds?: string[];
  drillPreset?: DrillPresetConfig | null;
  builderOpenExternal?: boolean;
  onCloseBuilderExternal?: () => void;
  onCreateAssignment: (
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: DraftQuestionInput[]
  ) => Promise<AssignmentRecord>;
  onUpdateAssignment: (
    assignmentId: string,
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: EditableQuestionDraft[]
  ) => Promise<AssignmentRecord>;
  onDeleteAssignment: (id: string) => Promise<void>;
  onUpdateAssignmentStatus: (
    assignmentId: string,
    status: AssignmentStatus
  ) => Promise<AssignmentRecord>;
  onResetAssignmentData: (
    assignmentId: string,
    assignmentCode?: string
  ) => Promise<ResetAssignmentResult>;
  onUpsertFolder?: (
    folder: Omit<AssignmentFolderRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onDeleteFolder?: (folderId: string) => Promise<void>;
  onMoveAssignmentToFolder?: (
    assignmentId: string,
    folderId: string | null
  ) => Promise<void>;
  onOpenStudentLink: (code: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AssignmentsTab: React.FC<AssignmentsTabProps> = ({
  teacherId,
  onOpenWorksheet,
  workspace,
  selectedClassId = 'all',
  selectedTrack = 'all',
  onClearFilters,
  onReloadWorkspace,
  preselectedErrorIds,
  drillPreset = null,
  builderOpenExternal,
  onCloseBuilderExternal,
  onCreateAssignment,
  onUpdateAssignment,
  onDeleteAssignment,
  onUpdateAssignmentStatus,
  onResetAssignmentData,
  onUpsertFolder,
  onDeleteFolder,
  onMoveAssignmentToFolder,
  onOpenStudentLink,
  onNotify,
}) => {
  const [selectedFolderKey, setSelectedFolderKey] = useState<'all' | 'unassigned' | string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'published'>('all');
  const [layoutMode, setLayoutMode] = useState<'list' | 'kanban'>('list');
  const [draggingAssignId, setDraggingAssignId] = useState<string | null>(null);
  const [draggingFolderId, setDraggingFolderId] = useState<string | null>(null);
  const [dragOverFolderKey, setDragOverFolderKey] = useState<string | null>(null);
  const [folderDropTarget, setFolderDropTarget] = useState<{
    folderId: string | null;
    zone: FolderDropZone;
    valid: boolean;
  } | null>(null);
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<Set<string>>(() => new Set());
  const [movingFolderId, setMovingFolderId] = useState<string | null>(null);

  const [folderModal, setFolderModal] = useState<{
    open: boolean;
    editing?: AssignmentFolderRecord | null;
    parentId?: string | null;
    name: string;
  }>({ open: false, editing: null, parentId: null, name: '' });
  const [deleteFolderTarget, setDeleteFolderTarget] =
    useState<AssignmentFolderRecord | null>(null);

  const [localBuilderOpen, setLocalBuilderOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<{
    assignment: AssignmentRecord;
    viewMode: 'edit' | 'preview';
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AssignmentRecord | null>(null);
  const [resetTarget, setResetTarget] = useState<AssignmentRecord | null>(null);
  const [resetting, setResetting] = useState(false);
  const [matrixState, setMatrixState] = useState<{
    open: boolean;
    assignmentId: string | null;
  }>({ open: false, assignmentId: null });
  const [keyAuditAssignment, setKeyAuditAssignment] = useState<AssignmentRecord | null>(null);

  const [publishModalTarget, setPublishModalTarget] = useState<{
    assignment: AssignmentRecord;
    issues: string[];
    afterPublishCopyZalo?: boolean;
    student?: StudentRecord;
  } | null>(null);
  const [cleanDataOnPublish, setCleanDataOnPublish] = useState(true);
  const [publishing, setPublishing] = useState(false);

  const [draftCopyPromptTarget, setDraftCopyPromptTarget] = useState<{
    assignment: AssignmentRecord;
    student?: StudentRecord;
  } | null>(null);

  const [justCreated, setJustCreated] = useState<{
    assignment: AssignmentRecord;
    student?: StudentRecord;
  } | null>(null);
  const [copiedExamCode, setCopiedExamCode] = useState<string | null>(null);

  const testStudentIdSet = useMemo(
    () =>
      new Set(
        workspace.students
          .filter((s) => isTestStudentAccount(s))
          .map((s) => s.id)
      ),
    [workspace.students]
  );

  const folders = workspace.folders ?? [];
  const { visibleNodes: visibleFolderNodes, allNodes: allFolderNodes } = useMemo(
    () => flattenFolderTree(folders, { collapsedIds: collapsedFolderIds }),
    [folders, collapsedFolderIds]
  );

  const folderMatchingIds = useMemo(() => {
    if (selectedFolderKey === 'all' || selectedFolderKey === 'unassigned') return null;
    return getFolderSubtreeIds(folders, selectedFolderKey);
  }, [folders, selectedFolderKey]);

  const selectedClassMemberIds = useMemo(() => {
    if (selectedClassId === 'all') return null;
    return new Set(
      (workspace.classMembers ?? [])
        .filter((m) => m.class_id === selectedClassId)
        .map((m) => m.student_id)
    );
  }, [workspace.classMembers, selectedClassId]);

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workspace.assignments.filter((a) => {
      if (selectedTrack !== 'all' && (a.track ?? 'toeic') !== selectedTrack) {
        return false;
      }
      if (selectedClassId !== 'all' && selectedClassMemberIds) {
        const matchesClass = Boolean(a.target_class_ids?.includes(selectedClassId));
        const matchesSingleStudent = Boolean(
          a.student_id && selectedClassMemberIds.has(a.student_id)
        );
        const matchesDirectStudents = Boolean(
          a.assigned_student_ids?.some((id) => selectedClassMemberIds.has(id))
        );
        const isUntargeted =
          !a.student_id &&
          (!a.target_class_ids || a.target_class_ids.length === 0) &&
          (!a.assigned_student_ids || a.assigned_student_ids.length === 0);
        if (!matchesClass && !matchesSingleStudent && !matchesDirectStudents && !isUntargeted) {
          return false;
        }
      }
      if (selectedFolderKey === 'unassigned' && a.folder_id) return false;
      if (folderMatchingIds && (!a.folder_id || !folderMatchingIds.has(a.folder_id))) {
        return false;
      }
      const st = a.status ?? 'published';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (q) {
        const hay = `${a.title} ${a.code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    workspace.assignments,
    selectedTrack,
    selectedClassId,
    selectedClassMemberIds,
    selectedFolderKey,
    folderMatchingIds,
    statusFilter,
    searchQuery,
  ]);

  const countInFolder = (folderId: string) => {
    const ids = getFolderSubtreeIds(folders, folderId);
    return workspace.assignments.filter((a) => a.folder_id && ids.has(a.folder_id)).length;
  };

  const toggleCollapseFolder = (folderId: string) => {
    setCollapsedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const handleDropFolder = async (
    sourceFolderId: string,
    targetFolderId: string | null,
    zone: FolderDropZone
  ) => {
    if (!onUpsertFolder || !sourceFolderId) return;
    const plan = computeFolderMovePatch({
      folders,
      sourceFolderId,
      targetFolderId,
      zone,
    });
    if (!plan.ok) {
      if (plan.reason === 'cycle_or_self') {
        onNotify('Không thể kéo thư mục cha vào chính nó hoặc thư mục con của nó.', 'error');
      }
      return;
    }
    setMovingFolderId(sourceFolderId);
    try {
      for (const f of plan.updates) {
        await onUpsertFolder({
          id: f.id,
          name: f.name,
          parent_id: f.parent_id,
          color: f.color,
          sort_order: f.sort_order,
        });
      }
      if (zone === 'inside' && targetFolderId) {
        setCollapsedFolderIds((prev) => {
          if (!prev.has(targetFolderId)) return prev;
          const next = new Set(prev);
          next.delete(targetFolderId);
          return next;
        });
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể di chuyển thư mục.',
        'error'
      );
    } finally {
      setMovingFolderId(null);
      setDraggingFolderId(null);
      setFolderDropTarget(null);
    }
  };

  const unassignedCount = useMemo(
    () => workspace.assignments.filter((a) => !a.folder_id).length,
    [workspace.assignments]
  );

  const runPreflightCheck = (assignId: string): string[] => {
    const qs = workspace.questions.filter((q) => q.assignment_id === assignId);
    const issues: string[] = [];
    if (qs.length === 0) {
      issues.push('Bài tập chưa có câu hỏi nào.');
      return issues;
    }
    const missingAnswers = qs.filter(
      (q) => !['A', 'B', 'C', 'D'].includes(q.correct_option)
    );
    if (missingAnswers.length > 0) {
      issues.push(
        `${missingAnswers.length} câu hỏi chưa có đáp án đúng hợp lệ (A/B/C/D).`
      );
    }
    const missingAudio = qs.filter(
      (q) => q.part >= 1 && q.part <= 4 && !q.audio_url?.trim()
    );
    if (missingAudio.length > 0) {
      issues.push(
        `${missingAudio.length} câu Listening (Part 1–4) chưa gắn đường dẫn Audio.`
      );
    }
    return issues;
  };

  const openPublishConfirm = (
    assign: AssignmentRecord,
    options?: { afterPublishCopyZalo?: boolean; student?: StudentRecord }
  ) => {
    const issues = runPreflightCheck(assign.id);
    setCleanDataOnPublish(true);
    setPublishModalTarget({
      assignment: assign,
      issues,
      afterPublishCopyZalo: options?.afterPublishCopyZalo,
      student: options?.student,
    });
  };

  const executePublish = async () => {
    if (!publishModalTarget) return;
    const { assignment, afterPublishCopyZalo, student } = publishModalTarget;
    setPublishing(true);
    try {
      if (cleanDataOnPublish) {
        await onResetAssignmentData(assignment.id, assignment.code);
      }
      await onUpdateAssignmentStatus(assignment.id, 'published');
      onNotify(
        cleanDataOnPublish
          ? `Đã dọn sạch dữ liệu thử & xuất bản bài "${assignment.title}".`
          : `Đã xuất bản bài "${assignment.title}".`
      );
      if (afterPublishCopyZalo) {
        performCopyZaloInvite(assignment, student);
      }
      setPublishModalTarget(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể xuất bản bài tập.',
        'error'
      );
    } finally {
      setPublishing(false);
    }
  };

  const isBuilderOpen =
    Boolean(builderOpenExternal) || localBuilderOpen || Boolean(editingTarget);
  const closeBuilder = () => {
    setLocalBuilderOpen(false);
    setEditingTarget(null);
    onCloseBuilderExternal?.();
  };

  const performCopyZaloInvite = (assign: AssignmentRecord, student?: StudentRecord) => {
    const link = buildStudentExamLink(assign.code);
    const msg = [
      `Chào ${student?.name ?? 'em'}, thầy/cô gửi bài luyện tập TOEIC mới:`,
      `• Bài: ${assign.title}`,
      `• Thời gian: ${assign.time_limit_minutes} phút`,
      `• Link làm bài: ${link}`,
      student ? `• Mã PIN vào bài: ${student.pin_code}` : null,
      `Làm xong bấm Nộp bài để hệ thống gửi kết quả tự động nhé!`,
    ]
      .filter(Boolean)
      .join('\n');

    navigator.clipboard
      ?.writeText(msg)
      .then(() => onNotify('Đã copy Link sạch + Mã PIN gửi Zalo!'))
      .catch(() => onNotify(`Link bài tập: ${link}`));
  };

  const handleCopyZaloInvite = (assign: AssignmentRecord, student?: StudentRecord) => {
    if ((assign.status ?? 'published') !== 'published') {
      setDraftCopyPromptTarget({ assignment: assign, student });
      return;
    }
    performCopyZaloInvite(assign, student);
  };

  const handleCopyCleanExamLink = (assign: AssignmentRecord) => {
    const link = buildStudentExamLink(assign.code);
    navigator.clipboard
      ?.writeText(link)
      .then(() => {
        setCopiedExamCode(assign.code);
        window.setTimeout(() => {
          setCopiedExamCode((prev) => (prev === assign.code ? null : prev));
        }, 1800);
        onNotify(`Đã copy link sạch /exam/${assign.code} (dùng cho Học sinh Test hoặc HS được giao bài)!`);
      })
      .catch(() => onNotify(`Link bài tập: ${link}`, 'info'));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Giao bài tập & Link gửi Học sinh
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Tạo bài Micro-Homework hoặc Weakness Drill, copy link & mã PIN 4 số gửi học sinh làm online
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setMatrixState({
                open: true,
                assignmentId: filteredAssignments[0]?.id ?? null,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>Tiến độ Classroom</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingTarget(null);
              setLocalBuilderOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo bài tập mới</span>
          </button>
        </div>
      </div>

      {onReloadWorkspace && <ClassWorksheets teacherId={teacherId} workspace={workspace} selectedClassId={selectedClassId}
        reload={onReloadWorkspace} open={onOpenWorksheet} notify={onNotify} />}

      <TeacherVideoAssignments classes={workspace.classes ?? []} selectedClassId={selectedClassId} onNotify={onNotify} />

      {/* Newly Created Link Banner */}
      {justCreated ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider">
              Đã tạo link gửi học sinh thành công
            </div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">
              {justCreated.assignment.title} • Link:{' '}
              <code className="font-mono text-emerald-800 bg-white px-2 py-0.5 rounded border border-emerald-200">
                /exam/{justCreated.assignment.code}
              </code>
              {justCreated.student ? (
                <span className="ml-2 text-xs font-semibold text-slate-700">
                  (PIN: <b>{justCreated.student.pin_code}</b>)
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopyCleanExamLink(justCreated.assignment)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-800 bg-white border border-indigo-300 rounded-lg hover:bg-indigo-50"
            >
              {copiedExamCode === justCreated.assignment.code ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Link2 className="w-3.5 h-3.5" />
              )}
              <span>
                {copiedExamCode === justCreated.assignment.code
                  ? 'Đã copy link!'
                  : `Copy /exam/${justCreated.assignment.code}`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleCopyZaloInvite(justCreated.assignment, justCreated.student)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Link + PIN gửi Zalo</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenStudentLink(justCreated.assignment.code)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>Mở link Học sinh</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* #415 Hierarchical Folder Breadcrumb */}
      {(() => {
        const bcItems: LucianBreadcrumbItem[] = [
          {
            id: 'all',
            label: 'Kho đề & Bài tập',
            onClick: () => setSelectedFolderKey('all'),
          },
        ];
        if (selectedFolderKey === 'unassigned') {
          bcItems.push({ id: 'unassigned', label: 'Chưa phân loại', current: true });
        } else if (selectedFolderKey !== 'all') {
          const trail = getFolderBreadcrumbTrail(folders, selectedFolderKey);
          trail.forEach((node, idx) => {
            const isLast = idx === trail.length - 1;
            bcItems.push(
              isLast
                ? { id: node.id, label: node.name, current: true }
                : { id: node.id, label: node.name, onClick: () => setSelectedFolderKey(node.id) }
            );
          });
        }
        return (
          <LucianBreadcrumb
            homeLabel="Tất cả thư mục"
            onHomeClick={() => setSelectedFolderKey('all')}
            items={bcItems}
          />
        );
      })()}

      {/* 2-Column Folder + Assignments Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5 items-start">
        {/* Left Folder Sidebar (~240px) */}
        <aside className="bg-white border border-slate-200 rounded-xl p-3 space-y-2 lg:sticky lg:top-20">
          <div className="flex items-center justify-between px-1.5 pb-1 border-b border-slate-100">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Thư mục
            </span>
            {onUpsertFolder ? (
              <button
                type="button"
                onClick={() =>
                  setFolderModal({ open: true, editing: null, parentId: null, name: '' })
                }
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>+ Thư mục</span>
              </button>
            ) : null}
          </div>

          <div className="space-y-1 text-xs">
            <button
              type="button"
              onClick={() => setSelectedFolderKey('all')}
              onDragOver={(e) => {
                const activeFolderId =
                  draggingFolderId ||
                  (e.dataTransfer.types.includes('application/x-assignment-folder')
                    ? draggingFolderId
                    : null);
                if (!activeFolderId) return;
                e.preventDefault();
                const valid = canMoveFolderToParent(folders, activeFolderId, null);
                e.dataTransfer.dropEffect = valid ? 'move' : 'none';
                setFolderDropTarget({ folderId: null, zone: 'inside', valid });
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setFolderDropTarget((prev) =>
                    prev?.folderId === null ? null : prev
                  );
                }
              }}
              onDrop={(e) => {
                const activeFolderId =
                  draggingFolderId ||
                  e.dataTransfer.getData('application/x-assignment-folder');
                if (!activeFolderId) return;
                e.preventDefault();
                setFolderDropTarget(null);
                setDraggingFolderId(null);
                void handleDropFolder(activeFolderId, null, 'inside');
              }}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg font-medium transition-colors ${
                folderDropTarget?.folderId === null
                  ? 'bg-indigo-100 ring-2 ring-indigo-500 text-indigo-900'
                  : selectedFolderKey === 'all'
                    ? 'bg-blue-50 text-blue-800 font-semibold'
                    : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <FolderOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span className="truncate">
                  {folderDropTarget?.folderId === null
                    ? 'Thả để đưa ra thư mục gốc'
                    : 'Tất cả bài tập'}
                </span>
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {workspace.assignments.length}
              </span>
            </button>

            {draggingFolderId &&
            folders.find((f) => f.id === draggingFolderId)?.parent_id ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setFolderDropTarget({ folderId: null, zone: 'inside', valid: true });
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setFolderDropTarget((prev) =>
                      prev?.folderId === null ? null : prev
                    );
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const activeFolderId =
                    draggingFolderId ||
                    e.dataTransfer.getData('application/x-assignment-folder');
                  setFolderDropTarget(null);
                  setDraggingFolderId(null);
                  if (activeFolderId) {
                    void handleDropFolder(activeFolderId, null, 'inside');
                  }
                }}
                className={`px-2.5 py-1.5 rounded-lg border border-dashed text-[11px] font-semibold text-center transition-colors ${
                  folderDropTarget?.folderId === null
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                    : 'border-slate-300 bg-slate-50 text-slate-600'
                }`}
              >
                ↑ Thả vào đây để tách ra Thư mục gốc (Cấp 1)
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => setSelectedFolderKey('unassigned')}
              onDragOver={(e) => {
                if (draggingFolderId) return;
                e.preventDefault();
                setDragOverFolderKey('unassigned');
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDragOverFolderKey(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverFolderKey(null);
                if (draggingAssignId && onMoveAssignmentToFolder) {
                  void onMoveAssignmentToFolder(draggingAssignId, null);
                }
                setDraggingAssignId(null);
              }}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg font-medium transition-colors ${
                dragOverFolderKey === 'unassigned'
                  ? 'bg-amber-100 ring-2 ring-amber-400'
                  : selectedFolderKey === 'unassigned'
                    ? 'bg-blue-50 text-blue-800 font-semibold'
                    : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Folder className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Chưa phân loại</span>
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {unassignedCount}
              </span>
            </button>

            {onUpsertFolder && folders.length >= 2 ? (
              <div className="px-1.5 pt-1 text-[10px] text-slate-400">
                Mẹo: Kéo thư mục thả vào giữa thư mục khác để làm thư mục con, hoặc lên mép để đổi thứ tự.
              </div>
            ) : null}

            {visibleFolderNodes.map(({ folder, depth, hasChildren }) => {
              const isCollapsed = collapsedFolderIds.has(folder.id);
              const isDraggingSelf = draggingFolderId === folder.id;
              const isDropForThis =
                folderDropTarget?.folderId === folder.id ? folderDropTarget : null;
              const isInsideDrop = isDropForThis?.zone === 'inside';
              const isBeforeDrop = isDropForThis?.zone === 'before';
              const isAfterDrop = isDropForThis?.zone === 'after';

              return (
                <div key={folder.id} className="relative pt-0.5">
                  {isBeforeDrop ? (
                    <div
                      className={`h-0.5 rounded-full mx-1 mb-0.5 ${
                        isDropForThis?.valid ? 'bg-indigo-600' : 'bg-rose-500'
                      }`}
                    />
                  ) : null}
                  <div
                    draggable={Boolean(onUpsertFolder) && !movingFolderId}
                    onDragStart={(e) => {
                      if (!onUpsertFolder) return;
                      e.stopPropagation();
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('application/x-assignment-folder', folder.id);
                      setDraggingAssignId(null);
                      setDraggingFolderId(folder.id);
                    }}
                    onDragEnd={() => {
                      setDraggingFolderId(null);
                      setFolderDropTarget(null);
                      setDragOverFolderKey(null);
                    }}
                    onDragOver={(e) => {
                      const isFolderDrag =
                        Boolean(draggingFolderId) ||
                        e.dataTransfer.types.includes('application/x-assignment-folder');
                      if (isFolderDrag && draggingFolderId) {
                        e.preventDefault();
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio =
                          rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
                        const zone: FolderDropZone =
                          ratio < 0.24 ? 'before' : ratio > 0.76 ? 'after' : 'inside';
                        const targetParent =
                          zone === 'inside' ? folder.id : folder.parent_id ?? null;
                        const valid =
                          folder.id !== draggingFolderId &&
                          canMoveFolderToParent(folders, draggingFolderId, targetParent);
                        e.dataTransfer.dropEffect = valid ? 'move' : 'none';
                        setFolderDropTarget({ folderId: folder.id, zone, valid });
                        return;
                      }
                      if (draggingAssignId) {
                        e.preventDefault();
                        setDragOverFolderKey(folder.id);
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        setDragOverFolderKey((prev) =>
                          prev === folder.id ? null : prev
                        );
                        setFolderDropTarget((prev) =>
                          prev?.folderId === folder.id ? null : prev
                        );
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const activeFolderId =
                        draggingFolderId ||
                        e.dataTransfer.getData('application/x-assignment-folder');
                      if (activeFolderId) {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio =
                          rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
                        const zone: FolderDropZone =
                          ratio < 0.24 ? 'before' : ratio > 0.76 ? 'after' : 'inside';
                        setFolderDropTarget(null);
                        setDraggingFolderId(null);
                        void handleDropFolder(activeFolderId, folder.id, zone);
                        return;
                      }
                      setDragOverFolderKey(null);
                      if (draggingAssignId && onMoveAssignmentToFolder) {
                        void onMoveAssignmentToFolder(draggingAssignId, folder.id);
                      }
                      setDraggingAssignId(null);
                    }}
                    style={{ paddingLeft: `${8 + Math.min(depth, 5) * 14}px` }}
                    className={`group flex items-center justify-between pr-2 py-1.5 rounded-lg transition-colors ${
                      isDraggingSelf
                        ? 'opacity-45 bg-slate-100 ring-1 ring-slate-300'
                        : isInsideDrop
                          ? isDropForThis?.valid
                            ? 'bg-indigo-100 ring-2 ring-indigo-500 text-indigo-950'
                            : 'bg-rose-50 ring-2 ring-rose-400 text-rose-800'
                          : dragOverFolderKey === folder.id
                            ? 'bg-blue-100 ring-2 ring-blue-400'
                            : selectedFolderKey === folder.id
                              ? 'bg-blue-50 text-blue-800 font-semibold'
                              : depth > 0
                                ? 'text-slate-600 hover:bg-slate-50'
                                : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex-1 flex items-center gap-1 min-w-0">
                      {onUpsertFolder ? (
                        <GripVertical
                          className="w-3 h-3 text-slate-300 group-hover:text-slate-500 cursor-grab active:cursor-grabbing shrink-0"
                          aria-hidden="true"
                        />
                      ) : null}
                      {hasChildren ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCollapseFolder(folder.id);
                          }}
                          className="p-0.5 text-slate-400 hover:text-slate-700 shrink-0"
                          title={isCollapsed ? 'Mở rộng thư mục con' : 'Thu gọn thư mục con'}
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                      ) : (
                        <span className="w-3 shrink-0" />
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedFolderKey(folder.id)}
                        className="flex-1 flex items-center gap-1.5 text-left truncate"
                      >
                        <Folder
                          className={`shrink-0 ${
                            depth === 0
                              ? 'w-3.5 h-3.5 text-amber-500'
                              : depth === 1
                                ? 'w-3 h-3 text-emerald-500'
                                : 'w-3 h-3 text-sky-500'
                          }`}
                        />
                        <span className="truncate">{folder.name}</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {isInsideDrop ? (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            isDropForThis?.valid
                              ? 'bg-indigo-600 text-white'
                              : 'bg-rose-600 text-white'
                          }`}
                        >
                          {isDropForThis?.valid ? '↳ Làm con' : 'Không hợp lệ'}
                        </span>
                      ) : (
                        <>
                          <span className="text-[11px] text-slate-400 tabular-nums mr-1">
                            {countInFolder(folder.id)}
                          </span>
                          {onUpsertFolder ? (
                            <button
                              type="button"
                              onClick={() =>
                                setFolderModal({
                                  open: true,
                                  editing: null,
                                  parentId: folder.id,
                                  name: '',
                                })
                              }
                              className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-blue-600"
                              title="Thêm thư mục con"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          ) : null}
                          {onUpsertFolder ? (
                            <button
                              type="button"
                              onClick={() =>
                                setFolderModal({
                                  open: true,
                                  editing: folder,
                                  parentId: folder.parent_id,
                                  name: folder.name,
                                })
                              }
                              className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-blue-600"
                              title="Đổi tên / Chuyển thư mục cha"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          ) : null}
                          {onDeleteFolder ? (
                            <button
                              type="button"
                              onClick={() => setDeleteFolderTarget(folder)}
                              className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-rose-600"
                              title="Xóa thư mục"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>
                  {isAfterDrop ? (
                    <div
                      className={`h-0.5 rounded-full mx-1 mt-0.5 ${
                        isDropForThis?.valid ? 'bg-indigo-600' : 'bg-rose-500'
                      }`}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </aside>

        {/* Right Column: Search, Filter & Assignment Cards */}
        <div className="space-y-4 min-w-0">
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm theo tên bài hoặc mã bài (VD: HW-460)..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {layoutMode === 'list' ? (
                <LucianElasticTabs
                  size="sm"
                  items={[
                    { id: 'all' as const, label: 'Tất cả' },
                    { id: 'draft' as const, label: 'Bản nháp' },
                    { id: 'published' as const, label: 'Đã xuất bản' },
                  ]}
                  value={statusFilter}
                  onChange={(val) => setStatusFilter(val)}
                />
              ) : null}
              <LucianElasticTabs
                size="sm"
                items={[
                  { id: 'list' as const, label: 'Danh sách', icon: List },
                  { id: 'kanban' as const, label: 'Bảng Kanban', icon: LayoutGrid },
                ]}
                value={layoutMode}
                onChange={(mode) => setLayoutMode(mode)}
              />
            </div>
          </div>

          {layoutMode === 'kanban' ? (
            (() => {
              const kanbanCols: LucianKanbanColumn<AssignmentStatus>[] = [
                { id: 'draft', title: 'Bản nháp', tone: 'amber' },
                { id: 'published', title: 'Đang giao', tone: 'mint', isDoneColumn: true },
                { id: 'archived', title: 'Lưu trữ', tone: 'slate' },
              ];
              const q = searchQuery.trim().toLowerCase();
              const kanbanCards: LucianKanbanCard<AssignmentStatus>[] = workspace.assignments
                .filter((a) => {
                  if (selectedTrack !== 'all' && (a.track ?? 'toeic') !== selectedTrack) {
                    return false;
                  }
                  if (selectedClassId !== 'all' && selectedClassMemberIds) {
                    const mClass = Boolean(a.target_class_ids?.includes(selectedClassId));
                    const mSingle = Boolean(a.student_id && selectedClassMemberIds.has(a.student_id));
                    const mDirect = Boolean(
                      a.assigned_student_ids?.some((id) => selectedClassMemberIds.has(id))
                    );
                    const isUntargeted =
                      !a.student_id &&
                      (!a.target_class_ids || a.target_class_ids.length === 0) &&
                      (!a.assigned_student_ids || a.assigned_student_ids.length === 0);
                    if (!mClass && !mSingle && !mDirect && !isUntargeted) return false;
                  }
                  if (selectedFolderKey === 'unassigned' && a.folder_id) return false;
                  if (
                    folderMatchingIds &&
                    (!a.folder_id || !folderMatchingIds.has(a.folder_id))
                  ) {
                    return false;
                  }
                  if (q) {
                    const hay = `${a.title} ${a.code}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                  }
                  return true;
                })
                .map((assign) => ({
                  id: assign.id,
                  columnId: (assign.status ?? 'published') as AssignmentStatus,
                  title: assign.title,
                  subtitle: `${ASSIGNMENT_TYPE_LABELS[assign.type]} · Mã ${assign.code}`,
                  badge: TRACK_META[assign.track ?? 'toeic'].shortLabel,
                  badgeClass: TRACK_META[assign.track ?? 'toeic'].badgeClass,
                  meta: `${assign.time_limit_minutes} phút`,
                  actionLabel: 'Mở & Chỉnh sửa',
                  onOpen: () =>
                    setEditingTarget({ assignment: assign, viewMode: 'edit' }),
                }));

              return (
                <LucianKanbanBoard
                  columns={kanbanCols}
                  cards={kanbanCards}
                  onMoveCard={(cardId, nextStatus) => {
                    void onUpdateAssignmentStatus(cardId, nextStatus)
                      .then(() => {
                        onNotify(
                          `Đã chuyển trạng thái bài sang "${
                            nextStatus === 'published'
                              ? 'Đang giao'
                              : nextStatus === 'draft'
                                ? 'Bản nháp'
                                : 'Lưu trữ'
                          }".`,
                          'success'
                        );
                      })
                      .catch((err) => {
                        onNotify(
                          err instanceof Error
                            ? err.message
                            : 'Không thể cập nhật trạng thái bài.',
                          'error'
                        );
                      });
                  }}
                />
              );
            })()
          ) : filteredAssignments.length === 0 ? (
            selectedClassId !== 'all' || selectedTrack !== 'all' ? (
              <FilteredEmptyBanner
                selectedClassId={selectedClassId}
                selectedTrack={selectedTrack}
                classes={workspace.classes}
                entityLabel="bài tập"
                onResetFilters={onClearFilters}
              />
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                Không có bài tập nào khớp bộ lọc trong thư mục này.
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {filteredAssignments.map((assign) => {
          const qCount = workspace.questions.filter(
            (q) => q.assignment_id === assign.id
          ).length;
          const assignSubs = workspace.submissions.filter(
            (s) => s.assignment_id === assign.id
          );
          const subCount = assignSubs.filter(
            (s) => !testStudentIdSet.has(s.student_id)
          ).length;
          const testSubCount = assignSubs.length - subCount;
          const stu = assign.student_id
            ? workspace.students.find((s) => s.id === assign.student_id)
            : undefined;
          const examUrl = buildStudentExamLink(assign.code);
          const isPublished = (assign.status ?? 'published') === 'published';

          return (
            <div
              key={assign.id}
              draggable={Boolean(onMoveAssignmentToFolder)}
              onDragStart={() => setDraggingAssignId(assign.id)}
              onDragEnd={() => {
                setDraggingAssignId(null);
                setDragOverFolderKey(null);
              }}
              className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                isPublished ? 'border-slate-200' : 'border-amber-300/80 bg-amber-50/10'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-bold rounded-full border ${
                        isPublished
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {isPublished ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Đã xuất bản</span>
                        </>
                      ) : (
                        <>
                          <FlaskConical className="w-3 h-3" />
                          <span>Bản nháp</span>
                        </>
                      )}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border ${
                        TRACK_META[assign.track ?? 'toeic'].badgeClass
                      }`}
                    >
                      {TRACK_META[assign.track ?? 'toeic'].shortLabel}
                    </span>
                    <span className="px-2.5 py-0.5 text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded-full">
                      {ASSIGNMENT_TYPE_LABELS[assign.type]}
                    </span>
                    <span className="px-2 py-0.5 text-xs font-mono font-bold bg-slate-100 text-slate-700 rounded">
                      {assign.code}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setKeyAuditAssignment(assign)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-amber-800 bg-amber-50/70 hover:bg-amber-100 border border-amber-200 rounded-lg"
                      title="Rà soát & sửa nhanh đáp án chuẩn cả đề + chấm lại điểm"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Đáp án</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTarget({ assignment: assign, viewMode: 'preview' })
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                      title="Xem trước đề thi"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Xem</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTarget({ assignment: assign, viewMode: 'edit' })
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg"
                      title="Chỉnh sửa bài tập & câu hỏi"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Sửa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(assign)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                      title="Xóa bài tập"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <h3 className="text-base font-bold text-slate-900">{assign.title}</h3>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                  <span>
                    Số câu: <b>{qCount} câu</b>
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <b>{assign.time_limit_minutes} phút</b>
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    {assign.show_result_immediately ? (
                      <>
                        <Eye className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Hiện đáp án ngay</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                        <span>Ẩn đáp án sau nộp</span>
                      </>
                    )}
                  </span>
                </div>

                {(() => {
                  const targetClasses = (workspace.classes ?? []).filter((c) =>
                    assign.target_class_ids?.includes(c.id)
                  );
                  const realTargets = resolveTargetStudentsForAssignment(
                    assign,
                    workspace.students,
                    workspace.classMembers ?? [],
                    { includeDemoAccounts: false }
                  );
                  const progressList = realTargets.map((s) =>
                    computeAssignmentStudentProgress(assign, s.id, workspace.submissions)
                  );
                  const redoCount = progressList.filter((p) => p.status === 'needs_redo').length;
                  const overdueCount = progressList.filter((p) => p.isOverdue).length;
                  return (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>
                          Giao cho:{' '}
                          <b className="text-slate-800">
                            {targetClasses.length > 0
                              ? `${targetClasses.map((c) => c.name).join(', ')} (${realTargets.length} HS)`
                              : stu?.name ?? `Tất cả (${realTargets.length} HS)`}
                          </b>
                        </span>
                        {targetClasses.map((cls) => {
                          const opt = getClassColorOption(cls.color);
                          return (
                            <span
                              key={cls.id}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${opt.pillClass}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                              {cls.name}
                            </span>
                          );
                        })}
                        {stu ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                            <KeyRound className="w-3 h-3" /> PIN: {stu.pin_code}
                          </span>
                        ) : null}
                        <span>•</span>
                        <span>
                          Đã nộp: <b>{subCount}</b> lượt
                          {testSubCount > 0 ? (
                            <span className="text-violet-700 font-semibold">
                              {' '}
                              (+{testSubCount} test)
                            </span>
                          ) : null}{' '}
                          • {formatDateVi(assign.created_at)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {assign.due_at && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium border ${
                              overdueCount > 0
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            Hạn: {new Date(assign.due_at).toLocaleString('vi-VN')}
                            {overdueCount > 0 ? ` (${overdueCount} HS quá hạn)` : ''}
                          </span>
                        )}
                        {redoCount > 0 && (
                          <span className="px-2 py-0.5 rounded font-semibold bg-rose-100 text-rose-900 border border-rose-200">
                            {redoCount} HS cần sửa (Redo)
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setMatrixState({ open: true, assignmentId: assign.id })
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                        >
                          <ClipboardCheck className="w-3 h-3" />
                          Theo dõi lớp ({progressList.filter((p) => p.status === 'completed').length}/
                          {realTargets.length})
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                {onMoveAssignmentToFolder && folders.length > 0 ? (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Folder className="w-3 h-3 text-slate-400" />
                      <span>Thư mục:</span>
                    </span>
                    <select
                      value={assign.folder_id ?? ''}
                      onChange={(e) =>
                        void onMoveAssignmentToFolder(
                          assign.id,
                          e.target.value || null
                        )
                      }
                      className="px-2 py-1 text-[11px] border border-slate-200 rounded-md bg-slate-50 text-slate-700"
                    >
                      <option value="">Chưa phân loại</option>
                      {allFolderNodes.map(({ folder, depth }) => (
                        <option key={folder.id} value={folder.id}>
                          {`${'\u00A0\u00A0'.repeat(depth)}${depth > 0 ? '↳ ' : ''}${folder.name}`}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                  <div className="flex items-center gap-2 min-w-0">
                    <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate font-mono">{examUrl}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCleanExamLink(assign)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-[11px] font-bold text-indigo-700 shrink-0 transition-colors"
                    title={`Copy nhanh đường dẫn /exam/${assign.code} để dán sang cửa sổ Học sinh Test`}
                  >
                    {copiedExamCode === assign.code ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>
                      {copiedExamCode === assign.code
                        ? 'Đã copy!'
                        : `Copy /exam/${assign.code}`}
                    </span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyZaloInvite(assign, stu)}
                    className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Link gửi HS</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenStudentLink(assign.code)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100"
                    title="Mở link làm bài của học sinh để kiểm tra bằng PIN Học sinh Test"
                  >
                    <FlaskConical className="w-3.5 h-3.5" />
                    <span>Mở link Học sinh</span>
                  </button>

                  {isPublished ? (
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateAssignmentStatus(assign.id, 'draft').then(() =>
                          onNotify(`Đã chuyển "${assign.title}" về Bản nháp.`, 'info')
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200"
                      title="Tạm đóng link học sinh để chỉnh sửa/kiểm tra lại"
                    >
                      <span>Về Nháp</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openPublishConfirm(assign)}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                      title="Kiểm tra & Xuất bản chính thức cho học sinh"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Xuất bản</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setResetTarget(assign)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
                    title="Reset dữ liệu thử nghiệm & bản nháp"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
            </div>
          )}
        </div>
      </div>

      {isBuilderOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Trình soạn Đề thi..." />}>
          <AssignmentBuilderModal
            open={isBuilderOpen}
            onClose={closeBuilder}
            students={workspace.students}
            classes={workspace.classes ?? []}
            classMembers={workspace.classMembers ?? []}
            folders={folders}
            defaultFolderId={
              selectedFolderKey !== 'all' && selectedFolderKey !== 'unassigned'
                ? selectedFolderKey
                : null
            }
            defaultClassId={selectedClassId && selectedClassId !== 'all' ? selectedClassId : null}
            defaultTrack={selectedTrack && selectedTrack !== 'all' ? selectedTrack : null}
            errorBank={workspace.errorBank as ErrorBankRecord[]}
            allQuestions={workspace.questions}
            preselectedErrorIds={editingTarget ? undefined : preselectedErrorIds}
            drillPreset={editingTarget ? null : drillPreset}
            editingAssignment={editingTarget?.assignment ?? null}
            initialQuestions={
              editingTarget
                ? workspace.questions.filter(
                    (q) => q.assignment_id === editingTarget.assignment.id
                  )
                : undefined
            }
            initialViewMode={editingTarget?.viewMode ?? 'edit'}
            onCreate={async (assign, qs) => {
              const created = await onCreateAssignment(assign, qs);
              const stu = workspace.students.find((s) => s.id === created.student_id);
              setJustCreated({ assignment: created, student: stu });
            }}
            onUpdate={async (assignmentId, assign, qs) => {
              const updated = await onUpdateAssignment(assignmentId, assign, qs);
              const stu = workspace.students.find((s) => s.id === updated.student_id);
              if (justCreated?.assignment.id === assignmentId) {
                setJustCreated({ assignment: updated, student: stu });
              }
            }}
            onSaveDraftAndPreview={(savedCode) => {
              onOpenStudentLink(savedCode);
            }}
          />
        </Suspense>
      ) : null}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa bài tập?"
        message={
          deleteTarget
            ? `Xóa "${deleteTarget.title}" sẽ xóa luôn link làm bài và các lượt nộp gắn với bài này.`
            : ''
        }
        confirmLabel="Xóa bài tập"
        onConfirm={() => {
          if (deleteTarget) void onDeleteAssignment(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteFolderTarget)}
        title="Xóa thư mục?"
        message={
          deleteFolderTarget
            ? `Xóa thư mục "${deleteFolderTarget.name}"? Các bài tập bên trong sẽ không bị mất mà chuyển về mục Chưa phân loại.`
            : ''
        }
        confirmLabel="Xóa thư mục"
        onConfirm={() => {
          if (deleteFolderTarget && onDeleteFolder) {
            void onDeleteFolder(deleteFolderTarget.id);
            if (selectedFolderKey === deleteFolderTarget.id) {
              setSelectedFolderKey('all');
            }
          }
          setDeleteFolderTarget(null);
        }}
        onCancel={() => setDeleteFolderTarget(null)}
      />

      {/* Modal Tạo / Đổi tên Thư mục */}
      <Modal
        open={folderModal.open}
        onClose={() => setFolderModal({ open: false, editing: null, parentId: null, name: '' })}
        title={
          folderModal.editing
            ? 'Sửa / Di chuyển thư mục'
            : folderModal.parentId
              ? 'Tạo thư mục con'
              : 'Tạo thư mục mới'
        }
        maxWidthClass="max-w-sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!folderModal.name.trim() || !onUpsertFolder) return;
            await onUpsertFolder({
              id: folderModal.editing?.id,
              name: folderModal.name.trim(),
              parent_id: folderModal.parentId ?? null,
              color: folderModal.editing?.color ?? 'blue',
              sort_order: folderModal.editing?.sort_order ?? folders.length + 1,
            });
            setFolderModal({ open: false, editing: null, parentId: null, name: '' });
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tên thư mục
            </label>
            <input
              type="text"
              autoFocus
              required
              value={folderModal.name}
              onChange={(e) => setFolderModal((p) => ({ ...p, name: e.target.value }))}
              placeholder="VD: Giai đoạn 1 (Tuần 1–4) hoặc Tuần 1 · Buổi 1"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          {folders.length > 0 ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Thư mục cha (tuỳ chọn)
              </label>
              <select
                value={folderModal.parentId ?? ''}
                onChange={(e) =>
                  setFolderModal((p) => ({
                    ...p,
                    parentId: e.target.value ? e.target.value : null,
                  }))
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Thư mục gốc (Cấp 1)</option>
                {allFolderNodes
                  .filter(({ folder }) =>
                    folderModal.editing
                      ? canMoveFolderToParent(folders, folderModal.editing.id, folder.id)
                      : true
                  )
                  .map(({ folder, depth }) => (
                    <option key={folder.id} value={folder.id}>
                      {`${'\u00A0\u00A0'.repeat(depth)}${depth > 0 ? '↳ ' : ''}${folder.name}`}
                    </option>
                  ))}
              </select>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                setFolderModal({ open: false, editing: null, parentId: null, name: '' })
              }
              className="px-3.5 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
            >
              {folderModal.editing ? 'Lưu thay đổi' : 'Tạo thư mục'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal gợi ý Xuất bản khi Copy Link bài đang ở trạng thái Bản nháp */}
      <Modal
        open={Boolean(draftCopyPromptTarget)}
        onClose={() => setDraftCopyPromptTarget(null)}
        title="Bài tập đang ở trạng thái Bản nháp"
        subtitle="Học sinh sẽ chưa thể mở link làm bài khi bài đang ở trạng thái Bản nháp."
        maxWidthClass="max-w-md"
      >
        {draftCopyPromptTarget ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              Bài <b>{draftCopyPromptTarget.assignment.title}</b> hiện đang ở trạng thái{' '}
              <b>Bản nháp</b>. Bạn có muốn Xuất bản ngay trước khi copy link gửi học sinh không?
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = draftCopyPromptTarget;
                  setDraftCopyPromptTarget(null);
                  performCopyZaloInvite(target.assignment, target.student);
                }}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Chỉ copy link
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = draftCopyPromptTarget;
                  setDraftCopyPromptTarget(null);
                  openPublishConfirm(target.assignment, {
                    afterPublishCopyZalo: true,
                    student: target.student,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Xuất bản &amp; Copy Link</span>
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Modal Pre-flight Check & Xác nhận Xuất bản chính thức */}
      <Modal
        open={Boolean(publishModalTarget)}
        onClose={() => !publishing && setPublishModalTarget(null)}
        title="Xuất bản bài tập chính thức"
        subtitle={
          publishModalTarget
            ? `${publishModalTarget.assignment.title} (${publishModalTarget.assignment.code})`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        {publishModalTarget ? (
          <div className="space-y-4">
            {publishModalTarget.issues.length > 0 ? (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-rose-800">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Cảnh báo Pre-flight Check trước khi xuất bản:</span>
                </div>
                <ul className="list-disc pl-5 text-xs text-rose-700 space-y-1">
                  {publishModalTarget.issues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
                <p className="text-[11px] text-rose-600 pt-1">
                  Bạn nên bấm <b>Sửa</b> để bổ sung đầy đủ đáp án &amp; audio trước khi giao cho học sinh.
                </p>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Pre-flight Check đạt: Toàn bộ câu hỏi đã có đáp án đúng và Audio hợp lệ.</span>
              </div>
            )}

            <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={cleanDataOnPublish}
                onChange={(e) => setCleanDataOnPublish(e.target.checked)}
                className="mt-0.5 rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <b className="text-slate-900">
                  Xóa sạch toàn bộ dữ liệu kiểm tra trước đó (Khuyên dùng)
                </b>
                <br />
                Xóa hết lượt nghe audio, đáp án nháp trong trình duyệt và lịch sử làm thử để học sinh bắt đầu từ 0.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={publishing}
                onClick={() => setPublishModalTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={() => void executePublish()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{publishing ? 'Đang xuất bản...' : 'Xác nhận Xuất bản'}</span>
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Modal Reset dữ liệu 2 tùy chọn (A: Nhẹ, B: Dọn sạch) */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => !resetting && setResetTarget(null)}
        title="Reset dữ liệu thử nghiệm"
        subtitle={
          resetTarget
            ? `${resetTarget.title} (${resetTarget.code})`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        {resetTarget ? (
          <div className="space-y-3.5">
            <p className="text-xs text-slate-600">
              Chọn mức độ dọn dẹp cho bài tập này (key trình duyệt:{' '}
              <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">
                {getExamDraftStorageKey(resetTarget.code)}
              </code>
              ):
            </p>

            <button
              type="button"
              disabled={resetting}
              onClick={() => {
                const existed = clearAssignmentBrowserDraft(resetTarget.code);
                onNotify(
                  existed
                    ? `Đã xóa bản nháp trình duyệt của "${resetTarget.code}".`
                    : `Không có bản nháp dở nào trong trình duyệt cho "${resetTarget.code}".`,
                  'info'
                );
                setResetTarget(null);
              }}
              className="w-full text-left p-4 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition-colors space-y-1"
            >
              <div className="text-xs font-bold text-slate-900">
                Tùy chọn A (Nhẹ) — Chỉ xóa bản nháp đang dở trên trình duyệt này
              </div>
              <p className="text-xs text-slate-500">
                Xóa đáp án &amp; lượt nghe lưu tạm trong localStorage, giữ nguyên các bài đã nộp trên hệ thống.
              </p>
            </button>

            <button
              type="button"
              disabled={resetting}
              onClick={async () => {
                setResetting(true);
                try {
                  const res = await onResetAssignmentData(resetTarget.id, resetTarget.code);
                  onNotify(
                    `Đã dọn sạch "${resetTarget.code}": ${res.deleted_submissions} bài nộp, ${res.deleted_error_bank} câu trong Kho lỗi.`
                  );
                  setResetTarget(null);
                } catch (err) {
                  onNotify(
                    err instanceof Error ? err.message : 'Không thể reset dữ liệu bài tập.',
                    'error'
                  );
                } finally {
                  setResetting(false);
                }
              }}
              className="w-full text-left p-4 rounded-xl border border-rose-200 bg-rose-50/40 hover:border-rose-400 hover:bg-rose-50 transition-colors space-y-1"
            >
              <div className="text-xs font-bold text-rose-800">
                Tùy chọn B (Dọn sạch để giao lại) — Reset toàn bộ bài tập về trạng thái trắng
              </div>
              <p className="text-xs text-rose-700/80">
                Xóa bản nháp trình duyệt + xóa toàn bộ lượt nghe, đáp án, lịch sử nộp thử và câu lỗi ảo phát sinh trong Kho Câu yếu.
              </p>
            </button>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setResetTarget(null)}
                className="px-4 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Đóng
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      <ClassroomProgressMatrix
        open={matrixState.open}
        onClose={() => setMatrixState({ open: false, assignmentId: null })}
        assignments={filteredAssignments.length > 0 ? filteredAssignments : workspace.assignments}
        students={workspace.students}
        classes={workspace.classes ?? []}
        classMembers={workspace.classMembers ?? []}
        submissions={workspace.submissions}
        selectedClassId={selectedClassId}
        initialAssignmentId={matrixState.assignmentId}
        onReloadWorkspace={onReloadWorkspace ?? (async () => {})}
        onNotify={onNotify}
      />

      {keyAuditAssignment ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Rà soát Đáp án..." />}>
          <QuickAnswerKeyAuditModal
            open
            onClose={() => setKeyAuditAssignment(null)}
            title={`${keyAuditAssignment.title} (${keyAuditAssignment.code})`}
            questions={workspace.questions.filter(
              (q) => q.assignment_id === keyAuditAssignment.id
            )}
            onApplyChanges={async (changes: QuickKeyChangeEntry[]) => {
              const bulkRes = await dataService.bulkUpdateQuestionKeysAndRegrade(changes);
              await onReloadWorkspace?.();
              onNotify(
                `✓ Đã cập nhật đáp án ${bulkRes.updatedQuestionsCount} câu, chấm lại ${bulkRes.regradedAnswersTotal} câu trả lời & xóa ${bulkRes.deletedFalseErrorsTotal} lỗi oan!`
              );
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
};
