import '../teacher/teacherContextWorkbench.css';
import { QuickParaphraseButton } from '../paraphrase/QuickParaphraseExtractorDrawer';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  FilePlus2,
  GitCompare,
  Layers,
  Lock,
  MessageSquarePlus,
  Palette,
  PenLine,
  PenTool,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  AssignmentTrack,
  ClassMemberRecord,
  ClassRecord,
  ClinicPrefillDraft,
  PROGRESS_STATUS_META,
  StructureClinicRecord,
  StudentRecord,
  WRITING_TASK_TYPE_LABELS,
  WritingAnnotation,
  WritingAssignedRewriteMode,
  WritingCommentBankItem,
  WritingCriteriaScores,
  WritingErrorTagRecord,
  WritingRequiredItem,
  WritingRewritePolicy,
  WritingSubmissionRecord,
  WritingTaskRecord,
  WritingTaskStatus,
  WritingTaskType,
  WritingTrack,
  isTestStudentAccount,
} from '../../types';
import {
  UpsertWritingTaskInput,
  writingService,
} from '../../services/modules/writingService';
import { feedbackReceiptService } from '../../services/modules/feedbackReceiptService';
import { structureClinicService } from '../../services/modules/structureClinicService';
import { aiCoachService } from '../../services/modules/aiCoachService';
import { SEED_IN_THE_BEST_INTERESTS_OF } from '../../data/structureClinicSeeds';
import {
  BASE64_IMAGE_BLOCK_MESSAGE,
  computeErrorSummaryCounts,
  computeIeltsWritingOverallBand,
  isBlockedBase64ImageUrl,
  roundToHalfBand,
} from '../../utils/writingAntiCheat';
import { WritingIntegrityPanel } from './WritingIntegrityPanel';
import { WritingRewriteAndDiffView } from './WritingRewriteAndDiffView';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';
import { CopyStudentLinkButton } from '../teacher/shared/CopyStudentLinkButton';
import {
  FcSelectionAction,
  FcSelectionTooltip,
  PedagogicalInkSpan,
} from '../ui/patterns';
import { getPedagogicalInkForIeltsTag } from '../../utils/xrayDiffHelper';

const TeacherStructureClinicTab = lazyWithRetry(
  () =>
    import('./clinic/TeacherStructureClinicTab').then((m) => ({
      default: m.TeacherStructureClinicTab,
    })),
  'TeacherStructureClinicTab',
);

interface TeacherWritingStudioProps {
  teacherId: string;
  classes: ClassRecord[];
  classMembers: ClassMemberRecord[];
  students: StudentRecord[];
  selectedClassId?: string | 'all';
  selectedTrack?: AssignmentTrack | 'all';
  initialSubTab?: StudioSubTab;
  onSubTabConsumed?: () => void;
  initialSubmissionId?: string | null;
  onInitialSubmissionConsumed?: () => void;
  initialClinicSubmissionId?: string | null;
  onInitialClinicSubmissionConsumed?: () => void;
  onGradingChanged?: () => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export type StudioSubTab = 'grading' | 'tasks' | 'tags_bank' | 'clinic';

interface SelectionPopoverState {
  paragraphIdx: number;
  startOffset: number;
  endOffset: number;
  selectedText: string;
  tagCode: string;
  comment: string;
  betterSuggestion: string;
  mustFix: boolean;
}

function getParagraphSelectionOffsets(
  container: HTMLElement,
  range: Range
): { startOffset: number; endOffset: number } | null {
  if (
    !container.contains(range.startContainer) ||
    !container.contains(range.endContainer)
  ) {
    return null;
  }
  const preStart = document.createRange();
  preStart.selectNodeContents(container);
  preStart.setEnd(range.startContainer, range.startOffset);
  const startOffset = preStart.toString().length;

  const preEnd = document.createRange();
  preEnd.selectNodeContents(container);
  preEnd.setEnd(range.endContainer, range.endOffset);
  const endOffset = preEnd.toString().length;

  if (endOffset <= startOffset) return null;
  return { startOffset, endOffset };
}

function renderAnnotatedParagraphText(
  paragraph: string,
  pIdx: number,
  annotations: WritingAnnotation[],
  tagMap: Map<string, WritingErrorTagRecord>,
  activeAnnotationId: string | null,
  onSelectAnnotation: (ann: WritingAnnotation) => void,
  handDrawnInkMode = false
): React.ReactNode {
  const list = annotations
    .filter((a) => a.paragraph_idx === pIdx && a.end_offset > a.start_offset)
    .sort((a, b) => a.start_offset - b.start_offset || a.end_offset - b.end_offset);

  if (list.length === 0) {
    return paragraph || '\u00A0';
  }

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  for (const ann of list) {
    const start = Math.max(cursor, Math.min(ann.start_offset, paragraph.length));
    const end = Math.max(start, Math.min(ann.end_offset, paragraph.length));
    if (start > cursor) {
      nodes.push(
        <span key={`plain-${pIdx}-${cursor}`}>{paragraph.slice(cursor, start)}</span>
      );
    }
    if (end > start) {
      const tag = tagMap.get(ann.tag_code);
      const color = tag?.color_hex ?? '#2563EB';
      const isFocused = activeAnnotationId === ann.id;
      const snippet = paragraph.slice(start, end);
      if (handDrawnInkMode) {
        nodes.push(
          <PedagogicalInkSpan
            key={ann.id}
            style={getPedagogicalInkForIeltsTag(ann.tag_code, ann.must_fix)}
            color={color}
            onClick={(e) => {
              e.stopPropagation();
              onSelectAnnotation(ann);
            }}
            title={`${ann.tag_code}: ${ann.comment}`}
            className={`px-0.5 text-[var(--fc-ui-text)] ${
              isFocused ? 'font-bold bg-[var(--fc-study-pending-bg)]/70 rounded' : ''
            }`}
          >
            {snippet}
          </PedagogicalInkSpan>
        );
      } else {
        nodes.push(
          <mark
            key={ann.id}
            onClick={(e) => {
              e.stopPropagation();
              onSelectAnnotation(ann);
            }}
            title={`${ann.tag_code}: ${ann.comment}`}
            style={{
              backgroundColor: `${color}26`,
              borderBottom: `2px solid ${color}`,
              outline: isFocused ? `2px solid ${color}` : undefined,
            }}
            className={`cursor-pointer rounded-sm px-0.5 text-[var(--fc-ui-text)] transition-all ${
              isFocused ? 'fc-hl-mark font-semibold' : ''
            }`}
          >
            {snippet}
          </mark>
        );
      }
      cursor = end;
    }
  }
  if (cursor < paragraph.length) {
    nodes.push(<span key={`tail-${pIdx}-${cursor}`}>{paragraph.slice(cursor)}</span>);
  }
  return nodes;
}

export const TeacherWritingStudio: React.FC<TeacherWritingStudioProps> = ({
  teacherId,
  classes,
  classMembers,
  students,
  selectedClassId = 'all',
  selectedTrack = 'all',
  initialSubTab,
  onSubTabConsumed,
  initialSubmissionId,
  onInitialSubmissionConsumed,
  initialClinicSubmissionId,
  onInitialClinicSubmissionConsumed,
  onGradingChanged,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<StudioSubTab>(initialSubTab ?? 'grading');
  const [clinicPendingCount, setClinicPendingCount] = useState(0);
  const [clinicPrefillDraft, setClinicPrefillDraft] =
    useState<ClinicPrefillDraft | null>(null);
  const [clinicQuickAssignState, setClinicQuickAssignState] = useState<{
    open: boolean;
    studentId: string;
    studentName: string;
    tagCode: string;
    selectedText: string;
    comment: string;
    betterSuggestion: string;
    personalNote: string;
    clinics: StructureClinicRecord[];
    loadingClinics: boolean;
    assigningId: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<WritingTaskRecord[]>([]);
  const [submissions, setSubmissions] = useState<WritingSubmissionRecord[]>([]);
  const [errorTags, setErrorTags] = useState<WritingErrorTagRecord[]>([]);
  const [commentBank, setCommentBank] = useState<WritingCommentBankItem[]>([]);

  // Inbox filters
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'submitted_pending' | 'needs_redo' | 'completed'
  >('all');
  const [inboxQuery, setInboxQuery] = useState('');
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);

  // Grading working copy
  const [draftAnnotations, setDraftAnnotations] = useState<WritingAnnotation[]>([]);
  const [focusedAnnotationId, setFocusedAnnotationId] = useState<string | null>(null);
  const localDrafts = useRef(new Map<string,{annotations:WritingAnnotation[],scores:WritingCriteriaScores,manual:boolean,feedback:string,upgrade:string,final:string}>());
  const hydratedDraftKey = useRef<string | null>(null);
  const [criteriaScores, setCriteriaScores] = useState<WritingCriteriaScores>({
    task_achievement: 6.0,
    coherence_cohesion: 6.0,
    lexical_resource: 6.0,
    grammar_accuracy: 6.0,
    overall_band: 6.0,
  });
  const [manualOverallOverride, setManualOverallOverride] = useState<boolean>(false);
  const [teacherOverallFeedback, setTeacherOverallFeedback] = useState('');
  const [sampleUpgradeText, setSampleUpgradeText] = useState('');
  const [teacherFinalComment, setTeacherFinalComment] = useState('');
  const [savingGrade, setSavingGrade] = useState(false);
  const [aiGradingWriting, setAiGradingWriting] = useState(false);
  const [showDiffComparison, setShowDiffComparison] = useState(true);
  const [handDrawnInkMode, setHandDrawnInkMode] = useState(false);

  // Selection annotation popover
  const [selectionPopover, setSelectionPopover] =
    useState<SelectionPopoverState | null>(null);

  // Task Modal state
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [tTitle, setTTitle] = useState('');
  const [tTrack, setTTrack] = useState<WritingTrack>('ielts');
  const [tType, setTType] = useState<WritingTaskType>('ielts_task2');
  const [tStatus, setTStatus] = useState<WritingTaskStatus>('published');
  const [tPrompt, setTPrompt] = useState('');
  const [tChartUrl, setTChartUrl] = useState('');
  const [tRubric, setTRubric] = useState('');
  const [tMinWords, setTMinWords] = useState(250);
  const [tTimeLimit, setTTimeLimit] = useState<string>('40');
  const [tRequiredItems, setTRequiredItems] = useState<WritingRequiredItem[]>([]);
  const [newReqPhrase, setNewReqPhrase] = useState('');
  const [newReqHint, setNewReqHint] = useState('');
  const [tStrictNoPaste, setTStrictNoPaste] = useState(true);
  const [tRewritePolicy, setTRewritePolicy] =
    useState<WritingRewritePolicy>('teacher_decides');
  const [tAllowPrefill, setTAllowPrefill] = useState(true);
  const [tTargetClasses, setTTargetClasses] = useState<string[]>([]);
  const [tAssignedStudents, setTAssignedStudents] = useState<string[]>([]);
  const [tDueAt, setTDueAt] = useState('');
  const [savingTask, setSavingTask] = useState(false);
  const [deleteTaskTarget, setDeleteTaskTarget] = useState<WritingTaskRecord | null>(
    null
  );

  // Tag & Comment bank management state
  const [editingTag, setEditingTag] = useState<{
    id?: string;
    code: string;
    label: string;
    description: string;
    color_hex: string;
    sort_order: number;
    is_active: boolean;
  } | null>(null);
  const [newBankTagCode, setNewBankTagCode] = useState('GRM');
  const [newBankTitle, setNewBankTitle] = useState('');
  const [newBankComment, setNewBankComment] = useState('');
  const [newBankPattern, setNewBankPattern] = useState('');
  const [deleteBankTarget, setDeleteBankTarget] =
    useState<WritingCommentBankItem | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const data = await writingService.fetchTeacherWritingWorkspace(teacherId);
      setTasks(data.tasks);
      setSubmissions(data.submissions);
      setErrorTags(data.errorTags);
      setCommentBank(data.commentBank);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không tải được dữ liệu IELTS Writing.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [teacherId, onNotify]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (!initialSubTab) return;
    setSubTab(initialSubTab);
    onSubTabConsumed?.();
  }, [initialSubTab, onSubTabConsumed]);

  useEffect(() => {
    if (!initialSubmissionId) return;
    setSubTab('grading');
    setSelectedSubId(initialSubmissionId);
    onInitialSubmissionConsumed?.();
  }, [initialSubmissionId, onInitialSubmissionConsumed]);

  useEffect(() => {
    structureClinicService
      .fetchTeacherClinicsWorkspace(teacherId)
      .then((res) => {
        setClinicPendingCount(
          res.submissions.filter((s) => s.workflow_status === 'submitted_pending')
            .length
        );
      })
      .catch(() => undefined);
  }, [teacherId]);

  const handleOpenQuickAssignClinicFromPopover = async () => {
    if (!selectionPopover || !activeSub) return;
    const stuId = activeSub.student_id;
    const stuName = studentMap.get(stuId)?.name ?? 'Học sinh';
    const defaultNote = `Thầy/cô trích lỗi [${selectionPopover.tagCode}] trong bài viết "${
      activeTask?.title ?? ''
    }": "${selectionPopover.selectedText}". Em luyện kỹ 4 chặng để sửa dứt điểm lỗi này nhé!`;

    setClinicQuickAssignState({
      open: true,
      studentId: stuId,
      studentName: stuName,
      tagCode: selectionPopover.tagCode,
      selectedText: selectionPopover.selectedText,
      comment: selectionPopover.comment,
      betterSuggestion: selectionPopover.betterSuggestion,
      personalNote: defaultNote,
      clinics: [],
      loadingClinics: true,
      assigningId: null,
    });

    try {
      const res = await structureClinicService.fetchTeacherClinicsWorkspace(teacherId);
      setClinicQuickAssignState((prev) =>
        prev ? { ...prev, clinics: res.clinics, loadingClinics: false } : prev
      );
    } catch {
      setClinicQuickAssignState((prev) =>
        prev ? { ...prev, loadingClinics: false } : prev
      );
    }
  };

  const handleConfirmQuickAssignClinic = async (clinic: StructureClinicRecord) => {
    if (!clinicQuickAssignState) return;
    setClinicQuickAssignState((prev) =>
      prev ? { ...prev, assigningId: clinic.id } : prev
    );
    try {
      const mergedStudentIds = Array.from(
        new Set([...(clinic.assigned_student_ids ?? []), clinicQuickAssignState.studentId])
      );
      const personalNote = clinicQuickAssignState.personalNote.trim();
      const nextPersonalNotes = { ...(clinic.student_personal_notes ?? {}) };
      if (personalNote) {
        nextPersonalNotes[clinicQuickAssignState.studentId] = personalNote;
      }
      await structureClinicService.upsertClinic(teacherId, {
        ...clinic,
        status: 'published',
        assigned_student_ids: mergedStudentIds,
        student_personal_notes: nextPersonalNotes,
      });
      onNotify(
        `Đã giao Phiếu "${clinic.target_structure}" cho riêng ${clinicQuickAssignState.studentName}!`,
        'success'
      );
      setClinicQuickAssignState(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không giao được Phiếu Cấu trúc.',
        'error'
      );
      setClinicQuickAssignState((prev) =>
        prev ? { ...prev, assigningId: null } : prev
      );
    }
  };

  const handleSeedAndAssignFromPopover = async () => {
    if (!clinicQuickAssignState) return;
    setClinicQuickAssignState((prev) =>
      prev ? { ...prev, assigningId: '__seed__' } : prev
    );
    try {
      const personalNote = clinicQuickAssignState.personalNote.trim();
      const created = await structureClinicService.upsertClinic(teacherId, {
        ...SEED_IN_THE_BEST_INTERESTS_OF,
        status: 'published',
        target_class_ids: [],
        assigned_student_ids: [clinicQuickAssignState.studentId],
        teacher_personal_note: '',
        student_personal_notes: personalNote
          ? { [clinicQuickAssignState.studentId]: personalNote }
          : {},
      });
      onNotify(
        `Đã nạp & giao mẫu "${created.target_structure}" cho ${clinicQuickAssignState.studentName}!`,
        'success'
      );
      setClinicQuickAssignState(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không nạp được phiếu mẫu.',
        'error'
      );
      setClinicQuickAssignState((prev) =>
        prev ? { ...prev, assigningId: null } : prev
      );
    }
  };

  const studentMap = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const tagMap = useMemo(
    () => new Map(errorTags.map((t) => [t.code, t])),
    [errorTags]
  );
  const activeTags = useMemo(
    () =>
      [...errorTags]
        .filter((t) => t.is_active)
        .sort((a, b) => a.sort_order - b.sort_order),
    [errorTags]
  );

  const classStudentSet = useMemo(() => {
    if (selectedClassId === 'all') return null;
    return new Set(
      classMembers
        .filter((m) => m.class_id === selectedClassId)
        .map((m) => m.student_id)
    );
  }, [classMembers, selectedClassId]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (selectedTrack !== 'all' && t.track !== selectedTrack) return false;
      if (
        selectedClassId !== 'all' &&
        t.target_class_ids.length > 0 &&
        !t.target_class_ids.includes(selectedClassId)
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, selectedClassId, selectedTrack]);

  const filteredSubmissions = useMemo(() => {
    const q = inboxQuery.trim().toLowerCase();
    return submissions.filter((s) => {
      const task = taskMap.get(s.task_id);
      const stu = studentMap.get(s.student_id);
      if (classStudentSet && !classStudentSet.has(s.student_id)) return false;
      if (selectedTrack !== 'all' && task && task.track !== selectedTrack) {
        return false;
      }
      if (statusFilter !== 'all' && s.workflow_status !== statusFilter) return false;
      if (q) {
        const hay = `${stu?.name ?? ''} ${task?.title ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    submissions,
    taskMap,
    studentMap,
    classStudentSet,
    selectedTrack,
    statusFilter,
    inboxQuery,
  ]);

  const activeSub = useMemo(
    () =>
      filteredSubmissions.find((s) => s.id === selectedSubId) ??
      submissions.find((s) => s.id === selectedSubId && (!classStudentSet || classStudentSet.has(s.student_id)) && (selectedTrack === 'all' || taskMap.get(s.task_id)?.track === selectedTrack)) ??
      filteredSubmissions[0] ??
      null,
    [filteredSubmissions, submissions, selectedSubId,classStudentSet, selectedTrack,taskMap]
  );

  const activeTask = activeSub ? taskMap.get(activeSub.task_id) ?? null : null;
  const activeStudent = activeSub ? studentMap.get(activeSub.student_id) ?? null : null;

  const draftKey = activeSub ? `${activeSub.id}:${activeSub.updated_at}` : null;
  useEffect(()=>{
    if(draftKey && hydratedDraftKey.current===draftKey) localDrafts.current.set(draftKey,{annotations:draftAnnotations,scores:criteriaScores,manual:manualOverallOverride,feedback:teacherOverallFeedback,upgrade:sampleUpgradeText,final:teacherFinalComment});
  },[draftKey,draftAnnotations,criteriaScores,manualOverallOverride,teacherOverallFeedback,sampleUpgradeText,teacherFinalComment]);
  // Restore local notes only to the exact source revision, never another learner or resubmission.
  useEffect(() => {
    hydratedDraftKey.current = draftKey;
    if (!activeSub || !draftKey) return;
    const cached=localDrafts.current.get(draftKey);
    if(cached){setDraftAnnotations(cached.annotations);setCriteriaScores(cached.scores);setManualOverallOverride(cached.manual);setTeacherOverallFeedback(cached.feedback);setSampleUpgradeText(cached.upgrade);setTeacherFinalComment(cached.final);setFocusedAnnotationId(null);setSelectionPopover(null);return;}
    setDraftAnnotations(activeSub.annotations ?? []);
    setFocusedAnnotationId(null);
    setSelectionPopover(null);
    const sc = activeSub.criteria_scores ?? {};
    const ta = sc.task_achievement ?? 6.0;
    const cc = sc.coherence_cohesion ?? 6.0;
    const lr = sc.lexical_resource ?? 6.0;
    const ga = sc.grammar_accuracy ?? 6.0;
    const autoOverall = computeIeltsWritingOverallBand({
      task_achievement: ta,
      coherence_cohesion: cc,
      lexical_resource: lr,
      grammar_accuracy: ga,
    });
    setCriteriaScores({
      task_achievement: ta,
      coherence_cohesion: cc,
      lexical_resource: lr,
      grammar_accuracy: ga,
      overall_band: sc.overall_band ?? autoOverall,
      scale_10_score: sc.scale_10_score,
    });
    setManualOverallOverride(
      typeof sc.overall_band === 'number' && sc.overall_band !== autoOverall
    );
    setTeacherOverallFeedback(activeSub.teacher_overall_feedback ?? '');
    setSampleUpgradeText(activeSub.sample_upgrade_text ?? '');
    setTeacherFinalComment(activeSub.teacher_final_comment ?? '');
  }, [activeSub?.id, activeSub?.updated_at]);

  // Keyboard shortcuts 1-7 when selection popover is open
  useEffect(() => {
    if (!selectionPopover) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectionPopover(null);
        return;
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isTyping) return;
      const num = Number(e.key);
      if (num >= 1 && num <= 9 && activeTags[num - 1]) {
        e.preventDefault();
        setSelectionPopover((prev) =>
          prev ? { ...prev, tagCode: activeTags[num - 1].code } : prev
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectionPopover, activeTags]);

  const draftSummaryCounts = useMemo(
    () => computeErrorSummaryCounts(draftAnnotations),
    [draftAnnotations]
  );

  const handleAiDraftGradeWriting = async () => {
    if (!activeSub || !activeTask || aiGradingWriting) return;
    if (!activeSub.draft1_text.trim()) {
      onNotify('Bài làm chưa có nội dung để AI gợi ý chấm nháp.', 'info');
      return;
    }
    setAiGradingWriting(true);
    try {
      const res = await aiCoachService.gradeWritingSubmissionDraft({
        taskTitle: activeTask.title,
        taskType: activeTask.task_type,
        track: activeTask.track,
        promptText: activeTask.prompt_text,
        rubricText: activeTask.rubric_notes ?? undefined,
        minWords: activeTask.min_words ?? 250,
        studentName: activeStudent?.name ?? 'Học sinh',
        draftText: activeSub.draft1_text,
        availableTagCodes: activeTags.map((t) => t.code),
      });
      const draft = res.data;
      setCriteriaScores((prev) => ({
        ...prev,
        ...draft.criteria_scores,
      }));
      setManualOverallOverride(false);
      if (draft.overall_feedback) {
        setTeacherOverallFeedback(draft.overall_feedback);
      }
      if (draft.sample_upgrade_text) {
        setSampleUpgradeText(draft.sample_upgrade_text);
      }

      if (draft.suggested_annotations.length > 0) {
        const paragraphs = activeSub.draft1_text.split('\n');
        const mapped: WritingAnnotation[] = [];
        for (let i = 0; i < draft.suggested_annotations.length; i++) {
          const sug = draft.suggested_annotations[i];
          const needle = sug.quote.trim();
          if (!needle) continue;
          let foundPIdx = -1;
          let startOffset = -1;
          for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
            const idx = paragraphs[pIdx].toLowerCase().indexOf(needle.toLowerCase());
            if (idx >= 0) {
              foundPIdx = pIdx;
              startOffset = idx;
              break;
            }
          }
          if (foundPIdx < 0 || startOffset < 0) continue;
          const endOffset = startOffset + needle.length;
          const overlaps = [...draftAnnotations, ...mapped].some(
            (existing) =>
              existing.paragraph_idx === foundPIdx &&
              Math.max(existing.start_offset, startOffset) < Math.min(existing.end_offset, endOffset)
          );
          if (overlaps) continue;
          mapped.push({
            id: `ai-ann-${Date.now()}-${i}`,
            paragraph_idx: foundPIdx,
            start_offset: startOffset,
            end_offset: endOffset,
            selected_text: paragraphs[foundPIdx].slice(startOffset, endOffset),
            tag_code: sug.tag_code,
            comment: sug.comment,
            better_suggestion: sug.better_suggestion,
            must_fix: sug.must_fix,
          });
        }
        if (mapped.length > 0) {
          setDraftAnnotations((prev) => [...prev, ...mapped]);
        }
      }
      onNotify(
        `AI đã điền nháp 4 tiêu chí & nhận xét (${res.meta.model}). Thầy/cô rà soát trước khi lưu!`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không gọi được AI gợi ý chấm nháp Writing.',
        'error'
      );
    } finally {
      setAiGradingWriting(false);
    }
  };

  const handleParagraphMouseUp = (
    pIdx: number,
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    const offsets = getParagraphSelectionOffsets(e.currentTarget, range);
    if (!offsets) return;
    const paragraphs = (activeSub?.draft1_text ?? '').split('\n');
    const rawP = paragraphs[pIdx] ?? '';
    const slice = rawP.slice(offsets.startOffset, offsets.endOffset).trim();
    if (!slice) return;
    setSelectionPopover({
      paragraphIdx: pIdx,
      startOffset: offsets.startOffset,
      endOffset: offsets.endOffset,
      selectedText: slice,
      tagCode: activeTags[0]?.code ?? 'GRM',
      comment: '',
      betterSuggestion: '',
      mustFix: true,
    });
  };

  const handleAddAnnotationFromPopover = () => {
    if (!selectionPopover) return;
    if (!selectionPopover.comment.trim()) {
      onNotify('Vui lòng nhập nhận xét hoặc chọn 1 nhận xét mẫu bên dưới.', 'error');
      return;
    }
    const nextAnn: WritingAnnotation = {
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      paragraph_idx: selectionPopover.paragraphIdx,
      start_offset: selectionPopover.startOffset,
      end_offset: selectionPopover.endOffset,
      selected_text: selectionPopover.selectedText,
      tag_code: selectionPopover.tagCode,
      comment: selectionPopover.comment.trim(),
      better_suggestion: selectionPopover.betterSuggestion.trim() || undefined,
      must_fix: selectionPopover.mustFix,
    };
    setDraftAnnotations((prev) => [...prev, nextAnn]);
    setFocusedAnnotationId(nextAnn.id);
    setSelectionPopover(null);
    window.getSelection()?.removeAllRanges();
  };

  const handleApplyBankComment = async (item: WritingCommentBankItem) => {
    if (!selectionPopover) return;
    setSelectionPopover((prev) =>
      prev
        ? {
            ...prev,
            comment: item.comment_text,
            betterSuggestion: item.suggested_pattern ?? prev.betterSuggestion,
          }
        : prev
    );
    setCommentBank((prev) =>
      prev.map((c) =>
        c.id === item.id ? { ...c, usage_count: c.usage_count + 1 } : c
      )
    );
    try {
      await writingService.incrementCommentUsage(item.id, item.usage_count);
    } catch {
      // Non-blocking counter increment
    }
  };

  const handleSavePopoverToCommentBank = async () => {
    if (!selectionPopover || !selectionPopover.comment.trim()) {
      onNotify('Hãy nhập nội dung nhận xét trước khi lưu vào Kho mẫu.', 'error');
      return;
    }
    const shortTitle =
      selectionPopover.comment.trim().slice(0, 42) +
      (selectionPopover.comment.trim().length > 42 ? '...' : '');
    try {
      const saved = await writingService.upsertCommentBankItem(teacherId, {
        tag_code: selectionPopover.tagCode,
        short_title: shortTitle,
        comment_text: selectionPopover.comment.trim(),
        suggested_pattern: selectionPopover.betterSuggestion.trim() || null,
      });
      setCommentBank((prev) => [saved, ...prev]);
      onNotify('Đã lưu nhận xét vào Kho mẫu dùng lại 1-click!', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không lưu được vào Kho mẫu.',
        'error'
      );
    }
  };

  const handleCriterionChange = (
    key: 'task_achievement' | 'coherence_cohesion' | 'lexical_resource' | 'grammar_accuracy',
    val: number
  ) => {
    const clean = roundToHalfBand(Math.max(0, Math.min(9, val)));
    setCriteriaScores((prev) => {
      const updated = { ...prev, [key]: clean };
      if (!manualOverallOverride) {
        updated.overall_band = computeIeltsWritingOverallBand(updated);
      }
      return updated;
    });
  };

  const handleSaveGrade = async (
    outcome: 'completed' | 'needs_redo',
    assignedRewriteMode: WritingAssignedRewriteMode
  ) => {
    if (!activeSub) return;
    if (
      outcome === 'needs_redo' &&
      assignedRewriteMode === 'flagged_only' &&
      draftAnnotations.length === 0
    ) {
      onNotify(
        'Hãy bôi màu ít nhất 1 lỗi trong bài trước khi chọn chế độ "Chỉ sửa câu lỗi".',
        'error'
      );
      return;
    }
    setSavingGrade(true);
    try {
      const updated = await writingService.saveTeacherGrading({
        submissionId: activeSub.id,
        annotations: draftAnnotations,
        criteriaScores,
        teacherOverallFeedback: teacherOverallFeedback.trim(),
        sampleUpgradeText: sampleUpgradeText.trim() || null,
        outcome,
        assignedRewriteMode,
        teacherFinalComment: teacherFinalComment.trim() || null,
      });
      if(draftKey) localDrafts.current.delete(draftKey);
      setSubmissions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      const fbSummary =
        teacherOverallFeedback.trim() ||
        teacherFinalComment.trim() ||
        (draftAnnotations.length > 0
          ? `Thầy/cô đã bôi màu sửa ${draftAnnotations.length} chi tiết trong bài viết.`
          : 'Thầy/cô đã chấm & nhận xét bài IELTS Writing.');
      void feedbackReceiptService
        .notifyStudentOfTeacherFeedback({
          studentId: updated.student_id,
          moduleType: 'writing',
          sourceId: updated.id,
          containerId: updated.task_id,
          sectionKey: updated.id,
          title: activeTask?.title ?? 'IELTS Writing',
          summaryPreview: fbSummary,
          requiresRedo: outcome === 'needs_redo',
        })
        .catch(() => {});
      onGradingChanged?.();
      onNotify(
        outcome === 'completed'
          ? 'Đã chấm hoàn tất bài Writing!'
          : 'Đã gửi nhận xét & yêu cầu học sinh viết lại Bản 2.',
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Lỗi khi lưu kết quả chấm bài.',
        'error'
      );
    } finally {
      setSavingGrade(false);
    }
  };

  // ---------------- Task Modal Helpers ----------------
  const openCreateTaskModal = () => {
    setEditingTaskId(null);
    setTTitle('');
    setTTrack(
      selectedTrack === 'ielts' ||
        selectedTrack === 'thptqg' ||
        selectedTrack === 'communication'
        ? selectedTrack
        : 'ielts'
    );
    setTType('ielts_task2');
    setTStatus('published');
    setTPrompt('');
    setTChartUrl('');
    setTRubric('');
    setTMinWords(250);
    setTTimeLimit('40');
    setTRequiredItems([]);
    setTStrictNoPaste(true);
    setTRewritePolicy('teacher_decides');
    setTAllowPrefill(true);
    setTTargetClasses(selectedClassId !== 'all' ? [selectedClassId] : []);
    setTAssignedStudents([]);
    setTDueAt('');
    setTaskModalOpen(true);
  };

  const openEditTaskModal = (task: WritingTaskRecord) => {
    setEditingTaskId(task.id);
    setTTitle(task.title);
    setTTrack(task.track);
    setTType(task.task_type);
    setTStatus(task.status);
    setTPrompt(task.prompt_text);
    setTChartUrl(task.chart_image_url ?? '');
    setTRubric(task.rubric_notes ?? '');
    setTMinWords(task.min_words);
    setTTimeLimit(task.time_limit_minutes ? String(task.time_limit_minutes) : '');
    setTRequiredItems(task.required_items ?? []);
    setTStrictNoPaste(task.strict_no_paste);
    setTRewritePolicy(task.rewrite_policy);
    setTAllowPrefill(task.allow_prefill_draft1_on_rewrite);
    setTTargetClasses(task.target_class_ids ?? []);
    setTAssignedStudents(task.assigned_student_ids ?? []);
    setTDueAt(task.due_at ? task.due_at.slice(0, 16) : '');
    setTaskModalOpen(true);
  };

  const handleAddRequiredItem = () => {
    const phrase = newReqPhrase.trim();
    if (!phrase) return;
    setTRequiredItems((prev) => [
      ...prev,
      {
        id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        phrase,
        hint: newReqHint.trim() || undefined,
      },
    ]);
    setNewReqPhrase('');
    setNewReqHint('');
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tTitle.trim() || !tPrompt.trim()) {
      onNotify('Vui lòng nhập Tiêu đề và Đề bài Writing.', 'error');
      return;
    }
    if (isBlockedBase64ImageUrl(tChartUrl)) {
      onNotify(BASE64_IMAGE_BLOCK_MESSAGE, 'error');
      return;
    }
    setSavingTask(true);
    try {
      const payload: UpsertWritingTaskInput = {
        id: editingTaskId ?? undefined,
        title: tTitle.trim(),
        track: tTrack,
        task_type: tType,
        status: tStatus,
        prompt_text: tPrompt.trim(),
        chart_image_url: tChartUrl.trim() || null,
        rubric_notes: tRubric.trim() || null,
        min_words: Math.max(0, Number(tMinWords) || 0),
        time_limit_minutes: tTimeLimit.trim() ? Number(tTimeLimit) : null,
        required_items: tRequiredItems,
        strict_no_paste: tStrictNoPaste,
        rewrite_policy: tRewritePolicy,
        allow_prefill_draft1_on_rewrite: tAllowPrefill,
        target_class_ids: tTargetClasses,
        assigned_student_ids: tAssignedStudents,
        due_at: tDueAt ? new Date(tDueAt).toISOString() : null,
      };
      const saved = await writingService.upsertTask(teacherId, payload);
      setTasks((prev) => {
        const exists = prev.some((t) => t.id === saved.id);
        return exists
          ? prev.map((t) => (t.id === saved.id ? saved : t))
          : [saved, ...prev];
      });
      setTaskModalOpen(false);
      onNotify(
        editingTaskId ? 'Đã cập nhật đề Writing.' : 'Đã tạo đề Writing mới.',
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể lưu đề Writing.',
        'error'
      );
    } finally {
      setSavingTask(false);
    }
  };

  const handleConfirmDeleteTask = async () => {
    if (!deleteTaskTarget) return;
    try {
      await writingService.deleteTask(deleteTaskTarget.id);
      setTasks((prev) => prev.filter((t) => t.id !== deleteTaskTarget.id));
      setSubmissions((prev) => prev.filter((s) => s.task_id !== deleteTaskTarget.id));
      onNotify('Đã xóa đề Writing.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi khi xóa đề.', 'error');
    } finally {
      setDeleteTaskTarget(null);
    }
  };

  // ---------------- Tag & Comment Bank Handlers ----------------
  const handleSaveTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTag || !editingTag.code.trim() || !editingTag.label.trim()) return;
    try {
      const saved = await writingService.upsertErrorTag(teacherId, editingTag);
      setErrorTags((prev) => {
        const idx = prev.findIndex(
          (t) => t.id === saved.id || t.code === saved.code
        );
        if (idx >= 0) {
          return prev.map((t, i) => (i === idx ? saved : t));
        }
        return [...prev, saved].sort((a, b) => a.sort_order - b.sort_order);
      });
      setEditingTag(null);
      onNotify(`Đã lưu mã lỗi ${saved.code}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không lưu được mã lỗi.', 'error');
    }
  };

  const handleCreateBankItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBankTitle.trim() || !newBankComment.trim()) {
      onNotify('Vui lòng nhập Tên ngắn và Nội dung nhận xét.', 'error');
      return;
    }
    try {
      const saved = await writingService.upsertCommentBankItem(teacherId, {
        tag_code: newBankTagCode,
        short_title: newBankTitle.trim(),
        comment_text: newBankComment.trim(),
        suggested_pattern: newBankPattern.trim() || null,
      });
      setCommentBank((prev) => [saved, ...prev]);
      setNewBankTitle('');
      setNewBankComment('');
      setNewBankPattern('');
      onNotify('Đã thêm nhận xét vào Kho 1-click.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thêm được nhận xét mẫu.',
        'error'
      );
    }
  };

  const handleConfirmDeleteBank = async () => {
    if (!deleteBankTarget) return;
    try {
      await writingService.deleteCommentBankItem(deleteBankTarget.id);
      setCommentBank((prev) => prev.filter((c) => c.id !== deleteBankTarget.id));
      onNotify('Đã xóa nhận xét mẫu.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi khi xóa.', 'error');
    } finally {
      setDeleteBankTarget(null);
    }
  };

  const pendingCount = submissions.filter(
    (s) => s.workflow_status === 'submitted_pending'
  ).length;
  const redoCount = submissions.filter(
    (s) => s.workflow_status === 'needs_redo'
  ).length;

  return (
    <div className="space-y-5">
      {/* Header + Subtabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--fc-study-primary)] text-white flex items-center justify-center shadow-sm">
            <PenTool className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[var(--fc-ui-text)]">
              IELTS Writing Studio · Chấm 7 Mã màu & Chống Gian Lận AI
            </h1>
            <p className="text-xs text-fc-muted">
              Khóa cứng Paste, theo dõi WPM từng phút, bôi màu trực tiếp trên bài và đối chiếu Bản 1 ↔ Bản 2.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('grading')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'grading'
                ? 'bg-[var(--fc-study-primary)] text-white'
                : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Bàn chấm bài ({submissions.length})</span>
            {pendingCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-fc-mark text-fc-text font-extrabold">
                {pendingCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => setSubTab('tasks')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'tasks'
                ? 'bg-[var(--fc-study-primary)] text-white'
                : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Đề Writing ({filteredTasks.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('tags_bank')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'tags_bank'
                ? 'bg-[var(--fc-study-primary)] text-white'
                : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>7 Mã màu & Kho nhận xét</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('clinic')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'clinic'
                ? 'bg-fc-success text-white'
                : 'bg-fc-success-bg text-fc-success-ink border border-fc-success/30 hover:bg-fc-success-bg'
            }`}
          >
            <Stethoscope className="w-3.5 h-3.5" />
            <span>Phòng khám Cấu trúc</span>
            {clinicPendingCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-fc-mark text-fc-text font-extrabold">
                {clinicPendingCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={openCreateTaskModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[var(--fc-study-success)] text-white hover:bg-[var(--fc-study-success-ink)]"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>+ Tạo đề Writing</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-sm text-fc-muted">
          Đang tải dữ liệu Phòng chấm IELTS Writing...
        </div>
      ) : null}

      {/* ===================== SUBTAB 1: GRADING DESK ===================== */}
      {!loading && subTab === 'grading' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Inbox */}
          <div className="lg:col-span-4 bg-white border border-[var(--fc-ui-divider)] rounded-2xl overflow-hidden shadow-sm">
            <div className="p-3.5 border-b border-fc-divider space-y-2.5 bg-[var(--fc-study-workspace)]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={inboxQuery}
                  onChange={(e) => setInboxQuery(e.target.value)}
                  placeholder="Tìm tên học sinh hoặc đề bài..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]/30"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'all', label: `Tất cả (${submissions.length})` },
                    { id: 'submitted_pending', label: `Chờ chấm (${pendingCount})` },
                    { id: 'needs_redo', label: `Đợi sửa (${redoCount})` },
                    { id: 'completed', label: 'Hoàn thành' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                      statusFilter === f.id
                        ? 'bg-[var(--fc-study-primary)] text-white'
                        : 'bg-white border border-[var(--fc-ui-divider)] text-fc-muted hover:bg-fc-workspace'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-fc-divider max-h-[75vh] overflow-y-auto clean-scroll">
              {filteredSubmissions.length === 0 ? (
                <div className="p-6 text-center text-xs text-fc-muted">
                  Chưa có bài Writing nào trong bộ lọc hiện tại.
                </div>
              ) : (
                filteredSubmissions.map((sub) => {
                  const stu = studentMap.get(sub.student_id);
                  const task = taskMap.get(sub.task_id);
                  const statusMeta = PROGRESS_STATUS_META[sub.workflow_status];
                  const risk = sub.draft1_telemetry?.ai_risk_level ?? 'low';
                  const isActive = activeSub?.id === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setSelectedSubId(sub.id)}
                      className={`w-full text-left p-3.5 transition-colors ${
                        isActive ? 'bg-[var(--fc-study-selected)]/70' : 'hover:bg-[var(--fc-study-workspace)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--fc-ui-text)] truncate flex items-center gap-1.5">
                            <span className="truncate">{stu?.name ?? 'Học sinh'}</span>
                            {isTestStudentAccount(stu) ? (
                              <span className="px-1 py-0.5 rounded bg-fc-selected text-fc-pressed border border-fc-selected-border text-[9px] font-extrabold shrink-0">
                                TEST
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-fc-muted truncate mt-0.5">
                            {task?.title ?? 'Bài Writing'}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            risk === 'high'
                              ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]'
                              : risk === 'medium'
                                ? 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
                                : 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
                          }`}
                        >
                          <ShieldAlert className="w-3 h-3" />
                          {risk === 'high'
                            ? 'AI Đỏ'
                            : risk === 'medium'
                              ? 'AI Vàng'
                              : 'Xanh'}
                        </span>
                        <span className="text-[10px] text-fc-muted tabular-nums">
                          {sub.draft1_word_count} từ
                        </span>
                        {sub.criteria_scores?.overall_band !== undefined ? (
                          <span className="px-1.5 py-0.5 rounded bg-fc-selected text-[var(--fc-study-primary)] text-[10px] font-bold tabular-nums">
                            Band {sub.criteria_scores.overall_band.toFixed(1)}
                          </span>
                        ) : null}
                        {sub.draft2_text || (sub.flagged_sentence_fixes?.length ?? 0) > 0 ? (
                          <span className="px-1.5 py-0.5 rounded bg-fc-selected text-fc-pressed text-[10px] font-bold">
                            Đã nộp Bản 2
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Grading Workspace */}
          <div className="lg:col-span-8 space-y-4">
            {!activeSub || !activeTask ? (
              <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-sm text-fc-muted">
                Chọn 1 bài Writing ở cột bên trái để kiểm tra độ trung thực AI và chấm 7 mã màu.
              </div>
            ) : (
              <>
                {/* Integrity Panel */}
                <WritingIntegrityPanel
                  telemetry={activeSub.draft1_telemetry}
                  wordCount={activeSub.draft1_word_count}
                  title={`Trung thực Bản 1 · ${activeStudent?.name ?? 'HS'} — ${activeTask.title}`}
                />

                <QuickParaphraseButton evidence={{
                  sourceModule: 'writing', studentId: activeStudent?.id, source: activeSub.draft1_text, target: sampleUpgradeText,
                  examRef: 'Bàn chấm Writing', privateTerms: activeStudent?.name ? [activeStudent.name] : [],
                }} />
                {/* Highlight & 7-Color Annotation Desk */}
                <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fc-divider pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">
                        Bôi đen văn bản bên dưới để gắn 1 trong 7 Mã màu lỗi (hoặc nhấn phím 1–7)
                      </h3>
                      <p className="text-xs text-fc-muted mt-0.5">
                        Đề bài: <span className="font-medium text-fc-text">{activeTask.prompt_text.slice(0, 140)}{activeTask.prompt_text.length > 140 ? '...' : ''}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setHandDrawnInkMode((v) => !v)}
                        aria-pressed={handDrawnInkMode}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-bold border transition-all ${
                          handDrawnInkMode
                            ? 'bg-[var(--fc-ui-primary)] text-white border-[var(--fc-ui-primary)] shadow-xs'
                            : 'bg-white text-[var(--fc-ui-text)] border-[var(--fc-study-control)] hover:border-[var(--fc-ui-primary)]'
                        }`}
                      >
                        <PenLine className="w-3.5 h-3.5" />
                        <span>Bút mực chấm tay</span>
                      </button>
                      {activeTags.map((t, idx) => (
                        <span
                          key={t.code}
                          style={{
                            backgroundColor: `${t.color_hex}18`,
                            color: t.color_hex,
                            borderColor: `${t.color_hex}40`,
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border"
                        >
                          <span className="opacity-70">{idx + 1}.</span>
                          {t.code} ({draftSummaryCounts[t.code] ?? 0})
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Selectable Essay Paragraphs (#220 Floating IELTS Tag Toolbar) */}
                  <div className="fc-context-workbench" data-testid="writing-context-desk">
                  <FcSelectionTooltip
                    enabled
                    actions={activeTags.slice(0, 7).map((tag, idx): FcSelectionAction => ({
                      id: `tag-${tag.code}`,
                      label: `[${idx + 1}] ${tag.code}`,
                      accentHex: tag.color_hex,
                      onSelect: () => {
                        setSelectionPopover((prev) =>
                          prev ? { ...prev, tagCode: tag.code } : prev
                        );
                      },
                    }))}
                  >
                    <div className="bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-xl p-4 space-y-3 text-sm leading-7 text-fc-text select-text">
                      {activeSub.draft1_text.split('\n').map((para, pIdx) => (
                        <div
                          key={pIdx}
                          data-p-idx={pIdx}
                          onMouseUp={(e) => handleParagraphMouseUp(pIdx, e)}
                          className="min-h-[1.25rem]"
                        >
                          {renderAnnotatedParagraphText(
                            para,
                            pIdx,
                            draftAnnotations,
                            tagMap,
                            focusedAnnotationId,
                            (ann) => setFocusedAnnotationId(ann.id),
                            handDrawnInkMode
                          )}
                        </div>
                      ))}
                    </div>
                  </FcSelectionTooltip>
                  <aside className="fc-context-workbench__detail" aria-label="Nhận xét theo đoạn"><span className="fc-context-workbench__kicker">{activeStudent?.name ?? 'Học sinh'} · {activeSub.draft1_word_count} TỪ</span><h3>Nhận xét theo đoạn</h3><p>{draftAnnotations.length} ghi chú trong bản đang chấm. Nháp được giữ trong phiên này cho đúng lần nộp; chỉ gửi khi giáo viên chốt.</p>{draftAnnotations.map(ann=><button type="button" key={ann.id} className="fc-context-workbench__select text-left" aria-pressed={focusedAnnotationId===ann.id} onClick={()=>{setFocusedAnnotationId(ann.id);document.querySelector(`[data-p-idx="${ann.paragraph_idx}"]`)?.scrollIntoView({block:'nearest'});}}>Đoạn {ann.paragraph_idx+1} · {ann.tag_code}: {ann.selected_text}</button>)}{[...localDrafts.current].filter(([key,v])=>key.startsWith(`${activeSub.id}:`) && key!==draftKey && (v.annotations.length>0 || v.feedback.trim())).map(([key,v])=><details key={key}><summary className="text-sm text-[var(--fc-study-pending)]">Bản nộp đã đổi · xem nháp cũ</summary>{v.annotations.map(n=><p key={n.id} className="text-sm">{n.selected_text}: {n.comment}</p>)}<p className="text-sm">{v.feedback}</p><p className="text-xs">Nháp cũ không tự gắn vào văn bản mới.</p></details>)}</aside></div>

                  {/* Annotation Creation Popover */}
                  {selectionPopover ? (
                    <div className="border-2 border-fc-primary bg-[var(--fc-study-selected)]/70 rounded-xl p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs">
                          <span className="font-bold text-[var(--fc-ui-text)]">Đoạn đang chọn: </span>
                          <span className="italic bg-white px-2 py-0.5 rounded border border-[var(--fc-study-selected-border)] text-fc-text">
                            "{selectionPopover.selectedText}"
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectionPopover(null)}
                          className="p-1 text-fc-muted hover:text-fc-text"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {activeTags.map((tag, idx) => {
                          const selected = selectionPopover.tagCode === tag.code;
                          return (
                            <button
                              key={tag.code}
                              type="button"
                              onClick={() =>
                                setSelectionPopover((p) =>
                                  p ? { ...p, tagCode: tag.code } : p
                                )
                              }
                              style={{
                                backgroundColor: selected
                                  ? tag.color_hex
                                  : `${tag.color_hex}18`,
                                color: selected ? '#fff' : tag.color_hex,
                                borderColor: tag.color_hex,
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition-all"
                            >
                              <span>[{idx + 1}]</span>
                              <span>{tag.code}</span>
                              <span className="font-normal opacity-90">· {tag.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* 1-Click Comment Bank Suggestions */}
                      {commentBank.filter((c) => c.tag_code === selectionPopover.tagCode)
                        .length > 0 ? (
                        <div className="space-y-1">
                          <div className="text-[11px] font-bold text-fc-muted flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-[var(--fc-study-primary)]" />
                            Kho nhận xét 1-click ({selectionPopover.tagCode}):
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {commentBank
                              .filter((c) => c.tag_code === selectionPopover.tagCode)
                              .map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => void handleApplyBankComment(item)}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-[var(--fc-study-selected-border)] text-[11px] font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
                                >
                                  + {item.short_title}
                                </button>
                              ))}
                          </div>
                        </div>
                      ) : null}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-fc-text mb-1">
                            Nhận xét chi tiết *
                          </label>
                          <textarea
                            rows={2}
                            value={selectionPopover.comment}
                            onChange={(e) =>
                              setSelectionPopover((p) =>
                                p ? { ...p, comment: e.target.value } : p
                              )
                            }
                            placeholder="Giải thích ngắn vì sao sai và cách sửa..."
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-fc-text mb-1">
                            Cách diễn đạt nâng cấp (tùy chọn)
                          </label>
                          <textarea
                            rows={2}
                            value={selectionPopover.betterSuggestion}
                            onChange={(e) =>
                              setSelectionPopover((p) =>
                                p ? { ...p, betterSuggestion: e.target.value } : p
                              )
                            }
                            placeholder="VD: mitigate the adverse impacts..."
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-fc-text cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectionPopover.mustFix}
                            onChange={(e) =>
                              setSelectionPopover((p) =>
                                p ? { ...p, mustFix: e.target.checked } : p
                              )
                            }
                            className="rounded border-fc-control text-[var(--fc-study-primary)]"
                          />
                          <span>Bắt buộc sửa (Must-Fix khi học sinh viết lại)</span>
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          {['SEN', 'GRM', 'COL', 'VOC'].includes(
                            selectionPopover.tagCode
                          ) ? (
                            <button
                              type="button"
                              onClick={() =>
                                void handleOpenQuickAssignClinicFromPopover()
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-fc-success-bg border border-fc-success/30 text-xs font-bold text-fc-success-ink hover:bg-fc-success-bg"
                            >
                              <Stethoscope className="w-3.5 h-3.5" />
                              <span>Giao Phiếu Củng Cố Cấu Trúc</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void handleSavePopoverToCommentBank()}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-text hover:bg-fc-workspace"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5" />
                            <span>Lưu vào kho mẫu</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleAddAnnotationFromPopover}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] text-white text-xs font-bold hover:bg-[var(--fc-study-hover)]"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Gắn lỗi này</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* Existing Annotations List */}
                  {draftAnnotations.length > 0 ? (
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-fc-text">
                        Danh sách lỗi đã gắn ({draftAnnotations.length})
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {draftAnnotations.map((ann) => {
                          const tag = tagMap.get(ann.tag_code);
                          const color = tag?.color_hex ?? '#2563EB';
                          return (
                            <div
                              key={ann.id}
                              className={`border rounded-xl p-2.5 text-xs space-y-1 ${
                                focusedAnnotationId === ann.id
                                  ? 'border-fc-primary bg-[var(--fc-study-selected)]/40'
                                  : 'border-[var(--fc-ui-divider)] bg-white'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  style={{
                                    backgroundColor: `${color}18`,
                                    color,
                                  }}
                                  className="px-2 py-0.5 rounded font-bold text-[11px]"
                                >
                                  {ann.tag_code} {ann.must_fix ? '· Must-Fix' : ''}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDraftAnnotations((prev) =>
                                      prev.filter((x) => x.id !== ann.id)
                                    )
                                  }
                                  className="text-fc-muted hover:text-[var(--fc-study-error)]"
                                  title="Xóa thẻ lỗi này"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="italic text-fc-muted truncate">
                                "{ann.selected_text}"
                              </div>
                              <div className="text-fc-text">{ann.comment}</div>
                              {ann.better_suggestion ? (
                                <div className="text-[var(--fc-study-success-ink)] font-medium">
                                  → {ann.better_suggestion}
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Draft 2 Diff Comparison if submitted */}
                {activeSub.draft2_text ||
                (activeSub.flagged_sentence_fixes?.length ?? 0) > 0 ? (
                  <div className="bg-white border border-fc-selected-border rounded-2xl p-4 shadow-sm space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-bold text-fc-pressed">
                        <GitCompare className="w-4 h-4" />
                        <span>Đối chiếu Bản 1 ↔ Bản 2 của Học sinh</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowDiffComparison((v) => !v)}
                        className="text-xs font-bold text-fc-hover hover:underline"
                      >
                        {showDiffComparison ? 'Thu gọn' : 'Mở đối chiếu'}
                      </button>
                    </div>
                    {showDiffComparison ? (
                      <WritingRewriteAndDiffView
                        task={activeTask}
                        submission={activeSub}
                        errorTags={errorTags}
                        studentId={activeSub.student_id}
                        pinCode=""
                        viewerRole="teacher"
                        onNotify={onNotify}
                      />
                    ) : null}
                  </div>
                ) : null}

                {/* 4 IELTS Criteria + Final Verdict */}
                <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">
                      Chấm điểm 4 tiêu chí IELTS (bước 0.5) &amp; Quyết định
                    </h3>
                    <button
                      type="button"
                      disabled={aiGradingWriting || savingGrade}
                      onClick={() => void handleAiDraftGradeWriting()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] text-xs font-bold disabled:opacity-50 transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{aiGradingWriting ? 'AI đang chấm nháp...' : 'AI Gợi ý chấm nháp'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {(
                      [
                        { key: 'task_achievement', label: 'Task Ach./Resp.' },
                        { key: 'coherence_cohesion', label: 'Coherence' },
                        { key: 'lexical_resource', label: 'Lexical' },
                        { key: 'grammar_accuracy', label: 'Grammar' },
                      ] as const
                    ).map((item) => (
                      <div key={item.key}>
                        <label className="block text-[11px] font-bold text-fc-muted mb-1">
                          {item.label}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={9}
                          step={0.5}
                          value={criteriaScores[item.key] ?? 6.0}
                          onChange={(e) =>
                            handleCriterionChange(item.key, Number(e.target.value))
                          }
                          className="w-full px-2.5 py-1.5 text-sm font-bold border border-[var(--fc-ui-divider)] rounded-lg tabular-nums"
                        />
                      </div>
                    ))}
                    <div>
                      <label className="block text-[11px] font-bold text-[var(--fc-study-primary)] mb-1">
                        Overall Band
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={9}
                        step={0.5}
                        value={criteriaScores.overall_band ?? 6.0}
                        onChange={(e) => {
                          setManualOverallOverride(true);
                          setCriteriaScores((p) => ({
                            ...p,
                            overall_band: roundToHalfBand(
                              Math.max(0, Math.min(9, Number(e.target.value)))
                            ),
                          }));
                        }}
                        className="w-full px-2.5 py-1.5 text-sm font-extrabold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] rounded-lg tabular-nums"
                      />
                    </div>
                  </div>

                  {activeTask.track === 'thptqg' ? (
                    <div className="max-w-xs">
                      <label className="block text-[11px] font-bold text-fc-muted mb-1">
                        Điểm thang 10 (THPT QG)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.25}
                        value={criteriaScores.scale_10_score ?? ''}
                        onChange={(e) =>
                          setCriteriaScores((p) => ({
                            ...p,
                            scale_10_score: e.target.value
                              ? Number(e.target.value)
                              : undefined,
                          }))
                        }
                        placeholder="VD: 8.5"
                        className="w-full px-2.5 py-1.5 text-sm border border-[var(--fc-ui-divider)] rounded-lg tabular-nums"
                      />
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-fc-text mb-1">
                        Nhận xét tổng quan Bản 1
                      </label>
                      <textarea
                        rows={3}
                        value={teacherOverallFeedback}
                        onChange={(e) => setTeacherOverallFeedback(e.target.value)}
                        placeholder="Điểm mạnh, điểm cần cải thiện trọng tâm để lên Band..."
                        className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-fc-text mb-1">
                        Bài mẫu / Đoạn nâng cấp (Band 7.5+ · Tùy chọn)
                      </label>
                      <textarea
                        rows={3}
                        value={sampleUpgradeText}
                        onChange={(e) => setSampleUpgradeText(e.target.value)}
                        placeholder="Viết lại 1 đoạn mẫu để học sinh học cách paraphrase..."
                        className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
                      />
                    </div>
                  </div>

                  {activeSub.draft2_text ||
                  (activeSub.flagged_sentence_fixes?.length ?? 0) > 0 ? (
                    <div>
                      <label className="block text-xs font-bold text-fc-pressed mb-1">
                        Nhận xét chốt sau khi xem Bản 2 (Rewrite Feedback)
                      </label>
                      <textarea
                        rows={2}
                        value={teacherFinalComment}
                        onChange={(e) => setTeacherFinalComment(e.target.value)}
                        placeholder="Đánh giá mức độ tiến bộ của Bản 2 so với Bản 1..."
                        className="w-full px-3 py-2 text-xs border border-fc-selected-border rounded-xl"
                      />
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-fc-divider">
                    <button
                      type="button"
                      disabled={savingGrade}
                      onClick={() => void handleSaveGrade('needs_redo', 'flagged_only')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] text-xs font-bold hover:bg-[var(--fc-study-pending-bg)] disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Yêu cầu Sửa các câu lỗi</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingGrade}
                      onClick={() => void handleSaveGrade('needs_redo', 'full_essay')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-fc-pending/30 bg-fc-pending-bg text-fc-pending text-xs font-bold hover:bg-fc-pending-bg disabled:opacity-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Yêu cầu Viết lại Toàn bài (Bản 2)</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingGrade}
                      onClick={() => void handleSaveGrade('completed', 'none')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-success)] text-white text-xs font-bold hover:bg-[var(--fc-study-success-ink)] disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Hoàn thành chấm</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* ===================== SUBTAB 2: WRITING TASKS ===================== */}
      {!loading && subTab === 'tasks' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTasks.map((task) => {
            const subCount = submissions.filter((s) => s.task_id === task.id).length;
            return (
              <div
                key={task.id}
                className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)]">
                      {WRITING_TASK_TYPE_LABELS[task.task_type]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        task.status === 'published'
                          ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
                          : task.status === 'draft'
                            ? 'bg-fc-workspace text-fc-muted'
                            : 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
                      }`}
                    >
                      {task.status === 'published'
                        ? 'Đang giao'
                        : task.status === 'draft'
                          ? 'Nháp'
                          : 'Lưu trữ'}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">{task.title}</h3>
                  <p className="text-xs text-fc-muted line-clamp-3">
                    {task.prompt_text}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-fc-muted">
                    <span>Tối thiểu {task.min_words} từ</span>
                    {task.time_limit_minutes ? (
                      <span>· {task.time_limit_minutes} phút</span>
                    ) : null}
                    {task.strict_no_paste ? (
                      <span className="inline-flex items-center gap-0.5 text-[var(--fc-study-error)] font-semibold">
                        <Lock className="w-3 h-3" /> Khóa Paste
                      </span>
                    ) : null}
                    <span>· {subCount} bài nộp</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-fc-divider">
                  <CopyStudentLinkButton
                    target={{ kind: 'writing_task', taskId: task.id }}
                    title={task.title}
                    timeLimitMinutes={task.time_limit_minutes}
                    dueAt={task.due_at}
                    isDraft={task.status !== 'published'}
                    showZaloInvite
                    variant="compact"
                    testId={`copy-writing-link-${task.id}`}
                    onNotify={onNotify}
                  />
                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => openEditTaskModal(task)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-fc-workspace text-fc-text text-xs font-bold hover:bg-fc-divider"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Sửa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTaskTarget(task)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] text-xs font-bold hover:bg-[var(--fc-study-error-bg)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* ===================== SUBTAB 3: 7 TAGS & COMMENT BANK ===================== */}
      {!loading && subTab === 'tags_bank' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* 7 Tags */}
          <div className="lg:col-span-5 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--fc-ui-text)] flex items-center gap-1.5">
                <Tag className="w-4 h-4 text-[var(--fc-study-primary)]" />
                <span>Bộ 7 Mã màu lỗi Writing</span>
              </h3>
              <button
                type="button"
                onClick={() =>
                  setEditingTag({
                    code: '',
                    label: '',
                    description: '',
                    color_hex: '#0D9488',
                    sort_order: errorTags.length + 1,
                    is_active: true,
                  })
                }
                className="text-xs font-bold text-[var(--fc-study-primary)] hover:underline"
              >
                + Thêm mã mới
              </button>
            </div>

            <div className="space-y-2">
              {errorTags.map((tag) => (
                <div
                  key={tag.code}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[var(--fc-ui-divider)]"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      style={{ backgroundColor: tag.color_hex }}
                      className="w-3.5 h-3.5 rounded-full shrink-0 mt-1"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--fc-ui-text)]">
                        {tag.code} · {tag.label}
                        {!tag.is_active ? (
                          <span className="ml-1.5 text-[10px] text-fc-muted">(Ẩn)</span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-fc-muted">
                        {tag.description}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingTag({
                        id: tag.id,
                        code: tag.code,
                        label: tag.label,
                        description: tag.description,
                        color_hex: tag.color_hex,
                        sort_order: tag.sort_order,
                        is_active: tag.is_active,
                      })
                    }
                    className="p-1.5 rounded-lg text-fc-muted hover:bg-fc-workspace"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {editingTag ? (
              <form
                onSubmit={handleSaveTag}
                className="p-3 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-study-selected-border)] space-y-2.5"
              >
                <div className="text-xs font-bold text-[var(--fc-ui-text)]">
                  {editingTag.id ? `Sửa mã ${editingTag.code}` : 'Thêm mã lỗi mới'}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={editingTag.code}
                    onChange={(e) =>
                      setEditingTag((p) =>
                        p ? { ...p, code: e.target.value.toUpperCase() } : p
                      )
                    }
                    placeholder="Mã (VD: ART)"
                    className="px-2 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-lg font-mono font-bold"
                  />
                  <input
                    type="text"
                    required
                    value={editingTag.label}
                    onChange={(e) =>
                      setEditingTag((p) => (p ? { ...p, label: e.target.value } : p))
                    }
                    placeholder="Tên hiển thị"
                    className="col-span-2 px-2 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-lg"
                  />
                </div>
                <input
                  type="text"
                  value={editingTag.description}
                  onChange={(e) =>
                    setEditingTag((p) =>
                      p ? { ...p, description: e.target.value } : p
                    )
                  }
                  placeholder="Mô tả lỗi..."
                  className="w-full px-2 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-lg"
                />
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={editingTag.color_hex}
                      onChange={(e) =>
                        setEditingTag((p) =>
                          p ? { ...p, color_hex: e.target.value } : p
                        )
                      }
                      className="w-7 h-7 rounded border-0 cursor-pointer"
                    />
                    <label className="text-xs flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={editingTag.is_active}
                        onChange={(e) =>
                          setEditingTag((p) =>
                            p ? { ...p, is_active: e.target.checked } : p
                          )
                        }
                      />
                      <span>Kích hoạt</span>
                    </label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingTag(null)}
                      className="px-2.5 py-1 text-xs rounded-lg bg-white border border-[var(--fc-ui-divider)]"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1 text-xs font-bold rounded-lg bg-[var(--fc-study-primary)] text-white"
                    >
                      Lưu
                    </button>
                  </div>
                </div>
              </form>
            ) : null}
          </div>

          {/* Comment Bank */}
          <div className="lg:col-span-7 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-[var(--fc-ui-text)] flex items-center gap-1.5">
              <MessageSquarePlus className="w-4 h-4 text-[var(--fc-study-primary)]" />
              <span>Kho Nhận Xét Nhanh 1-Click ({commentBank.length})</span>
            </h3>

            <form
              onSubmit={handleCreateBankItem}
              className="p-3.5 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={newBankTagCode}
                  onChange={(e) => setNewBankTagCode(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg font-bold"
                >
                  {errorTags.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.code} · {t.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={newBankTitle}
                  onChange={(e) => setNewBankTitle(e.target.value)}
                  placeholder="Tên nút bấm ngắn (VD: Sai hòa hợp chủ-vị)"
                  className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                />
              </div>
              <textarea
                rows={2}
                required
                value={newBankComment}
                onChange={(e) => setNewBankComment(e.target.value)}
                placeholder="Nội dung nhận xét đầy đủ chèn vào bài..."
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={newBankPattern}
                  onChange={(e) => setNewBankPattern(e.target.value)}
                  placeholder="Gợi ý sửa mẫu (tùy chọn)..."
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] text-white text-xs font-bold hover:bg-[var(--fc-study-hover)]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm vào Kho</span>
                </button>
              </div>
            </form>

            <div className="space-y-2 max-h-[55vh] overflow-y-auto clean-scroll">
              {commentBank.length === 0 ? (
                <div className="text-xs text-fc-muted text-center py-6">
                  Chưa có nhận xét mẫu nào. Bạn có thể tạo ở trên hoặc bấm "Lưu vào kho mẫu" ngay khi đang chấm bài.
                </div>
              ) : (
                commentBank.map((item) => {
                  const tag = tagMap.get(item.tag_code);
                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl border border-[var(--fc-ui-divider)] flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            style={{
                              backgroundColor: `${tag?.color_hex ?? '#2563EB'}18`,
                              color: tag?.color_hex ?? '#2563EB',
                            }}
                            className="px-2 py-0.5 rounded text-[10px] font-bold"
                          >
                            {item.tag_code}
                          </span>
                          <span className="text-xs font-bold text-[var(--fc-ui-text)]">
                            {item.short_title}
                          </span>
                          <span className="text-[10px] text-fc-muted">
                            · Đã dùng {item.usage_count} lần
                          </span>
                        </div>
                        <p className="text-xs text-fc-text">{item.comment_text}</p>
                        {item.suggested_pattern ? (
                          <p className="text-[11px] text-[var(--fc-study-success-ink)] font-medium">
                            Gợi ý: {item.suggested_pattern}
                          </p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => setDeleteBankTarget(item)}
                        className="p-1.5 text-fc-muted hover:text-[var(--fc-study-error)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* ===================== SUBTAB 4: STRUCTURE CLINIC ===================== */}
      {!loading && subTab === 'clinic' ? (
        <Suspense
          fallback={
            <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-xs text-fc-muted">
              Đang tải Phòng khám Cấu trúc &amp; Đặt câu...
            </div>
          }
        >
          <TeacherStructureClinicTab
            teacherId={teacherId}
            classes={classes}
            classMembers={classMembers}
            students={students}
            selectedClassId={selectedClassId}
            selectedTrack={selectedTrack}
            prefillDraft={clinicPrefillDraft}
            onPrefillConsumed={() => setClinicPrefillDraft(null)}
            initialSubmissionId={initialClinicSubmissionId}
            onInitialSubmissionConsumed={onInitialClinicSubmissionConsumed}
            onGradingChanged={onGradingChanged}
            onPendingCountChange={setClinicPendingCount}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      {/* ===================== QUICK ASSIGN CLINIC FROM POPOVER MODAL ===================== */}
      <Modal
        open={Boolean(clinicQuickAssignState?.open)}
        onClose={() => setClinicQuickAssignState(null)}
        title={`Giao Phiếu Củng Cố Cấu Trúc cho ${clinicQuickAssignState?.studentName ?? 'Học sinh'}`}
        maxWidthClass="max-w-xl"
      >
        {clinicQuickAssignState ? (
          <div className="space-y-3.5">
            <div className="p-3 rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-xs space-y-1">
              <div className="font-bold text-[var(--fc-study-error)]">
                Đoạn lỗi đã bôi màu [{clinicQuickAssignState.tagCode}]:
              </div>
              <div className="font-semibold text-[var(--fc-study-error)]">
                &quot;{clinicQuickAssignState.selectedText}&quot;
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Lời nhắn cá nhân gửi kèm đầu bài cho {clinicQuickAssignState.studentName}
              </label>
              <textarea
                rows={2}
                value={clinicQuickAssignState.personalNote}
                onChange={(e) =>
                  setClinicQuickAssignState((prev) =>
                    prev ? { ...prev, personalNote: e.target.value } : prev
                  )
                }
                className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-fc-text">
                Chọn nhanh Phiếu có sẵn để giao ngay:
              </div>
              {clinicQuickAssignState.loadingClinics ? (
                <div className="text-xs text-fc-muted py-3">Đang tải danh sách phiếu...</div>
              ) : clinicQuickAssignState.clinics.length > 0 ? (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {clinicQuickAssignState.clinics.map((c) => (
                    <div
                      key={c.id}
                      className="p-2.5 rounded-xl border border-[var(--fc-ui-divider)] flex items-center justify-between gap-2 bg-[var(--fc-study-workspace)]/50"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--fc-ui-text)] truncate">
                          {c.title}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--fc-study-primary)] truncate">
                          {c.target_structure}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(clinicQuickAssignState.assigningId)}
                        onClick={() => void handleConfirmQuickAssignClinic(c)}
                        className="px-3 py-1.5 rounded-lg bg-fc-success hover:bg-fc-success-ink text-white text-xs font-bold shrink-0 disabled:opacity-50"
                      >
                        {clinicQuickAssignState.assigningId === c.id
                          ? 'Đang giao...'
                          : 'Giao phiếu này'}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-fc-success-bg border border-fc-success/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-fc-success-ink">
                    Chưa có phiếu nào — Nạp &amp; giao ngay bài mẫu <b>be in the (best) interests of</b>?
                  </span>
                  <button
                    type="button"
                    disabled={Boolean(clinicQuickAssignState.assigningId)}
                    onClick={() => void handleSeedAndAssignFromPopover()}
                    className="px-3 py-1.5 rounded-lg bg-fc-success text-white font-bold hover:bg-fc-success-ink"
                  >
                    Nạp &amp; Giao mẫu ngay
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-fc-divider">
              <button
                type="button"
                onClick={() => {
                  setClinicPrefillDraft({
                    studentId: clinicQuickAssignState.studentId,
                    studentName: clinicQuickAssignState.studentName,
                    wrongExcerpt: clinicQuickAssignState.selectedText,
                    suggestedStructure: clinicQuickAssignState.selectedText,
                    teacherComment: clinicQuickAssignState.comment,
                    betterSuggestion: clinicQuickAssignState.betterSuggestion,
                  });
                  setClinicQuickAssignState(null);
                  setSubTab('clinic');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)] text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Soạn Phiếu mới từ lỗi này</span>
              </button>
              <button
                type="button"
                onClick={() => setClinicQuickAssignState(null)}
                className="px-4 py-2 rounded-xl bg-fc-workspace text-fc-text text-xs font-bold"
              >
                Đóng
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* ===================== CREATE / EDIT TASK MODAL ===================== */}
      <Modal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title={editingTaskId ? 'Chỉnh sửa Đề IELTS Writing' : 'Tạo Đề IELTS Writing Mới'}
        subtitle="Ảnh biểu đồ Task 1 chỉ nhận URL ngoài (chặn Base64 để bảo vệ dung lượng Free Tier)."
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSaveTask} className="space-y-3.5 max-h-[75vh] overflow-y-auto pr-1 clean-scroll">
          <div>
            <label className="block text-xs font-bold text-fc-text mb-1">
              Tiêu đề đề bài *
            </label>
            <input
              type="text"
              required
              value={tTitle}
              onChange={(e) => setTTitle(e.target.value)}
              placeholder="VD: IELTS Task 2 · Remote Work vs Office"
              className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-xl"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Chương trình
              </label>
              <select
                value={tTrack}
                onChange={(e) => setTTrack(e.target.value as WritingTrack)}
                className="w-full px-2.5 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl bg-white"
              >
                <option value="ielts">IELTS</option>
                <option value="thptqg">THPT Quốc gia</option>
                <option value="communication">Giao tiếp</option>
                <option value="general">Tổng hợp</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Dạng bài
              </label>
              <select
                value={tType}
                onChange={(e) => setTType(e.target.value as WritingTaskType)}
                className="w-full px-2.5 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl bg-white"
              >
                <option value="ielts_task1">IELTS Task 1</option>
                <option value="ielts_task2">IELTS Task 2</option>
                <option value="paragraph">Đoạn văn ngắn</option>
                <option value="general_essay">Bài luận tự do</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Số từ tối thiểu
              </label>
              <input
                type="number"
                min={0}
                value={tMinWords}
                onChange={(e) => setTMinWords(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Thời gian (phút)
              </label>
              <input
                type="number"
                min={5}
                value={tTimeLimit}
                onChange={(e) => setTTimeLimit(e.target.value)}
                placeholder="40"
                className="w-full px-2.5 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-fc-text mb-1">
              Nội dung đề bài (có thể chèn bảng số liệu Markdown) *
            </label>
            <textarea
              rows={4}
              required
              value={tPrompt}
              onChange={(e) => setTPrompt(e.target.value)}
              placeholder="Nhập đề bài tiếng Anh..."
              className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Link ảnh biểu đồ ngoài (HTTPS, KHÔNG dùng Base64)
              </label>
              <input
                type="url"
                value={tChartUrl}
                onChange={(e) => setTChartUrl(e.target.value)}
                placeholder="https://..."
                className={`w-full px-3 py-2 text-xs border rounded-xl ${
                  isBlockedBase64ImageUrl(tChartUrl)
                    ? 'border-fc-error bg-[var(--fc-study-error-bg)]'
                    : 'border-[var(--fc-ui-divider)]'
                }`}
              />
              {isBlockedBase64ImageUrl(tChartUrl) ? (
                <p className="text-[11px] text-[var(--fc-study-error)] mt-1 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" /> {BASE64_IMAGE_BLOCK_MESSAGE}
                </p>
              ) : null}
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Hạn nộp & Trạng thái
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="datetime-local"
                  value={tDueAt}
                  onChange={(e) => setTDueAt(e.target.value)}
                  className="px-2 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
                />
                <select
                  value={tStatus}
                  onChange={(e) => setTStatus(e.target.value as WritingTaskStatus)}
                  className="px-2 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl bg-white"
                >
                  <option value="published">Đang giao</option>
                  <option value="draft">Lưu nháp</option>
                  <option value="archived">Lưu trữ</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-fc-text mb-1">
              Ghi chú dàn ý / Rubric cho học sinh
            </label>
            <input
              type="text"
              value={tRubric}
              onChange={(e) => setTRubric(e.target.value)}
              placeholder="VD: Dùng đủ 4 đoạn, nêu rõ số liệu nổi bật..."
              className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
            />
          </div>

          {/* Required Items Builder */}
          <div className="p-3 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] space-y-2">
            <div className="text-xs font-bold text-fc-text">
              Checklist Từ vựng / Cấu trúc Bắt buộc (Auto-tick live khi HS gõ)
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newReqPhrase}
                onChange={(e) => setNewReqPhrase(e.target.value)}
                placeholder="Cụm từ bắt buộc (VD: mitigate isolation)"
                className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              />
              <input
                type="text"
                value={newReqHint}
                onChange={(e) => setNewReqHint(e.target.value)}
                placeholder="Gợi ý nghĩa ngắn..."
                className="flex-1 min-w-[150px] px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              />
              <button
                type="button"
                onClick={handleAddRequiredItem}
                className="px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] text-white text-xs font-bold"
              >
                + Thêm
              </button>
            </div>
            {tRequiredItems.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {tRequiredItems.map((item) => (
                  <span
                    key={item.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[var(--fc-study-selected-border)] text-xs font-medium text-[var(--fc-ui-text)]"
                  >
                    <span>{item.phrase}</span>
                    {item.hint ? (
                      <span className="text-[10px] text-fc-muted">({item.hint})</span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() =>
                        setTRequiredItems((p) => p.filter((x) => x.id !== item.id))
                      }
                      className="text-fc-muted hover:text-[var(--fc-study-error)]"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          {/* Anti-cheat & Rewrite Policy */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-[var(--fc-study-pending-bg)]/60 border border-[var(--fc-study-pending)]/25">
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-xs font-bold text-fc-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={tStrictNoPaste}
                  onChange={(e) => setTStrictNoPaste(e.target.checked)}
                />
                <span>Khóa cứng Paste / Kéo thả / Auto-fill</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-bold text-fc-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={tAllowPrefill}
                  onChange={(e) => setTAllowPrefill(e.target.checked)}
                />
                <span>Cho phép nút nội bộ "Đưa Bản 1 xuống khung sửa Bản 2"</span>
              </label>
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Chế độ viết lại mặc định
              </label>
              <select
                value={tRewritePolicy}
                onChange={(e) =>
                  setTRewritePolicy(e.target.value as WritingRewritePolicy)
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              >
                <option value="teacher_decides">GV chọn khi chấm</option>
                <option value="full_essay">Luôn yêu cầu viết lại Toàn bài</option>
                <option value="flagged_only">Chỉ sửa các câu lỗi</option>
              </select>
            </div>
          </div>

          {/* Class & Student targeting */}
          {classes.length > 0 ? (
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Giao cho Lớp (bỏ trống = toàn bộ học sinh phù hợp)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {classes
                  .filter((c) => !c.is_archived)
                  .map((c) => {
                    const checked = tTargetClasses.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          setTTargetClasses((prev) =>
                            checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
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

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-fc-divider">
            <button
              type="button"
              onClick={() => setTaskModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs font-bold text-fc-muted"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingTask}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] text-white text-xs font-bold hover:bg-[var(--fc-study-hover)] disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingTask ? 'Đang lưu...' : 'Lưu đề Writing'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Task Confirm */}
      <ConfirmModal
        open={Boolean(deleteTaskTarget)}
        onCancel={() => setDeleteTaskTarget(null)}
        onConfirm={() => void handleConfirmDeleteTask()}
        title="Xóa đề Writing này?"
        message={`Đề "${deleteTaskTarget?.title ?? ''}" và toàn bộ bài nộp của đề này sẽ bị xóa. Hành động không thể hoàn tác.`}
        confirmLabel="Xóa đề"
        variant="danger"
      />

      {/* Delete Comment Bank Confirm */}
      <ConfirmModal
        open={Boolean(deleteBankTarget)}
        onCancel={() => setDeleteBankTarget(null)}
        onConfirm={() => void handleConfirmDeleteBank()}
        title="Xóa nhận xét mẫu?"
        message={`Xóa mẫu "${deleteBankTarget?.short_title ?? ''}" khỏi kho 1-click?`}
        confirmLabel="Xóa mẫu"
        variant="danger"
      />
    </div>
  );
};
