import { QuickParaphraseExtractorDrawer, type ParaphraseEvidence } from '../../paraphrase/QuickParaphraseExtractorDrawer';
import { useTeacherCapture } from '../../vocab/TeacherCapture';

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  KeyRound,
  List,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PenLine,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { aiCoachService } from '../../../services/modules/aiCoachService';
import { videoWorksheetService } from '../../../services/modules/videoWorksheetService';
import {
  VIDEO_WORKSHEET_LIMITS,
  type TeacherVideoWorksheetSubmission,
  type VideoWorksheet,
  type VideoWorksheetAnswerKeyMap,
  type VideoWorksheetGradeMap,
  type VideoWorksheetGradeStatus,
  type VideoWorksheetRevisionDetail,
  type VideoWorksheetSavedGradingResponse,
  type VideoWorksheetSubmissionGradeRecord,
} from '../../../types/videoWorksheet';
import {
  buildPersistableGradeMap,
  computeSubmissionGradingSummary,
  countAnswerKeyStats,
  type ComputedQuestionGrade,
} from '../../../utils/videoWorksheetGrading';
import {
  buildWorksheetAuthorLayout,
  resolveWorksheetInlineAnswers,
  type InlineAnswerLayout,
} from '../../../utils/videoWorksheetInlineAnswers';
import {
  buildVideoStudentPreviewModel,
  buildVideoWorksheetStudioModel,
  formatVideoTimestamp,
  type VideoStudioBlock,
} from '../../../utils/videoWorksheetStudioModel';
import { applyInlinePhraseCorrection } from '../reading/readingInlineCorrection';
import {
  addCommentTemplate,
  insertCommentTemplateText,
  loadTeacherCommentLibrary,
  removeCommentTemplate,
  saveTeacherCommentLibrary,
  type TeacherCommentTemplate,
} from '../../../utils/teacherCommentLibrary';
import { AutoGrowFeedbackBox } from '../../reading/AutoGrowFeedbackBox';
import { WordDiffComparison } from '../../reading/WordDiffComparison';
import {
  HighlightVocabContainer,
  type ReadingAnswerSelectionAction,
} from '../../vocab/HighlightVocabContainer';
import { VideoWorksheetMarkdown } from '../../shared/video-worksheet/VideoWorksheetMarkdown';
import { Modal } from '../../ui/Modal';
import { TeacherVideoAnswerKeyModal } from './TeacherVideoAnswerKeyModal';
import { videoTeacherButton, videoTeacherInput, videoTeacherPrimary } from './TeacherVideoDialog';
import { TeacherVideoStudioPlayer } from './TeacherVideoStudioPlayer';
import '../inbox/teacherInbox.css';

type StudioFilter = 'all' | 'correct' | 'review' | 'pending' | 'noted';

function submittedAnswer(submission: TeacherVideoWorksheetSubmission, index: number) {
  return (
    submission.answers[index] ||
    (submission.hidden_answer_indexes?.includes(index)
      ? 'Không cần trả lời vì câu đã ẩn khi nộp.'
      : 'Không có câu trả lời')
  );
}

function statusChipMeta(item: ComputedQuestionGrade): {
  symbol: string;
  label: string;
  className: string;
} {
  if (item.hidden) {
    return {
      symbol: '—',
      label: 'Đã ẩn',
      className: 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)]',
    };
  }
  if (item.status === 'correct') {
    return {
      symbol: '✓',
      label: item.matchType === 'variant' ? 'Đúng cụm từ' : item.source === 'auto' ? 'Đúng' : 'GV: Đạt',
      className: 'border-[var(--fc-study-success)]/35 bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]',
    };
  }
  if (item.status === 'partial') {
    return {
      symbol: '◐',
      label: 'Một phần',
      className: 'border-[var(--fc-study-pending)]/35 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]',
    };
  }
  if (item.status === 'incorrect') {
    return {
      symbol: '✕',
      label: item.source === 'auto' ? 'Chưa khớp' : 'Chưa đạt',
      className: 'border-[var(--fc-study-error)]/35 bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]',
    };
  }
  if (item.suggestedStatus === 'correct') {
    return {
      symbol: '✓',
      label: item.matchType === 'variant' ? 'Gợi ý: Đúng biến thể' : 'Gợi ý: Khớp đáp án',
      className: 'border-[var(--fc-study-success)]/35 bg-[var(--fc-study-success-bg)]/70 text-[var(--fc-study-success-ink)]',
    };
  }
  if (item.matchType === 'near') {
    return {
      symbol: '?',
      label: 'Gần khớp · Xem lại',
      className: 'border-[var(--fc-study-pending)]/35 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]',
    };
  }
  return {
    symbol: '○',
    label: 'Chưa chấm',
    className: 'border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)]',
  };
}

function tierBadgeText(tier: ComputedQuestionGrade['gradingTier']): string {
  switch (tier) {
    case 'exact':
      return 'Chính xác';
    case 'variant':
      return 'Biến thể';
    case 'semantic':
      return 'Ngữ nghĩa';
    default:
      return 'Sáng tạo';
  }
}

function SubmittedVersionToggle({
  submission,
  preloadedDetail,
}: {
  submission: TeacherVideoWorksheetSubmission;
  preloadedDetail: { record: VideoWorksheetRevisionDetail; layout: InlineAnswerLayout | null } | null;
}) {
  const [detail, setDetail] = useState<{ record: VideoWorksheetRevisionDetail; layout: InlineAnswerLayout | null } | null>(
    preloadedDetail
  );
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setDetail(preloadedDetail);
  }, [preloadedDetail]);

  async function toggle() {
    if (open || detail) {
      setOpen((value) => !value);
      return;
    }
    setOpen(true);
    setBusy(true);
    setError('');
    try {
      const record = await videoWorksheetService.getTeacherSubmissionRevision(
        submission.assignment_id,
        submission.id
      );
      const a = record.assignment;
      if (a.id !== submission.assignment_id || record.revision !== (submission.revision ?? 1)) {
        throw new Error('Không xác nhận được phiên bản gắn với bài nộp.');
      }
      const numbered = a.numbered_revision ? buildWorksheetAuthorLayout(a.instructions) : null;
      if (numbered && (numbered.kind !== 'inline' || numbered.layout.count !== a.questions.length)) {
        throw new Error('Không hiển thị được vị trí trả lời của phiên bản này.');
      }
      const layout =
        numbered?.kind === 'inline'
          ? numbered.layout
          : await resolveWorksheetInlineAnswers(a.instructions, a.questions);
      setDetail({ record, layout });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không tải được phiên bản.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
        disabled={busy}
        aria-expanded={open}
        onClick={() => void toggle()}
      >
        <span>
          {open ? 'Ẩn nội dung phiếu' : 'Xem phiếu gắn với bài nộp'} · Phiên bản {submission.revision ?? 1}
        </span>
      </button>
      {open &&
        (busy ? (
          <p role="status" className="text-xs text-[var(--fc-ui-muted)]">
            Đang tải phiên bản…
          </p>
        ) : error ? (
          <p role="alert" className="text-xs text-[var(--fc-study-error)]">
            {error}
          </p>
        ) : (
          detail && (
            <section
              aria-label="Phiếu gắn với bài nộp"
              className="min-w-0 space-y-3 rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3"
            >
              <p className="text-xs text-[var(--fc-ui-muted)]">
                Bản lưu cố định gắn với lượt nộp (phiên bản {detail.record.revision}).
              </p>
              {detail.record.teacher_guidance && (
                <VideoWorksheetMarkdown source={detail.record.teacher_guidance} />
              )}
              <VideoWorksheetMarkdown
                source={detail.record.assignment.instructions}
                answers={detail.layout}
                renderAnswer={(slot) => (
                  <span className="inline-block max-w-full whitespace-pre-wrap rounded border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-2 py-0.5 text-xs [overflow-wrap:anywhere]">
                    <strong>Ô trả lời {slot.index + 1}: </strong>
                    {submittedAnswer(submission, slot.index)}
                  </span>
                )}
              />
            </section>
          )
        ))}
    </div>
  );
}

export function TeacherVideoSubmissions({
  assignment,
  onDismiss,
}: {
  assignment: VideoWorksheet;
  onDismiss: () => void;
}) {
  const capture = useTeacherCapture();
  const [paraphrase, setParaphrase] = useState<ParaphraseEvidence>();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const labelId = useId();
  const descriptionId = useId();
  const feedbackTextareaId = useId();
  const keepRef = useRef<HTMLButtonElement>(null);
  const centerScrollRef = useRef<HTMLDivElement>(null);
  const inspectorCommentRef = useRef<HTMLDivElement>(null);

  const [rows, setRows] = useState<TeacherVideoWorksheetSubmission[]>([]);
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [answerKeys, setAnswerKeys] = useState<VideoWorksheetAnswerKeyMap>({});
  const [gradeRecords, setGradeRecords] = useState<
    Record<string, VideoWorksheetSubmissionGradeRecord>
  >({});
  const [revisionDetail, setRevisionDetail] = useState<{
    subId: string;
    record: VideoWorksheetRevisionDetail;
    layout: InlineAnswerLayout | null;
  } | null>(null);

  // Per-submission local edits
  const [localGradesBySub, setLocalGradesBySub] = useState<Record<string, VideoWorksheetGradeMap>>({});
  const [feedbackDraftBySub, setFeedbackDraftBySub] = useState<Record<string, string>>({});
  const [dirtySubIds, setDirtySubIds] = useState<Set<string>>(new Set());

  // Studio UI states
  const [editingKeys, setEditingKeys] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [feedbackAck, setFeedbackAck] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [aiDraftBusy, setAiDraftBusy] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [filterMode, setFilterMode] = useState<StudioFilter>('all');
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightOpen, setRightOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [inlineCorrectOpen, setInlineCorrectOpen] = useState(false);
  const [seekRequest, setSeekRequest] = useState<{ seconds: number; nonce: number } | null>(null);

  const [commentTemplates, setCommentTemplates] = useState<TeacherCommentTemplate[]>(() =>
    loadTeacherCommentLibrary()
  );
  const [addingTplOpen, setAddingTplOpen] = useState(false);
  const [newTplText, setNewTplText] = useState('');

  const inFlight = useRef(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg || editingKeys) return;
    if (!dlg.open) dlg.showModal();
    return () => {
      if (dlg.open) dlg.close();
    };
  }, [editingKeys]);

  useEffect(() => {
    if (discard) keepRef.current?.focus();
  }, [discard]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    Promise.all([
      videoWorksheetService.listTeacherSubmissions(assignment.id),
      videoWorksheetService.getTeacherSubmissionGrades(assignment.id),
    ])
      .then(([result, gradingBundle]) => {
        if (!current) return;
        setRows(result);
        setAnswerKeys(gradingBundle.answer_keys);
        setGradeRecords(gradingBundle.submission_grades);
        setLocalGradesBySub((prev) => {
          const next = { ...prev };
          for (const sub of result) {
            if (!(sub.id in next)) {
              next[sub.id] = gradingBundle.submission_grades[sub.id]?.grades ?? {};
            }
          }
          return next;
        });
        setFeedbackDraftBySub((prev) => {
          const next = { ...prev };
          for (const sub of result) {
            if (!(sub.id in next)) {
              next[sub.id] = sub.feedback ?? '';
            }
          }
          return next;
        });
        setSelectedSubId((prev) =>
          prev && result.some((s) => s.id === prev) ? prev : result[0]?.id ?? null
        );
      })
      .catch((reason) => {
        if (current) {
          setError(reason instanceof Error ? reason.message : 'Không tải được bài nộp.');
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [assignment.id, reload]);

  const activeSubmission = useMemo(
    () => rows.find((r) => r.id === selectedSubId) ?? rows[0] ?? null,
    [rows, selectedSubId]
  );

  // Preload revision Markdown (images, headings, tables) for the active submission
  useEffect(() => {
    if (!activeSubmission) return;
    let cancelled = false;
    videoWorksheetService
      .getTeacherSubmissionRevision(activeSubmission.assignment_id, activeSubmission.id)
      .then(async (record) => {
        if (cancelled) return;
        const a = record.assignment;
        const numbered = a.numbered_revision ? buildWorksheetAuthorLayout(a.instructions) : null;
        const layout =
          numbered?.kind === 'inline'
            ? numbered.layout
            : await resolveWorksheetInlineAnswers(a.instructions, a.questions).catch(() => null);
        if (!cancelled) {
          setRevisionDetail({ subId: activeSubmission.id, record, layout });
        }
      })
      .catch(() => {
        // Fallback gracefully to assignment.instructions
        if (!cancelled) setRevisionDetail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSubmission?.id, activeSubmission?.assignment_id]);

  // Resolve layout for active submission
  const activeRevision =
    activeSubmission && revisionDetail?.subId === activeSubmission.id
      ? revisionDetail
      : null;

  const activeInstructions =
    activeRevision?.record.assignment.instructions ?? assignment.instructions;
  const activeLayout = useMemo(() => {
    if (activeRevision?.layout) return activeRevision.layout;
    const authored = buildWorksheetAuthorLayout(activeInstructions);
    return authored.kind === 'inline' ? authored.layout : null;
  }, [activeRevision, activeInstructions]);

  const activeHiddenIndexes = useMemo(
    () =>
      activeSubmission?.hidden_answer_indexes ??
      activeRevision?.record.hidden_answer_indexes ??
      assignment.hidden_answer_indexes ??
      [],
    [activeSubmission, activeRevision, assignment.hidden_answer_indexes]
  );

  const activeQuestions =
    activeRevision?.record.assignment.questions ?? assignment.questions;

  const activeLocalGrades = activeSubmission
    ? localGradesBySub[activeSubmission.id] ??
      gradeRecords[activeSubmission.id]?.grades ??
      {}
    : {};

  const activeFeedbackDraft = activeSubmission
    ? feedbackDraftBySub[activeSubmission.id] ?? activeSubmission.feedback ?? ''
    : '';

  const activeGradeRecord = activeSubmission
    ? gradeRecords[activeSubmission.id]
    : undefined;

  // Build initial summary with image slot detection
  const imageSlotSet = useMemo(() => {
    if (!activeLayout) return new Set<number>();
    const roughSummary = computeSubmissionGradingSummary({
      questionCount: activeQuestions.length,
      answers: activeSubmission?.answers ?? [],
      hiddenIndexes: activeHiddenIndexes,
      questions: activeQuestions,
      answerKeys,
      savedGrades: activeLocalGrades,
      confirmedAt: activeGradeRecord?.confirmed_at ?? null,
    });
    return buildVideoWorksheetStudioModel({
      instructions: activeInstructions,
      layout: activeLayout,
      questions: activeQuestions,
      summary: roughSummary,
      hiddenIndexes: activeHiddenIndexes,
    }).imageSlotIndexes;
  }, [
    activeInstructions,
    activeLayout,
    activeQuestions,
    activeSubmission?.answers,
    activeHiddenIndexes,
    answerKeys,
    activeLocalGrades,
    activeGradeRecord?.confirmed_at,
  ]);

  const activeSummary = useMemo(
    () =>
      computeSubmissionGradingSummary({
        questionCount: activeQuestions.length,
        answers: activeSubmission?.answers ?? [],
        hiddenIndexes: activeHiddenIndexes,
        questions: activeQuestions,
        imageSlotIndexes: imageSlotSet,
        answerKeys,
        savedGrades: activeLocalGrades,
        confirmedAt: activeGradeRecord?.confirmed_at ?? null,
      }),
    [
      activeQuestions,
      activeSubmission?.answers,
      activeHiddenIndexes,
      imageSlotSet,
      answerKeys,
      activeLocalGrades,
      activeGradeRecord?.confirmed_at,
    ]
  );

  const studioModel = useMemo(
    () =>
      buildVideoWorksheetStudioModel({
        instructions: activeInstructions,
        layout: activeLayout,
        questions: activeQuestions,
        summary: activeSummary,
        hiddenIndexes: activeHiddenIndexes,
      }),
    [activeInstructions, activeLayout, activeQuestions, activeSummary, activeHiddenIndexes]
  );

  // Pick a sensible initial active slot when switching submissions
  useEffect(() => {
    if (!activeSubmission) {
      setActiveSlotIndex(null);
      return;
    }
    const firstPending = activeSummary.items.find((it) => !it.hidden && it.status === 'pending');
    const firstVisible = activeSummary.items.find((it) => !it.hidden);
    setActiveSlotIndex((prev) => {
      if (prev !== null && activeSummary.items[prev] && !activeSummary.items[prev].hidden) {
        return prev;
      }
      return firstPending?.index ?? firstVisible?.index ?? null;
    });
    setInlineCorrectOpen(false);
    setFeedbackAck(false);
  }, [activeSubmission?.id]);

  // Filter counts (strictly excluding hidden questions)
  const filterCounts = useMemo(() => {
    let correct = 0;
    let review = 0;
    let pending = 0;
    let noted = 0;
    for (const it of activeSummary.items) {
      if (it.hidden) continue;
      if (it.status === 'correct') correct += 1;
      if (
        it.status === 'partial' ||
        it.status === 'incorrect' ||
        it.matchType === 'near' ||
        it.triageBucket === 'needs_video_check'
      ) {
        review += 1;
      }
      if (it.status === 'pending') pending += 1;
      if (it.note || it.correctedAnswer || it.videoTimestamp !== undefined) noted += 1;
    }
    return { all: activeSummary.visibleCount, correct, review, pending, noted };
  }, [activeSummary]);

  const passesFilter = (slotIndex: number): boolean => {
    const it = activeSummary.items[slotIndex];
    if (!it || it.hidden) return false;
    switch (filterMode) {
      case 'correct':
        return it.status === 'correct';
      case 'review':
        return (
          it.status === 'partial' ||
          it.status === 'incorrect' ||
          it.matchType === 'near' ||
          it.triageBucket === 'needs_video_check'
        );
      case 'pending':
        return it.status === 'pending';
      case 'noted':
        return Boolean(it.note || it.correctedAnswer || it.videoTimestamp !== undefined);
      default:
        return true;
    }
  };

  function markSubDirty(subId: string, dirty: boolean) {
    setDirtySubIds((prev) => {
      const next = new Set(prev);
      if (dirty) next.add(subId);
      else next.delete(subId);
      return next;
    });
  }

  function updateQuestionGrade(
    idx: number,
    patch: Partial<{
      status: VideoWorksheetGradeStatus;
      note: string;
      corrected_answer: string;
      video_timestamp: number | undefined;
    }>
  ) {
    if (!activeSubmission) return;
    const subId = activeSubmission.id;
    const key = String(idx);
    const existingItem = activeSummary.items[idx];
    setLocalGradesBySub((prev) => {
      const curMap = prev[subId] ?? {};
      const cur = curMap[key];
      const nextStatus = patch.status ?? cur?.status ?? existingItem?.status ?? 'pending';
      const nextSource: 'auto' | 'teacher' =
        patch.status !== undefined || existingItem?.kind === 'open'
          ? 'teacher'
          : cur?.source ?? existingItem?.source ?? 'teacher';
      const nextNote = patch.note !== undefined ? patch.note : cur?.note;
      const nextCorrected =
        patch.corrected_answer !== undefined ? patch.corrected_answer : cur?.corrected_answer;
      const nextTs =
        'video_timestamp' in patch ? patch.video_timestamp : cur?.video_timestamp;
      return {
        ...prev,
        [subId]: {
          ...curMap,
          [key]: {
            status: nextStatus,
            source: nextSource,
            ...(nextNote !== undefined ? { note: nextNote } : {}),
            ...(nextCorrected !== undefined ? { corrected_answer: nextCorrected } : {}),
            ...(nextTs !== undefined ? { video_timestamp: nextTs } : {}),
          },
        },
      };
    });
    markSubDirty(subId, true);
    setStatusMsg('');
    setError('');
  }

  function batchConfirmIndexes(indexes: readonly number[], label?: string) {
    if (!activeSubmission || indexes.length === 0) return;
    const subId = activeSubmission.id;
    setLocalGradesBySub((prev) => {
      const curMap = { ...(prev[subId] ?? {}) };
      for (const idx of indexes) {
        const key = String(idx);
        const cur = curMap[key];
        curMap[key] = {
          ...(cur ?? {}),
          status: 'correct',
          source: 'teacher',
        };
      }
      return { ...prev, [subId]: curMap };
    });
    markSubDirty(subId, true);
    setStatusMsg(label ?? `Đã xác nhận ${indexes.length} câu phù hợp (nhớ bấm Lưu nháp hoặc Trả bài).`);
  }

  const handleReadingAnswerSelection = (action: ReadingAnswerSelectionAction) => {
    const idx = Number(action.itemKey);
    if (!Number.isInteger(idx) || !activeSubmission) return;
    setActiveSlotIndex(idx);
    const original = activeSubmission.answers[idx] ?? '';
    const existing = activeLocalGrades[String(idx)];

    if (action.mode === 'paraphrase') {
      setParaphrase({
        sourceModule: 'video', studentId: activeSubmission.student_id, privateTerms: [activeSubmission.student_name],
        source: original, selectedText: action.selectedText, examRef: assignment.title,
        target: existing?.corrected_answer?.trim() && existing.corrected_answer !== original
          ? existing.corrected_answer : activeSummary.items.find(item => item.index === idx)?.correctAnswer,
      });
      return;
    }
    if (action.mode === 'replace') {
      const nextCorrected = applyInlinePhraseCorrection({
        originalText: original,
        currentCorrected: existing?.corrected_answer ?? '',
        selectedText: action.selectedText,
        replacement: action.replacement ?? '',
        startOffset: action.startOffset,
        endOffset: action.endOffset,
      });
      updateQuestionGrade(idx, { corrected_answer: nextCorrected });
      setStatusMsg(`Đã sửa trực tiếp Câu ${idx + 1}.`);
      return;
    }

    if (action.mode === 'open_editor') {
      if (!existing?.corrected_answer?.trim() && original.trim()) {
        updateQuestionGrade(idx, { corrected_answer: original });
      }
      setInlineCorrectOpen(true);
      setRightOpen(true);
      return;
    }

    if (action.mode === 'comment') {
      setRightOpen(true);
      window.requestAnimationFrame(() => {
        inspectorCommentRef.current?.querySelector('textarea')?.focus();
      });
    }
  };

  async function handleAiDraftOpenQuestions() {
    if (!activeSubmission || aiDraftBusy || savingId !== null) return;
    const openItems = activeSummary.items
      .filter((it) => !it.hidden && it.kind === 'open')
      .map((it) => ({
        index: it.index,
        question: activeQuestions[it.index] ?? `Câu ${it.index + 1}`,
        studentAnswer: activeSubmission.answers[it.index] ?? '',
        referenceAnswer: it.correctAnswer || undefined,
      }));
    if (openItems.length === 0) return;

    setAiDraftBusy(true);
    setError('');
    setStatusMsg('');
    try {
      const res = await aiCoachService.gradeVideoWorksheetDraft({
        worksheetTitle: assignment.title,
        teacherGuidance:
          activeRevision?.record.teacher_guidance ?? assignment.teacher_guidance ?? undefined,
        studentName: activeSubmission.student_name,
        items: openItems,
      });
      const subId = activeSubmission.id;
      setLocalGradesBySub((prev) => {
        const next: VideoWorksheetGradeMap = { ...(prev[subId] ?? {}) };
        for (const item of res.data.items) {
          const cur = next[String(item.index)];
          next[String(item.index)] = {
            ...(cur ?? {}),
            status: item.status,
            source: 'teacher',
            ...(item.note ? { note: item.note } : cur?.note ? { note: cur.note } : {}),
          };
        }
        return { ...prev, [subId]: next };
      });
      if (res.data.overall_feedback && !activeFeedbackDraft.trim()) {
        setFeedbackDraftBySub((prev) => ({ ...prev, [subId]: res.data.overall_feedback }));
      }
      markSubDirty(subId, true);
      setStatusMsg(
        `AI đã chấm nháp ${res.data.items.length} câu tự luận (${res.meta.model}). Rà soát trước khi Trả bài.`
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Không gọi được AI chấm nháp phiếu video.'
      );
    } finally {
      setAiDraftBusy(false);
    }
  }

  async function handleSaveGradingAction(confirm: boolean) {
    if (!activeSubmission || inFlight.current) return;
    if (confirm && !activeSummary.canConfirm) {
      setError(
        `Còn ${activeSummary.openPending} câu tự luận cần giáo viên xác nhận trước khi trả bài.`
      );
      return;
    }
    const subId = activeSubmission.id;
    inFlight.current = true;
    setSavingId(subId);
    setError('');
    setStatusMsg('');
    try {
      const payload = buildPersistableGradeMap(activeSummary);
      const saved: VideoWorksheetSavedGradingResponse =
        await videoWorksheetService.saveTeacherSubmissionGrading(
          subId,
          payload,
          confirm,
          activeFeedbackDraft.trim() || undefined
        );
      setGradeRecords((prev) => ({
        ...prev,
        [subId]: {
          grades: saved.grades,
          confirmed_at: saved.confirmed_at,
          updated_at: saved.updated_at,
        },
      }));
      setLocalGradesBySub((prev) => ({ ...prev, [subId]: saved.grades }));
      if (saved.feedback !== undefined || saved.reviewed_at !== undefined) {
        setRows((list) =>
          list.map((item) =>
            item.id === subId
              ? {
                  ...item,
                  ...(saved.feedback !== undefined ? { feedback: saved.feedback } : {}),
                  ...(saved.reviewed_at !== undefined ? { reviewed_at: saved.reviewed_at } : {}),
                }
              : item
          )
        );
      }
      markSubDirty(subId, false);
      setStatusMsg(confirm ? 'Đã trả bài và xác nhận hoàn tất!' : 'Đã lưu chấm nháp.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Chưa lưu được kết quả chấm.');
    } finally {
      inFlight.current = false;
      setSavingId(null);
    }
  }

  async function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeSubmission || inFlight.current || !activeFeedbackDraft.trim()) return;
    if (activeFeedbackDraft.trim() === (activeSubmission.feedback ?? '')) return;
    const subId = activeSubmission.id;
    inFlight.current = true;
    setSavingId(subId);
    setError('');
    setFeedbackAck(false);
    try {
      const saved = await videoWorksheetService.saveFeedback(subId, activeFeedbackDraft.trim());
      setRows((list) => list.map((item) => (item.id === subId ? { ...item, ...saved } : item)));
      setFeedbackDraftBySub((prev) => ({ ...prev, [subId]: saved.feedback ?? '' }));
      const gradesDirty =
        JSON.stringify(activeLocalGrades) !==
        JSON.stringify(gradeRecords[subId]?.grades ?? {});
      if (!gradesDirty) markSubDirty(subId, false);
      setFeedbackAck(true);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Chưa gửi được nhận xét. Nội dung vẫn được giữ.'
      );
    } finally {
      inFlight.current = false;
      setSavingId(null);
    }
  }

  function close() {
    if (inFlight.current) return;
    if (dirtySubIds.size > 0) setDiscard(true);
    else onDismiss();
  }

  function scrollToSection(id: string) {
    setMobileLeftOpen(false);
    const el = centerScrollRef.current?.querySelector<HTMLElement>(`#video-studio-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function selectSlot(idx: number, openInspector = false) {
    setActiveSlotIndex(idx);
    if (openInspector) setRightOpen(true);
  }

  const keyStats = useMemo(
    () => countAnswerKeyStats(answerKeys, activeHiddenIndexes),
    [answerKeys, activeHiddenIndexes]
  );

  const previewModel = useMemo(() => {
    if (!activeSubmission) return null;
    return buildVideoStudentPreviewModel({
      studentName: activeSubmission.student_name,
      worksheetTitle: assignment.title,
      questions: activeQuestions,
      answers: activeSubmission.answers,
      summary: activeSummary,
      overallFeedback: activeFeedbackDraft,
      willConfirm: activeSummary.canConfirm,
    });
  }, [activeSubmission, assignment.title, activeQuestions, activeSummary, activeFeedbackDraft]);

  const activeItem =
    activeSlotIndex !== null ? activeSummary.items[activeSlotIndex] ?? null : null;

  const isBusy = savingId !== null;
  const feedbackDirty = Boolean(
    activeSubmission &&
      activeFeedbackDraft.trim() !== (activeSubmission.feedback ?? '')
  );
  const gradedVisibleCount = activeSummary.mcqTotal + activeSummary.openGraded;
  const progressPct =
    activeSummary.visibleCount > 0
      ? Math.round((gradedVisibleCount / activeSummary.visibleCount) * 100)
      : 0;

  if (editingKeys) {
    return (
      <TeacherVideoAnswerKeyModal
        assignment={assignment}
        onDismiss={() => setEditingKeys(false)}
        onSaved={(nextKeys) => {
          setAnswerKeys(nextKeys);
        }}
      />
    );
  }

  const renderSpecializedBlock = (block: VideoStudioBlock) => {
    const visibleSlots = block.slotIndexes.filter((idx) => passesFilter(idx));
    if (visibleSlots.length === 0) return null;

    if (block.mode === 'image_prediction' && block.imageItems) {
      return (
        <div key={block.id} className="space-y-3">
          {block.instructionText && (
            <p className="text-xs font-medium text-[var(--fc-ui-muted)]">{block.instructionText}</p>
          )}
          <div className="divide-y divide-[var(--fc-ui-divider)] rounded-2xl border border-[var(--fc-ui-divider)] bg-white">
            {block.imageItems
              .filter((img) => passesFilter(img.slotIndex))
              .map((img) => {
                const it = activeSummary.items[img.slotIndex];
                const isSelected = activeSlotIndex === img.slotIndex;
                const chip = statusChipMeta(it);
                const rawAns = activeSubmission?.answers[img.slotIndex] ?? '';
                const hasDiff = Boolean(it.correctedAnswer && it.correctedAnswer !== rawAns);
                return (
                  <div
                    key={img.slotIndex}
                    onClick={() => selectSlot(img.slotIndex)}
                    className={`fc-paper-question grid grid-cols-1 sm:grid-cols-[180px_minmax(0,1fr)] gap-3 p-3.5 cursor-pointer ${
                      isSelected ? 'bg-[var(--fc-study-selected)]/30' : ''
                    }`}
                    data-selected={isSelected ? 'true' : 'false'}
                  >
                    <div className="overflow-hidden rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] aspect-[4/3] flex items-center justify-center">
                      {img.imageSrc ? (
                        <img
                          src={img.imageSrc}
                          alt={img.imageAlt}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="text-xs text-[var(--fc-ui-muted)]">{img.imageAlt}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex flex-col justify-between gap-2">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[var(--fc-ui-text)]">
                            Câu {img.slotIndex + 1} · {img.label}
                          </span>
                          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${chip.className}`}>
                            {chip.symbol} {chip.label}
                          </span>
                        </div>
                        <div
                          data-reading-answer="true"
                          data-activity-id={assignment.id}
                          data-item-key={String(img.slotIndex)}
                          className="text-sm leading-relaxed text-[var(--fc-study-text)] [overflow-wrap:anywhere]"
                        >
                          {hasDiff ? (
                            <WordDiffComparison
                              variant="student-inline"
                              originalText={rawAns}
                              correctedText={it.correctedAnswer!}
                            />
                          ) : (
                            rawAns || <em className="text-[var(--fc-ui-muted)]">Trống</em>
                          )}
                        </div>
                        {it.note && (
                          <p className="text-xs text-[var(--fc-study-pending)]">✎ {it.note}</p>
                        )}
                      </div>
                      {isSelected && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateQuestionGrade(img.slotIndex, { status: 'correct' });
                            }}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--fc-study-success)]/40 bg-[var(--fc-study-success-bg)] px-2.5 text-xs font-bold text-[var(--fc-study-success-ink)]"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" /> Đạt ý
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!it.correctedAnswer && rawAns.trim()) {
                                updateQuestionGrade(img.slotIndex, { corrected_answer: rawAns });
                              }
                              setInlineCorrectOpen(true);
                              setRightOpen(true);
                            }}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)]"
                          >
                            <PenLine className="h-3.5 w-3.5" aria-hidden="true" /> Sửa ngữ pháp
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              selectSlot(img.slotIndex, true);
                              window.requestAnimationFrame(() =>
                                inspectorCommentRef.current?.querySelector('textarea')?.focus()
                              );
                            }}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)]"
                          >
                            Góp ý
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      );
    }

    if (block.mode === 'vocab_table' && block.vocabItems) {
      const rowsToShow = block.vocabItems.filter((v) => passesFilter(v.slotIndex));
      const confirmableInBlock = rowsToShow
        .filter((v) => {
          const it = activeSummary.items[v.slotIndex];
          return it.kind === 'open' && it.status === 'pending' && it.suggestedStatus === 'correct';
        })
        .map((v) => v.slotIndex);

      return (
        <div key={block.id} className="space-y-2">
          {block.instructionText && (
            <p className="text-xs font-medium text-[var(--fc-ui-muted)]">{block.instructionText}</p>
          )}
          <div className="overflow-x-auto rounded-2xl border border-[var(--fc-ui-divider)] bg-white">
            <table className="w-full min-w-[440px] border-collapse text-xs">
              <thead className="bg-[var(--fc-ui-workspace)] text-[11px] uppercase tracking-wider text-[var(--fc-ui-muted)]">
                <tr>
                  <th className="w-14 px-3 py-2 text-left font-bold">Câu</th>
                  <th className="px-3 py-2 text-left font-bold">Bài làm</th>
                  <th className="px-3 py-2 text-left font-bold">Đáp án</th>
                  <th className="w-36 px-3 py-2 text-right font-bold">Đề xuất</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--fc-ui-divider)]">
                {rowsToShow.map((v) => {
                  const it = activeSummary.items[v.slotIndex];
                  const isSelected = activeSlotIndex === v.slotIndex;
                  const chip = statusChipMeta(it);
                  return (
                    <tr
                      key={v.slotIndex}
                      onClick={() => selectSlot(v.slotIndex)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--fc-study-selected)]/45'
                          : 'hover:bg-[var(--fc-ui-workspace)]/60'
                      }`}
                    >
                      <td className="px-3 py-2.5 font-bold tabular-nums text-[var(--fc-ui-text)]">
                        {String(v.slotIndex + 1).padStart(2, '0')}
                      </td>
                      <td className="px-3 py-2.5 text-[var(--fc-study-text)] font-medium [overflow-wrap:anywhere]">
                        {activeSubmission?.answers[v.slotIndex] || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-[var(--fc-ui-muted)] [overflow-wrap:anywhere]">
                        {it.correctAnswer || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${chip.className}`}>
                          {chip.symbol} {chip.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {confirmableInBlock.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  batchConfirmIndexes(
                    confirmableInBlock,
                    `Đã xác nhận ${confirmableInBlock.length} câu khớp đáp án trong mục ${block.subLabel ?? ''}.`
                  )
                }
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--fc-study-success)] px-3.5 text-xs font-bold text-white hover:brightness-105"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Xác nhận {confirmableInBlock.length} câu phù hợp</span>
              </button>
            </div>
          )}
        </div>
      );
    }

    if (block.mode === 'listening_table' && block.table) {
      return (
        <div key={block.id} className="space-y-2">
          {block.instructionText && (
            <p className="text-xs font-medium text-[var(--fc-ui-muted)]">{block.instructionText}</p>
          )}
          <div className="overflow-x-auto rounded-2xl border border-[var(--fc-ui-divider)] bg-white">
            <table className="w-full min-w-[540px] border-collapse text-xs">
              <thead className="bg-[var(--fc-ui-workspace)] text-[11px] uppercase tracking-wider text-[var(--fc-ui-muted)]">
                <tr>
                  {block.table.columns.map((col, cIdx) => (
                    <th key={cIdx} className="px-3 py-2.5 text-left font-bold">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--fc-ui-divider)]">
                {block.table.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="align-top">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="p-2.5 border-r last:border-r-0 border-[var(--fc-ui-divider)]/60">
                        {cell.slotIndexes.length === 0 ? (
                          <span className="font-semibold text-[var(--fc-ui-text)]">{cell.rawText}</span>
                        ) : (
                          <div className="space-y-1.5">
                            {cell.slotIndexes.map((sIdx) => {
                              const it = activeSummary.items[sIdx];
                              const chip = statusChipMeta(it);
                              const isSelected = activeSlotIndex === sIdx;
                              const rawAns = activeSubmission?.answers[sIdx] ?? '';
                              return (
                                <button
                                  key={sIdx}
                                  type="button"
                                  onClick={() => selectSlot(sIdx, true)}
                                  className={`w-full rounded-xl border p-2 text-left transition-colors ${
                                    isSelected
                                      ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)]/50'
                                      : 'border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/40 hover:border-[var(--fc-study-primary)]/50'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1 mb-0.5">
                                    <span className="text-[10px] font-bold tabular-nums text-[var(--fc-ui-muted)]">
                                      Câu {sIdx + 1}
                                    </span>
                                    <span className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${chip.className}`}>
                                      {chip.symbol}
                                    </span>
                                  </div>
                                  <p className="text-xs font-medium text-[var(--fc-study-text)] leading-snug [overflow-wrap:anywhere]">
                                    {rawAns || <em className="text-[var(--fc-ui-muted)]">Trống</em>}
                                  </p>
                                  {it.videoTimestamp !== undefined && (
                                    <span className="mt-1 inline-block text-[10px] font-semibold text-[var(--fc-study-primary)] tabular-nums">
                                      ⏱ {formatVideoTimestamp(it.videoTimestamp)}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // Dạng D: creative_paper (seamless paper layout + highlight-to-grade)
    const creativeItems = (block.creativeItems ?? []).filter((c) => passesFilter(c.slotIndex));
    return (
      <div key={block.id} className="space-y-2">
        {block.instructionText && (
          <p className="text-xs font-medium text-[var(--fc-ui-muted)]">{block.instructionText}</p>
        )}
        <div className="divide-y divide-[var(--fc-ui-divider)] rounded-2xl border border-[var(--fc-ui-divider)] bg-white px-4">
          {creativeItems.map((c) => {
            const it = activeSummary.items[c.slotIndex];
            const isSelected = activeSlotIndex === c.slotIndex;
            const chip = statusChipMeta(it);
            const rawAns = activeSubmission?.answers[c.slotIndex] ?? '';
            const hasDiff = Boolean(it.correctedAnswer && it.correctedAnswer !== rawAns);
            return (
              <div
                key={c.slotIndex}
                onClick={() => selectSlot(c.slotIndex)}
                data-selected={isSelected ? 'true' : 'false'}
                className="fc-paper-question -mx-4 px-4 py-3.5 space-y-2 cursor-text"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-[var(--fc-ui-workspace)] px-1 text-[10px] font-bold tabular-nums text-[var(--fc-ui-muted)]">
                      {String(c.slotIndex + 1).padStart(2, '0')}
                    </span>
                    <span className="text-xs font-semibold text-[var(--fc-ui-muted)] truncate">
                      {c.promptText}
                    </span>
                  </div>
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold shrink-0 ${chip.className}`}>
                    {chip.symbol} {chip.label}
                  </span>
                </div>

                <div
                  data-reading-answer="true"
                  data-activity-id={assignment.id}
                  data-item-key={String(c.slotIndex)}
                  className="text-[15px] leading-relaxed text-[var(--fc-study-text)] whitespace-pre-wrap [overflow-wrap:anywhere]"
                >
                  {hasDiff ? (
                    <WordDiffComparison
                      variant="student-inline"
                      originalText={rawAns}
                      correctedText={it.correctedAnswer!}
                    />
                  ) : (
                    rawAns || <em className="text-[var(--fc-ui-muted)]">Không có câu trả lời</em>
                  )}
                </div>

                {it.note && (
                  <p className="text-xs text-[var(--fc-study-pending)]">✎ {it.note}</p>
                )}

                {isSelected && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateQuestionGrade(c.slotIndex, { status: 'correct' });
                      }}
                      className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold ${
                        it.status === 'correct' && it.source === 'teacher'
                          ? 'border-[var(--fc-study-success)] bg-[var(--fc-study-success)] text-white'
                          : 'border-[var(--fc-study-success)]/35 bg-white text-[var(--fc-study-success-ink)] hover:bg-[var(--fc-study-success-bg)]'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" /> Đạt ý
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateQuestionGrade(c.slotIndex, { status: 'partial' });
                      }}
                      className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold ${
                        it.status === 'partial' && it.source === 'teacher'
                          ? 'border-[var(--fc-study-pending)] bg-[var(--fc-study-pending)] text-white'
                          : 'border-[var(--fc-study-pending)]/35 bg-white text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]'
                      }`}
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" /> Một phần
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateQuestionGrade(c.slotIndex, { status: 'incorrect' });
                      }}
                      className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold ${
                        it.status === 'incorrect' && it.source === 'teacher'
                          ? 'border-[var(--fc-study-error)] bg-[var(--fc-study-error)] text-white'
                          : 'border-[var(--fc-study-error)]/35 bg-white text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]'
                      }`}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" /> Chưa đạt
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!it.correctedAnswer && rawAns.trim()) {
                          updateQuestionGrade(c.slotIndex, { corrected_answer: rawAns });
                        }
                        setInlineCorrectOpen(true);
                        setRightOpen(true);
                      }}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                    >
                      <PenLine className="h-3.5 w-3.5" aria-hidden="true" /> Sửa
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        selectSlot(c.slotIndex, true);
                        window.requestAnimationFrame(() =>
                          inspectorCommentRef.current?.querySelector('textarea')?.focus()
                        );
                      }}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                    >
                      Góp ý
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderLeftSidebarContent = () => (
    <div className="space-y-4">
      {/* Submissions switcher — preserves <details><summary> for CI smoke parity */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
          Bài nộp ({rows.length})
        </div>
        {rows.map((sub) => {
          const isCurrent = sub.id === activeSubmission?.id;
          const subSummary = computeSubmissionGradingSummary({
            questionCount: assignment.questions.length,
            answers: sub.answers,
            hiddenIndexes: sub.hidden_answer_indexes,
            questions: assignment.questions,
            answerKeys,
            savedGrades: localGradesBySub[sub.id] ?? gradeRecords[sub.id]?.grades ?? {},
            confirmedAt: gradeRecords[sub.id]?.confirmed_at ?? null,
          });
          const statusLabel = gradeRecords[sub.id]?.confirmed_at
            ? 'Đã xác nhận chấm'
            : subSummary.openPending > 0
              ? `Chờ xác nhận ${subSummary.openPending} tự luận`
              : sub.reviewed_at
                ? 'Đã nhận xét'
                : 'Chờ nhận xét';

          return (
            <details
              key={sub.id}
              open={isCurrent}
              className={`rounded-xl border transition-colors ${
                isCurrent
                  ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)]/45'
                  : 'border-[var(--fc-ui-divider)] bg-white'
              }`}
            >
              <summary
                onClick={(e) => {
                  e.preventDefault();
                  setSelectedSubId(sub.id);
                  setMobileLeftOpen(false);
                }}
                className="min-h-11 cursor-pointer list-none px-2.5 py-2 text-xs font-semibold text-[var(--fc-ui-text)]"
              >
                <span className="block truncate font-bold">{sub.student_name}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
                  {subSummary.mcqTotal > 0 && (
                    <span className="rounded bg-white px-1.5 py-0.5 font-bold text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)]">
                      TN: {subSummary.mcqCorrect}/{subSummary.mcqTotal}
                    </span>
                  )}
                  <span className="text-[var(--fc-ui-muted)]">{statusLabel}</span>
                </span>
              </summary>
            </details>
          );
        })}
      </div>

      {/* Outline Map */}
      {activeSubmission && studioModel.sections.length > 0 && (
        <nav aria-label="Bản đồ bài tập" className="space-y-3 border-t border-[var(--fc-ui-divider)] pt-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
            Bản đồ bài tập
          </div>
          {studioModel.sections.map((sec) => {
            const secDone = sec.slotIndexes.filter((idx) => {
              const it = activeSummary.items[idx];
              return it && !it.hidden && it.status !== 'pending';
            }).length;
            return (
              <div key={sec.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() => scrollToSection(sec.id)}
                  className="flex w-full items-center justify-between gap-1 text-left text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-ui-text)] hover:text-[var(--fc-study-primary)]"
                >
                  <span className="truncate">{sec.title}</span>
                  <span className="tabular-nums text-[var(--fc-ui-muted)] shrink-0">
                    {secDone}/{sec.slotIndexes.length}
                  </span>
                </button>
                <ul className="space-y-0.5 pl-1">
                  {sec.subSections.map((sub) => {
                    const done = sub.slotIndexes.filter((idx) => {
                      const it = activeSummary.items[idx];
                      return it && !it.hidden && it.status !== 'pending';
                    }).length;
                    const total = sub.slotIndexes.length;
                    const allDone = total > 0 && done === total;
                    const hasActive = activeSlotIndex !== null && sub.slotIndexes.includes(activeSlotIndex);
                    const icon = allDone ? '✓' : hasActive ? '●' : '○';
                    return (
                      <li key={sub.id}>
                        <button
                          type="button"
                          onClick={() => scrollToSection(sub.id)}
                          className={`flex min-h-8 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-xs transition-colors ${
                            hasActive
                              ? 'bg-[var(--fc-study-selected)] font-bold text-[var(--fc-study-primary)]'
                              : 'text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              aria-hidden="true"
                              className={allDone ? 'text-[var(--fc-study-success)]' : hasActive ? 'text-[var(--fc-study-primary)]' : 'text-[var(--fc-ui-muted)]'}
                            >
                              {icon}
                            </span>
                            <span className="truncate">{sub.label}</span>
                          </span>
                          <span className="text-[10px] tabular-nums text-[var(--fc-ui-muted)] shrink-0">
                            {done}/{total}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>
      )}
    </div>
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={labelId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      data-testid="video-grading-studio"
      className="m-0 h-[100dvh] w-screen max-h-none max-w-none overflow-hidden border-0 bg-[var(--fc-ui-paper)] p-0 text-[var(--fc-ui-text)] backdrop:bg-[var(--fc-ui-text)]/50"
    >
      <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
        {/* 56px Studio Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 bg-[var(--fc-ui-text)] px-2.5 text-white sm:px-4">
          <div className="flex min-w-0 items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isBusy}
              onClick={close}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Hàng đợi</span>
            </button>
            <button
              type="button"
              aria-expanded={!leftCollapsed}
              aria-label={leftCollapsed ? 'Mở mục lục' : 'Thu gọn mục lục'}
              onClick={() => setLeftCollapsed((v) => !v)}
              className="hidden h-10 w-10 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 lg:inline-flex"
            >
              {leftCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileLeftOpen(true)}
              className="inline-flex h-10 items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs font-semibold text-white lg:hidden"
            >
              <List className="h-4 w-4" aria-hidden="true" />
              <span>Mục lục</span>
            </button>
          </div>

          <div className="flex min-w-0 flex-1 flex-col items-center overflow-hidden px-1 text-center">
            <h2 id={labelId} className="sr-only">
              Bài nộp và nhận xét
            </h2>
            <p id={descriptionId} className="max-w-full truncate text-xs sm:text-sm font-bold text-white">
              {assignment.title}
              {activeSubmission ? ` / ${activeSubmission.student_name}` : ''}
            </p>
            {activeSubmission && (
              <p className="hidden sm:block truncate text-[10px] text-white/75">
                Phiếu nộp: v{activeSubmission.revision ?? 1}
                {activeSubmission.display_revision != null &&
                activeSubmission.display_revision !== (activeSubmission.revision ?? 1)
                  ? ` · Hiển thị khi nộp: v${activeSubmission.display_revision}`
                  : ''}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {activeSubmission && (
              <span className="hidden md:inline-flex rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold">
                {activeGradeRecord?.confirmed_at
                  ? '✓ Đã trả bài'
                  : dirtySubIds.has(activeSubmission.id)
                    ? 'Đang chấm'
                    : 'Đã lưu'}
              </span>
            )}
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setEditingKeys(true)}
              aria-label="Cài đặt / Sửa đáp án"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/20"
            >
              <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Đáp án</span>
            </button>
            <button
              type="button"
              onClick={() => setRightOpen((v) => !v)}
              aria-expanded={rightOpen}
              aria-label={rightOpen ? 'Đóng video & góp ý' : 'Mở video & góp ý'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 xl:inline-flex"
            >
              {rightOpen ? (
                <PanelRightClose className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelRightOpen className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* Triage & Filter Strip */}
        {activeSubmission && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--fc-ui-divider)] bg-white px-3 py-2 sm:px-4">
            <div className="flex items-center gap-1 overflow-x-auto max-w-full" role="group" aria-label="Lọc câu hỏi">
              {(
                [
                  { id: 'all', label: `Tất cả ${filterCounts.all}` },
                  { id: 'correct', label: `Đúng ${filterCounts.correct}` },
                  { id: 'review', label: `Cần xem lại ${filterCounts.review}` },
                  { id: 'pending', label: `Chưa chấm ${filterCounts.pending}` },
                  { id: 'noted', label: `Có nhận xét ${filterCounts.noted}` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={filterMode === tab.id}
                  onClick={() => setFilterMode(tab.id)}
                  className={`min-h-8 shrink-0 rounded-lg border px-2.5 text-xs font-semibold tabular-nums transition-colors ${
                    filterMode === tab.id
                      ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                      : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {activeSummary.mcqTotal > 0 && (
                <span className="rounded-full border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-2.5 py-0.5 font-bold text-[var(--fc-study-primary)] tabular-nums">
                  TN: {activeSummary.mcqCorrect}/{activeSummary.mcqTotal}
                </span>
              )}
              {activeSummary.batchConfirmableIndexes.length > 0 && (
                <button
                  type="button"
                  data-testid="video-batch-confirm-btn"
                  onClick={() => batchConfirmIndexes(activeSummary.batchConfirmableIndexes)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-[var(--fc-study-success)] px-2.5 text-xs font-bold text-white hover:brightness-105"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Xác nhận {activeSummary.batchConfirmableIndexes.length} câu khớp đáp án</span>
                </button>
              )}
              {activeSummary.openTotal > 0 && (
                <button
                  type="button"
                  disabled={isBusy || aiDraftBusy}
                  onClick={() => void handleAiDraftOpenQuestions()}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--fc-study-control)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--fc-study-primary)]" aria-hidden="true" />
                  <span>{aiDraftBusy ? 'AI đang chấm…' : 'AI chấm nháp'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Main 3-Column Studio Body */}
        <div className="relative flex flex-1 min-h-0 min-w-0 overflow-hidden">
          {loading ? (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-[var(--fc-ui-muted)]">
              Đang tải bài nộp…
            </div>
          ) : error && rows.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <p role="alert" className="text-sm text-[var(--fc-study-error)]">
                {error}
              </p>
              <button
                type="button"
                className={videoTeacherButton}
                onClick={() => setReload((v) => v + 1)}
              >
                Thử tải lại
              </button>
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-sm text-[var(--fc-ui-muted)]">
              <p role="status">Chưa có học viên nào nộp bài.</p>
              <button type="button" className={videoTeacherButton} onClick={() => setEditingKeys(true)}>
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>Cài đặt đáp án ({keyStats.mcqCount} TN · {keyStats.openCount} TL)</span>
              </button>
            </div>
          ) : (
            <>
              {/* Mobile left outline backdrop */}
              {mobileLeftOpen && (
                <div
                  className="fixed inset-0 z-30 bg-[var(--fc-ui-text)]/40 lg:hidden"
                  onClick={() => setMobileLeftOpen(false)}
                />
              )}

              {/* Left Column: 220px Outline Map & Submissions Switcher */}
              <aside
                data-testid="video-studio-outline"
                className={`${
                  mobileLeftOpen
                    ? 'fixed inset-y-0 left-0 z-40 flex w-[min(260px,86vw)] shadow-2xl'
                    : 'hidden'
                } ${
                  leftCollapsed ? 'lg:hidden' : 'lg:static lg:flex lg:w-[220px] lg:shadow-none'
                } shrink-0 flex-col overflow-y-auto border-r border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] p-3`}
              >
                <div className="mb-2 flex items-center justify-between lg:hidden">
                  <span className="text-xs font-bold uppercase text-[var(--fc-ui-text)]">
                    Mục lục
                  </span>
                  <button
                    type="button"
                    aria-label="Đóng mục lục"
                    onClick={() => setMobileLeftOpen(false)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--fc-ui-divider)] bg-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {renderLeftSidebarContent()}
              </aside>

              {/* Center Column: Seamless Specialized Grading Views */}
              <div
                ref={centerScrollRef}
                className="flex-1 min-w-0 overflow-y-auto px-3 py-4 sm:px-5 space-y-5 clean-scroll"
              >
                {activeSubmission && (
                  <div className="mx-auto max-w-[920px] space-y-4">
                    {/* Smart Triage Summary */}
                    {activeSummary.openPending > 0 && (
                      <div
                        data-testid="video-smart-triage"
                        className="rounded-2xl border border-[var(--fc-ui-divider)] bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--fc-ui-text)]">
                          <span className="font-bold">
                            {activeSummary.visibleCount} câu cần đánh giá:
                          </span>
                          <span className="text-[var(--fc-study-success-ink)] font-semibold">
                            ✓ {activeSummary.triageCounts.matchedExact} khớp
                          </span>
                          <span className="text-[var(--fc-study-success-ink)] font-semibold">
                            ✓ {activeSummary.triageCounts.matchedVariant} tương đương
                          </span>
                          <span className="text-[var(--fc-study-pending)] font-semibold">
                            ! {activeSummary.triageCounts.needsVideoCheck} cần kiểm tra
                          </span>
                          <span className="text-[var(--fc-ui-muted)] font-semibold">
                            ✎ {activeSummary.triageCounts.needsLanguageReview} nhận xét ngôn ngữ
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setFilterMode(filterMode === 'review' ? 'all' : 'review')}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--fc-study-control)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                        >
                          <span>{filterMode === 'review' ? 'Hiện tất cả' : 'Xem câu cần kiểm tra'}</span>
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    {/* Collapsible pinned revision view (preserves CI smoke contract) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fc-ui-muted)]">
                      <span>
                        Nộp lúc{' '}
                        {new Date(activeSubmission.submitted_at).toLocaleString('vi-VN', {
                          timeZone: 'Asia/Ho_Chi_Minh',
                        })}
                      </span>
                      <SubmittedVersionToggle
                        submission={activeSubmission}
                        preloadedDetail={
                          activeRevision
                            ? { record: activeRevision.record, layout: activeRevision.layout }
                            : null
                        }
                      />
                    </div>

                    {/* 4 Specialized Grading Sections */}
                    <HighlightVocabContainer
                      enabled
                      onReadingAnswerSelection={handleReadingAnswerSelection}
                      onRequestQuickAdd={draft => capture?.requestCard({
                        ...draft, privateTerms: [activeSubmission.student_name], source_label: assignment.title,
                      }, activeSubmission.student_id)}
                      allowRedo={false}
                      className="space-y-6"
                    >
                      {studioModel.sections.map((sec) => {
                        const secHasVisible = sec.slotIndexes.some((idx) => passesFilter(idx));
                        if (!secHasVisible) return null;
                        return (
                          <section
                            key={sec.id}
                            id={`video-studio-${sec.id}`}
                            className="space-y-4 scroll-mt-4"
                          >
                            <h3 className="border-b border-[var(--fc-ui-divider)] pb-1.5 text-sm font-extrabold uppercase tracking-wider text-[var(--fc-ui-text)]">
                              {sec.title}
                            </h3>
                            {sec.subSections.map((sub) => {
                              const subHasVisible = sub.slotIndexes.some((idx) =>
                                passesFilter(idx)
                              );
                              if (!subHasVisible) return null;
                              return (
                                <div
                                  key={sub.id}
                                  id={`video-studio-${sub.id}`}
                                  className="space-y-2.5 scroll-mt-4"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="rounded-md bg-[var(--fc-study-selected)] px-2 py-0.5 text-xs font-extrabold text-[var(--fc-study-primary)]">
                                      {sub.label}
                                    </span>
                                    <h4 className="whitespace-pre-line text-xs font-bold text-[var(--fc-ui-text)]">
                                      {sub.title}
                                    </h4>
                                  </div>
                                  {sub.blocks.map((block) => renderSpecializedBlock(block))}
                                </div>
                              );
                            })}
                          </section>
                        );
                      })}
                    </HighlightVocabContainer>

                    {studioModel.hiddenIndexes.length > 0 && (
                      <p className="rounded-xl border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-3.5 py-2 text-xs text-[var(--fc-ui-muted)]">
                        Câu {studioModel.hiddenIndexes.map((i) => i + 1).join(', ')} đã ẩn khi nộp — không tính điểm và không hiển thị cho học sinh.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Right Column: Sticky Video + Selected Question Inspector + Overall Feedback */}
              {rightOpen && activeSubmission && (
                <>
                  <div
                    className="fixed inset-0 z-30 bg-[var(--fc-ui-text)]/35 xl:hidden"
                    onClick={() => setRightOpen(false)}
                  />
                  <aside
                    data-testid="video-studio-inspector"
                    aria-label="Video và góp ý"
                    className="fc-studio-panel-enter fixed inset-y-0 right-0 z-40 flex w-[min(360px,92vw)] shrink-0 flex-col border-l border-[var(--fc-ui-divider)] bg-white shadow-2xl xl:static xl:z-auto xl:w-[360px] xl:shadow-none min-h-0"
                  >
                    <div className="flex shrink-0 items-center justify-between border-b border-[var(--fc-ui-divider)] px-3.5 py-2.5">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-text)]">
                        Video &amp; Góp ý
                      </span>
                      <button
                        type="button"
                        aria-label="Đóng cột Video & Góp ý"
                        onClick={() => setRightOpen(false)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--fc-ui-divider)] bg-white"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 space-y-4 clean-scroll">
                      <TeacherVideoStudioPlayer
                        videoUrl={assignment.video_url}
                        teacherGuidance={
                          activeRevision?.record.teacher_guidance ?? assignment.teacher_guidance
                        }
                        activeQuestionIndex={activeItem?.index ?? null}
                        activeTimestamp={activeItem?.videoTimestamp}
                        seekRequest={seekRequest}
                        onMarkTimestamp={(sec) => {
                          if (activeItem) {
                            updateQuestionGrade(activeItem.index, { video_timestamp: sec });
                            setStatusMsg(
                              `Đã gắn mốc ${formatVideoTimestamp(sec)} cho Câu ${activeItem.index + 1}.`
                            );
                          }
                        }}
                      />

                      {activeItem && (
                        <div ref={inspectorCommentRef} className="space-y-3 border-b border-[var(--fc-ui-divider)] pb-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-[var(--fc-ui-text)]">
                              Câu {activeItem.index + 1}
                            </span>
                            <span className="rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 text-[10px] font-bold text-[var(--fc-study-primary)]">
                              {tierBadgeText(activeItem.gradingTier)}
                            </span>
                          </div>

                          <p className="text-xs text-[var(--fc-ui-muted)] leading-snug [overflow-wrap:anywhere]">
                            {activeQuestions[activeItem.index] ?? `Câu ${activeItem.index + 1}`}
                          </p>

                          {activeItem.correctAnswer && (
                            <div className="rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-3 py-2 text-xs text-[var(--fc-ui-text)]">
                              <strong className="block text-[10px] uppercase tracking-wider text-[var(--fc-ui-muted)] mb-0.5">
                                {activeItem.kind === 'mcq' ? 'Đáp án chuẩn' : 'Đáp án mẫu'}
                              </strong>
                              <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                                {activeItem.correctAnswer}
                              </span>
                            </div>
                          )}

                          {/* Verdict buttons */}
                          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Đánh giá câu đang chọn">
                            <button
                              type="button"
                              aria-pressed={activeItem.status === 'correct' && activeItem.source === 'teacher'}
                              onClick={() =>
                                updateQuestionGrade(activeItem.index, { status: 'correct' })
                              }
                              className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg border px-2 text-xs font-bold ${
                                activeItem.status === 'correct' && activeItem.source === 'teacher'
                                  ? 'border-[var(--fc-study-success)] bg-[var(--fc-study-success)] text-white'
                                  : 'border-[var(--fc-study-success)]/35 bg-white text-[var(--fc-study-success-ink)] hover:bg-[var(--fc-study-success-bg)]'
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" /> Đạt
                            </button>
                            {activeItem.kind !== 'mcq' && (
                              <button
                                type="button"
                                aria-pressed={activeItem.status === 'partial' && activeItem.source === 'teacher'}
                                onClick={() =>
                                  updateQuestionGrade(activeItem.index, { status: 'partial' })
                                }
                                className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg border px-2 text-xs font-bold ${
                                  activeItem.status === 'partial' && activeItem.source === 'teacher'
                                    ? 'border-[var(--fc-study-pending)] bg-[var(--fc-study-pending)] text-white'
                                    : 'border-[var(--fc-study-pending)]/35 bg-white text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]'
                                }`}
                              >
                                <Minus className="h-3.5 w-3.5" aria-hidden="true" /> 1 phần
                              </button>
                            )}
                            <button
                              type="button"
                              aria-pressed={activeItem.status === 'incorrect' && activeItem.source === 'teacher'}
                              onClick={() =>
                                updateQuestionGrade(activeItem.index, { status: 'incorrect' })
                              }
                              className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg border px-2 text-xs font-bold ${
                                activeItem.status === 'incorrect' && activeItem.source === 'teacher'
                                  ? 'border-[var(--fc-study-error)] bg-[var(--fc-study-error)] text-white'
                                  : 'border-[var(--fc-study-error)]/35 bg-white text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]'
                              }`}
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" /> Chưa đạt
                            </button>
                          </div>

                          {/* Evidence timestamp chip */}
                          {activeItem.videoTimestamp !== undefined && (
                            <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--fc-study-selected)] px-2.5 py-1.5 text-xs">
                              <button
                                type="button"
                                onClick={() =>
                                  setSeekRequest({
                                    seconds: activeItem.videoTimestamp!,
                                    nonce: Date.now(),
                                  })
                                }
                                className="inline-flex items-center gap-1 font-bold text-[var(--fc-study-primary)] tabular-nums hover:underline"
                              >
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                Mốc video: {formatVideoTimestamp(activeItem.videoTimestamp)}
                              </button>
                              <button
                                type="button"
                                aria-label="Xóa mốc video"
                                onClick={() =>
                                  updateQuestionGrade(activeItem.index, {
                                    video_timestamp: undefined,
                                  })
                                }
                                className="text-[var(--fc-ui-muted)] hover:text-[var(--fc-study-error)]"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}

                          {/* Inline language correction editor */}
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const nextOpen = !inlineCorrectOpen;
                                setInlineCorrectOpen(nextOpen);
                                if (nextOpen && !activeItem.correctedAnswer) {
                                  updateQuestionGrade(activeItem.index, {
                                    corrected_answer: activeSubmission.answers[activeItem.index] ?? '',
                                  });
                                }
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fc-study-primary)] hover:underline"
                            >
                              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {inlineCorrectOpen ? 'Ẩn bản sửa ngữ pháp' : 'Sửa ngữ pháp / diễn đạt'}
                              </span>
                            </button>
                            {(inlineCorrectOpen || activeItem.correctedAnswer) && (
                              <div className="space-y-1.5">
                                <AutoGrowFeedbackBox
                                  minHeightPx={64}
                                  value={activeLocalGrades[String(activeItem.index)]?.corrected_answer ?? ''}
                                  ariaLabel={`Bản sửa ngữ pháp câu ${activeItem.index + 1}`}
                                  onChange={(val) =>
                                    updateQuestionGrade(activeItem.index, {
                                      corrected_answer: val,
                                    })
                                  }
                                  placeholder="Sửa trực tiếp câu trả lời của học sinh..."
                                />
                                {activeItem.correctedAnswer &&
                                  activeItem.correctedAnswer !== (activeSubmission.answers[activeItem.index] ?? '') && (
                                    <WordDiffComparison
                                      variant="student-inline"
                                      originalText={activeSubmission.answers[activeItem.index] ?? ''}
                                      correctedText={activeItem.correctedAnswer}
                                    />
                                  )}
                              </div>
                            )}
                          </div>

                          {/* Per-question note */}
                          <div className="space-y-1.5">
                            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                              Nhận xét Câu {activeItem.index + 1}
                            </label>
                            <AutoGrowFeedbackBox
                              minHeightPx={68}
                              value={activeLocalGrades[String(activeItem.index)]?.note ?? ''}
                              ariaLabel={`Ghi chú câu ${activeItem.index + 1}`}
                              onChange={(val) =>
                                updateQuestionGrade(activeItem.index, { note: val })
                              }
                              placeholder="Góp ý riêng cho câu này..."
                            />
                          </div>

                          {/* Personal Comment Library */}
                          <div data-testid="video-comment-library" className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                                Thư viện nhận xét
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const cur = activeLocalGrades[String(activeItem.index)]?.note?.trim();
                                  if (cur && !addingTplOpen) setNewTplText(cur);
                                  setAddingTplOpen((v) => !v);
                                }}
                                className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[var(--fc-study-primary)]"
                              >
                                <Plus className="h-3 w-3" aria-hidden="true" /> Lưu mẫu
                              </button>
                            </div>
                            {addingTplOpen && (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const next = addCommentTemplate(commentTemplates, newTplText);
                                  setCommentTemplates(next);
                                  saveTeacherCommentLibrary(next);
                                  setNewTplText('');
                                  setAddingTplOpen(false);
                                }}
                                className="flex gap-1"
                              >
                                <input
                                  type="text"
                                  value={newTplText}
                                  onChange={(e) => setNewTplText(e.target.value)}
                                  placeholder="Mẫu nhận xét..."
                                  className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--fc-ui-divider)] px-2 text-xs"
                                />
                                <button
                                  type="submit"
                                  className="h-8 shrink-0 rounded-lg bg-[var(--fc-study-primary)] px-2.5 text-xs font-bold text-white"
                                >
                                  Lưu
                                </button>
                              </form>
                            )}
                            <ul className="space-y-1">
                              {commentTemplates.map((tpl) => (
                                <li key={tpl.id} className="flex items-stretch gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const cur = activeLocalGrades[String(activeItem.index)]?.note ?? '';
                                      updateQuestionGrade(activeItem.index, {
                                        note: insertCommentTemplateText(cur, tpl.text),
                                      });
                                    }}
                                    className="flex-1 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/60 px-2 py-1 text-left text-[11px] text-[var(--fc-ui-text)] hover:border-[var(--fc-study-primary)]"
                                  >
                                    {tpl.text}
                                  </button>
                                  {!tpl.isDefault && (
                                    <button
                                      type="button"
                                      aria-label={`Xóa mẫu: ${tpl.text}`}
                                      onClick={() => {
                                        const next = removeCommentTemplate(commentTemplates, tpl.id);
                                        setCommentTemplates(next);
                                        saveTeacherCommentLibrary(next);
                                      }}
                                      className="inline-flex w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:text-[var(--fc-study-error)]"
                                    >
                                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                                    </button>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}

                      {/* Overall Feedback Form (preserves exact CI smoke label & flow) */}
                      <form onSubmit={(e) => void submitFeedback(e)} className="space-y-2">
                        <label
                          htmlFor={feedbackTextareaId}
                          className="block text-xs font-bold text-[var(--fc-ui-text)]"
                        >
                          Nhận xét cho {activeSubmission.student_name}
                        </label>
                        <textarea
                          id={feedbackTextareaId}
                          rows={3}
                          required
                          maxLength={VIDEO_WORKSHEET_LIMITS.feedback}
                          disabled={isBusy}
                          className={`${videoTeacherInput} text-xs`}
                          value={activeFeedbackDraft}
                          onChange={(event) => {
                            const text = event.target.value;
                            setFeedbackDraftBySub((prev) => ({
                              ...prev,
                              [activeSubmission.id]: text,
                            }));
                            markSubDirty(
                              activeSubmission.id,
                              text.trim() !== (activeSubmission.feedback ?? '') ||
                                JSON.stringify(activeLocalGrades) !==
                                  JSON.stringify(gradeRecords[activeSubmission.id]?.grades ?? {})
                            );
                            setFeedbackAck(false);
                          }}
                          placeholder="Nhận xét tổng quan cho cả bài video..."
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="submit"
                            className={videoTeacherPrimary}
                            disabled={isBusy || !activeFeedbackDraft.trim() || !feedbackDirty}
                          >
                            {savingId === activeSubmission.id
                              ? 'Đang lưu…'
                              : activeSubmission.feedback
                                ? 'Cập nhật nhận xét'
                                : 'Gửi nhận xét'}
                          </button>
                          {feedbackAck && (
                            <p role="status" className="text-xs font-semibold text-[var(--fc-study-success)]">
                              Đã lưu nhận xét.
                            </p>
                          )}
                        </div>
                      </form>
                    </div>
                  </aside>
                </>
              )}
            </>
          )}
        </div>

        {/* Sticky 64px Bottom Action Bar */}
        <footer className="shrink-0 border-t border-[var(--fc-ui-divider)] bg-white px-3 py-2.5 sm:px-5">
          {discard ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-xs sm:text-sm font-semibold text-[var(--fc-ui-text)]">
                Có chấm bài hoặc nhận xét chưa lưu. Bỏ các thay đổi này?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  ref={keepRef}
                  className={videoTeacherButton}
                  onClick={() => setDiscard(false)}
                >
                  Tiếp tục nhận xét
                </button>
                <button type="button" className={videoTeacherPrimary} onClick={onDismiss}>
                  Bỏ thay đổi
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-3">
                {activeSubmission && (
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--fc-ui-text)] tabular-nums">
                      <span>
                        Tiến độ: {gradedVisibleCount}/{activeSummary.visibleCount}
                      </span>
                      {activeSummary.hiddenCount > 0 && (
                        <span className="hidden sm:inline text-[var(--fc-ui-muted)]">
                          ({activeSummary.hiddenCount} câu ẩn)
                        </span>
                      )}
                      {activeSummary.openPending > 0 && (
                        <span className="text-[var(--fc-study-pending)]">
                          · Còn {activeSummary.openPending} tự luận
                        </span>
                      )}
                    </div>
                    <div className="mt-1 hidden h-1.5 w-36 overflow-hidden rounded-full bg-[var(--fc-ui-workspace)] sm:block">
                      <div
                        className="h-full rounded-full bg-[var(--fc-study-primary)] transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                )}
                {error && (
                  <p role="alert" className="text-xs font-semibold text-[var(--fc-study-error)]">
                    {error}
                  </p>
                )}
                {!error && statusMsg && (
                  <p role="status" className="text-xs font-semibold text-[var(--fc-study-success)]">
                    {statusMsg}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {activeSubmission && (
                  <>
                    <button
                      type="button"
                      disabled={isBusy || !dirtySubIds.has(activeSubmission.id)}
                      onClick={() => void handleSaveGradingAction(false)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Lưu nháp</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewOpen(true)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">Xem trước</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !activeSummary.canConfirm}
                      onClick={() => void handleSaveGradingAction(true)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--fc-study-primary)] px-3.5 text-xs font-bold text-white hover:bg-[var(--fc-study-hover)] disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{activeGradeRecord?.confirmed_at ? 'Cập nhật trả bài' : 'Trả bài'}</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={close}
                  className="inline-flex min-h-10 items-center rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]"
                >
                  Đóng danh sách
                </button>
              </div>
            </div>
          )}
        </footer>
      </div>

      {/* Student View Preview Modal */}
      {previewModel && (
        <Modal
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          title="Xem trước dưới góc nhìn học sinh"
          subtitle={`${previewModel.studentName} · ${previewModel.worksheetTitle}`}
          maxWidthClass="max-w-2xl"
          footer={
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={videoTeacherButton}
                onClick={() => setPreviewOpen(false)}
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={!activeSummary.canConfirm || isBusy}
                className={videoTeacherPrimary}
                onClick={() => {
                  setPreviewOpen(false);
                  void handleSaveGradingAction(true);
                }}
              >
                Trả bài cho {previewModel.studentName}
              </button>
            </div>
          }
        >
          <div data-testid="video-student-preview-modal" className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-2">
              {previewModel.mcqTotal > 0 && (
                <span className="rounded-lg bg-[var(--fc-study-selected)] px-3 py-1.5 font-bold text-[var(--fc-study-primary)]">
                  Trắc nghiệm: {previewModel.mcqCorrect}/{previewModel.mcqTotal}
                </span>
              )}
              <span className="rounded-lg bg-[var(--fc-ui-workspace)] px-3 py-1.5 font-semibold text-[var(--fc-ui-text)]">
                Tự luận: {previewModel.openGraded}/{previewModel.openTotal} đã chấm
              </span>
              <span className="rounded-lg bg-[var(--fc-ui-workspace)] px-3 py-1.5 font-semibold text-[var(--fc-ui-muted)]">
                {previewModel.visibleCount} câu tính điểm
                {previewModel.hiddenCount > 0 ? ` · ${previewModel.hiddenCount} câu ẩn` : ''}
              </span>
            </div>

            {previewModel.overallFeedback && (
              <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/40 p-3 text-sm text-[var(--fc-study-text)] whitespace-pre-wrap">
                {previewModel.overallFeedback}
              </div>
            )}

            <div className="space-y-2">
              <h4 className="font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                Câu đã sửa ngữ pháp / có nhận xét ({previewModel.itemsWithCorrectionOrNote.length})
              </h4>
              {previewModel.itemsWithCorrectionOrNote.length === 0 ? (
                <p className="italic text-[var(--fc-ui-muted)]">Chưa có sửa trực tiếp hoặc nhận xét từng câu.</p>
              ) : (
                previewModel.itemsWithCorrectionOrNote.map((it) => (
                  <div key={it.index} className="space-y-1.5 rounded-xl border border-[var(--fc-ui-divider)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--fc-ui-text)]">Câu {it.index + 1}</span>
                      {it.videoTimestamp !== undefined && (
                        <span className="rounded bg-[var(--fc-study-selected)] px-1.5 py-0.5 font-semibold text-[var(--fc-study-primary)] tabular-nums">
                          Mốc {formatVideoTimestamp(it.videoTimestamp)}
                        </span>
                      )}
                    </div>
                    {it.correctedAnswer && it.correctedAnswer !== it.studentAnswer && (
                      <WordDiffComparison
                        variant="student-inline"
                        originalText={it.studentAnswer}
                        correctedText={it.correctedAnswer}
                      />
                    )}
                    {it.note && <p className="text-[var(--fc-ui-text)]">{it.note}</p>}
                  </div>
                ))
              )}
            </div>
          </div>
        </Modal>
      )}
      {paraphrase && <QuickParaphraseExtractorDrawer evidence={paraphrase} onClose={() => setParaphrase(undefined)} />}
    </dialog>
  );
}
