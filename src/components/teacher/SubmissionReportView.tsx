import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  FileSpreadsheet,
  Flag,
  KeyRound,
  MessageSquareShare,
  MoreHorizontal,
  Printer,
  RotateCcw,
  Target,
  Volume2,
  X,
} from 'lucide-react';
import {
  AnswerOption,
  AssignmentRecord,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ErrorTag,
  QUESTION_FORMAT_META,
  QuestionRecord,
  ScoreCheckpointRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  VocabCardRecord,
  isTestStudentAccount,
} from '../../types';
import { formatScaledScoreLabel } from '../../utils/examScoringEngine';
import { dataService } from '../../services/dataService';
import { errorRedoService } from '../../services/modules/errorRedoService';
import { recordErrorInterventions } from '../../utils/errorInterventionStore';
import { buildStudentHubLink } from '../../utils/routing';
import {
  buildQuickRedoZaloMessage,
  buildTargetedRedoItemsFromErrors,
} from '../../utils/targetedRedoQuickBuilder';
import {
  formatExamOutcomeBreakdown,
  partitionExamRedoCandidates,
} from '../../utils/examRedoSelector';
import { ChunkedTextRenderer } from '../vocab/ChunkedTextRenderer';
import {
  AnalyzedAnswerRow,
  analyzeSubmission,
  buildZaloReportText,
  exportSubmissionCsv,
  formatSmartDuration,
} from '../../utils/reporting';
import { formatDateVi } from '../../utils/srs';
import { Modal } from '../ui/Modal';
import { AdaptiveSubmissionAnalytics } from './AdaptiveSubmissionAnalytics';
import { HighlightVocabContainer } from '../vocab/HighlightVocabContainer';
import { QuickAddVocabDraft, QuickAddVocabModal } from '../vocab/QuickAddVocabModal';
import { GradingQuestionOptionsPanel } from './GradingQuestionOptionsPanel';
import {
  AutoTagOutput,
  autoTagErrorQuestion,
  shouldAutoRefreshListeningDiagnosis,
} from '../../utils/errorAutoTagger';
import { resolveListeningScript } from '../../utils/listeningScriptParser';
import {
  QuickAnswerKeyAuditModal,
  type QuickKeyChangeEntry,
} from './QuickAnswerKeyAuditModal';
import {
  fetchGitHubReleaseAudioAssets,
  getSavedAudioBaseUrl,
  type GitHubReleaseAsset,
} from '../../services/audioUrlService';
import { resolveQuestionAudioUrl } from '../../utils/audioSourceResolver';
import {
  buildWorkspaceQuestionLookup,
  extractCanonicalQuestionCode,
  resolveCrossQuestionScript,
  resolveQuestionRealAudioAndScript,
} from '../../utils/questionAudioResolver';

interface SubmissionReportViewProps {
  embedded?: boolean;
  teacherId?: string;
  submission: SubmissionRecord;
  assignment: AssignmentRecord;
  allAssignments?: AssignmentRecord[];
  existingErrorRedos?: ErrorRedoTaskRecord[];
  student: StudentRecord;
  studentClassNames?: string[];
  studentAllSubmissions?: SubmissionRecord[];
  isReviewed?: boolean;
  allowReviewNext?: boolean;
  onMarkReviewed?: (advance?: boolean) => Promise<void> | void;
  onQuickAssignRedoAndAdvance?: (params: {
    created: ErrorRedoTaskRecord;
    advance: boolean;
  }) => Promise<void> | void;
  students?: StudentRecord[];
  questions: QuestionRecord[];
  workspaceQuestions?: QuestionRecord[];
  answers: SubmissionAnswerRecord[];
  errorBank: ErrorBankRecord[];
  vocabCards?: VocabCardRecord[];
  checkpoints: ScoreCheckpointRecord[];
  onBack: () => void;
  onUpdateErrorItem?: (id: string, patch: Partial<ErrorBankRecord>) => Promise<void>;
  onCreateErrorItemFromRow?: (row: AnalyzedAnswerRow, tag?: ErrorTag) => Promise<void>;
  onSaveVocabCard?: (
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onQuestionsScriptsUpdated?: (patchByQuestionId: Record<string, string>) => void;
  onOpenErrorBankForStudent?: (studentId: string, questionIds?: string[]) => void;
  onReloadWorkspace?: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}

export const SubmissionReportView: React.FC<SubmissionReportViewProps> = ({
  embedded = false,
  teacherId,
  submission,
  assignment,
  allAssignments,
  existingErrorRedos = [],
  student,
  studentClassNames = [],
  studentAllSubmissions = [],
  isReviewed,
  allowReviewNext,
  onMarkReviewed,
  onQuickAssignRedoAndAdvance,
  students = [],
  questions,
  workspaceQuestions,
  answers,
  errorBank,
  vocabCards = [],
  checkpoints,
  onBack,
  onUpdateErrorItem,
  onCreateErrorItemFromRow: _onCreateErrorItemFromRow,
  onSaveVocabCard,
  onQuestionsScriptsUpdated: _onQuestionsScriptsUpdated,
  onOpenErrorBankForStudent,
  onReloadWorkspace,
  onNotify,
}) => {
  const [activeExamTab, setActiveExamTab] = useState<'review' | 'summary' | 'analytics'>('review');
  const [tableFilter, setTableFilter] = useState<'all' | 'wrong' | 'lucky' | 'switched' | 'correct'>('all');
  const [selectedTrapKey, setSelectedTrapKey] = useState<string | null>(null);
  const [highlightedQuestionId, setHighlightedQuestionId] = useState<string | null>(null);
  const [markingReviewed, setMarkingReviewed] = useState(false);
  const [assigningQuickRedo, setAssigningQuickRedo] = useState(false);
  const [localCreatedRedoTasks, setLocalCreatedRedoTasks] = useState<ErrorRedoTaskRecord[]>([]);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const [redoModalOpen, setRedoModalOpen] = useState(false);
  const [redoIncludeWrong, setRedoIncludeWrong] = useState(true);
  const [redoIncludeUncertain, setRedoIncludeUncertain] = useState(false);
  const [redoIncludeSlow, setRedoIncludeSlow] = useState(false);
  const [redoPreviewOpen, setRedoPreviewOpen] = useState(false);
  const [redoExcludedIds, setRedoExcludedIds] = useState<Record<string, boolean>>({});
  const [createdRedoCopyMsg, setCreatedRedoCopyMsg] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const [zaloModalOpen, setZaloModalOpen] = useState(false);
  const [quickVocabDraft, setQuickVocabDraft] = useState<QuickAddVocabDraft | null>(null);
  const [correctOptionOverrides, setCorrectOptionOverrides] = useState<Record<string, AnswerOption>>({});
  const [removedFalseErrorIds, setRemovedFalseErrorIds] = useState<Record<string, boolean>>({});
  const [keyAuditModalOpen, setKeyAuditModalOpen] = useState(false);
  const [githubAssets, setGithubAssets] = useState<GitHubReleaseAsset[]>([]);
  const autoSyncedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!moreMenuRef.current?.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setMoreMenuOpen(false);
        moreMenuRef.current?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [moreMenuOpen]);

  const workspaceLookup = useMemo(
    () =>
      buildWorkspaceQuestionLookup(
        workspaceQuestions && workspaceQuestions.length > 0
          ? workspaceQuestions
          : questions
      ),
    [workspaceQuestions, questions]
  );

  useEffect(() => {
    const baseUrl = getSavedAudioBaseUrl();
    const hasUnresolvedListening = questions.some(
      (q) => q.part <= 4 && (!q.audio_url || q.audio_url.startsWith('tts://') || !/^https?:\/\//i.test(q.audio_url))
    );
    if (!baseUrl || !hasUnresolvedListening || githubAssets.length > 0) return;
    let cancelled = false;
    void fetchGitHubReleaseAudioAssets(baseUrl)
      .then((res) => {
        if (!cancelled && res.assets?.length) {
          setGithubAssets(res.assets);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [questions, githubAssets.length]);

  const effectiveQuestions = useMemo(
    () =>
      questions.map((q) => {
        const overriddenKey = correctOptionOverrides[q.id] ?? q.correct_option;

        if (q.part <= 4) {
          const resolvedMedia = resolveQuestionRealAudioAndScript(
            {
              id: q.id,
              question_id: q.id,
              part: q.part,
              source_label: q.source_label,
              question_text: q.question_text,
              audio_url: q.audio_url,
              audio_script: q.audio_script,
            },
            workspaceLookup,
            githubAssets
          );
          const crossScript = resolveCrossQuestionScript(
            {
              id: q.id,
              question_id: q.id,
              part: q.part,
              source_label: q.source_label,
              question_text: q.question_text,
              audio_url: q.audio_url,
              audio_script: q.audio_script,
              explanation: q.explanation,
            },
            workspaceLookup
          );
          const resolvedTier4Audio = resolveQuestionAudioUrl(
            q,
            [{ ...assignment, questions }],
            {
              allQuestions:
                workspaceQuestions && workspaceQuestions.length > 0
                  ? workspaceQuestions
                  : questions,
              workspaceLookup,
              githubAssets,
            }
          );
          return {
            ...q,
            correct_option: overriddenKey,
            audio_script:
              q.audio_script ||
              resolvedMedia.inheritedScript ||
              crossScript.script ||
              null,
            audio_url: resolvedTier4Audio ?? resolvedMedia.audioUrl ?? q.audio_url,
          };
        }

        return {
          ...q,
          correct_option: overriddenKey,
        };
      }),
    [questions, correctOptionOverrides, workspaceLookup, githubAssets]
  );

  const effectiveAnswers = useMemo(
    () =>
      answers.map((sa) => {
        const keyOverride = correctOptionOverrides[sa.question_id];
        if (!keyOverride) return sa;
        const picked = String(sa.selected_option ?? '').trim().toUpperCase();
        return {
          ...sa,
          is_correct: Boolean(picked) && picked === keyOverride,
        };
      }),
    [answers, correctOptionOverrides]
  );

  const effectiveSubmission = useMemo(() => {
    if (Object.keys(correctOptionOverrides).length === 0) return submission;
    const scoreCorrect = effectiveAnswers.filter((sa) => sa.is_correct).length;
    return {
      ...submission,
      score_correct: scoreCorrect,
    };
  }, [submission, effectiveAnswers, correctOptionOverrides]);

  const effectiveErrorBank = useMemo(() => {
    const hasOverrides =
      Object.keys(correctOptionOverrides).length > 0 ||
      Object.keys(removedFalseErrorIds).length > 0;
    if (!hasOverrides) return errorBank;
    return errorBank
      .filter((eb) => !removedFalseErrorIds[eb.id])
      .map((eb) =>
        eb.question_id && correctOptionOverrides[eb.question_id]
          ? { ...eb, correct_option: correctOptionOverrides[eb.question_id] }
          : eb
      );
  }, [errorBank, correctOptionOverrides, removedFalseErrorIds]);

  const diagnostics = useMemo(
    () =>
      analyzeSubmission(effectiveSubmission, effectiveQuestions, effectiveAnswers, effectiveErrorBank, {
        assignment,
      }),
    [effectiveSubmission, effectiveQuestions, effectiveAnswers, effectiveErrorBank, assignment]
  );

  const liveListeningRefreshMap = useMemo(() => {
    const map = new Map<
      string,
      { resolvedScript: string; diag: AutoTagOutput }
    >();
    for (const row of diagnostics.rows) {
      const q = row.question;
      if (q.part > 4) continue;
      const groupMates = effectiveQuestions.filter(
        (m) =>
          (Boolean(q.group_id) && m.group_id === q.group_id) ||
          (Boolean(q.audio_url) && m.audio_url === q.audio_url)
      );
      const orderInGroup = groupMates.findIndex((m) => m.id === q.id);
      const resolved = resolveListeningScript(q, groupMates);
      const eb = row.errorItem;
      const shouldRefresh =
        (row.needsReview && !eb) ||
        Boolean(
          eb &&
            shouldAutoRefreshListeningDiagnosis(
              q.part,
              eb.auto_tag_reason,
              eb.diagnostic_evidence,
              resolved.script
            )
        );
      if (!shouldRefresh) continue;

      const diag = autoTagErrorQuestion({
        part: q.part,
        group_id: q.group_id,
        question_text: q.question_text,
        passage_text: q.passage_text,
        audio_script: q.audio_script,
        audio_url: q.audio_url,
        options: q.options,
        correct_option: q.correct_option,
        explanation: q.explanation,
        evidence_sentence: q.evidence_sentence,
        source_label: q.source_label,
        order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
        groupQuestions: groupMates,
        selected_option: row.answer?.selected_option ?? eb?.selected_option ?? null,
        initial_option: row.answer?.initial_option ?? null,
        is_correct: row.answer?.is_correct ?? false,
        is_lucky_guess: row.answer?.is_lucky_guess ?? false,
        time_spent_seconds: row.answer?.time_spent_seconds ?? 0,
        answer_change_count: row.answer?.answer_change_count ?? 0,
        audio_replay_count: row.answer?.audio_replay_count ?? 0,
      });
      map.set(q.id, { resolvedScript: resolved.script, diag });
    }
    return map;
  }, [diagnostics.rows, effectiveQuestions]);

  useEffect(() => {
    for (const row of diagnostics.rows) {
      const q = row.question;
      const eb = row.errorItem;
      if (!eb || q.part > 4) continue;
      const refreshed = liveListeningRefreshMap.get(q.id);
      if (!refreshed) continue;

      const { diag, resolvedScript } = refreshed;
      const changedReason = diag.auto_tag_reason !== (eb.auto_tag_reason ?? '');
      const changedMode =
        (diag.diagnostic_evidence?.script_mode ?? null) !==
        (eb.diagnostic_evidence?.script_mode ?? null);
      const improvedConfidence = diag.auto_confidence > (eb.auto_confidence ?? 0);

      if (!changedReason && !changedMode && !improvedConfidence) continue;

      const syncKey = `${eb.id}::${resolvedScript}::${diag.auto_tag_reason}`;
      if (autoSyncedKeysRef.current.has(syncKey)) continue;
      autoSyncedKeysRef.current.add(syncKey);

      const patch: Partial<ErrorBankRecord> = eb.tag_verified
        ? {
            audio_script: q.audio_script ?? eb.audio_script ?? null,
            auto_tags: diag.error_tags,
            auto_confidence: diag.auto_confidence,
            auto_tag_reason: diag.auto_tag_reason,
            diagnostic_evidence: diag.diagnostic_evidence ?? null,
          }
        : {
            audio_script: q.audio_script ?? eb.audio_script ?? null,
            error_tags: diag.error_tags,
            auto_tags: diag.error_tags,
            primary_tag: diag.primary_tag,
            auto_confidence: diag.auto_confidence,
            auto_tag_reason: diag.auto_tag_reason,
            diagnostic_evidence: diag.diagnostic_evidence ?? null,
            sub_skill: diag.sub_skill,
          };

      void onUpdateErrorItem?.(eb.id, patch).catch(() => undefined);
    }
  }, [diagnostics.rows, liveListeningRefreshMap, onUpdateErrorItem]);

  const applyLocalRegradeState = (
    updatedQuestionIds: string[],
    newOpt: AnswerOption
  ) => {
    const idSet = new Set(updatedQuestionIds);
    setCorrectOptionOverrides((prev) => {
      const next = { ...prev };
      idSet.forEach((qid) => {
        next[qid] = newOpt;
      });
      return next;
    });
    const nextRemoved: Record<string, boolean> = {};
    for (const eb of errorBank) {
      if (eb.question_id && idSet.has(eb.question_id)) {
        const picked = String(eb.last_selected_option ?? eb.selected_option ?? '')
          .trim()
          .toUpperCase();
        if (picked === newOpt && !eb.last_is_lucky_guess) {
          nextRemoved[eb.id] = true;
        }
      }
    }
    if (Object.keys(nextRemoved).length > 0) {
      setRemovedFalseErrorIds((prev) => ({ ...prev, ...nextRemoved }));
    }
  };

  const handleChangeCorrectOption = async (
    questionId: string,
    newOpt: AnswerOption
  ) => {
    const regradeRes = await dataService.updateQuestionKeyAndRegrade(
      questionId,
      newOpt,
      true
    );
    applyLocalRegradeState(regradeRes.updatedQuestionIds, regradeRes.newCorrectOption as AnswerOption);
    await onReloadWorkspace?.();
    onNotify(
      `✓ Đã đổi đáp án chuẩn sang (${regradeRes.newCorrectOption}), chấm lại điểm cho học sinh và xóa lỗi oan khỏi Kho câu yếu!`
    );
  };

  const handleApplyAuditKeyChanges = async (changes: QuickKeyChangeEntry[]) => {
    if (changes.length === 0) return;
    const bulkRes = await dataService.bulkUpdateQuestionKeysAndRegrade(changes);
    Object.entries(bulkRes.updatedMap).forEach(([qid, opt]) => {
      applyLocalRegradeState([qid], opt);
    });
    await onReloadWorkspace?.();
    onNotify(
      `✓ Đã cập nhật đáp án cho ${bulkRes.updatedQuestionsCount} câu, chấm lại ${bulkRes.regradedAnswersTotal} câu trả lời & gỡ ${bulkRes.deletedFalseErrorsTotal} lỗi oan!`
    );
  };

  const activeTrapBucket = useMemo(
    () =>
      selectedTrapKey
        ? diagnostics.listeningTrapBreakdown.find((t) => t.key === selectedTrapKey) ?? null
        : null,
    [diagnostics.listeningTrapBreakdown, selectedTrapKey]
  );

  const visibleRows = useMemo(() => {
    let list = diagnostics.rows;
    if (tableFilter === 'wrong') {
      list = list.filter((r) => !r.answer.is_correct);
    } else if (tableFilter === 'lucky') {
      list = list.filter((r) => r.answer.is_correct && Boolean(r.answer.is_lucky_guess));
    } else if (tableFilter === 'switched') {
      list = list.filter((r) => r.switchedCorrectToWrong);
    } else if (tableFilter === 'correct') {
      list = list.filter((r) => r.answer.is_correct);
    }
    if (activeTrapBucket) {
      const idSet = new Set(activeTrapBucket.questionIds);
      list = list.filter((r) => idSet.has(r.question.id));
    }
    return list;
  }, [diagnostics.rows, tableFilter, activeTrapBucket]);

  const jumpToQuestion = (questionId: string) => {
    setActiveExamTab('review');
    setTableFilter('all');
    setSelectedTrapKey(null);
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        const el = document.getElementById(`question-card-${questionId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        setHighlightedQuestionId(questionId);
        highlightTimerRef.current = window.setTimeout(() => {
          setHighlightedQuestionId(null);
        }, 2200);
      }, 40);
    });
  };

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const wrongQuestionIds = useMemo(
    () =>
      diagnostics.rows
        .filter((r) => !r.answer?.is_correct || Boolean(r.answer?.is_lucky_guess))
        .map((r) => r.question.id),
    [diagnostics.rows]
  );

  const effectiveErrorRedos = useMemo(() => {
    const byId = new Map<string, ErrorRedoTaskRecord>();
    existingErrorRedos.forEach((t) => byId.set(t.id, t));
    localCreatedRedoTasks.forEach((t) => byId.set(t.id, t));
    return Array.from(byId.values());
  }, [existingErrorRedos, localCreatedRedoTasks]);

  const { pendingRedoTaskForSubmission, pendingEbIds, pendingQIds } = useMemo(() => {
    const pendingTasks = effectiveErrorRedos.filter(
      (t) => t.student_id === student.id && t.workflow_status !== 'completed'
    );
    const ebIds = new Set<string>();
    const qIds = new Set<string>();
    let matchedTask: ErrorRedoTaskRecord | null = null;
    for (const t of pendingTasks) {
      let overlaps = false;
      for (const it of t.items) {
        if (it.error_bank_id) ebIds.add(it.error_bank_id);
        if (it.question_id) qIds.add(it.question_id);
        if (
          diagnostics.rows.some(
            (r) =>
              (Boolean(r.errorItem?.id) && r.errorItem?.id === it.error_bank_id) ||
              r.question.id === it.question_id
          )
        ) {
          overlaps = true;
        }
      }
      if (overlaps && !matchedTask) matchedTask = t;
    }
    return {
      pendingRedoTaskForSubmission: matchedTask,
      pendingEbIds: ebIds,
      pendingQIds: qIds,
    };
  }, [effectiveErrorRedos, student.id, diagnostics.rows]);

  const redoCandidates = useMemo(
    () =>
      partitionExamRedoCandidates({
        rows: diagnostics.rows,
        pendingErrorBankIds: pendingEbIds,
        pendingQuestionIds: pendingQIds,
      }),
    [diagnostics.rows, pendingEbIds, pendingQIds]
  );

  const alreadyPendingCount = redoCandidates.alreadyPendingCount;
  const luckyCorrectCount = redoCandidates.totalUncertainCorrectCount;
  const hasAnyUnassignedRedoCandidate =
    redoCandidates.wrongRows.length > 0 ||
    redoCandidates.uncertainCorrectRows.length > 0 ||
    redoCandidates.slowCorrectRows.length > 0;

  const toErrorRecord = (r: AnalyzedAnswerRow): ErrorBankRecord => {
    if (r.errorItem && !removedFalseErrorIds[r.errorItem.id]) {
      return r.errorItem;
    }
    const q = r.question;
    return {
      id: q.id,
      student_id: student.id,
      question_id: q.id,
      assignment_id: assignment.id,
      track: assignment.track,
      source_label: q.source_label || `${assignment.title} · Câu ${q.order_index}`,
      part: q.part,
      question_text: q.question_text,
      passage_text: q.passage_text ?? null,
      audio_script: q.audio_script ?? null,
      audio_url: q.audio_url ?? null,
      group_id: q.group_id ?? null,
      options: q.options,
      correct_option: q.correct_option,
      selected_option: r.answer?.selected_option ?? null,
      last_selected_option: r.answer?.selected_option ?? null,
      explanation: q.explanation ?? '',
      evidence_sentence: q.evidence_sentence ?? null,
      error_tags: [],
      teacher_note: '',
      status: 'new',
      consecutive_correct_count: 0,
      visual_chunks: [],
      created_at: submission.submitted_at,
    };
  };

  const selectedRedoRows = useMemo(() => {
    const picked = new Map<string, AnalyzedAnswerRow>();
    if (redoIncludeWrong) {
      redoCandidates.wrongRows.forEach((r) => picked.set(r.question.id, r));
    }
    if (redoIncludeUncertain) {
      redoCandidates.uncertainCorrectRows.forEach((r) => picked.set(r.question.id, r));
    }
    if (redoIncludeSlow) {
      redoCandidates.slowCorrectRows.forEach((r) => picked.set(r.question.id, r));
    }
    return Array.from(picked.values()).filter((r) => !redoExcludedIds[r.question.id]);
  }, [redoCandidates, redoIncludeWrong, redoIncludeUncertain, redoIncludeSlow, redoExcludedIds]);

  const openRedoSelectorModal = () => {
    setRedoIncludeWrong(redoCandidates.wrongRows.length > 0);
    setRedoIncludeUncertain(false);
    setRedoIncludeSlow(false);
    setRedoExcludedIds({});
    setRedoPreviewOpen(false);
    setCreatedRedoCopyMsg(null);
    setRedoModalOpen(true);
  };

  const handleCopyPendingRedoZalo = async () => {
    const targetTask = pendingRedoTaskForSubmission;
    if (!targetTask) return;
    const msg = buildQuickRedoZaloMessage({
      studentName: student.name,
      studentPin: student.pin_code,
      assignmentTitle: assignment.title,
      redoTaskTitle: targetTask.title,
      itemCount: targetTask.items.length,
      scoreCorrect: effectiveSubmission.score_correct,
      scoreTotal: effectiveSubmission.score_total,
      dueAt: targetTask.due_at ?? null,
      hubUrl: buildStudentHubLink(),
      shuffleOptions: targetTask.shuffle_options,
    });
    try {
      await navigator.clipboard?.writeText(msg);
      onNotify(`Đã copy tin nhắn Zalo nhắc ${student.name} làm lại "${targetTask.title}"!`);
    } catch {
      setZaloModalOpen(true);
    }
  };

  const handleQuickAssignRedo = async (targetRows?: AnalyzedAnswerRow[]) => {
    const chosenRows = targetRows ?? selectedRedoRows;
    if (assigningQuickRedo || chosenRows.length === 0) return;
    setAssigningQuickRedo(true);
    try {
      const selectedErrors = chosenRows.map(toErrorRecord);
      const items = buildTargetedRedoItemsFromErrors({
        selectedErrors,
        allAssignments: allAssignments && allAssignments.length > 0 ? allAssignments : [assignment],
        allQuestions: workspaceQuestions && workspaceQuestions.length > 0 ? workspaceQuestions : questions,
      });
      const redoTitle = `Làm lại ${items.length} câu · ${assignment.title} — ${student.name}`;
      const created = await errorRedoService.createTask({
        teacherId,
        studentId: student.id,
        title: redoTitle,
        track: assignment.track,
        shuffleOptions: true,
        requireEvidence: false,
        items,
      });
      recordErrorInterventions(
        student.id,
        items.map((it) => it.error_bank_id),
        items.map((it) => it.question_id).filter((x): x is string => Boolean(x)),
        {
          kind: 'targeted_redo',
          title: created.title,
          assignedAt: created.created_at,
        }
      );
      setLocalCreatedRedoTasks((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);

      const msg = buildQuickRedoZaloMessage({
        studentName: student.name,
        studentPin: student.pin_code,
        assignmentTitle: assignment.title,
        redoTaskTitle: created.title,
        itemCount: items.length,
        scoreCorrect: effectiveSubmission.score_correct,
        scoreTotal: effectiveSubmission.score_total,
        hubUrl: buildStudentHubLink(),
        shuffleOptions: true,
      });
      setCreatedRedoCopyMsg(msg);
      if (onQuickAssignRedoAndAdvance) {
        await onQuickAssignRedoAndAdvance({ created, advance: false });
      }
      onNotify(`✓ Đã giao "${created.title}" (${items.length} câu) cho ${student.name}.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể giao bài sửa lỗi.'
      );
    } finally {
      setAssigningQuickRedo(false);
    }
  };

  const zaloText = useMemo(
    () =>
      buildZaloReportText({
        student,
        assignment,
        submission,
        diagnostics,
        checkpoints,
      }),
    [student, assignment, submission, diagnostics, checkpoints]
  );

  const handleCopyZalo = () => {
    navigator.clipboard
      ?.writeText(zaloText)
      .then(() => {
        onNotify('Đã sao chép báo cáo Zalo vào clipboard!');
        setZaloModalOpen(false);
      })
      .catch(() => {
        setZaloModalOpen(true);
      });
  };

  const pct =
    effectiveSubmission.score_total > 0
      ? Math.round((effectiveSubmission.score_correct / effectiveSubmission.score_total) * 100)
      : 0;

  const wrongCount = Math.max(0, effectiveSubmission.score_total - effectiveSubmission.score_correct);
  const switchedCount = diagnostics.redFlags.switchedCorrectToWrongRows.length;
  const isListeningOnly = diagnostics.examSkillScope === 'listening_only';

  const priorComparison = useMemo(() => {
    const others = studentAllSubmissions.filter(
      (s) => s.id !== submission.id && s.score_total > 0
    );
    if (others.length === 0) return null;
    const avgPct = Math.round(
      others.reduce((sum, s) => sum + (s.score_correct / s.score_total) * 100, 0) /
        others.length
    );
    return {
      priorCount: others.length,
      avgPct,
      deltaPct: pct - avgPct,
    };
  }, [studentAllSubmissions, submission.id, pct]);

  const topListeningTrap = diagnostics.listeningTrapBreakdown[0] ?? null;
  const scaledLabel = formatScaledScoreLabel({
    track: assignment.track,
    score_scale_type: effectiveSubmission.score_scale_type,
    scaled_score: effectiveSubmission.scaled_score,
    score_correct: effectiveSubmission.score_correct,
    score_total: effectiveSubmission.score_total,
  });
  const outcomeBreakdown = formatExamOutcomeBreakdown(wrongCount, luckyCorrectCount);

  const examTabs = [
    {
      id: 'review' as const,
      label: 'Chữa bài',
      icon: BookCheck,
      badge: wrongCount > 0 ? `${wrongCount} sai` : 'Đủ điểm',
    },
    {
      id: 'summary' as const,
      label: 'Kết quả',
      icon: Target,
      badge: `${effectiveSubmission.score_correct}/${effectiveSubmission.score_total}`,
    },
    {
      id: 'analytics' as const,
      label: 'Phân tích',
      icon: BarChart3,
      badge:
        diagnostics.redFlags.switchedCorrectToWrongRows.length +
          diagnostics.redFlags.luckyGuessCorrectRows.length +
          diagnostics.redFlags.tabSwitchCount >
        0
          ? `${diagnostics.redFlags.switchedCorrectToWrongRows.length + diagnostics.redFlags.luckyGuessCorrectRows.length + diagnostics.redFlags.tabSwitchCount}`
          : null,
    },
  ];

  const handleExamTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    const curIdx = examTabs.findIndex((t) => t.id === activeExamTab);
    let nextIdx = curIdx;
    if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = examTabs.length - 1;
    else if (e.key === 'ArrowRight') nextIdx = (curIdx + 1) % examTabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (curIdx - 1 + examTabs.length) % examTabs.length;
    const nextTab = examTabs[nextIdx];
    setActiveExamTab(nextTab.id);
    window.requestAnimationFrame(() => {
      document.getElementById(`exam-tab-${nextTab.id}`)?.focus();
    });
  };

  return (
    <div className="min-w-0 space-y-3">
      {/* Compact Zero-Overflow Header & Separated Actions */}
      <div className="no-print min-w-0 bg-white border border-[var(--fc-ui-divider)] rounded-2xl px-3.5 sm:px-5 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-2.5 overflow-hidden">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
          {!embedded ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 text-xs font-semibold text-fc-text bg-fc-workspace rounded-xl hover:bg-fc-divider transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hộp thư</span>
            </button>
          ) : null}
          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <h1 className="min-w-0 max-w-full text-sm sm:text-base font-bold text-[var(--fc-ui-text)] break-words sm:truncate">
                {student.name} — {assignment.title}
              </h1>
              {isTestStudentAccount(student) ? (
                <span className="px-1.5 py-0.5 rounded bg-fc-selected text-fc-pressed border border-fc-selected-border text-[10px] font-bold">
                  TEST
                </span>
              ) : null}
              {scaledLabel ? (
                <span className="px-2 py-0.5 rounded-md bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] text-[11px] font-bold tabular-nums">
                  {scaledLabel}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-[var(--fc-ui-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 tabular-nums">
              <span className="font-semibold text-[var(--fc-ui-text)]">
                {effectiveSubmission.score_correct}/{effectiveSubmission.score_total} ({pct}%)
              </span>
              <span>·</span>
              <span className={wrongCount > 0 ? 'font-semibold text-[var(--fc-study-error)]' : ''}>
                {outcomeBreakdown}
              </span>
              {studentClassNames.length > 0 ? (
                <>
                  <span>·</span>
                  <span>{studentClassNames.join(', ')}</span>
                </>
              ) : null}
              <span>·</span>
              <span>{formatDateVi(submission.submitted_at)}</span>
            </p>
          </div>
        </div>

        {/* Clean 3-control toolbar on desktop (hidden on < sm; mobile uses fixed bottom bar) */}
        <div
          data-testid="exam-header-toolbar"
          className="hidden sm:flex flex-wrap items-center gap-2 shrink-0 max-w-full"
        >
          {onMarkReviewed ? (
            isReviewed ? (
              <span className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-xs font-bold text-[var(--fc-study-success-ink)]">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Đã duyệt</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={markingReviewed || assigningQuickRedo}
                data-testid="exam-approve-cta"
                onClick={async () => {
                  setMarkingReviewed(true);
                  try {
                    await onMarkReviewed(Boolean(allowReviewNext));
                  } finally {
                    setMarkingReviewed(false);
                  }
                }}
                className="inline-flex min-h-11 items-center gap-1.5 px-4 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-60 text-white text-xs font-bold shadow-2xs transition-colors whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {markingReviewed
                    ? 'Đang lưu...'
                    : allowReviewNext
                      ? 'Duyệt → Bài tiếp'
                      : 'Đánh dấu Đã duyệt'}
                </span>
              </button>
            )
          ) : null}

          {hasAnyUnassignedRedoCandidate ? (
            <button
              type="button"
              disabled={assigningQuickRedo}
              data-testid="exam-open-redo-modal"
              onClick={openRedoSelectorModal}
              className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-xl border border-[var(--fc-study-control)] bg-white hover:bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-text)] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Giao bài sửa lỗi</span>
            </button>
          ) : pendingRedoTaskForSubmission ? (
            <button
              type="button"
              onClick={() => void handleCopyPendingRedoZalo()}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] text-xs font-semibold whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Đã giao ({alreadyPendingCount}) · Zalo</span>
            </button>
          ) : null}

          <div className="relative" ref={moreMenuRef}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              onClick={() => setMoreMenuOpen((v) => !v)}
              className="inline-flex min-h-11 items-center gap-1 px-3 rounded-xl border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-text)] text-xs font-semibold whitespace-nowrap"
            >
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
              <span>Thêm</span>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            {moreMenuOpen ? (
              <div
                role="menu"
                aria-label="Thao tác bổ sung bài thi"
                className="fc-popover absolute right-0 top-full z-30 mt-1.5 w-64 max-w-[calc(100vw-2rem)] p-1.5 space-y-0.5"
              >
                {onMarkReviewed && !isReviewed && allowReviewNext ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      setMoreMenuOpen(false);
                      setMarkingReviewed(true);
                      try {
                        await onMarkReviewed(false);
                      } finally {
                        setMarkingReviewed(false);
                      }
                    }}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[var(--fc-study-success)] shrink-0" aria-hidden="true" />
                    <span>Chỉ đánh dấu Đã duyệt (ở lại)</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setZaloModalOpen(true);
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                >
                  <MessageSquareShare className="w-4 h-4 text-[var(--fc-study-success)] shrink-0" aria-hidden="true" />
                  <span>Sao chép báo cáo Zalo</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    window.print();
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                >
                  <Printer className="w-4 h-4 text-[var(--fc-ui-muted)] shrink-0" aria-hidden="true" />
                  <span>Xuất PDF / In báo cáo</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    exportSubmissionCsv(student, assignment, diagnostics.rows);
                    onNotify('Đã tải file CSV (mở chuẩn tiếng Việt trên Excel).');
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                >
                  <FileSpreadsheet className="w-4 h-4 text-[var(--fc-ui-muted)] shrink-0" aria-hidden="true" />
                  <span>Xuất CSV / Excel</span>
                </button>
                {onOpenErrorBankForStudent && wrongCount > 0 ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onOpenErrorBankForStudent(student.id, wrongQuestionIds);
                    }}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                  >
                    <Target className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" aria-hidden="true" />
                    <span>Mở Kho Câu yếu ({wrongQuestionIds.length} câu)</span>
                  </button>
                ) : null}

                <div className="my-1 border-t border-[var(--fc-ui-divider)]" role="separator" />
                <div className="px-3 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                  Quản trị đề gốc
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setKeyAuditModalOpen(true);
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]/60"
                >
                  <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Rà soát đáp án gốc của đề…</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* 3-Tab Navigation: Chữa bài (default) | Kết quả | Phân tích */}
      <div
        role="tablist"
        aria-label="Khu vực chấm bài thi"
        onKeyDown={handleExamTabKeyDown}
        className="no-print flex items-center gap-1 overflow-x-auto border-b border-[var(--fc-ui-divider)]"
      >
        {examTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeExamTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`exam-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => setActiveExamTab(tab.id)}
              className={`relative inline-flex min-h-11 shrink-0 items-center gap-1.5 px-3.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'text-[var(--fc-study-primary)] border-b-2 border-[var(--fc-study-primary)] -mb-px'
                  : 'text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)] border-b-2 border-transparent -mb-px'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.badge ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                    active
                      ? 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                      : 'bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)]'
                  }`}
                >
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Print-Only Formal Header */}
      <div className="hidden print-only border-b border-fc-control pb-3 mb-4">
        <h1 className="text-lg font-bold">BÁO CÁO CHẨN ĐOÁN BÀI LÀM · FLUENCY COACH</h1>
        <p className="text-xs text-fc-muted mt-1">
          Học sinh: {student.name} (Mục tiêu {student.target_score}) • Bài: {assignment.title} •
          Ngày nộp: {formatDateVi(submission.submitted_at)}
        </p>
      </div>

      {/* TAB 2: KẾT QUẢ (Summary Metrics) */}
      <div
        role="tabpanel"
        aria-labelledby="exam-tab-summary"
        hidden={activeExamTab !== 'summary'}
        className="space-y-4"
      >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 print-break-inside-avoid">
        {/* KPI 1: Điểm số bài làm + So sánh phong độ TB */}
        <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-fc-muted uppercase tracking-wider">
            Điểm số bài làm
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-[var(--fc-ui-text)] tabular-nums">
              {effectiveSubmission.score_correct}/{effectiveSubmission.score_total}
            </span>
            <span className="text-sm font-bold text-[var(--fc-study-primary)] tabular-nums">
              {pct}%
            </span>
            {(() => {
              const scaledLbl = formatScaledScoreLabel({
                track: assignment.track,
                score_scale_type: effectiveSubmission.score_scale_type,
                scaled_score: effectiveSubmission.scaled_score,
                score_correct: effectiveSubmission.score_correct,
                score_total: effectiveSubmission.score_total,
              });
              return scaledLbl ? (
                <span className="ml-auto px-2.5 py-1 rounded-lg bg-[var(--fc-study-primary)] text-white text-xs font-extrabold tabular-nums">
                  {scaledLbl}
                </span>
              ) : null;
            })()}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--fc-study-success-ink)] tabular-nums">
              Đúng {effectiveSubmission.score_correct}
            </span>
            <span className="text-fc-selected-border">·</span>
            <span className="font-semibold text-[var(--fc-study-error)] tabular-nums">
              Sai {wrongCount}
            </span>
          </div>
          <div className="text-xs text-fc-muted mt-1.5 tabular-nums">
            {priorComparison ? (
              <span>
                Phong độ TB của {student.name}:{' '}
                <strong className="text-fc-text">{priorComparison.avgPct}%</strong>{' '}
                <span
                  className={
                    priorComparison.deltaPct > 0
                      ? 'font-bold text-[var(--fc-study-success)]'
                      : priorComparison.deltaPct < 0
                      ? 'font-bold text-[var(--fc-study-error)]'
                      : 'font-semibold text-fc-muted'
                  }
                >
                  (Bài này {priorComparison.deltaPct >= 0 ? '+' : ''}
                  {priorComparison.deltaPct}%)
                </span>
              </span>
            ) : (
              <span>Bài đầu tiên trong hệ học · Làm mốc theo dõi tiến độ</span>
            )}
          </div>
        </div>

        {/* KPI 2: Tỷ lệ chính xác từng Part / dạng bài */}
        <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-fc-muted uppercase tracking-wider">
            {submission.section_breakdown &&
            Object.keys(submission.section_breakdown).length > 0 &&
            (assignment.track === 'ielts' || assignment.track === 'thptqg')
              ? 'Tỷ lệ chính xác từng dạng bài'
              : 'Tỷ lệ chính xác từng Part'}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {submission.section_breakdown &&
            Object.keys(submission.section_breakdown).length > 0 &&
            (assignment.track === 'ielts' || assignment.track === 'thptqg')
              ? Object.entries(submission.section_breakdown).map(([fmtKey, stat]) => {
                  const meta =
                    QUESTION_FORMAT_META[
                      fmtKey as keyof typeof QUESTION_FORMAT_META
                    ];
                  const fmtPct =
                    stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
                  return (
                    <div
                      key={fmtKey}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs tabular-nums ${
                        fmtPct >= 75
                          ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)]'
                          : fmtPct >= 50
                          ? 'bg-[var(--fc-study-pending-bg)] border-[var(--fc-study-pending)]/25 text-[var(--fc-study-pending)]'
                          : 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)]'
                      }`}
                    >
                      <span className="font-bold">{meta?.shortLabel ?? fmtKey}:</span>{' '}
                      {stat.correct}/{stat.total} ({fmtPct}%)
                    </div>
                  );
                })
              : diagnostics.partAccuracy.map((p) => (
                  <div
                    key={p.part}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs tabular-nums ${
                      p.percent >= 75
                        ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)]'
                        : p.percent >= 50
                          ? 'bg-[var(--fc-study-pending-bg)] border-[var(--fc-study-pending)]/25 text-[var(--fc-study-pending)]'
                          : 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)]'
                    }`}
                  >
                    <span className="font-bold">{p.label}:</span> {p.correct}/{p.total} ({p.percent}%)
                  </div>
                ))}
          </div>
        </div>

        {/* KPI 3: Thích ứng theo kỹ năng (Nghe: Tâm lý & Điểm nghẽn; Đọc: Nhịp độ thực tế vs Mục tiêu) */}
        {isListeningOnly ? (
          <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-4 shadow-2xs">
            <div className="text-[11px] font-bold text-fc-muted uppercase tracking-wider">
              Tâm lý & Điểm nghẽn Nghe hiểu
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-2">
              <span className="text-2xl font-bold text-[var(--fc-ui-text)] tabular-nums">
                {wrongCount} câu sai
              </span>
              {switchedCount > 0 ? (
                <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)] text-xs font-bold tabular-nums">
                  {switchedCount} đổi Đúng → Sai
                </span>
              ) : null}
            </div>
            <div className="mt-2 text-xs text-fc-muted">
              {topListeningTrap ? (
                <span>
                  Bẫy chính:{' '}
                  <strong className="text-[var(--fc-study-primary)]">
                    {topListeningTrap.label}
                  </strong>{' '}
                  <span className="text-fc-muted tabular-nums">
                    ({topListeningTrap.count} câu)
                  </span>
                </span>
              ) : (
                <span className="text-[var(--fc-study-success-ink)] font-semibold">
                  Không phát hiện bẫy nghe nổi bật
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-4 shadow-2xs">
            <div className="text-[11px] font-bold text-fc-muted uppercase tracking-wider">
              {diagnostics.examSkillScope === 'mixed'
                ? 'Thời gian Đọc vs Mục tiêu'
                : 'Thời gian thực tế vs Mục tiêu'}
            </div>
            {(() => {
              const actualSec =
                diagnostics.examSkillScope === 'mixed' &&
                diagnostics.readingTotalActualSeconds > 0
                  ? diagnostics.readingTotalActualSeconds
                  : submission.total_seconds;
              const targetSec =
                diagnostics.readingTotalTargetSeconds > 0
                  ? diagnostics.readingTotalTargetSeconds
                  : assignment.time_limit_minutes * 60;
              const overSec = actualSec - targetSec;
              return (
                <>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-[var(--fc-ui-text)] tabular-nums">
                      {formatSmartDuration(actualSec)}
                    </span>
                  </div>
                  <div className="mt-2 text-xs tabular-nums">
                    {overSec > 0 ? (
                      <span className="text-[var(--fc-study-error)] font-semibold">
                        Vượt chuẩn {formatSmartDuration(targetSec)} (+
                        {formatSmartDuration(overSec)})
                      </span>
                    ) : (
                      <span className="text-[var(--fc-study-success-ink)] font-semibold">
                        Đạt chuẩn co giãn {formatSmartDuration(targetSec)}
                      </span>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </div>
      </div>

      {/* TAB 3: PHÂN TÍCH (Red Flags + Adaptive Analytics Charts) */}
      <div
        role="tabpanel"
        aria-labelledby="exam-tab-analytics"
        hidden={activeExamTab !== 'analytics'}
        className="space-y-4"
      >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 print-break-inside-avoid">
        {/* Red Flags (5 cols) — chỉ hiển thị cảnh báo thực sự phát sinh + thu gọn các chỉ số an toàn */}
        <div className="lg:col-span-5 bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-5 shadow-2xs flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[var(--fc-ui-text)]">
                  Cảnh báo Hành vi & Lỗ hổng (Red Flags)
                </h2>
                <p className="text-xs text-fc-muted">
                  Chỉ nổi bật các bất thường có thật — bấm thẻ câu để nhảy tới ngay
                </p>
              </div>
            </div>

            {(() => {
              const activeFlags: React.ReactNode[] = [];

              if (diagnostics.redFlags.switchedCorrectToWrongRows.length > 0) {
                activeFlags.push(
                  <div
                    key="switched"
                    className="p-3 rounded-xl border bg-[var(--fc-study-error-bg)]/70 border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)] space-y-1.5"
                  >
                    <div className="font-bold flex items-center justify-between text-xs">
                      <span>Đổi đáp án từ Đúng → Sai</span>
                      <span className="tabular-nums text-[var(--fc-study-error)]">
                        {diagnostics.redFlags.switchedCorrectToWrongRows.length} câu
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {diagnostics.redFlags.switchedCorrectToWrongRows.map((r) => (
                        <button
                          key={r.question.id}
                          type="button"
                          onClick={() => jumpToQuestion(r.question.id)}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-[var(--fc-study-error)]/35 text-[11px] font-bold text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)] transition-colors cursor-pointer tabular-nums"
                        >
                          Câu {r.question.order_index}: {r.answer.initial_option} →{' '}
                          {r.answer.selected_option ?? 'Bỏ trống'}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }

              if (diagnostics.redFlags.unansweredRows.length > 0) {
                activeFlags.push(
                  <div
                    key="unanswered"
                    className="p-3 rounded-xl border bg-[var(--fc-study-error-bg)]/70 border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)] space-y-1.5"
                  >
                    <div className="font-bold flex items-center justify-between text-xs">
                      <span>Câu bỏ trống chưa chọn đáp án</span>
                      <span className="tabular-nums text-[var(--fc-study-error)]">
                        {diagnostics.redFlags.unansweredRows.length} câu
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {diagnostics.redFlags.unansweredRows.map((r) => (
                        <button
                          key={r.question.id}
                          type="button"
                          onClick={() => jumpToQuestion(r.question.id)}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-[var(--fc-study-error)]/35 text-[11px] font-bold text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)] transition-colors cursor-pointer tabular-nums"
                        >
                          Câu {r.question.order_index}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }

              if (diagnostics.redFlags.maxWrongStreak.length >= 3) {
                const firstRow = diagnostics.redFlags.maxWrongStreak.rows[0];
                const lastRow =
                  diagnostics.redFlags.maxWrongStreak.rows[
                    diagnostics.redFlags.maxWrongStreak.rows.length - 1
                  ];
                activeFlags.push(
                  <div
                    key="streak"
                    className="p-3 rounded-xl border bg-[var(--fc-study-pending-bg)]/80 border-[var(--fc-study-pending)]/25 text-[var(--fc-study-pending)] space-y-1.5"
                  >
                    <div className="font-bold flex items-center justify-between text-xs">
                      <span>Chuỗi câu sai liên tiếp (Mất tập trung)</span>
                      <span className="tabular-nums text-[var(--fc-study-pending)]">
                        {diagnostics.redFlags.maxWrongStreak.length} câu liền
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-[var(--fc-study-pending)]">
                        Đoạn Câu {firstRow?.question.order_index}–
                        {lastRow?.question.order_index}:
                      </span>
                      {diagnostics.redFlags.maxWrongStreak.rows.map((r) => (
                        <button
                          key={r.question.id}
                          type="button"
                          onClick={() => jumpToQuestion(r.question.id)}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-[var(--fc-study-pending)]/30 text-[11px] font-bold text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)] transition-colors cursor-pointer tabular-nums"
                        >
                          Câu {r.question.order_index}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }

              if (diagnostics.redFlags.luckyGuessCorrectRows.length > 0) {
                activeFlags.push(
                  <div
                    key="lucky"
                    className="p-3 rounded-xl border bg-[var(--fc-study-pending-bg)]/80 border-[var(--fc-study-pending)]/25 text-[var(--fc-study-pending)] space-y-1.5"
                  >
                    <div className="font-bold flex items-center justify-between text-xs">
                      <span>Đúng nhưng tích &ldquo;Khoanh đại&rdquo;</span>
                      <span className="tabular-nums text-[var(--fc-study-pending)]">
                        {diagnostics.redFlags.luckyGuessCorrectRows.length} câu
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {diagnostics.redFlags.luckyGuessCorrectRows.map((r) => (
                        <button
                          key={r.question.id}
                          type="button"
                          onClick={() => jumpToQuestion(r.question.id)}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-[var(--fc-study-pending)]/30 text-[11px] font-bold text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)] transition-colors cursor-pointer tabular-nums"
                        >
                          Câu {r.question.order_index}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }

              if (diagnostics.redFlags.tabSwitchCount > 0) {
                activeFlags.push(
                  <div
                    key="tabswitch"
                    className="p-3 rounded-xl border bg-[var(--fc-study-error-bg)]/70 border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)] flex items-center justify-between text-xs"
                  >
                    <span className="font-bold">Rời màn hình / Chuyển tab</span>
                    <span className="font-bold tabular-nums text-[var(--fc-study-error)]">
                      {diagnostics.redFlags.tabSwitchCount} lần
                    </span>
                  </div>
                );
              }

              if (
                diagnostics.hasReading &&
                (diagnostics.redFlags.readingSlowRows.length > 0 ||
                  diagnostics.redFlags.readingRushedRows.length > 0)
              ) {
                activeFlags.push(
                  <div
                    key="reading-pace"
                    className="p-3 rounded-xl border bg-[var(--fc-study-error-bg)]/70 border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)] space-y-1.5"
                  >
                    <div className="font-bold flex items-center justify-between text-xs">
                      <span>Nhịp độ Đọc bất thường (Chậm / Khoanh vội)</span>
                      <span className="tabular-nums text-[var(--fc-study-error)]">
                        {diagnostics.redFlags.readingSlowRows.length +
                          diagnostics.redFlags.readingRushedRows.length}{' '}
                        câu
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {diagnostics.redFlags.readingSlowRows.map((r) => (
                        <button
                          key={`slow-${r.question.id}`}
                          type="button"
                          onClick={() => jumpToQuestion(r.question.id)}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-[var(--fc-study-error)]/35 text-[11px] font-bold text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)] transition-colors cursor-pointer tabular-nums"
                        >
                          Câu {r.question.order_index} ({r.answer.time_spent_seconds}s · Chậm)
                        </button>
                      ))}
                      {diagnostics.redFlags.readingRushedRows.map((r) => (
                        <button
                          key={`rush-${r.question.id}`}
                          type="button"
                          onClick={() => jumpToQuestion(r.question.id)}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-[var(--fc-study-pending)]/30 text-[11px] font-bold text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)] transition-colors cursor-pointer tabular-nums"
                        >
                          Câu {r.question.order_index} ({r.answer.time_spent_seconds}s · Vội)
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }

              if (activeFlags.length === 0) {
                return (
                  <div className="rounded-xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]/70 px-3.5 py-4 text-xs font-medium text-[var(--fc-study-success-ink)] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[var(--fc-study-success)] shrink-0" />
                    <span>
                      Không phát hiện dấu hiệu làm bài bất thường (không đổi sai, không khoanh đại, không chuyển tab).
                    </span>
                  </div>
                );
              }

              return <div className="space-y-2.5 text-xs">{activeFlags}</div>;
            })()}
          </div>

          {/* 1 dòng xác nhận các chỉ số an toàn bằng 0 */}
          {(() => {
            const safeParts: string[] = [];
            if (diagnostics.redFlags.tabSwitchCount === 0) safeParts.push('0 lần chuyển tab');
            if (diagnostics.redFlags.unansweredRows.length === 0) safeParts.push('0 câu bỏ trống');
            if (diagnostics.redFlags.switchedCorrectToWrongRows.length === 0)
              safeParts.push('0 đổi Đúng → Sai');
            if (diagnostics.redFlags.luckyGuessCorrectRows.length === 0)
              safeParts.push('0 câu khoanh đại');
            if (safeParts.length === 0) return null;
            return (
              <div className="pt-2 border-t border-fc-divider flex items-center gap-1.5 text-[11px] font-medium text-[var(--fc-study-success-ink)]">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Làm bài nghiêm túc: {safeParts.join(' · ')}</span>
              </div>
            );
          })()}
        </div>

        {/* Right 7 cols: Adaptive Analytics (Listening Trap Map vs Scaled Reading Time-Log) */}
        <AdaptiveSubmissionAnalytics
          diagnostics={diagnostics}
          selectedTrapKey={selectedTrapKey}
          onSelectTrap={setSelectedTrapKey}
          examTrack={assignment.track}
        />
      </div>

      {/* Navigation Bridge Card: Send teacher straight to Error Bank for diagnosis & remediation */}
      {wrongCount > 0 ? (
        <div className="no-print rounded-2xl bg-[var(--fc-study-selected)]/60 border border-[var(--fc-study-selected-border)] p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--fc-study-primary)] text-white flex items-center justify-center shrink-0">
              <Target className="w-4 h-4" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-bold text-[var(--fc-ui-text)]">
                Học sinh có <span className="text-[var(--fc-study-error)]">{outcomeBreakdown}</span>
              </div>
              <p className="text-xs text-fc-muted leading-relaxed">
                Gắn nhãn lỗi chuyên sâu, dán Audio Script và kê đơn bài tập bổ sung tập trung tại Kho Câu yếu của <strong>{student.name}</strong>.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hasAnyUnassignedRedoCandidate ? (
              <button
                type="button"
                disabled={assigningQuickRedo}
                onClick={openRedoSelectorModal}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3.5 rounded-xl bg-white hover:bg-[var(--fc-ui-workspace)] border border-[var(--fc-study-primary)]/45 text-[var(--fc-study-primary)] text-xs font-bold transition-colors disabled:opacity-60"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Giao bài sửa lỗi</span>
              </button>
            ) : pendingRedoTaskForSubmission ? (
              <button
                type="button"
                onClick={() => void handleCopyPendingRedoZalo()}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3.5 rounded-xl bg-white hover:bg-[var(--fc-ui-workspace)] border border-[var(--fc-study-primary)]/45 text-[var(--fc-study-primary)] text-xs font-bold transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Đã giao ({alreadyPendingCount}) · Copy Zalo</span>
              </button>
            ) : null}
            {onOpenErrorBankForStudent ? (
              <button
                type="button"
                onClick={() => onOpenErrorBankForStudent(student.id, wrongQuestionIds)}
                className="inline-flex min-h-11 items-center justify-center gap-2 px-4 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold shadow-2xs transition-colors"
              >
                <span>Mở Kho Câu yếu ({wrongQuestionIds.length} câu)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      </div>

      {/* TAB 1 (DEFAULT): CHỮA BÀI — Answers immediately visible */}
      <div
        role="tabpanel"
        aria-labelledby="exam-tab-review"
        hidden={activeExamTab !== 'review'}
        className="space-y-3"
      >
      <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <p className="text-xs sm:text-sm font-semibold text-[var(--fc-ui-text)] tabular-nums">
            {effectiveSubmission.score_correct}/{effectiveSubmission.score_total} ({pct}%)
            <span className="mx-1.5 text-[var(--fc-ui-muted)]">·</span>
            <span className={wrongCount > 0 ? 'text-[var(--fc-study-error)]' : 'text-[var(--fc-study-success-ink)]'}>
              {outcomeBreakdown}
            </span>
          </p>

          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap bg-fc-workspace p-0.5 rounded-xl border border-[var(--fc-ui-divider)] gap-0.5">
              {(
                [
                  { id: 'all', label: `Tất cả (${diagnostics.rows.length})` },
                  { id: 'wrong', label: `Sai (${wrongCount})` },
                  ...(luckyCorrectCount > 0
                    ? [{ id: 'lucky' as const, label: `Đúng chưa chắc (${luckyCorrectCount})` }]
                    : []),
                  ...(switchedCount > 0
                    ? [{ id: 'switched' as const, label: `Đổi Đúng → Sai (${switchedCount})` }]
                    : []),
                  {
                    id: 'correct',
                    label: `Đúng (${diagnostics.rows.length - wrongCount})`,
                  },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setTableFilter(pill.id)}
                  className={`min-h-9 px-2.5 rounded-lg text-xs font-semibold transition-all tabular-nums ${
                    tableFilter === pill.id
                      ? 'bg-white text-[var(--fc-ui-text)] shadow-2xs'
                      : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {activeTrapBucket ? (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-xs text-[var(--fc-ui-text)]">
            <span>
              Đang lọc theo bẫy:{' '}
              <strong>{activeTrapBucket.label}</strong> ({visibleRows.length} câu hiển thị)
            </span>
            <button
              type="button"
              onClick={() => setSelectedTrapKey(null)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] font-semibold hover:bg-[var(--fc-study-selected)]"
            >
              <X className="w-3 h-3" />
              <span>Bỏ lọc bẫy</span>
            </button>
          </div>
        ) : null}

        <HighlightVocabContainer
          enabled={Boolean(onSaveVocabCard)}
          paraphraseEvidence={{ sourceModule: 'submission', studentId: student.id, track: 'toeic' }}
          onRequestQuickAdd={(draft) => setQuickVocabDraft(draft)}
          className="space-y-3"
        >
          {visibleRows.length === 0 ? (
            <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-4 py-8 text-center text-xs text-fc-muted">
              Không có câu nào khớp bộ lọc hiện tại.{' '}
              <button
                type="button"
                onClick={() => {
                  setTableFilter('all');
                  setSelectedTrapKey(null);
                }}
                className="font-bold text-[var(--fc-study-primary)] hover:underline ml-1"
              >
                Xem tất cả {diagnostics.rows.length} câu
              </button>
            </div>
          ) : null}
          {visibleRows.map((row) => {
            const q = row.question;
            const a = row.answer;
            const eb = row.errorItem;
            const isHighlighted = highlightedQuestionId === q.id;

            return (
              <div
                key={q.id}
                id={`question-card-${q.id}`}
                data-vocab-source={q.source_label}
                className={`scroll-mt-20 p-4 rounded-xl border space-y-3 print-break-inside-avoid transition-all duration-300 ${
                  isHighlighted
                    ? 'ring-2 ring-fc-primary ring-offset-2 border-fc-primary bg-[var(--fc-study-selected)]/35'
                    : !a.is_correct
                    ? 'border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)]/25'
                    : a.is_lucky_guess
                    ? 'border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)]/25'
                    : 'border-[var(--fc-ui-divider)] bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 text-xs font-bold bg-fc-rail text-white rounded tabular-nums">
                      Câu {q.order_index} • Part {q.part}
                    </span>
                    <span className="text-xs font-semibold text-fc-text">{q.source_label}</span>

                    {(() => {
                      const stuDisplay =
                        a.text_answer?.trim() ||
                        (a.multi_selected_options && a.multi_selected_options.length > 0
                          ? a.multi_selected_options.join(', ')
                          : a.selected_option) ||
                        '—';
                      const corDisplay =
                        q.accepted_answers && q.accepted_answers.length > 0
                          ? q.accepted_answers.join(' / ')
                          : q.correct_option;
                      return !a.is_correct ? (
                        <span className="px-2 py-0.5 text-[11px] font-bold bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] rounded-full">
                          Sai: Trả lời &ldquo;{stuDisplay}&rdquo; (Đúng: {corDisplay})
                        </span>
                      ) : a.is_lucky_guess ? (
                        <span className="px-2 py-0.5 text-[11px] font-bold bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] rounded-full inline-flex items-center gap-1">
                          <Flag className="w-3 h-3" /> Đúng do Khoanh đại ({corDisplay})
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-[11px] font-bold bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] rounded-full">
                          Đúng ({stuDisplay})
                        </span>
                      );
                    })()}

                    {eb ? (
                      <span className="px-2 py-0.5 text-[11px] font-semibold bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] rounded-full">
                        Đã gom vào Kho Câu yếu
                      </span>
                    ) : null}
                  </div>

                  {/* Telemetry badges — ẨN hoàn toàn giây làm bài cho Listening (Part <= 4) */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {q.part >= 5 && a.time_spent_seconds > 0 ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold tabular-nums ${
                          row.isReadingSlow || row.isReadingRushed
                            ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]'
                            : 'bg-fc-workspace text-fc-text'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {a.time_spent_seconds}s
                      </span>
                    ) : null}

                    {a.answer_change_count > 0 ? (
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          row.switchedCorrectToWrong
                            ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]'
                            : 'bg-fc-workspace text-fc-text'
                        }`}
                      >
                        Đổi {a.answer_change_count} lần ({a.initial_option} → {a.selected_option})
                      </span>
                    ) : null}

                    {q.part <= 4 && a.audio_replay_count > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-fc-selected text-fc-hover font-semibold tabular-nums">
                        <Volume2 className="w-3 h-3" /> Nghe lại {a.audio_replay_count}x
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Read-only Question Stem + Options A-D/A-C + Answer Key Audit Only */}
                {(() => {
                  const groupMates =
                    q.part <= 4
                      ? effectiveQuestions.filter(
                          (m) =>
                            (Boolean(q.group_id) && m.group_id === q.group_id) ||
                            (Boolean(q.audio_url) && m.audio_url === q.audio_url)
                        )
                      : undefined;
                  const resolved =
                    q.part <= 4
                      ? resolveListeningScript(q, groupMates)
                      : { script: '', source: 'none' as const };
                  return (
                    <GradingQuestionOptionsPanel
                      paraphraseSource="submission"
                      paraphraseStudentId={student.id}
                      part={q.part}
                      questionFormat={q.question_format}
                      questionText={q.question_text}
                      customQuestionNode={
                        <ChunkedTextRenderer
                          text={q.question_text}
                      questionId={q.id}
                          targetField="question_text"
                          highlights={q.chunk_highlights ?? []}
                          canEdit={false}
                          className="text-sm sm:text-[15px] font-semibold text-[var(--fc-ui-text)]"
                        />
                      }
                      options={q.options}
                      correctOption={q.correct_option}
                      acceptedAnswers={q.accepted_answers}
                      selectedOption={a.selected_option}
                      textAnswer={a.text_answer}
                      multiSelectedOptions={a.multi_selected_options}
                      initialOption={a.initial_option}
                      answerChangeCount={a.answer_change_count}
                      isCorrect={a.is_correct}
                      audioUrl={q.audio_url}
                      audioScript={q.audio_script}
                      resolvedScript={resolved.script}
                      passageText={q.passage_text}
                      explanation={q.explanation}
                      evidenceSentence={q.evidence_sentence}
                      diagnosticEvidence={null}
                      primaryTag={null}
                      autoTagReason={null}
                      showDiagnosisCallout={false}
                      canEditScript={false}
                      canEditAudioUrl={false}
                      questionId={q.id}
                      canonicalCode={(() => {
                        const canon = extractCanonicalQuestionCode(
                          q.source_label,
                          q.question_text,
                          q.audio_url
                        );
                        return canon.fullCode ?? canon.testCode ?? null;
                      })()}
                      questionNumber={
                        extractCanonicalQuestionCode(
                          q.source_label,
                          q.question_text,
                          q.audio_url
                        ).qKey ?? q.order_index
                      }
                      onChangeCorrectOption={(newOpt) =>
                        handleChangeCorrectOption(q.id, newOpt)
                      }
                    />
                  );
                })()}
              </div>
            );
          })}
        </HighlightVocabContainer>
      </div>
      </div>

      {/* Explicit Redo Assignment Modal */}
      <Modal
        open={redoModalOpen}
        onClose={() => setRedoModalOpen(false)}
        title="Giao bài sửa lỗi"
        subtitle={`${student.name} — ${assignment.title} (${outcomeBreakdown})`}
      >
        <div className="space-y-4">
          {createdRedoCopyMsg ? (
            <div className="space-y-3">
              <div className="rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/30 p-3.5 text-sm text-[var(--fc-study-success-ink)] font-semibold">
                Đã giao bài sửa lỗi thành công cho {student.name}.
              </div>
              <textarea
                rows={6}
                readOnly
                value={createdRedoCopyMsg}
                className="w-full p-3 text-xs bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-xl font-sans leading-relaxed"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRedoModalOpen(false)}
                  className="min-h-11 px-4 text-xs font-semibold text-[var(--fc-ui-muted)] bg-white border border-[var(--fc-ui-divider)] rounded-xl"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard
                      ?.writeText(createdRedoCopyMsg)
                      .then(() => onNotify('Đã sao chép tin nhắn Zalo nhắc sửa lỗi!'));
                    setRedoModalOpen(false);
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 px-4 text-xs font-bold text-white bg-[var(--fc-study-success)] rounded-xl"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy tin nhắn Zalo</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-2" role="group" aria-label="Chọn nhóm câu giao lại">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 text-sm font-semibold text-[var(--fc-ui-text)]">
                  <input
                    type="checkbox"
                    checked={redoIncludeWrong}
                    disabled={redoCandidates.wrongRows.length === 0}
                    onChange={(e) => setRedoIncludeWrong(e.target.checked)}
                  />
                  <span>{redoCandidates.wrongRows.length} câu trả lời sai</span>
                </label>

                {redoCandidates.uncertainCorrectRows.length > 0 ? (
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 text-sm font-semibold text-[var(--fc-ui-text)]">
                    <input
                      type="checkbox"
                      checked={redoIncludeUncertain}
                      onChange={(e) => setRedoIncludeUncertain(e.target.checked)}
                    />
                    <span>{redoCandidates.uncertainCorrectRows.length} câu đúng nhưng chưa chắc chắn</span>
                  </label>
                ) : null}

                {redoCandidates.slowCorrectRows.length > 0 ? (
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 text-sm font-semibold text-[var(--fc-ui-text)]">
                    <input
                      type="checkbox"
                      checked={redoIncludeSlow}
                      onChange={(e) => setRedoIncludeSlow(e.target.checked)}
                    />
                    <span>{redoCandidates.slowCorrectRows.length} câu làm quá chậm</span>
                  </label>
                ) : null}
              </div>

              {redoPreviewOpen ? (
                <div className="max-h-56 overflow-y-auto rounded-xl border border-[var(--fc-ui-divider)] divide-y divide-[var(--fc-ui-divider)]">
                  {selectedRedoRows.length === 0 ? (
                    <p className="p-3 text-xs text-[var(--fc-ui-muted)]">Chưa chọn câu nào.</p>
                  ) : (
                    selectedRedoRows.map((row) => (
                      <label
                        key={row.question.id}
                        className="flex min-h-10 cursor-pointer items-center gap-2.5 px-3 py-2 text-xs text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                      >
                        <input
                          type="checkbox"
                          checked={!redoExcludedIds[row.question.id]}
                          onChange={(e) =>
                            setRedoExcludedIds((prev) => ({
                              ...prev,
                              [row.question.id]: !e.target.checked,
                            }))
                          }
                        />
                        <span className="font-bold tabular-nums shrink-0">
                          Câu {row.question.order_index} · Part {row.question.part}
                        </span>
                        <span className="truncate text-[var(--fc-ui-muted)]">
                          {row.question.source_label || row.question.question_text}
                        </span>
                      </label>
                    ))
                  )}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--fc-ui-divider)]">
                <button
                  type="button"
                  onClick={() => setRedoPreviewOpen((v) => !v)}
                  className="min-h-11 px-4 rounded-xl border border-[var(--fc-ui-divider)] bg-white text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                >
                  {redoPreviewOpen ? 'Ẩn xem trước' : 'Xem trước'}
                </button>
                <button
                  type="button"
                  disabled={assigningQuickRedo || selectedRedoRows.length === 0}
                  onClick={() => void handleQuickAssignRedo(selectedRedoRows)}
                  className="min-h-11 px-4 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-50 text-xs font-bold text-white"
                >
                  {assigningQuickRedo
                    ? 'Đang giao...'
                    : `Giao ${selectedRedoRows.length} câu`}
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* Zalo Preview & Copy Modal */}
      <Modal
        open={zaloModalOpen}
        onClose={() => setZaloModalOpen(false)}
        title="Báo cáo tóm tắt gửi Zalo"
        subtitle="Đoạn tin nhắn soạn sẵn gửi học sinh hoặc phụ huynh sau khi chấm bài"
      >
        <div className="space-y-4">
          <textarea
            rows={11}
            readOnly
            value={zaloText}
            className="w-full p-3.5 text-sm bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-xl font-sans leading-relaxed focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setZaloModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-fc-muted bg-white border border-[var(--fc-ui-divider)] rounded-lg hover:bg-[var(--fc-study-workspace)]"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={handleCopyZalo}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--fc-study-success)] rounded-lg hover:bg-[var(--fc-study-success-ink)]"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Sao chép gửi Zalo ngay</span>
            </button>
          </div>
        </div>
      </Modal>

      {onSaveVocabCard ? (
        <QuickAddVocabModal
          open={Boolean(quickVocabDraft)}
          draft={quickVocabDraft}
          students={students.length > 0 ? students : [student]}
          defaultStudentId={student.id}
          existingVocabCards={vocabCards}
          onClose={() => setQuickVocabDraft(null)}
          onSave={onSaveVocabCard}
        />
      ) : null}

      {/* Quick Answer Key Audit & Bulk Regrade Modal */}
      <QuickAnswerKeyAuditModal
        open={keyAuditModalOpen}
        onClose={() => setKeyAuditModalOpen(false)}
        title={`${assignment.title} (${assignment.code})`}
        questions={effectiveQuestions}
        answers={effectiveAnswers}
        onApplyChanges={handleApplyAuditKeyChanges}
      />

      {/* Mobile Sticky Bottom Action Bar: 1 primary CTA + 1 Thêm menu (zero overflow at 320px/390px) */}
      <div
        data-testid="exam-mobile-action-bar"
        className="no-print fixed inset-x-0 bottom-0 z-30 flex sm:hidden min-h-[64px] items-center gap-2 border-t border-[var(--fc-ui-divider)] bg-white/95 px-3 py-2.5 backdrop-blur-xs"
      >
        {onMarkReviewed ? (
          isReviewed ? (
            <span className="inline-flex min-h-11 flex-1 min-w-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 px-3 text-xs font-bold text-[var(--fc-study-success-ink)]">
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Đã duyệt</span>
            </span>
          ) : (
            <button
              type="button"
              disabled={markingReviewed || assigningQuickRedo}
              onClick={async () => {
                setMarkingReviewed(true);
                try {
                  await onMarkReviewed(Boolean(allowReviewNext));
                } finally {
                  setMarkingReviewed(false);
                }
              }}
              className="inline-flex min-h-11 flex-1 min-w-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--fc-study-primary)] px-3 text-xs font-bold text-white disabled:opacity-60"
            >
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {markingReviewed
                  ? 'Đang lưu...'
                  : allowReviewNext
                    ? 'Duyệt → Bài tiếp'
                    : 'Đánh dấu Đã duyệt'}
              </span>
            </button>
          )
        ) : (
          <button
            type="button"
            onClick={() => setZaloModalOpen(true)}
            className="inline-flex min-h-11 flex-1 min-w-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--fc-study-primary)] px-3 text-xs font-bold text-white"
          >
            <MessageSquareShare className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Báo cáo Zalo</span>
          </button>
        )}

        <details data-escape-disclosure className="relative shrink-0">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)]">
            <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            <span>Thêm</span>
          </summary>
          <div className="fc-popover absolute bottom-full right-0 z-30 mb-2 w-64 max-w-[calc(100vw-1.5rem)] space-y-0.5 p-1.5">
            {hasAnyUnassignedRedoCandidate ? (
              <button
                type="button"
                disabled={assigningQuickRedo}
                onClick={(e) => {
                  const det = e.currentTarget.closest('details');
                  if (det) det.open = false;
                  openRedoSelectorModal();
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
              >
                <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Giao bài sửa lỗi</span>
              </button>
            ) : pendingRedoTaskForSubmission ? (
              <button
                type="button"
                onClick={(e) => {
                  const det = e.currentTarget.closest('details');
                  if (det) det.open = false;
                  void handleCopyPendingRedoZalo();
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-ui-workspace)]"
              >
                <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Đã giao ({alreadyPendingCount}) · Zalo</span>
              </button>
            ) : null}
            {onMarkReviewed && !isReviewed && allowReviewNext ? (
              <button
                type="button"
                onClick={async (e) => {
                  const det = e.currentTarget.closest('details');
                  if (det) det.open = false;
                  setMarkingReviewed(true);
                  try {
                    await onMarkReviewed(false);
                  } finally {
                    setMarkingReviewed(false);
                  }
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
              >
                <CheckCircle2 className="w-4 h-4 text-[var(--fc-study-success)] shrink-0" aria-hidden="true" />
                <span>Chỉ đánh dấu Đã duyệt (ở lại)</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={(e) => {
                const det = e.currentTarget.closest('details');
                if (det) det.open = false;
                setZaloModalOpen(true);
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
            >
              <MessageSquareShare className="w-4 h-4 text-[var(--fc-study-success)] shrink-0" aria-hidden="true" />
              <span>Sao chép báo cáo Zalo</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                const det = e.currentTarget.closest('details');
                if (det) det.open = false;
                window.print();
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
            >
              <Printer className="w-4 h-4 text-[var(--fc-ui-muted)] shrink-0" aria-hidden="true" />
              <span>Xuất PDF / In báo cáo</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                const det = e.currentTarget.closest('details');
                if (det) det.open = false;
                exportSubmissionCsv(student, assignment, diagnostics.rows);
                onNotify('Đã tải file CSV (mở chuẩn tiếng Việt trên Excel).');
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
            >
              <FileSpreadsheet className="w-4 h-4 text-[var(--fc-ui-muted)] shrink-0" aria-hidden="true" />
              <span>Xuất CSV / Excel</span>
            </button>
            {onOpenErrorBankForStudent && wrongCount > 0 ? (
              <button
                type="button"
                onClick={(e) => {
                  const det = e.currentTarget.closest('details');
                  if (det) det.open = false;
                  onOpenErrorBankForStudent(student.id, wrongQuestionIds);
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-ui-workspace)]"
              >
                <Target className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Mở Kho Câu yếu ({wrongQuestionIds.length} câu)</span>
              </button>
            ) : null}
            <div className="my-1 border-t border-[var(--fc-ui-divider)]" role="separator" />
            <div className="px-3 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
              Quản trị đề gốc
            </div>
            <button
              type="button"
              onClick={(e) => {
                const det = e.currentTarget.closest('details');
                if (det) det.open = false;
                setKeyAuditModalOpen(true);
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]/60"
            >
              <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Rà soát đáp án gốc của đề…</span>
            </button>
          </div>
        </details>
      </div>
    </div>
  );
};
