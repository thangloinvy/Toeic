import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Flag,
  KeyRound,
  MessageSquareShare,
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
import {
  FcRichDropdown,
  type FcRichDropdownItem,
} from '../ui/patterns/FcRichDropdown';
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
  const [tableFilter, setTableFilter] = useState<'all' | 'wrong' | 'switched' | 'correct'>('all');
  const [selectedTrapKey, setSelectedTrapKey] = useState<string | null>(null);
  const [highlightedQuestionId, setHighlightedQuestionId] = useState<string | null>(null);
  const [markingReviewed, setMarkingReviewed] = useState(false);
  const [assigningQuickRedo, setAssigningQuickRedo] = useState(false);
  const [localCreatedRedoTasks, setLocalCreatedRedoTasks] = useState<ErrorRedoTaskRecord[]>([]);
  const highlightTimerRef = useRef<number | null>(null);
  const [zaloModalOpen, setZaloModalOpen] = useState(false);
  const [quickVocabDraft, setQuickVocabDraft] = useState<QuickAddVocabDraft | null>(null);
  const [correctOptionOverrides, setCorrectOptionOverrides] = useState<Record<string, AnswerOption>>({});
  const [removedFalseErrorIds, setRemovedFalseErrorIds] = useState<Record<string, boolean>>({});
  const [keyAuditModalOpen, setKeyAuditModalOpen] = useState(false);
  const [githubAssets, setGithubAssets] = useState<GitHubReleaseAsset[]>([]);
  const autoSyncedKeysRef = useRef<Set<string>>(new Set());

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

  const submissionErrorItems = useMemo<ErrorBankRecord[]>(() => {
    return diagnostics.rows
      .filter((r) => !r.answer?.is_correct || Boolean(r.answer?.is_lucky_guess))
      .map((r) => {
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
        } satisfies ErrorBankRecord;
      });
  }, [diagnostics.rows, removedFalseErrorIds, student.id, assignment.id, assignment.track, assignment.title, submission.submitted_at]);

  const { pendingRedoTaskForSubmission, unassignedWrongErrors, alreadyPendingCount } = useMemo(() => {
    const pendingTasks = effectiveErrorRedos.filter(
      (t) => t.student_id === student.id && t.workflow_status !== 'completed'
    );
    const pendingEbIds = new Set<string>();
    const pendingQIds = new Set<string>();
    let matchedTask: ErrorRedoTaskRecord | null = null;
    for (const t of pendingTasks) {
      let overlaps = false;
      for (const it of t.items) {
        if (it.error_bank_id) pendingEbIds.add(it.error_bank_id);
        if (it.question_id) pendingQIds.add(it.question_id);
        if (
          submissionErrorItems.some(
            (eb) =>
              eb.id === it.error_bank_id ||
              (Boolean(eb.question_id) && eb.question_id === it.question_id)
          )
        ) {
          overlaps = true;
        }
      }
      if (overlaps && !matchedTask) matchedTask = t;
    }
    const unassigned = submissionErrorItems.filter(
      (eb) =>
        !pendingEbIds.has(eb.id) &&
        !(eb.question_id && pendingQIds.has(eb.question_id))
    );
    return {
      pendingRedoTaskForSubmission: matchedTask,
      unassignedWrongErrors: unassigned,
      alreadyPendingCount: Math.max(0, submissionErrorItems.length - unassigned.length),
    };
  }, [effectiveErrorRedos, student.id, submissionErrorItems]);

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

  const handleQuickAssignRedo = async (options?: {
    markReviewed?: boolean;
    advance?: boolean;
  }) => {
    if (assigningQuickRedo || unassignedWrongErrors.length === 0) return;
    const shouldReview = Boolean(options?.markReviewed && onMarkReviewed && !isReviewed);
    const shouldAdvance = Boolean(options?.advance);
    setAssigningQuickRedo(true);
    try {
      const items = buildTargetedRedoItemsFromErrors({
        selectedErrors: unassignedWrongErrors,
        allAssignments: allAssignments && allAssignments.length > 0 ? allAssignments : [assignment],
        allQuestions: workspaceQuestions && workspaceQuestions.length > 0 ? workspaceQuestions : questions,
      });
      const redoTitle = `Làm lại câu sai · ${assignment.title} — ${student.name}`;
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
      let copied = false;
      try {
        await navigator.clipboard?.writeText(msg);
        copied = true;
      } catch {
        copied = false;
      }

      if (shouldReview && onMarkReviewed) {
        await onMarkReviewed(shouldAdvance);
        if (onQuickAssignRedoAndAdvance) {
          await onQuickAssignRedoAndAdvance({ created, advance: false });
        }
      } else if (onQuickAssignRedoAndAdvance) {
        await onQuickAssignRedoAndAdvance({ created, advance: shouldAdvance });
      }

      onNotify(
        `✓ Đã giao "${created.title}" (${items.length} câu)` +
          (copied ? ' & copy tin nhắn Zalo' : '') +
          (shouldAdvance && allowReviewNext ? ' · Đã mở bài tiếp theo.' : '!')
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể giao phiếu làm lại câu sai.'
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

  const exportDropdownItems = useMemo<FcRichDropdownItem[]>(
    () => [
      {
        id: 'copy-zalo',
        label: 'Copy báo cáo gửi Zalo',
        description: 'Bản tóm tắt thân thiện gửi Phụ huynh / Học viên',
        icon: MessageSquareShare,
        pastel: 'mint',
        onSelect: () => setZaloModalOpen(true),
      },
      {
        id: 'print-pdf',
        label: 'Xuất PDF / In báo cáo',
        description: 'Mở bản in khổ A4 tối ưu 1 trang',
        icon: Printer,
        pastel: 'sky',
        onSelect: () => window.print(),
      },
      {
        id: 'export-csv',
        label: 'Xuất CSV / Excel',
        description: 'Tải bảng điểm chuẩn UTF-8',
        icon: FileSpreadsheet,
        pastel: 'amber',
        onSelect: () => {
          exportSubmissionCsv(student, assignment, diagnostics.rows);
          onNotify('Đã tải file CSV (mở chuẩn tiếng Việt trên Excel).');
        },
      },
    ],
    [student, assignment, diagnostics.rows, onNotify]
  );

  const topListeningTrap = diagnostics.listeningTrapBreakdown[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Top Header & Clean Score Action Toolbar (hidden when printing A4) */}
      <div className="no-print bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl px-4 sm:px-5 py-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-fc-text bg-fc-workspace rounded-xl hover:bg-fc-divider transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Hộp thư</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-[var(--fc-ui-text)] truncate">
              {assignment.title}
            </h1>
            <div className="text-xs text-fc-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
              <span className="inline-flex items-center gap-1.5">
                <span>
                  Học sinh: <strong className="text-fc-text">{student.name}</strong>
                </span>
                {isTestStudentAccount(student) ? (
                  <span className="px-1.5 py-0.5 rounded bg-fc-selected text-fc-pressed border border-fc-selected-border text-[10px] font-extrabold tracking-wide">
                    TEST
                  </span>
                ) : null}
              </span>
              {studentClassNames.length > 0 ? (
                <>
                  <span>·</span>
                  <span>
                    Lớp:{' '}
                    <strong className="text-fc-text">
                      {studentClassNames.join(', ')}
                    </strong>
                  </span>
                </>
              ) : null}
              <span>·</span>
              <span>Nộp lúc {formatDateVi(submission.submitted_at)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setKeyAuditModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--fc-study-pending)] bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 hover:bg-[var(--fc-study-pending-bg)] rounded-xl transition-colors"
            title="Rà soát & Sửa nhanh đáp án chuẩn cả đề và chấm lại toàn bộ bài nộp"
          >
            <KeyRound className="w-3.5 h-3.5 text-[var(--fc-study-pending)]" />
            <span>Rà soát Đáp án đề &amp; Chấm lại</span>
          </button>

          {wrongCount > 0 && unassignedWrongErrors.length > 0 ? (
            <button
              type="button"
              disabled={assigningQuickRedo || markingReviewed}
              onClick={() =>
                void handleQuickAssignRedo({
                  markReviewed: !isReviewed && Boolean(onMarkReviewed),
                  advance: Boolean(allowReviewNext),
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-60 text-white text-xs font-bold shadow-2xs transition-colors"
              title="Tạo phiếu làm lại toàn bộ câu sai chưa giao, copy tin nhắn Zalo và chuyển bài tiếp"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {assigningQuickRedo
                  ? 'Đang giao...'
                  : `${!isReviewed && onMarkReviewed ? 'Duyệt, ' : ''}Giao lại ${unassignedWrongErrors.length} câu sai + Copy Zalo${allowReviewNext ? ' → Bài tiếp' : ''}`}
              </span>
            </button>
          ) : wrongCount > 0 && alreadyPendingCount > 0 && pendingRedoTaskForSubmission ? (
            <button
              type="button"
              onClick={() => void handleCopyPendingRedoZalo()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] text-xs font-bold transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Đã giao {alreadyPendingCount} câu · Copy Zalo nhắc HS</span>
            </button>
          ) : null}

          {onMarkReviewed ? (
            isReviewed ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-xs font-bold text-[var(--fc-study-success-ink)]">
                <Check className="w-3.5 h-3.5" />
                <span>Đã duyệt</span>
              </span>
            ) : (
              <>
              {allowReviewNext && <button type="button" disabled={markingReviewed || assigningQuickRedo}
                className="px-3 py-2 rounded-xl bg-fc-rail hover:bg-fc-rail-hover text-white font-bold text-xs disabled:opacity-60"
                onClick={async () => {
                  setMarkingReviewed(true);
                  try { await onMarkReviewed(true); } finally { setMarkingReviewed(false); }
                }}>Duyệt → Bài tiếp</button>}
              <button
                type="button"
                disabled={markingReviewed || assigningQuickRedo}
                onClick={async () => {
                  setMarkingReviewed(true);
                  try {
                    await onMarkReviewed();
                  } finally {
                    setMarkingReviewed(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] disabled:opacity-60 text-white text-xs font-bold shadow-2xs transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{markingReviewed ? 'Đang lưu...' : 'Đánh dấu Đã duyệt'}</span>
              </button>
              </>
            )
          ) : null}

          <FcRichDropdown
            align="right"
            label="Xuất & Gửi báo cáo"
            icon={Download}
            items={exportDropdownItems}
          />
        </div>
      </div>

      {/* Print-Only Formal Header */}
      <div className="hidden print-only border-b border-fc-control pb-3 mb-4">
        <h1 className="text-lg font-bold">BÁO CÁO CHẨN ĐOÁN BÀI LÀM · FLUENCY COACH</h1>
        <p className="text-xs text-fc-muted mt-1">
          Học sinh: {student.name} (Mục tiêu {student.target_score}) • Bài: {assignment.title} •
          Ngày nộp: {formatDateVi(submission.submitted_at)}
        </p>
      </div>

      {/* 1. Summary Metrics */}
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

      {/* 2. Smart Red Flags Box + 3. Adaptive Analytics Chart */}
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
        <div className="no-print rounded-2xl bg-gradient-to-r from-indigo-50 via-violet-50 to-purple-50 border border-[var(--fc-study-selected-border)]/90 p-4 sm:p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3.5 shadow-2xs">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--fc-study-primary)] text-white flex items-center justify-center shrink-0">
              <Target className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="text-sm font-extrabold text-[var(--fc-ui-text)]">
                🎯 Học sinh có <span className="text-[var(--fc-study-error)]">{wrongCount} câu sai</span> đã được gom vào Kho Câu yếu
              </div>
              <p className="text-xs text-fc-muted leading-relaxed">
                Gắn nhãn lỗi chuyên sâu, dán Audio Script, giao Làm lại 2 bước (Nghe / Đọc) và kê đơn Bài tập Bổ sung đều được xử lý tập trung tại Kho Câu yếu của <strong>{student.name}</strong>.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {unassignedWrongErrors.length > 0 ? (
              <button
                type="button"
                disabled={assigningQuickRedo}
                onClick={() => void handleQuickAssignRedo({ markReviewed: false, advance: false })}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-primary)]/45 text-[var(--fc-study-primary)] text-xs font-bold transition-colors disabled:opacity-60"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {assigningQuickRedo
                    ? 'Đang giao...'
                    : `Chỉ giao lại ${unassignedWrongErrors.length} câu sai + Copy Zalo`}
                </span>
              </button>
            ) : pendingRedoTaskForSubmission ? (
              <button
                type="button"
                onClick={() => void handleCopyPendingRedoZalo()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-primary)]/45 text-[var(--fc-study-primary)] text-xs font-bold transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>✓ Đã giao lại {alreadyPendingCount} câu sai · Copy Zalo</span>
              </button>
            ) : null}
            {onOpenErrorBankForStudent ? (
              <button
                type="button"
                onClick={() => onOpenErrorBankForStudent(student.id, wrongQuestionIds)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs sm:text-sm font-bold shadow-2xs transition-colors"
              >
                <span>Mở Kho Câu yếu ({wrongQuestionIds.length} câu)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* 4. Per-Question Score & Key Verification Breakdown */}
      <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--fc-ui-text)]">
              Bảng đối chiếu Đáp án &amp; Điểm từng câu
            </h2>
            <p className="text-xs text-fc-muted mt-0.5">
              Chế độ xem sạch Bảng điểm — nếu phát hiện đề bị sai đáp án gốc, bấm chọn lại đáp án chuẩn ngay trong thẻ câu để chấm lại
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            {/* Filter Pills */}
            <div className="inline-flex flex-wrap bg-fc-workspace p-0.5 rounded-xl border border-[var(--fc-ui-divider)] gap-0.5">
              {(
                [
                  { id: 'all', label: `Tất cả (${diagnostics.rows.length})` },
                  { id: 'wrong', label: `Câu sai (${wrongCount})` },
                  { id: 'switched', label: `Đổi Đúng → Sai (${switchedCount})` },
                  {
                    id: 'correct',
                    label: `Câu đúng (${diagnostics.rows.length - wrongCount})`,
                  },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setTableFilter(pill.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all tabular-nums ${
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
    </div>
  );
};
