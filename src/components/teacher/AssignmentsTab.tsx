import { examAudienceIndex } from '../../utils/studentDelivery';
import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  FileUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Copy,
  Folder,
  FolderOpen,
  FolderPlus,
  GripVertical,
  LayoutGrid,
  Link2,
  List,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Send,
  Tag,
  Trash2,
  Video,
  X,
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
  ContentDistributionInput,
  ContentDistributionRecord,
  DrillPresetConfig,
  ErrorBankRecord,
  ResetAssignmentResult,
  StudentRecord,
  TRACK_META,
  WorkspaceSnapshot,
  ToeicPart,
  isTestStudentAccount,
} from '../../types';
import {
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
import {
  buildStudentAssignmentInviteMessage,
  copyTextToClipboard,
} from '../../utils/studentAssignmentLinks';
import { BookStack } from './assignments/BookCover';
import { AssignmentRow } from './assignments/AssignmentRow';
import { AssignmentQuickPreview } from './assignments/AssignmentQuickPreview';
import { EmptySearch } from './assignments/EmptySearch';
import {
  audienceLabel,
  filterBank,
  loadBankViewState,
  matchesClass,
  saveBankViewState,
  statusLabels,
  type StatusFilter,
} from './assignments/assignmentBank';
import './assignments/assignmentBank.css';
import { Suspense } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';
import { ModalLoadingSkeleton } from '../ui/Skeleton';
import { ClassroomProgressMatrix } from './classes/ClassroomProgressMatrix';
import type { QuickKeyChangeEntry } from './QuickAnswerKeyAuditModal';
import { ClassWorksheets } from './ClassWorksheets';
import { TeacherVideoAssignments } from './video/TeacherVideoAssignments';
import { AssignmentDeliveryDrawer } from './assignments/AssignmentDeliveryDrawer';
import { ContentTagsEditorModal } from './library/ContentTagsEditorModal';
import { DistributionManagerModal } from './library/DistributionManagerModal';
import { DistributionsPanel } from './library/DistributionsPanel';
import {
  formatFolderPath,
  groupDistributionsBySource,
  normalizeTagList,
  parseStructuredTag,
  type UnifiedLibraryItem,
} from '../../utils/contentLibrary';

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
  FcBreadcrumb,
  FcBreadcrumbItem,
  FcKanbanBoard,
  FcKanbanCard,
  FcKanbanColumn,
} from '../ui/patterns';

const PAGE_SIZE = 12;

interface AssignmentsTabProps {
  teacherId: string;
  startOnWorksheets?: boolean;
  onOpenWorksheet: (id: string) => void;
  workspace: WorkspaceSnapshot;
  selectedClassId?: string | 'all';
  onOpenProgress?: (classId: string, id: string) => void;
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
  startOnWorksheets,
  onOpenWorksheet,
  workspace,
  selectedClassId = 'all',
  onOpenProgress,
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
  const initialView = useMemo(() => loadBankViewState(teacherId), [teacherId]);
  const [section, setSection] = useState<'bank' | 'worksheets' | 'distributions' | 'video'>(
    startOnWorksheets ? 'worksheets' : initialView.section
  );
  const [distributionQuery, setDistributionQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagModalTarget, setTagModalTarget] = useState<AssignmentRecord | null>(null);
  const [distModalTarget, setDistModalTarget] = useState<UnifiedLibraryItem | null>(null);
  const [foldersOpen, setFoldersOpen] = useState(initialView.foldersOpen);
  const searchField = React.useRef<HTMLInputElement>(null);
  const listPaneRef = React.useRef<HTMLDivElement>(null);
  const savedScrollRef = React.useRef({
    listScrollTop: initialView.listScrollTop,
    previewScrollTop: initialView.previewScrollTop,
    windowScrollY: initialView.windowScrollY,
  });
  const didMountRef = React.useRef(false);
  const restoredListScrollRef = React.useRef(false);
  const [isSplitViewport, setIsSplitViewport] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsSplitViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const [selectedFolderKey, setSelectedFolderKey] = useState<'all' | 'unassigned' | string>(
    initialView.selectedFolderKey
  );
  const [searchQuery, setSearchQuery] = useState(initialView.searchQuery);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialView.statusFilter);
  const [layoutMode, setLayoutMode] = useState<'list' | 'kanban'>(initialView.layoutMode);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(
    initialView.selectedAssignmentId
  );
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

  const [localBuilderOpen, setLocalBuilderOpen] = useState<'create' | 'import' | null>(null);
  const [editingTarget, setEditingTarget] = useState<{
    assignment: AssignmentRecord;
    viewMode: 'edit' | 'preview';
    progress?: { submitted: number; total: number };
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AssignmentRecord | null>(null);
  const [resetTarget, setResetTarget] = useState<AssignmentRecord | null>(null);
  const [resetting, setResetting] = useState(false);
  const [progressId, openProgress] = useState<string | null>(null);
  const [keyAuditAssignment, setKeyAuditAssignment] = useState<AssignmentRecord | null>(null);

  const [publishModalTarget, setPublishModalTarget] = useState<{
    assignment: AssignmentRecord;
    issues: string[];
  } | null>(null);
  const [cleanDataOnPublish, setCleanDataOnPublish] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [recentId, setRecentId] = useState<string | null>(null);
  const recent = workspace.assignments.find(a => a.id === recentId && a.status !== 'archived');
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

  const [deliveryNow, setDeliveryNow] = useState(Date.now);
  React.useEffect(() => {
    const timer = window.setInterval(() => setDeliveryNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const deadlines = useMemo(() => examAudienceIndex(workspace, deliveryNow), [workspace, deliveryNow]);

  const scoped = useMemo(() => workspace.assignments.filter(a =>
    (selectedTrack === 'all' || (a.track ?? 'toeic') === selectedTrack) &&
    (selectedClassMemberIds && deadlines.has(a.id)
      ? [...selectedClassMemberIds].some(id => deadlines.get(a.id)?.has(id))
      : matchesClass(a, selectedClassId, selectedClassMemberIds))
  ), [deadlines, workspace.assignments, selectedTrack, selectedClassId, selectedClassMemberIds]);

  const distBySource = useMemo(
    () => groupDistributionsBySource(workspace.contentDistributions),
    [workspace.contentDistributions]
  );

  const availableTagChips = useMemo(() => {
    const counts = new Map<string, { raw: string; label: string; count: number }>();
    for (const a of scoped) {
      const seen = new Set<string>();
      for (const raw of normalizeTagList(a.tags)) {
        const parsed = parseStructuredTag(raw);
        const key = `${parsed.category}:${parsed.value.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const prev = counts.get(key);
        if (prev) prev.count += 1;
        else counts.set(key, { raw: parsed.raw, label: parsed.label, count: 1 });
      }
    }
    return [...counts.values()].sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi')
    );
  }, [scoped]);

  const { audiences, recipients, searchable } = useMemo(() => {
    const audiences = new Map<string, string>();
    const recipients = new Map<string, StudentRecord[]>();
    const searchable = new Map<string, string>();
    for (const a of workspace.assignments) {
      const assigned = deadlines.get(a.id);
      const targets = assigned
        ? workspace.students.filter(s => assigned.has(s.id) && !isTestStudentAccount(s))
        : resolveTargetStudentsForAssignment(a, workspace.students, workspace.classMembers ?? []);
      const label = assigned ? `${targets.length} học sinh đang được giao`
        : audienceLabel(a, workspace.classes ?? [], workspace.students, workspace.classMembers);
      const folderName = formatFolderPath(workspace.folders ?? [], a.folder_id);
      const tagWords = normalizeTagList(a.tags).map((t) => parseStructuredTag(t).value).join(' ');
      audiences.set(a.id, label);
      recipients.set(a.id, targets);
      searchable.set(a.id, [label, folderName, tagWords, ...targets.map(student => student.name)].join(' '));
    }
    return { audiences, recipients, searchable };
  }, [deadlines, workspace.assignments, workspace.classes, workspace.students, workspace.classMembers, workspace.folders]);

  const questionInfo = useMemo(() => {
    const result = new Map<string, { count: number; parts: ToeicPart[] }>();
    for (const q of workspace.questions) {
      const info = result.get(q.assignment_id) ?? { count: 0, parts: [] as ToeicPart[] };
      info.count++;
      if (!info.parts.includes(q.part)) info.parts.push(q.part);
      result.set(q.assignment_id, info);
    }
    return result;
  }, [workspace.questions]);
  const [partFilter, setPartFilter] = useState<ToeicPart | null>(initialView.partFilter);
  const showParts = selectedTrack === 'all' || selectedTrack === 'toeic';
  const partRows = useMemo(() => {
    const afterPart = !showParts || !partFilter
      ? scoped
      : scoped.filter(a => (a.track ?? 'toeic') === 'toeic' && questionInfo.get(a.id)?.parts.includes(partFilter));
    if (selectedTags.length === 0) return afterPart;
    const reqKeys = selectedTags.map((raw) => {
      const p = parseStructuredTag(raw);
      return `${p.category}:${p.value.toLowerCase()}`;
    });
    return afterPart.filter((a) => {
      const itemKeys = new Set(
        normalizeTagList(a.tags).map((raw) => {
          const p = parseStructuredTag(raw);
          return `${p.category}:${p.value.toLowerCase()}`;
        })
      );
      return reqKeys.every((k) => itemKeys.has(k));
    });
  }, [scoped, questionInfo, showParts, partFilter, selectedTags]);

  const { results: filteredAssignments, counts, without } = useMemo(() => filterBank(
    partRows, selectedFolderKey, folderMatchingIds, searchQuery,
    layoutMode === 'list' ? statusFilter : 'all', searchable
  ), [partRows, selectedFolderKey, folderMatchingIds, searchQuery, layoutMode, statusFilter, searchable]);

  const [sortByName, setSortByName] = useState(initialView.sortByName);
  const [page, setPage] = useState(initialView.page);
  const toolbarRef = React.useRef<HTMLDivElement>(null);
  const ordered = useMemo(() => sortByName
    ? filteredAssignments.toSorted((a, b) => a.title.localeCompare(b.title, 'vi', { numeric: true }))
    : filteredAssignments, [filteredAssignments, sortByName]);
  const pageCount = Math.ceil(ordered.length / PAGE_SIZE);
  const pageIndex = Math.min(page, Math.max(0, pageCount - 1));
  const start = pageIndex * PAGE_SIZE;
  const visible = ordered.slice(start, start + PAGE_SIZE);
  const splitActive = section === 'bank' && layoutMode === 'list' && isSplitViewport;

  const activeAssignment = useMemo(() => {
    if (!ordered.length) return null;
    if (selectedAssignmentId) {
      const match = ordered.find((a) => a.id === selectedAssignmentId);
      if (match) return match;
    }
    return visible[0] ?? ordered[0] ?? null;
  }, [ordered, visible, selectedAssignmentId]);

  const persistBankState = React.useCallback(() => {
    saveBankViewState(teacherId, {
      section,
      searchQuery,
      statusFilter,
      selectedFolderKey,
      partFilter,
      sortByName,
      layoutMode,
      foldersOpen,
      page: pageIndex,
      selectedAssignmentId: activeAssignment?.id ?? selectedAssignmentId,
      listScrollTop: savedScrollRef.current.listScrollTop,
      previewScrollTop: savedScrollRef.current.previewScrollTop,
      windowScrollY: savedScrollRef.current.windowScrollY,
    });
  }, [
    teacherId,
    section,
    searchQuery,
    statusFilter,
    selectedFolderKey,
    partFilter,
    sortByName,
    layoutMode,
    foldersOpen,
    pageIndex,
    activeAssignment?.id,
    selectedAssignmentId,
  ]);

  React.useEffect(() => {
    persistBankState();
  }, [persistBankState]);

  React.useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    setPage(0);
    savedScrollRef.current.listScrollTop = 0;
    if (listPaneRef.current) listPaneRef.current.scrollTop = 0;
  }, [selectedClassId, selectedTrack, selectedFolderKey, statusFilter, searchQuery, sortByName, partFilter]);

  // Restore scroll positions once on mount (list pane for split mode, window for compact mode).
  React.useEffect(() => {
    if (restoredListScrollRef.current || section !== 'bank') return;
    if (!ordered.length) return;
    restoredListScrollRef.current = true;
    const { listScrollTop, windowScrollY } = savedScrollRef.current;
    requestAnimationFrame(() => {
      if (splitActive && listPaneRef.current && listScrollTop > 0) {
        listPaneRef.current.scrollTop = listScrollTop;
      } else if (!splitActive && windowScrollY > 0) {
        window.scrollTo({ top: windowScrollY, behavior: 'instant' });
      }
    });
  }, [ordered.length, section, splitActive]);

  React.useEffect(() => {
    if (typeof window === 'undefined' || section !== 'bank' || splitActive) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        savedScrollRef.current.windowScrollY = window.scrollY;
        persistBankState();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
    };
  }, [section, splitActive, persistBankState]);

  const goToPage = (next: number) => {
    setPage(next);
    savedScrollRef.current.listScrollTop = 0;
    if (splitActive && listPaneRef.current) {
      listPaneRef.current.scrollTop = 0;
    } else {
      toolbarRef.current?.scrollIntoView({ block: 'start' });
    }
  };

  const submissionsById = useMemo(() => {
    const result = new Map<string, WorkspaceSnapshot['submissions']>();
    for (const sub of workspace.submissions) {
      const rows = result.get(sub.assignment_id) ?? [];
      rows.push(sub);
      result.set(sub.assignment_id, rows);
    }
    return result;
  }, [workspace.submissions]);

  const folderCounts = useMemo(() => {
    const result = new Map<string, number>();
    for (const a of scoped) {
      const id = a.folder_id ?? 'unassigned';
      result.set(id, (result.get(id) ?? 0) + 1);
    }
    for (const { folder } of allFolderNodes.toReversed()) {
      if (folder.parent_id) result.set(folder.parent_id,
        (result.get(folder.parent_id) ?? 0) + (result.get(folder.id) ?? 0));
    }
    return result;
  }, [scoped, allFolderNodes]);

  function chooseFolder(id: string) {
    setSelectedFolderKey(id);
    setFoldersOpen(false);
  }

  const currentFolder = selectedFolderKey === 'unassigned' ? 'Chưa phân loại'
    : folders.find(f => f.id === selectedFolderKey)?.name ?? 'Thư mục';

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

  const runPreflightCheck = (assignId: string): string[] => {
    const qs = workspace.questions.filter((q) => q.assignment_id === assignId);
    const issues: string[] = [];
    if (qs.length === 0) {
      issues.push('Bài tập chưa có câu hỏi nào.');
      return issues;
    }
    const missingAnswers = qs.filter(
      (q) => !q.accepted_answers?.length && !['A', 'B', 'C', 'D'].includes(q.correct_option)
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
        `${missingAudio.length} câu nghe chưa có tệp âm thanh.`
      );
    }
    return issues;
  };

  function openPublishConfirm(assignment: AssignmentRecord) {
    setCleanDataOnPublish(false);
    setPublishModalTarget({ assignment, issues: runPreflightCheck(assignment.id) });
  }

  async function changeStatus(a: AssignmentRecord, status: AssignmentStatus) {
    if (status === 'published') {
      openPublishConfirm(a);
      return;
    }
    try {
      await onUpdateAssignmentStatus(a.id, status);
      onNotify(`Đã chuyển “${a.title}” sang ${statusLabels[status].toLowerCase()}.`, 'info');
      setRecentId(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể đổi trạng thái đề.', 'error');
    }
  }

  const executePublish = async () => {
    if (!publishModalTarget || publishing) return;
    const { assignment } = publishModalTarget;
    setPublishing(true);
    try {
      if (cleanDataOnPublish) await onResetAssignmentData(assignment.id, assignment.code);
      await onUpdateAssignmentStatus(assignment.id, 'published');
      setRecentId(assignment.id);
      onNotify(`Đã giao “${assignment.title}”.`);
      setPublishModalTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể giao đề.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const isBuilderOpen =
    Boolean(builderOpenExternal || localBuilderOpen || editingTarget);
  const closeBuilder = () => {
    setLocalBuilderOpen(null);
    setEditingTarget(null);
    onCloseBuilderExternal?.();
  };

  const performCopyZaloInvite = (assign: AssignmentRecord, student?: StudentRecord) => {
    const link = buildStudentExamLink(assign.code);
    const trackShort = TRACK_META[assign.track ?? 'toeic']?.shortLabel;
    const msg = buildStudentAssignmentInviteMessage({
      target: { kind: 'exam', code: assign.code },
      title: assign.title,
      recipientName: student?.name,
      trackLabel: trackShort,
      timeLimitMinutes: assign.time_limit_minutes,
      dueAt: assign.due_at,
      studentPin: student?.pin_code,
      link,
    });

    void copyTextToClipboard(msg).then((ok) => {
      if (ok) {
        onNotify(student ? 'Đã chép lời mời kèm mã PIN.' : 'Đã chép lời mời gửi học sinh.');
      } else {
        onNotify(`Link bài tập: ${link}`, 'info');
      }
    });
  };

  const handleCopyCleanExamLink = (assign: AssignmentRecord) => {
    const link = buildStudentExamLink(assign.code);
    void copyTextToClipboard(link).then((ok) => {
      if (ok) {
        setCopiedExamCode(assign.code);
        window.setTimeout(() => {
          setCopiedExamCode((prev) => (prev === assign.code ? null : prev));
        }, 1800);
        onNotify(`Đã sao chép đường dẫn đề ${assign.code}.`);
      } else {
        onNotify(`Link bài tập: ${link}`, 'info');
      }
    });
  };

  const create = () => {
    setEditingTarget(null);
    setLocalBuilderOpen('create');
  };
  const sections = [
    { id: 'bank', label: 'Kho bài gốc', icon: FileText },
    { id: 'worksheets', label: 'Phiếu bài tập', icon: ClipboardList },
    { id: 'distributions', label: `Lượt giao bài${(workspace.contentDistributions?.length ?? 0) > 0 ? ` (${workspace.contentDistributions!.length})` : ''}`, icon: Send },
    { id: 'video', label: 'Video', icon: Video },
  ] as const;

  const openAssignmentDistManager = (a: AssignmentRecord) => {
    const info = questionInfo.get(a.id);
    const dists = distBySource.get(`assignment:${a.id}`) ?? [];
    setDistModalTarget({
      key: `assignment:${a.id}`,
      id: a.id,
      kind: 'assignment',
      title: a.title,
      code: a.code,
      status: a.status ?? 'published',
      folder_id: a.folder_id ?? null,
      folderPath: formatFolderPath(workspace.folders ?? [], a.folder_id),
      tags: normalizeTagList(a.tags),
      parsedTags: normalizeTagList(a.tags).map(parseStructuredTag),
      isTemplate: Boolean(a.is_template),
      metaText: `${info?.count ?? 0} câu · ${a.time_limit_minutes} phút · ${a.code}`,
      distributions: dists,
      activeDistributionCount: dists.filter((d) => d.status === 'published').length,
      searchHaystack: '',
      assignment: a,
    });
  };

  const handleSaveDistribution = async (input: ContentDistributionInput) => {
    await dataService.upsertContentDistribution(teacherId, input, {
      existingDistributions: workspace.contentDistributions ?? [],
      classMembers: workspace.classMembers ?? [],
      readingBook: distModalTarget?.readingBook,
    });
    await onReloadWorkspace?.();
    onNotify('Đã lưu lượt giao bài (không nhân bản nội dung).', 'success');
  };

  const handleDeleteDistribution = async (dist: ContentDistributionRecord) => {
    await dataService.deleteContentDistribution(dist, {
      existingDistributions: workspace.contentDistributions ?? [],
      classMembers: workspace.classMembers ?? [],
    });
    await onReloadWorkspace?.();
    onNotify(`Đã xóa lượt giao "${dist.label}".`, 'info');
  };
  const copyInvitation = (a: AssignmentRecord) =>
    performCopyZaloInvite(a, workspace.students.find(s => s.id === a.student_id));

  return (
    <div className="assignment-shelf" data-library={section === 'bank'} data-split={splitActive}>
      <header className="bank-heading">
        {section === 'bank' && <BookStack />}
        {section === 'bank' ? (
          <div className="bank-heading-row">
            <div className="bank-heading-left">
              <h1>Kho đề</h1>
              <nav aria-label="Loại bài tập">
                {sections.map(({ id, label, icon: Icon }) =>
                  (id === 'worksheets' && !onReloadWorkspace) || id === 'bank' ? null : (
                    <button type="button" key={id} aria-pressed={false} onClick={() => setSection(id)}>
                      <Icon size={15} />{label}
                    </button>
                  )
                )}
              </nav>
            </div>
            <div className="bank-create">
              <button type="button" className="bank-main-action" onClick={create}><Plus size={17} />Tạo đề</button>
              <button type="button" title="Nhập đề" onClick={() => setLocalBuilderOpen('import')}><FileUp size={16} />Nhập đề</button>
            </div>
          </div>
        ) : (
          <nav aria-label="Loại bài tập">
            {sections.map(({ id, label, icon: Icon }) =>
              id === 'worksheets' && !onReloadWorkspace ? null : (
                <button type="button" key={id} aria-pressed={section === id} onClick={() => setSection(id)}>
                  <Icon size={16} />{label}
                </button>
              )
            )}
          </nav>
        )}
      </header>

      {onReloadWorkspace && <div hidden={section !== 'worksheets'}>
        <ClassWorksheets
          teacherId={teacherId}
          workspace={workspace}
          selectedClassId={selectedClassId}
          reload={onReloadWorkspace}
          open={onOpenWorksheet}
          onViewDistributions={(wsTitle) => {
            setDistributionQuery(wsTitle);
            setSection('distributions');
          }}
          notify={onNotify}
        />
      </div>}
      {section === 'distributions' && (
        <DistributionsPanel
          workspace={workspace}
          selectedClassId={selectedClassId}
          initialQuery={distributionQuery}
          onManageSource={(item) => setDistModalTarget(item)}
          onDeleteDistribution={handleDeleteDistribution}
          onUpdateDistribution={handleSaveDistribution}
          onOpenSource={(item) => {
            if (item.kind === 'assignment' && item.assignment) {
              setSection('bank');
              setSelectedAssignmentId(item.assignment.id);
            } else if (item.kind === 'worksheet') {
              onOpenWorksheet(item.id);
            }
          }}
        />
      )}
      {section === 'video' &&
        <TeacherVideoAssignments classes={workspace.classes ?? []} selectedClassId={selectedClassId} onNotify={onNotify} />}

      {section === 'bank' && (
        <section aria-label="Kho đề" className="bank">
          {recent && (
            <div className="bank-recent" role="status">
              <CheckCircle2 size={19} className="shrink-0" />
              <div className="min-w-0 flex-1 basis-48">
                <b>{recent.status === 'draft' ? 'Đã lưu nháp' : 'Đã giao đề'} · {recent.title}</b>
                <p>{audiences.get(recent.id)}</p>
              </div>
              {recent.status === 'draft' ? (
                <button type="button" onClick={() => openPublishConfirm(recent)}><Send size={15} />Giao đề</button>
              ) : <>
                <button type="button" onClick={() => handleCopyCleanExamLink(recent)}><Link2 size={15} />Sao chép link</button>
                <button type="button" onClick={() => copyInvitation(recent)}><Copy size={15} />Chép lời mời Zalo</button>
              </>}
              <button type="button" onClick={() => setRecentId(null)} aria-label="Đóng thông báo"><X size={17} /></button>
            </div>
          )}

          <div className="bank-toolbar" ref={toolbarRef}>
            {layoutMode === 'list' && (
              <div className="bank-filter" role="group" aria-label="Trạng thái đề">
                {(Object.keys(statusLabels) as StatusFilter[]).map(key => (
                  <button type="button" key={key} aria-pressed={statusFilter === key} onClick={() => setStatusFilter(key)}>
                    {statusLabels[key]} <span>{counts[key]}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="bank-tools">
              <label className="relative min-w-0 flex-1">
                <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input ref={searchField} type="search" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo tên, mã đề…" title="Tìm theo tên, mã đề, lớp hoặc học sinh" aria-label="Tìm theo tên, mã đề, lớp hoặc học sinh" />
              </label>
              {showParts && <label className="bank-part" title="Lọc theo phần thi TOEIC" data-active={Boolean(partFilter)}>
                <SlidersHorizontal size={17} />
                <select aria-label="Phần thi TOEIC" value={partFilter ?? ''}
                  onChange={e => setPartFilter(e.target.value ? Number(e.target.value) as ToeicPart : null)}>
                  <option value="">Tất cả phần thi</option>
                  {[1, 2, 3, 4, 5, 6, 7].map(part => <option key={part} value={part}>Part {part}</option>)}
                </select>
              </label>}
              <button type="button" className="bank-folder-toggle" aria-expanded={foldersOpen} aria-controls="bank-folders"
                title={currentFolder} aria-label="Thư mục" onClick={() => setFoldersOpen(!foldersOpen)}>
                <FolderOpen size={17} /><span>Thư mục</span><ChevronDown size={14} />
              </button>
              <button type="button" title="Tiến độ theo đề" aria-label="Tiến độ theo đề"
                disabled={!filteredAssignments.length} onClick={() => openProgress(filteredAssignments[0].id)}>
                <ClipboardCheck size={18} />
              </button>
              <div role="group" aria-label="Cách hiển thị">
                <button type="button" aria-pressed={layoutMode === 'list'} title="Danh sách" aria-label="Danh sách"
                  onClick={() => setLayoutMode('list')}><List size={18} /></button>
                <button type="button" aria-pressed={layoutMode === 'kanban'} title="Bảng Kanban" aria-label="Bảng Kanban"
                  onClick={() => setLayoutMode('kanban')}><LayoutGrid size={17} /></button>
              </div>
            </div>
          </div>
          {showParts && partFilter && (
            <button type="button" className="bank-clear-part" onClick={() => setPartFilter(null)} aria-label="Bỏ lọc phần thi">
              TOEIC · Part {partFilter} <X size={14} />
            </button>
          )}
          {availableTagChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 py-2 border-b border-[var(--fc-ui-divider)]" role="group" aria-label="Lọc nhanh theo tag">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-fc-muted mr-1">
                <Tag size={13} aria-hidden="true" />
                Tag:
              </span>
              {availableTagChips.slice(0, 12).map((chip) => {
                const active = selectedTags.includes(chip.raw);
                return (
                  <button
                    key={chip.raw}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setSelectedTags((prev) =>
                        prev.includes(chip.raw)
                          ? prev.filter((t) => t !== chip.raw)
                          : [...prev, chip.raw]
                      )
                    }
                    className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-primary)] text-white'
                        : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)]'
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span className="opacity-70 tabular-nums">{chip.count}</span>
                  </button>
                );
              })}
              {selectedTags.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedTags([])}
                  className="text-xs font-semibold text-[var(--fc-study-error)] hover:underline ml-1"
                >
                  Xóa lọc tag
                </button>
              )}
            </div>
          )}
          <div className="bank-layout" data-folders={foldersOpen}>
            <aside className="bank-folders" id="bank-folders" aria-label="Thư mục đề" hidden={!foldersOpen}>
              <div className="bank-folder-header">
                <h2>Thư mục</h2>
                {onUpsertFolder ? (
                  <button
                    type="button"
                    onClick={() =>
                      setFolderModal({ open: true, editing: null, parentId: null, name: '' })
                    }
                    title="Tạo thư mục" aria-label="Tạo thư mục"
                  >
                    <FolderPlus size={17} />
                  </button>
                ) : null}
              </div>

              <div className="bank-tree" data-open={foldersOpen}>
                <button
                  type="button"
                  aria-pressed={selectedFolderKey === 'all'}
                  onClick={() => chooseFolder('all')}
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
                      ? 'bg-fc-selected ring-2 ring-fc-primary text-[var(--fc-ui-text)]'
                      : selectedFolderKey === 'all'
                        ? 'bg-fc-selected text-fc-pressed font-semibold'
                        : 'text-fc-text hover:bg-[var(--fc-study-workspace)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <FolderOpen className="w-3.5 h-3.5 text-fc-primary shrink-0" />
                    <span className="truncate">
                      {folderDropTarget?.folderId === null
                        ? 'Thả để đưa ra thư mục gốc'
                        : 'Tất cả đề'}
                    </span>
                  </span>
                  <span className="text-xs text-[var(--fc-ui-muted)] tabular-nums">
                    {scoped.length}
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
                        ? 'border-fc-primary bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                        : 'border-fc-control bg-[var(--fc-study-workspace)] text-fc-muted'
                    }`}
                  >
                    ↑ Thả vào đây để tách ra Thư mục gốc (Cấp 1)
                  </div>
                ) : null}

                <button
                  type="button"
                  aria-pressed={selectedFolderKey === 'unassigned'}
                  onClick={() => chooseFolder('unassigned')}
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
                      ? 'bg-[var(--fc-study-pending-bg)] ring-2 ring-fc-pending'
                      : selectedFolderKey === 'unassigned'
                        ? 'bg-fc-selected text-fc-pressed font-semibold'
                        : 'text-fc-text hover:bg-[var(--fc-study-workspace)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Folder className="w-3.5 h-3.5 text-fc-muted shrink-0" />
                    <span>Chưa phân loại</span>
                  </span>
                  <span className="text-xs text-[var(--fc-ui-muted)] tabular-nums">
                    {folderCounts.get('unassigned') ?? 0}
                  </span>
                </button>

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
                            isDropForThis?.valid ? 'bg-[var(--fc-study-primary)]' : 'bg-[var(--fc-study-error)]'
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
                        style={{ paddingLeft: `${4 + Math.min(depth, 5) * 13}px` }}
                        className={`group flex items-center justify-between pr-2 py-1.5 rounded-lg transition-colors ${
                          isDraggingSelf
                            ? 'opacity-45 bg-fc-workspace ring-1 ring-fc-control'
                            : isInsideDrop
                              ? isDropForThis?.valid
                                ? 'bg-fc-selected ring-2 ring-fc-primary text-[var(--fc-ui-text)]'
                                : 'bg-[var(--fc-study-error-bg)] ring-2 ring-fc-error text-[var(--fc-study-error)]'
                              : dragOverFolderKey === folder.id
                                ? 'bg-fc-selected ring-2 ring-fc-primary'
                                : selectedFolderKey === folder.id
                                  ? 'bg-fc-selected text-fc-pressed font-semibold'
                                  : depth > 0
                                    ? 'text-fc-muted hover:bg-[var(--fc-study-workspace)]'
                                    : 'text-fc-text hover:bg-[var(--fc-study-workspace)]'
                        }`}
                      >
                        <div className="flex-1 flex items-center gap-1 min-w-0">
                          {onUpsertFolder ? (
                            <GripVertical
                              className="w-3 h-3 text-fc-selected-border group-hover:text-fc-muted cursor-grab active:cursor-grabbing shrink-0"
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
                              className="p-0.5 text-fc-muted hover:text-fc-text shrink-0"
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
                            aria-pressed={selectedFolderKey === folder.id}
                  onClick={() => setSelectedFolderKey(folder.id)}
                            title={folder.name} className="flex-1 flex items-center gap-1.5 text-left truncate"
                          >
                            <Folder className="shrink-0 text-[var(--fc-study-control)]" size={15} />
                            <span className="truncate">{folder.name}</span>
                          </button>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {isInsideDrop ? (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                isDropForThis?.valid
                                  ? 'bg-[var(--fc-study-primary)] text-white'
                                  : 'bg-[var(--fc-study-error)] text-white'
                              }`}
                            >
                              {isDropForThis?.valid ? '↳ Làm con' : 'Không hợp lệ'}
                            </span>
                          ) : (
                            <>
                              <span className="text-xs text-[var(--fc-ui-muted)] tabular-nums mr-1">
                                {folderCounts.get(folder.id) ?? 0}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      {selectedFolderKey === folder.id && !draggingAssignId && !draggingFolderId &&
                        <div className="bank-folder-tools">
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
                                  title="Thêm thư mục con"
                                >
                                  <Plus size={14} />Thư mục con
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
                                  title="Đổi tên / Chuyển thư mục cha"
                                >
                                  <Pencil size={14} />Sửa
                                </button>
                              ) : null}
                              {onDeleteFolder ? (
                                <button
                                  type="button"
                                  onClick={() => setDeleteFolderTarget(folder)}
                                  title="Xóa thư mục"
                                >
                                  <Trash2 size={14} />
                                </button>
                              ) : null}
                        </div>}
                      {isAfterDrop ? (
                        <div
                          className={`h-0.5 rounded-full mx-1 mt-0.5 ${
                            isDropForThis?.valid ? 'bg-[var(--fc-study-primary)]' : 'bg-[var(--fc-study-error)]'
                          }`}
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </aside>

            <div className="bank-library">
              {/* #415 Hierarchical Folder Breadcrumb */}
              {selectedFolderKey !== 'all' && (() => {
                const bcItems: FcBreadcrumbItem[] = [
                  {
                    id: 'all',
                    label: 'Kho đề',
                    onClick: () => chooseFolder('all'),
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
                        : { id: node.id, label: node.name, onClick: () => chooseFolder(node.id) }
                    );
                  });
                }
                return (
                  <FcBreadcrumb
                    homeLabel="Tất cả thư mục"
                    onHomeClick={() => chooseFolder('all')}
                    items={bcItems}
                  />
                );
              })()}

              {!filteredAssignments.length ? (
                !scoped.length && (selectedClassId !== 'all' || selectedTrack !== 'all') ? (
                  <FilteredEmptyBanner selectedClassId={selectedClassId} selectedTrack={selectedTrack}
                    classes={workspace.classes} entityLabel="đề" onResetFilters={onClearFilters} />
                ) : !scoped.length ? (
                  <div className="py-12 text-center text-sm">
                    <FileText className="mx-auto mb-3" /><p>Kho đề còn trống.</p>
                    <button type="button" className="fc-link font-semibold" onClick={create}>Tạo đề đầu tiên</button>
                  </div>
                ) : (
                  <EmptySearch focusSearch={() => searchField.current?.focus()} suggestions={[
                    { label: 'từ khóa', count: without.query, remove: () => setSearchQuery('') },
                    { label: 'trạng thái', count: without.status, remove: () => setStatusFilter('all') },
                    { label: 'thư mục', count: without.folder, remove: () => chooseFolder('all') },
                    { label: 'các bộ lọc trong kho',
                      count: without.query || without.status || without.folder ? 0 : scoped.length,
                      remove: () => { setSearchQuery(''); setStatusFilter('all'); setPartFilter(null); chooseFolder('all'); } },
                  ]} />
                )
              ) : layoutMode === 'kanban' ? (
                (() => {
                  const kanbanCols: FcKanbanColumn<AssignmentStatus>[] = [
                    { id: 'draft', title: 'Bản nháp', tone: 'amber' },
                    { id: 'published', title: 'Đang giao', tone: 'mint', isDoneColumn: true },
                    { id: 'archived', title: 'Lưu trữ', tone: 'slate' },
                  ];
                  const kanbanCards: FcKanbanCard<AssignmentStatus>[] = filteredAssignments
                    .map((assign) => ({
                      id: assign.id,
                      columnId: (assign.status ?? 'published') as AssignmentStatus,
                      title: assign.title,
                      subtitle: `${ASSIGNMENT_TYPE_LABELS[assign.type]} · Mã ${assign.code}`,
                      badge: TRACK_META[assign.track ?? 'toeic'].shortLabel,
                      badgeClass: TRACK_META[assign.track ?? 'toeic'].badgeClass,
                      meta: `${assign.time_limit_minutes} phút`,
                      actionLabel: 'Sửa đề',
                      onOpen: () =>
                        setEditingTarget({ assignment: assign, viewMode: 'edit' }),
                    }));

                  return (
                    <FcKanbanBoard
                      columns={kanbanCols}
                      cards={kanbanCards}
                      className="p-3"
                      onMoveCard={(cardId, nextStatus) => {
                        const a = filteredAssignments.find(row => row.id === cardId);
                        if (a) void changeStatus(a, nextStatus);
                      }}
                    />
                  );
                })()
              ) : splitActive ? (
                <div className="bank-split">
                  <div
                    ref={listPaneRef}
                    className="bank-list-pane"
                    onScroll={(e) => {
                      savedScrollRef.current.listScrollTop = e.currentTarget.scrollTop;
                      persistBankState();
                    }}
                  >
                    <div className="bank-split-head">
                      <button
                        type="button"
                        onClick={() => setSortByName(!sortByName)}
                        aria-pressed={sortByName}
                        title="Sắp xếp theo tên"
                      >
                        Tên đề <ArrowUpDown size={13} />
                      </button>
                      <span>{ordered.length} đề</span>
                    </div>
                    <ul aria-label="Danh sách đề">
                      {visible.map((a) => {
                        const info = questionInfo.get(a.id);
                        const subs = submissionsById.get(a.id) ?? [];
                        const targets = (recipients.get(a.id) ?? []).filter(
                          (s) => !selectedClassMemberIds || selectedClassMemberIds.has(s.id)
                        );
                        const isSelected = activeAssignment?.id === a.id;
                        return (
                          <AssignmentRow
                            key={a.id}
                            split
                            selected={isSelected}
                            onSelect={() => {
                              setSelectedAssignmentId(a.id);
                              savedScrollRef.current.previewScrollTop = 0;
                            }}
                            assignment={a}
                            audience={audiences.get(a.id) ?? ''}
                            questionCount={info?.count ?? 0}
                            parts={info?.parts ?? []}
                            targets={targets} deadlines={deadlines.get(a.id)}
                            submissions={subs}
                            tests={subs.filter((s) => testStudentIdSet.has(s.student_id)).length}
                            waveCount={(distBySource.get(`assignment:${a.id}`) ?? []).length}
                            folders={allFolderNodes}
                            copied={copiedExamCode === a.code}
                            pin={
                              a.student_id
                                ? workspace.students.find((s) => s.id === a.student_id)?.pin_code
                                : undefined
                            }
                            onDrag={(id) => {
                              setDraggingAssignId(id);
                              if (!id) setDragOverFolderKey(null);
                            }}
                            move={onMoveAssignmentToFolder}
                            onEditTags={() => setTagModalTarget(a)}
                            onManageDistributions={() => openAssignmentDistManager(a)}
                            preview={(progress) =>
                              setEditingTarget({ assignment: a, viewMode: 'preview', progress })
                            }
                            edit={() => setEditingTarget({ assignment: a, viewMode: 'edit' })}
                            audit={() => setKeyAuditAssignment(a)}
                            track={() => openProgress(a.id)}
                            copy={() => handleCopyCleanExamLink(a)}
                            invite={() => copyInvitation(a)}
                            open={() => onOpenStudentLink(a.code)}
                            publish={() => openPublishConfirm(a)}
                            change={(status) => void changeStatus(a, status)}
                            reset={() => setResetTarget(a)}
                            remove={() => setDeleteTarget(a)}
                          />
                        );
                      })}
                    </ul>
                    {pageCount > 1 && (
                      <nav className="bank-pages bank-pages--split" aria-label="Phân trang kho đề">
                        <span aria-live="polite">
                          {start + 1}–{start + visible.length} / {ordered.length}
                        </span>
                        <button
                          type="button"
                          disabled={!pageIndex}
                          aria-label="Trang trước"
                          onClick={() => goToPage(pageIndex - 1)}
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <span>
                          {pageIndex + 1}/{pageCount}
                        </span>
                        <button
                          type="button"
                          disabled={pageIndex + 1 === pageCount}
                          aria-label="Trang sau"
                          onClick={() => goToPage(pageIndex + 1)}
                        >
                          <ChevronRight size={16} />
                        </button>
                      </nav>
                    )}
                  </div>

                  {activeAssignment && (() => {
                    const info = questionInfo.get(activeAssignment.id);
                    const subs = submissionsById.get(activeAssignment.id) ?? [];
                    const targets = (recipients.get(activeAssignment.id) ?? []).filter(
                      (s) => !selectedClassMemberIds || selectedClassMemberIds.has(s.id)
                    );
                    const qs = workspace.questions
                      .filter((q) => q.assignment_id === activeAssignment.id)
                      .sort((a, b) => a.order_index - b.order_index);
                    return (
                      <AssignmentQuickPreview
                        assignment={activeAssignment}
                        questions={qs}
                        parts={info?.parts ?? []}
                        audience={audiences.get(activeAssignment.id) ?? ''}
                        targets={targets} deadlines={deadlines.get(activeAssignment.id)}
                        submissions={subs}
                        tests={subs.filter((s) => testStudentIdSet.has(s.student_id)).length}
                        waveCount={(distBySource.get(`assignment:${activeAssignment.id}`) ?? []).length}
                        folders={allFolderNodes}
                        copied={copiedExamCode === activeAssignment.code}
                        pin={
                          activeAssignment.student_id
                            ? workspace.students.find((s) => s.id === activeAssignment.student_id)?.pin_code
                            : undefined
                        }
                        initialScrollTop={savedScrollRef.current.previewScrollTop}
                        onScrollChange={(scrollTop) => {
                          savedScrollRef.current.previewScrollTop = scrollTop;
                          persistBankState();
                        }}
                        onMoveFolder={onMoveAssignmentToFolder}
                        onEditTags={() => setTagModalTarget(activeAssignment)}
                        onManageDistributions={() => openAssignmentDistManager(activeAssignment)}
                        onOpenFullscreen={(progress) =>
                          setEditingTarget({ assignment: activeAssignment, viewMode: 'preview', progress })
                        }
                        onEdit={() => setEditingTarget({ assignment: activeAssignment, viewMode: 'edit' })}
                        onEditQuestion={() => setEditingTarget({ assignment: activeAssignment, viewMode: 'edit' })}
                        onPublish={() => openPublishConfirm(activeAssignment)}
                        onCopyLink={() => handleCopyCleanExamLink(activeAssignment)}
                        onCopyInvite={() => copyInvitation(activeAssignment)}
                        onTrack={() => openProgress(activeAssignment.id)}
                        onAudit={() => setKeyAuditAssignment(activeAssignment)}
                        onOpenStudent={() => onOpenStudentLink(activeAssignment.code)}
                        onChangeStatus={(status) => void changeStatus(activeAssignment, status)}
                        onReset={() => setResetTarget(activeAssignment)}
                        onRemove={() => setDeleteTarget(activeAssignment)}
                      />
                    );
                  })()}
                </div>
              ) : (
                <>
                <div className="bank-columns">
                  <button type="button" onClick={() => setSortByName(!sortByName)} aria-pressed={sortByName} title="Sắp xếp theo tên">
                    Tên đề <ArrowUpDown size={14} />
                  </button>
                  <span>Người nhận</span><span>Đã nộp</span><span>Trạng thái</span>
                </div>
                <ul aria-label="Danh sách đề">
                  {visible.map(a => {
                    const info = questionInfo.get(a.id);
                    const subs = submissionsById.get(a.id) ?? [];
                    const targets = (recipients.get(a.id) ?? []).filter(s => !selectedClassMemberIds || selectedClassMemberIds.has(s.id));
                    return (
                      <AssignmentRow key={a.id} assignment={a} audience={audiences.get(a.id) ?? ''}
                        questionCount={info?.count ?? 0} parts={info?.parts ?? []} targets={targets} deadlines={deadlines.get(a.id)} submissions={subs}
                        tests={subs.filter(s => testStudentIdSet.has(s.student_id)).length}
                        waveCount={(distBySource.get(`assignment:${a.id}`) ?? []).length}
                        folders={allFolderNodes} copied={copiedExamCode === a.code}
                        pin={a.student_id ? workspace.students.find(s => s.id === a.student_id)?.pin_code : undefined}
                        onDrag={id => { setDraggingAssignId(id); if (!id) setDragOverFolderKey(null); }}
                        move={onMoveAssignmentToFolder}
                        onEditTags={() => setTagModalTarget(a)}
                        onManageDistributions={() => openAssignmentDistManager(a)}
                        preview={progress => setEditingTarget({ assignment: a, viewMode: 'preview', progress })}
                        edit={() => setEditingTarget({ assignment: a, viewMode: 'edit' })}
                        audit={() => setKeyAuditAssignment(a)} track={() => openProgress(a.id)}
                        copy={() => handleCopyCleanExamLink(a)} invite={() => copyInvitation(a)}
                        open={() => onOpenStudentLink(a.code)} publish={() => openPublishConfirm(a)}
                        change={status => void changeStatus(a, status)}
                        reset={() => setResetTarget(a)} remove={() => setDeleteTarget(a)} />
                    );
                  })}
                </ul>
                {pageCount > 1 && <nav className="bank-pages" aria-label="Phân trang kho đề">
                  <span aria-live="polite">{start + 1}–{start + visible.length} trong {ordered.length} đề</span>
                  <button type="button" disabled={!pageIndex} aria-label="Trang trước" onClick={() => goToPage(pageIndex - 1)}><ChevronLeft size={17} /></button>
                  <span>Trang {pageIndex + 1} / {pageCount}</span>
                  <button type="button" disabled={pageIndex + 1 === pageCount} aria-label="Trang sau" onClick={() => goToPage(pageIndex + 1)}><ChevronRight size={17} /></button>
                </nav>}
                </>
              )}
            </div>
          </div>
        </section>
      )}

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
            startWithImport={localBuilderOpen === 'import'}
            previewProgress={editingTarget?.progress}
            onPublishDraft={editingTarget?.assignment.status === 'draft' ? () => {
              closeBuilder();
              openPublishConfirm(editingTarget.assignment);
            } : undefined}
            onCreate={async (assign, qs) => {
              const created = await onCreateAssignment(assign, qs);
              setPage(0);
              setSortByName(false);
              setPartFilter(null);
              setStatusFilter('all');
              setSearchQuery('');
              setSelectedAssignmentId(created.id);
              savedScrollRef.current.previewScrollTop = 0;
              setRecentId(created.id);
              setSection('bank');
            }}
            onUpdate={async (assignmentId, assign, qs) => {
              await onUpdateAssignment(assignmentId, assign, qs);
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
            <label className="block text-xs font-semibold text-fc-text mb-1">
              Tên thư mục
            </label>
            <input
              type="text"
              autoFocus
              required
              value={folderModal.name}
              onChange={(e) => setFolderModal((p) => ({ ...p, name: e.target.value }))}
              placeholder="VD: Giai đoạn 1 (Tuần 1–4) hoặc Tuần 1 · Buổi 1"
              className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-fc-primary"
            />
          </div>
          {folders.length > 0 ? (
            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1">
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
                className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-fc-primary"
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
              className="px-3.5 py-2 text-xs font-medium text-fc-muted bg-white border border-[var(--fc-ui-divider)] rounded-lg"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-fc-primary rounded-lg hover:bg-fc-hover"
            >
              {folderModal.editing ? 'Lưu thay đổi' : 'Tạo thư mục'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Pre-flight Check & Xác nhận Xuất bản chính thức */}
      <Modal
        open={Boolean(publishModalTarget)}
        onClose={() => !publishing && setPublishModalTarget(null)}
        title="Xác nhận giao đề"
        subtitle={
          publishModalTarget
            ? `${publishModalTarget.assignment.title} (${publishModalTarget.assignment.code})`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        {publishModalTarget ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-[var(--fc-study-workspace)] p-4 text-sm text-[var(--fc-ui-text)] [overflow-wrap:anywhere]">
              <b>Giao cho {audiences.get(publishModalTarget.assignment.id)}</b>
              <p className="mt-1 text-sm">{recipients.get(publishModalTarget.assignment.id)?.length ?? 0} học sinh</p>
              <p className="mt-1 text-xs">
                {questionInfo.get(publishModalTarget.assignment.id)?.count ?? 0} câu · {publishModalTarget.assignment.time_limit_minutes} phút · {' '}
                {publishModalTarget.assignment.due_at
                  ? `Hạn nộp ${new Date(publishModalTarget.assignment.due_at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}`
                  : 'Không có hạn nộp'}
              </p>
              <button type="button" className="mt-2 text-xs font-semibold underline underline-offset-2" disabled={publishing}
                onClick={() => {
                  setEditingTarget({ assignment: publishModalTarget.assignment, viewMode: 'edit' });
                  setPublishModalTarget(null);
                }}>Chỉnh sửa đề và người nhận</button>
            </div>
            {publishModalTarget.issues.length > 0 ? (
              <div className="p-4 rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--fc-study-error)]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Cần kiểm tra trước khi giao</span>
                </div>
                <ul className="list-disc pl-5 text-xs text-[var(--fc-study-error)] space-y-1">
                  {publishModalTarget.issues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 flex items-center gap-2 text-xs font-semibold text-[var(--fc-study-success-ink)]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Đã kiểm tra đáp án và âm thanh.</span>
              </div>
            )}

            <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[var(--fc-study-pending-bg)]/70 border border-[var(--fc-study-pending)]/25 cursor-pointer">
              <input
                type="checkbox"
                checked={cleanDataOnPublish}
                onChange={(e) => setCleanDataOnPublish(e.target.checked)}
                className="mt-0.5 rounded border-fc-pending text-[var(--fc-study-success)] focus:ring-fc-success"
              />
              <span className="text-xs text-fc-text leading-relaxed">
                <b className="text-[var(--fc-ui-text)]">
                  Xóa dữ liệu làm bài cũ
                </b>
                <br />
                Nếu chọn, bài đã nộp, dữ liệu lỗi liên quan và bản nháp trên trình duyệt sẽ bị xóa.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={publishing}
                onClick={() => setPublishModalTarget(null)}
                className="fc-button px-4 text-sm" data-variant="ghost"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={() => void executePublish()}
                className="fc-button inline-flex items-center gap-1.5 px-4 text-sm" data-variant="primary"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{publishing ? 'Đang giao…' : 'Xác nhận giao đề'}</span>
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
            <p className="text-xs text-fc-muted">
              Chọn mức độ dọn dẹp cho bài tập này (key trình duyệt:{' '}
              <code className="font-mono bg-fc-workspace px-1.5 py-0.5 rounded">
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
              className="w-full text-left p-4 rounded-xl border border-[var(--fc-ui-divider)] hover:border-fc-primary hover:bg-fc-selected/40 transition-colors space-y-1"
            >
              <div className="text-xs font-bold text-[var(--fc-ui-text)]">
                Tùy chọn A (Nhẹ) — Chỉ xóa bản nháp đang dở trên trình duyệt này
              </div>
              <p className="text-xs text-fc-muted">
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
              className="w-full text-left p-4 rounded-xl border border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)]/40 hover:border-fc-error hover:bg-[var(--fc-study-error-bg)] transition-colors space-y-1"
            >
              <div className="text-xs font-bold text-[var(--fc-study-error)]">
                Tùy chọn B (Dọn sạch để giao lại) — Reset toàn bộ bài tập về trạng thái trắng
              </div>
              <p className="text-xs text-[var(--fc-study-error)]/80">
                Xóa bản nháp trình duyệt + xóa toàn bộ lượt nghe, đáp án, lịch sử nộp thử và câu lỗi ảo phát sinh trong Kho Câu yếu.
              </p>
            </button>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setResetTarget(null)}
                className="px-4 py-1.5 text-xs font-medium text-fc-muted bg-white border border-[var(--fc-ui-divider)] rounded-lg hover:bg-[var(--fc-study-workspace)]"
              >
                Đóng
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      {progressId && <ClassroomProgressMatrix
        selectedTrack={selectedTrack}
        onOpenProgress={onOpenProgress}
        open
        onClose={() => openProgress(null)}
        assignments={filteredAssignments}
        deadlines={deadlines}
        students={workspace.students}
        classes={workspace.classes ?? []}
        classMembers={workspace.classMembers ?? []}
        submissions={workspace.submissions}
        selectedClassId={selectedClassId}
        initialAssignmentId={progressId}
        onReloadWorkspace={onReloadWorkspace ?? (async () => {})}
        onNotify={onNotify}
      />}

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

      <ContentTagsEditorModal
        open={Boolean(tagModalTarget)}
        onClose={() => setTagModalTarget(null)}
        title={tagModalTarget?.title ?? ''}
        subtitle="Gắn tag chủ đề, level, kỹ năng hoặc dạng bài để tìm nhanh trên toàn Fluency Coach."
        initialTags={tagModalTarget?.tags ?? []}
        onSave={async (nextTags) => {
          if (!tagModalTarget) return;
          await dataService.updateContentTags('assignment', tagModalTarget.id, nextTags);
          await onReloadWorkspace?.();
          onNotify(`Đã cập nhật tag cho "${tagModalTarget.title}".`, 'success');
        }}
      />

      {distModalTarget && distModalTarget.kind === 'assignment' && distModalTarget.assignment ? (
        <AssignmentDeliveryDrawer
          open
          onClose={() => setDistModalTarget(null)}
          assignment={distModalTarget.assignment}
          questions={workspace.questions
            .filter((q) => q.assignment_id === distModalTarget.id)
            .sort((a, b) => a.order_index - b.order_index)}
          workspace={workspace}
          existingWaves={distBySource.get(distModalTarget.key) ?? []}
          onPublishWave={async (input) => {
            const saved = await dataService.upsertContentDistribution(teacherId, input, {
              existingDistributions: workspace.contentDistributions ?? [],
              classMembers: workspace.classMembers ?? [],
            });
            await onReloadWorkspace?.();
            return saved;
          }}
          onEditQuestion={() => {
            if (distModalTarget.assignment) {
              setEditingTarget({ assignment: distModalTarget.assignment, viewMode: 'edit' });
            }
          }}
          onOpenProgress={() => openProgress(distModalTarget.id)}
          onNotify={onNotify}
        />
      ) : distModalTarget ? (
        <DistributionManagerModal
          open
          onClose={() => setDistModalTarget(null)}
          sourceKind={distModalTarget.kind}
          sourceId={distModalTarget.id}
          sourceTitle={distModalTarget.title}
          sourceMeta={distModalTarget.metaText}
          sourceTags={distModalTarget.tags}
          folderPath={distModalTarget.folderPath}
          distributions={distBySource.get(distModalTarget.key) ?? []}
          classes={workspace.classes ?? []}
          students={workspace.students}
          onSaveDistribution={handleSaveDistribution}
          onDeleteDistribution={handleDeleteDistribution}
        />
      ) : null}
    </div>
  );
};
