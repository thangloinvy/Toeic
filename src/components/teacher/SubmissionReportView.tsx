import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Circle,
  ClipboardPaste,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Flag,
  Headphones,
  Highlighter,
  KeyRound,
  MessageSquareShare,
  MonitorPlay,
  Printer,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  getTagShortLabel,
  getTagsForPart,
} from '../../constants/errorTaxonomy';
import {
  AnswerOption,
  AssignmentRecord,
  ErrorBankRecord,
  ErrorTag,
  QUESTION_FORMAT_META,
  QuestionChunkHighlight,
  QuestionRecord,
  ScoreCheckpointRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  VisualChunkSpan,
  VocabCardRecord,
} from '../../types';
import { formatScaledScoreLabel } from '../../utils/examScoringEngine';
import { dataService } from '../../services/dataService';
import { makeId } from '../../services/demoStore';
import { ChunkedTextRenderer } from '../vocab/ChunkedTextRenderer';
import {
  AnalyzedAnswerRow,
  analyzeSubmission,
  buildZaloReportText,
  exportSubmissionCsv,
  formatSmartDuration,
} from '../../utils/reporting';
import { formatDateVi } from '../../utils/srs';
import {
  formatTaughtAtVi,
  getErrorTaughtState,
  mergeTaughtIntoDiagnosticEvidence,
  persistErrorTaughtLocal,
  preserveTaughtOnEvidence,
  readErrorTaughtMap,
  type ErrorTaughtMap,
} from '../../utils/errorTaughtStore';
import { Modal } from '../ui/Modal';
import {
  LucianRichDropdown,
  type LucianRichDropdownItem,
} from '../ui/lucian/LucianRichDropdown';
import { AdaptiveSubmissionAnalytics } from './AdaptiveSubmissionAnalytics';
import { HighlightVocabContainer } from '../vocab/HighlightVocabContainer';
import { QuickAddVocabDraft, QuickAddVocabModal } from '../vocab/QuickAddVocabModal';
import { ErrorTagBadgesAndActions } from './ErrorTagEditorPopover';
import { GradingQuestionOptionsPanel } from './GradingQuestionOptionsPanel';
import { LiveReviewOverlay } from './LiveReviewOverlay';
import {
  AssignListeningRedoModal,
  type ListeningRedoCandidateInput,
} from './listening-redo/AssignListeningRedoModal';
import {
  AutoTagOutput,
  autoTagErrorQuestion,
  shouldAutoRefreshListeningDiagnosis,
} from '../../utils/errorAutoTagger';
import { analyzeListeningError } from '../../utils/listeningErrorAnalyzer';
import {
  extractExplicitAnswerKeyFromScript,
  resolveListeningScript,
} from '../../utils/listeningScriptParser';
import {
  QuickAnswerKeyAuditModal,
  type QuickKeyChangeEntry,
} from './QuickAnswerKeyAuditModal';
import {
  fetchGitHubReleaseAudioAssets,
  getSavedAudioBaseUrl,
  type GitHubReleaseAsset,
} from '../../services/audioUrlService';
import {
  buildWorkspaceQuestionLookup,
  extractCanonicalQuestionCode,
  formatCanonicalCodeLabel,
  parseBulkListeningScriptsByQuestionNumber,
  resolveCrossQuestionScript,
  resolveQuestionRealAudioAndScript,
  type ParsedBulkScriptEntry,
} from '../../utils/questionAudioResolver';

interface SubmissionReportViewProps {
  submission: SubmissionRecord;
  assignment: AssignmentRecord;
  student: StudentRecord;
  studentClassNames?: string[];
  studentAllSubmissions?: SubmissionRecord[];
  isReviewed?: boolean;
  onMarkReviewed?: () => Promise<void> | void;
  students?: StudentRecord[];
  questions: QuestionRecord[];
  workspaceQuestions?: QuestionRecord[];
  answers: SubmissionAnswerRecord[];
  errorBank: ErrorBankRecord[];
  vocabCards?: VocabCardRecord[];
  checkpoints: ScoreCheckpointRecord[];
  onBack: () => void;
  onUpdateErrorItem: (id: string, patch: Partial<ErrorBankRecord>) => Promise<void>;
  onCreateErrorItemFromRow: (row: AnalyzedAnswerRow, tag?: ErrorTag) => Promise<void>;
  onSaveVocabCard?: (
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onQuestionsScriptsUpdated?: (patchByQuestionId: Record<string, string>) => void;
  onReloadWorkspace?: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}

export const SubmissionReportView: React.FC<SubmissionReportViewProps> = ({
  submission,
  assignment,
  student,
  studentClassNames = [],
  studentAllSubmissions = [],
  isReviewed,
  onMarkReviewed,
  students = [],
  questions,
  workspaceQuestions,
  answers,
  errorBank,
  vocabCards = [],
  checkpoints,
  onBack,
  onUpdateErrorItem,
  onCreateErrorItemFromRow,
  onSaveVocabCard,
  onQuestionsScriptsUpdated,
  onReloadWorkspace,
  onNotify,
}) => {
  const [tableFilter, setTableFilter] = useState<'all' | 'wrong' | 'switched' | 'correct'>('all');
  const [selectedTrapKey, setSelectedTrapKey] = useState<string | null>(null);
  const [highlightedQuestionId, setHighlightedQuestionId] = useState<string | null>(null);
  const [markingReviewed, setMarkingReviewed] = useState(false);
  const highlightTimerRef = useRef<number | null>(null);
  const [reanalyzingListening, setReanalyzingListening] = useState(false);
  const [zaloModalOpen, setZaloModalOpen] = useState(false);
  const [bulkScriptModalOpen, setBulkScriptModalOpen] = useState(false);
  const [bulkScriptText, setBulkScriptText] = useState('');
  const [bulkScriptError, setBulkScriptError] = useState<string | null>(null);
  const [savingBulkScripts, setSavingBulkScripts] = useState(false);
  const [liveReviewOpen, setLiveReviewOpen] = useState(false);
  const [listeningRedoModalOpen, setListeningRedoModalOpen] = useState(false);
  const [liveReviewStartIdx, setLiveReviewStartIdx] = useState(0);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [quickVocabDraft, setQuickVocabDraft] = useState<QuickAddVocabDraft | null>(null);
  const [scriptOverrides, setScriptOverrides] = useState<Record<string, string>>({});
  const [audioUrlOverrides, setAudioUrlOverrides] = useState<Record<string, string>>({});
  const [correctOptionOverrides, setCorrectOptionOverrides] = useState<Record<string, AnswerOption>>({});
  const [removedFalseErrorIds, setRemovedFalseErrorIds] = useState<Record<string, boolean>>({});
  const [keyAuditModalOpen, setKeyAuditModalOpen] = useState(false);
  const [githubAssets, setGithubAssets] = useState<GitHubReleaseAsset[]>([]);
  const [taughtMap, setTaughtMap] = useState<ErrorTaughtMap>(() => readErrorTaughtMap());
  const autoSyncedKeysRef = useRef<Set<string>>(new Set());

  const handleToggleTaughtForError = async (eb: ErrorBankRecord) => {
    const cur = getErrorTaughtState(eb, taughtMap);
    const nextTaught = !cur.taught;
    const nextAt = nextTaught ? new Date().toISOString() : null;
    const nextMap = persistErrorTaughtLocal(eb, nextTaught, nextAt);
    setTaughtMap(nextMap);

    const nextEvidence = mergeTaughtIntoDiagnosticEvidence(
      eb.diagnostic_evidence,
      nextTaught,
      nextAt
    );
    try {
      await onUpdateErrorItem(eb.id, { diagnostic_evidence: nextEvidence });
    } catch {
      // Giữ trạng thái đã lưu an toàn tại localStorage
    }
    onNotify(
      nextTaught
        ? 'Đã đánh dấu: Đã giảng cho HS trên lớp.'
        : 'Đã chuyển lại: Chưa giảng cho HS.'
    );
  };
  const [questionChunksMap, setQuestionChunksMap] = useState<
    Record<string, QuestionChunkHighlight[]>
  >(() => {
    const init: Record<string, QuestionChunkHighlight[]> = {};
    for (const q of questions) {
      if (Array.isArray(q.chunk_highlights) && q.chunk_highlights.length > 0) {
        init[q.id] = q.chunk_highlights;
      }
    }
    return init;
  });

  const handleAddQuestionChunk = async (
    questionId: string,
    hl: Omit<QuestionChunkHighlight, 'id'>
  ) => {
    const prev = questionChunksMap[questionId] ?? [];
    const filtered = prev.filter(
      (c) =>
        c.targetField !== hl.targetField ||
        c.endOffset <= hl.startOffset ||
        c.startOffset >= hl.endOffset
    );
    const next = [...filtered, { ...hl, id: makeId('chk') }].sort(
      (a, b) => a.startOffset - b.startOffset
    );
    setQuestionChunksMap((m) => ({ ...m, [questionId]: next }));
    await dataService.updateQuestionChunks(questionId, next).catch(() => undefined);
    onNotify('Đã lưu tách cụm màu vào câu hỏi.');
  };

  const handleRemoveQuestionChunk = async (questionId: string, highlightId: string) => {
    const prev = questionChunksMap[questionId] ?? [];
    const next = prev.filter((c) => c.id !== highlightId);
    setQuestionChunksMap((m) => ({ ...m, [questionId]: next }));
    await dataService.updateQuestionChunks(questionId, next).catch(() => undefined);
  };

  const handleClearQuestionChunks = async (questionId: string) => {
    setQuestionChunksMap((m) => ({ ...m, [questionId]: [] }));
    await dataService.updateQuestionChunks(questionId, []).catch(() => undefined);
    onNotify('Đã xóa toàn bộ màu của câu.');
  };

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
        const overriddenScript =
          scriptOverrides[q.id] !== undefined
            ? scriptOverrides[q.id] || null
            : q.audio_script;
        const overriddenUrl =
          audioUrlOverrides[q.id] !== undefined
            ? audioUrlOverrides[q.id] || null
            : q.audio_url;

        if (q.part <= 4) {
          const resolvedMedia = resolveQuestionRealAudioAndScript(
            {
              id: q.id,
              question_id: q.id,
              part: q.part,
              source_label: q.source_label,
              question_text: q.question_text,
              audio_url: overriddenUrl,
              audio_script: overriddenScript,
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
              audio_url: overriddenUrl,
              audio_script: overriddenScript,
              explanation: q.explanation,
            },
            workspaceLookup
          );
          return {
            ...q,
            correct_option: overriddenKey,
            audio_script:
              overriddenScript ||
              resolvedMedia.inheritedScript ||
              crossScript.script ||
              null,
            audio_url: resolvedMedia.audioUrl ?? overriddenUrl,
          };
        }

        return {
          ...q,
          correct_option: overriddenKey,
          audio_script: overriddenScript,
          audio_url: overriddenUrl,
        };
      }),
    [questions, scriptOverrides, audioUrlOverrides, correctOptionOverrides, workspaceLookup, githubAssets]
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

      void onUpdateErrorItem(eb.id, patch).catch(() => undefined);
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
    applyLocalRegradeState(regradeRes.updatedQuestionIds, regradeRes.newCorrectOption);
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

  const handleSaveQuickScript = async (row: AnalyzedAnswerRow, nextScript: string) => {
    const q = row.question;
    const cleanScript = nextScript.trim();
    const canonicalCode = formatCanonicalCodeLabel(
      extractCanonicalQuestionCode(q.source_label, q.question_text, q.audio_url)
    );

    // 1) Lưu xuống DB / RPC TRƯỚC để nếu lỗi RLS/mạng thì ném Exception & giữ nguyên draft
    const res = await dataService.updateQuestionAudioScript(
      q.id,
      cleanScript || null,
      canonicalCode
    );

    // 2) Đồng bộ ngay lập tức lên UI state (0 cần F5)
    const patchMap: Record<string, string> = { [q.id]: cleanScript };
    for (const sid of res.syncedQuestionIds) {
      patchMap[sid] = cleanScript;
    }
    setScriptOverrides((prev) => ({ ...prev, ...patchMap }));
    onQuestionsScriptsUpdated?.(patchMap);

    // 2b) Tự đồng bộ đáp án chuẩn nếu Audio Script có dòng key tường minh (VD: "→ (B)", "Đáp án: B")
    const explicitKey = cleanScript ? extractExplicitAnswerKeyFromScript(cleanScript) : null;
    let activeKeyAfterSave = q.correct_option;
    let autoRegradedNote = '';
    if (
      explicitKey &&
      !(q.part === 2 && explicitKey === 'D') &&
      explicitKey !== String(q.correct_option ?? '').trim().toUpperCase()
    ) {
      const regradeRes = await dataService.updateQuestionKeyAndRegrade(q.id, explicitKey, true);
      applyLocalRegradeState(regradeRes.updatedQuestionIds, regradeRes.newCorrectOption);
      activeKeyAfterSave = regradeRes.newCorrectOption;
      autoRegradedNote = ` · Tự động sửa đáp án chuẩn sang (${regradeRes.newCorrectOption}) và chấm lại điểm!`;
    }

    const updatedQ = { ...q, audio_script: cleanScript || null, correct_option: activeKeyAfterSave };
    const updatedGroup = effectiveQuestions.map((m) =>
      m.id === q.id ? updatedQ : m
    );
    const groupMates = updatedGroup.filter(
      (m) =>
        (Boolean(q.group_id) && m.group_id === q.group_id) ||
        (Boolean(q.audio_url) && m.audio_url === q.audio_url)
    );
    const orderInGroup = groupMates.findIndex((m) => m.id === q.id);

    const pickedUpper = String(row.answer?.selected_option ?? '').trim().toUpperCase();
    const stillWrong = !(Boolean(pickedUpper) && pickedUpper === String(activeKeyAfterSave).trim().toUpperCase());

    if (row.errorItem && stillWrong) {
      const diag = autoTagErrorQuestion({
        part: q.part,
        group_id: q.group_id,
        question_text: q.question_text,
        passage_text: q.passage_text,
        audio_script: cleanScript || null,
        audio_url: q.audio_url,
        options: q.options,
        correct_option: activeKeyAfterSave,
        explanation: q.explanation,
        evidence_sentence: q.evidence_sentence,
        source_label: q.source_label,
        order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
        groupQuestions: groupMates,
        selected_option: row.answer?.selected_option ?? row.errorItem.selected_option ?? null,
        initial_option: row.answer?.initial_option ?? null,
        is_correct: row.answer?.is_correct ?? false,
        is_lucky_guess: row.answer?.is_lucky_guess ?? false,
        time_spent_seconds: 0,
        answer_change_count: row.answer?.answer_change_count ?? 0,
        audio_replay_count: row.answer?.audio_replay_count ?? 0,
      });

      // BẮT BUỘC ghi đè làm sạch nhãn lỗi theo kết quả phân tích Script mới nhất
      const mergedEvidence = preserveTaughtOnEvidence(
        diag.diagnostic_evidence ?? null,
        row.errorItem.diagnostic_evidence
      );
      const patch: Partial<ErrorBankRecord> = {
        audio_script: cleanScript || null,
        correct_option: activeKeyAfterSave,
        error_tags: diag.error_tags,
        auto_tags: diag.error_tags,
        primary_tag: diag.primary_tag,
        auto_confidence: diag.auto_confidence,
        auto_tag_reason: diag.auto_tag_reason,
        diagnostic_evidence: mergedEvidence,
        sub_skill: diag.sub_skill,
        tag_source: 'auto',
        tag_verified: false,
      };
      await onUpdateErrorItem(row.errorItem.id, patch);
    }

    if (autoRegradedNote) {
      await onReloadWorkspace?.();
    }

    onNotify(
      (res.updatedCount > 1
        ? `Đã lưu Audio Script và đồng bộ cho ${res.updatedCount} bản ghi cùng mã câu!`
        : 'Đã lưu Audio Script và phân tích lại lỗi câu này!') + autoRegradedNote
    );
  };

  const listeningSubmissionQuestions = useMemo(
    () => effectiveQuestions.filter((q) => q.part <= 4),
    [effectiveQuestions]
  );

  const matchBulkEntriesToSubmission = (entries: readonly ParsedBulkScriptEntry[]) => {
    const matchedPayloads: Array<{
      entry: ParsedBulkScriptEntry;
      question: QuestionRecord;
      code: string;
    }> = [];

    for (const q of listeningSubmissionQuestions) {
      const qCodeObj = extractCanonicalQuestionCode(
        q.source_label,
        q.question_text,
        q.audio_url
      );
      const qNum = qCodeObj.qKey || String(q.order_index);
      const qCanonical = formatCanonicalCodeLabel(qCodeObj);

      const hit = entries.find(
        (e) =>
          (qCanonical &&
            e.canonicalCode &&
            e.canonicalCode.toLowerCase() === qCanonical.toLowerCase()) ||
          e.qKey === qNum
      );
      if (hit) {
        matchedPayloads.push({
          entry: hit,
          question: q,
          code: qCanonical || hit.canonicalCode || `Q${qNum}`,
        });
      }
    }
    return matchedPayloads;
  };

  const bulkScriptPreviewMatches = useMemo(() => {
    if (!bulkScriptModalOpen || !bulkScriptText.trim()) return [];
    const parsed = parseBulkListeningScriptsByQuestionNumber(bulkScriptText);
    return matchBulkEntriesToSubmission(parsed);
  }, [bulkScriptModalOpen, bulkScriptText, listeningSubmissionQuestions]);

  const handleBulkSyncEntries = async (entries: ParsedBulkScriptEntry[]) => {
    const matched = matchBulkEntriesToSubmission(entries);
    const payload: Array<{ code: string; audio_script: string; question_id?: string | null }> =
      matched.map((m) => ({
        code: m.code,
        audio_script: m.entry.script,
        question_id: m.question.id,
      }));

    // Cũng đẩy kèm các câu có mã chuẩn rõ ràng (VD: 2022-T1-Q7) dù không nằm trong đề hiện tại
    for (const e of entries) {
      if (e.canonicalCode && !payload.some((p) => p.code.toLowerCase() === e.canonicalCode!.toLowerCase())) {
        payload.push({ code: e.canonicalCode, audio_script: e.script, question_id: null });
      }
    }

    if (payload.length === 0) {
      throw new Error(
        'Chưa khớp được câu hỏi Listening nào trong bài này. Hãy đảm bảo mỗi câu có đánh số đầu dòng (VD: 7., Q7., 2022-T1-Q7).'
      );
    }

    const res = await dataService.bulkSyncAudioScriptsByCode(payload);
    const patchMap: Record<string, string> = { ...res.syncedByQuestionId };
    for (const m of matched) {
      patchMap[m.question.id] = m.entry.script;
    }
    setScriptOverrides((prev) => ({ ...prev, ...patchMap }));
    onQuestionsScriptsUpdated?.(patchMap);

    // Chẩn đoán lại ngay & tự đồng bộ đáp án nếu Script ghi rõ key (VD: → (B))
    let autoRegradedCount = 0;
    for (const m of matched) {
      const explicitKey = extractExplicitAnswerKeyFromScript(m.entry.script);
      let activeKey = m.question.correct_option;
      if (
        explicitKey &&
        !(m.question.part === 2 && explicitKey === 'D') &&
        explicitKey !== String(m.question.correct_option ?? '').trim().toUpperCase()
      ) {
        const rr = await dataService.updateQuestionKeyAndRegrade(m.question.id, explicitKey, true);
        applyLocalRegradeState(rr.updatedQuestionIds, rr.newCorrectOption);
        activeKey = rr.newCorrectOption;
        autoRegradedCount += 1;
      }

      const row = diagnostics.rows.find((r) => r.question.id === m.question.id);
      if (!row?.errorItem) continue;
      const diag = autoTagErrorQuestion({
        part: m.question.part,
        group_id: m.question.group_id,
        question_text: m.question.question_text,
        passage_text: m.question.passage_text,
        audio_script: m.entry.script,
        audio_url: m.question.audio_url,
        options: m.question.options,
        correct_option: activeKey,
        explanation: m.question.explanation,
        evidence_sentence: m.question.evidence_sentence,
        source_label: m.question.source_label,
        selected_option: row.answer?.selected_option ?? row.errorItem.selected_option ?? null,
        is_correct: row.answer?.is_correct ?? false,
        is_lucky_guess: row.answer?.is_lucky_guess ?? false,
        time_spent_seconds: 0,
      });
      await onUpdateErrorItem(row.errorItem.id, {
        audio_script: m.entry.script,
        correct_option: activeKey,
        error_tags: diag.error_tags,
        auto_tags: diag.error_tags,
        primary_tag: diag.primary_tag,
        auto_confidence: diag.auto_confidence,
        auto_tag_reason: diag.auto_tag_reason,
        diagnostic_evidence: preserveTaughtOnEvidence(
          diag.diagnostic_evidence ?? null,
          row.errorItem.diagnostic_evidence
        ),
        sub_skill: diag.sub_skill,
        tag_source: 'auto',
        tag_verified: false,
      });
    }

    if (autoRegradedCount > 0) {
      await onReloadWorkspace?.();
    }

    onNotify(
      `Đã đồng bộ Audio Script cho ${Math.max(matched.length, res.updatedQuestions)} câu Listening!` +
        (autoRegradedCount > 0
          ? ` Tự động sửa key & chấm lại ${autoRegradedCount} câu.`
          : '')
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

  const wrongListeningCandidates = useMemo<ListeningRedoCandidateInput[]>(() => {
    const out: ListeningRedoCandidateInput[] = [];
    for (const row of diagnostics.rows) {
      const q = row.question;
      if (q.part > 4) continue;
      const isWrongOrLucky = !row.answer?.is_correct || Boolean(row.answer?.is_lucky_guess);
      if (!isWrongOrLucky) continue;

      const groupMates = effectiveQuestions.filter(
        (m) =>
          (Boolean(q.group_id) && m.group_id === q.group_id) ||
          (Boolean(q.audio_url) && m.audio_url === q.audio_url)
      );
      const resolvedScript = resolveListeningScript(q, groupMates);
      out.push({
        question_id: q.id,
        question_order: q.order_index || out.length + 1,
        part: q.part,
        part_label: `Part ${q.part} · Câu ${q.order_index || out.length + 1}`,
        audio_url: q.audio_url ?? null,
        audio_script: resolvedScript.script || q.audio_script || '',
        passage_text: q.passage_text ?? null,
        evidence_sentence: q.evidence_sentence ?? null,
        question_text: q.question_text,
        options: q.options ?? {},
        correct_option: q.correct_option,
        original_wrong_option: row.answer?.selected_option ?? null,
        explanation: q.explanation ?? null,
        source_label: q.source_label ?? null,
      });
    }
    return out;
  }, [diagnostics.rows, effectiveQuestions]);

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

  const handleToggleTag = async (row: AnalyzedAnswerRow, tag: ErrorTag) => {
    if (!row.errorItem) {
      await onCreateErrorItemFromRow(row, tag);
      return;
    }
    const exists = row.errorItem.error_tags.includes(tag);
    const nextTags = exists
      ? row.errorItem.error_tags.filter((t) => t !== tag)
      : [...row.errorItem.error_tags, tag];
    await onUpdateErrorItem(row.errorItem.id, { error_tags: nextTags });
  };

  const handleSaveTeacherNote = async (row: AnalyzedAnswerRow) => {
    if (!row.errorItem) return;
    const note = noteDrafts[row.errorItem.id] ?? row.errorItem.teacher_note;
    await onUpdateErrorItem(row.errorItem.id, { teacher_note: note });
    onNotify('Đã lưu ghi chú giáo viên vào Kho Câu yếu.');
  };

  const handleUpdateChunks = async (errorBankId: string, chunks: VisualChunkSpan[]) => {
    await onUpdateErrorItem(errorBankId, { visual_chunks: chunks });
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

  const exportDropdownItems = useMemo<LucianRichDropdownItem[]>(() => {
    const items: LucianRichDropdownItem[] = [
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
        description: 'Tải bảng điểm & nhãn lỗi chuẩn UTF-8',
        icon: FileSpreadsheet,
        pastel: 'amber',
        onSelect: () => {
          exportSubmissionCsv(student, assignment, diagnostics.rows);
          onNotify('Đã tải file CSV (mở chuẩn tiếng Việt trên Excel).');
        },
      },
    ];

    if (diagnostics.hasListening && wrongListeningCandidates.length > 0 && diagnostics.hasReading) {
      items.push({
        id: 'live-review-chunking',
        label: 'Chữa bài trực tiếp (Chunking)',
        description: 'Mở màn hình trình chiếu chữa bài 1-1',
        icon: MonitorPlay,
        pastel: 'violet',
        dividerBefore: true,
        onSelect: () => {
          setLiveReviewStartIdx(0);
          setLiveReviewOpen(true);
        },
      });
    } else if (isListeningOnly) {
      items.push({
        id: 'live-review-listening',
        label: 'Chế độ Trình chiếu Chữa Nghe',
        description: 'Mở từng câu Listening để chữa trực tiếp',
        icon: MonitorPlay,
        pastel: 'violet',
        dividerBefore: true,
        onSelect: () => {
          setLiveReviewStartIdx(0);
          setLiveReviewOpen(true);
        },
      });
    }
    return items;
  }, [
    student,
    assignment,
    diagnostics.rows,
    diagnostics.hasListening,
    diagnostics.hasReading,
    wrongListeningCandidates.length,
    isListeningOnly,
    onNotify,
  ]);

  const topListeningTrap = diagnostics.listeningTrapBreakdown[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Top Header & Prioritized Action Toolbar (hidden when printing A4) */}
      <div className="no-print bg-white border border-slate-200/80 rounded-2xl px-4 sm:px-5 py-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Hộp thư</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {assignment.title}
            </h1>
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
              <span>
                Học sinh: <strong className="text-slate-800">{student.name}</strong>
              </span>
              {studentClassNames.length > 0 ? (
                <>
                  <span>·</span>
                  <span>
                    Lớp:{' '}
                    <strong className="text-slate-700">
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
          {diagnostics.hasListening && wrongListeningCandidates.length > 0 ? (
            <button
              type="button"
              onClick={() => setListeningRedoModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-2xs transition-colors"
              title="Giao bài Làm lại 2 bước (Chép chính tả câu chốt + Nghe làm lại câu sai)"
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>Giao Làm lại Câu Nghe sai ({wrongListeningCandidates.length})</span>
            </button>
          ) : diagnostics.hasReading ? (
            <button
              type="button"
              onClick={() => {
                setLiveReviewStartIdx(0);
                setLiveReviewOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-2xs transition-colors"
            >
              <MonitorPlay className="w-3.5 h-3.5" />
              <span>Chữa bài trực tiếp (Chunking)</span>
            </button>
          ) : null}

          {diagnostics.hasListening ? (
            <button
              type="button"
              onClick={() => {
                setBulkScriptError(null);
                setBulkScriptModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-xl transition-colors"
              title="Dán Script hàng loạt cả đề (tự tách theo Q1..Q31 hoặc mã câu)"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Dán Script hàng loạt cả đề</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setKeyAuditModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-xl transition-colors"
            title="Rà soát & Sửa nhanh đáp án chuẩn cả đề và chấm lại toàn bộ bài nộp"
          >
            <KeyRound className="w-3.5 h-3.5 text-amber-700" />
            <span>Rà soát Đáp án đề &amp; Chấm lại</span>
          </button>

          {onMarkReviewed ? (
            isReviewed ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700">
                <Check className="w-3.5 h-3.5" />
                <span>Đã duyệt</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={markingReviewed}
                onClick={async () => {
                  setMarkingReviewed(true);
                  try {
                    await onMarkReviewed();
                  } finally {
                    setMarkingReviewed(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-2xs transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{markingReviewed ? 'Đang lưu...' : 'Đánh dấu Đã duyệt'}</span>
              </button>
            )
          ) : null}

          <LucianRichDropdown
            align="right"
            label="Xuất & Gửi báo cáo"
            icon={Download}
            items={exportDropdownItems}
          />
        </div>
      </div>

      {/* Print-Only Formal Header */}
      <div className="hidden print-only border-b border-slate-300 pb-3 mb-4">
        <h1 className="text-lg font-bold">BÁO CÁO CHẨN ĐOÁN BÀI LÀM TOEIC 1-1</h1>
        <p className="text-xs text-slate-600 mt-1">
          Học sinh: {student.name} (Mục tiêu {student.target_score}) • Bài: {assignment.title} •
          Ngày nộp: {formatDateVi(submission.submitted_at)}
        </p>
      </div>

      {/* 1. Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 print-break-inside-avoid">
        {/* KPI 1: Điểm số bài làm + So sánh phong độ TB */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Điểm số bài làm
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {effectiveSubmission.score_correct}/{effectiveSubmission.score_total}
            </span>
            <span className="text-sm font-bold text-indigo-600 tabular-nums">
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
                <span className="ml-auto px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-extrabold tabular-nums">
                  {scaledLbl}
                </span>
              ) : null;
            })()}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-emerald-700 tabular-nums">
              Đúng {effectiveSubmission.score_correct}
            </span>
            <span className="text-slate-300">·</span>
            <span className="font-semibold text-rose-600 tabular-nums">
              Sai {wrongCount}
            </span>
          </div>
          <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {priorComparison ? (
              <span>
                Phong độ TB của {student.name}:{' '}
                <strong className="text-slate-700">{priorComparison.avgPct}%</strong>{' '}
                <span
                  className={
                    priorComparison.deltaPct > 0
                      ? 'font-bold text-emerald-600'
                      : priorComparison.deltaPct < 0
                      ? 'font-bold text-rose-600'
                      : 'font-semibold text-slate-500'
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
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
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
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : fmtPct >= 50
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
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
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : p.percent >= 50
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    <span className="font-bold">{p.label}:</span> {p.correct}/{p.total} ({p.percent}%)
                  </div>
                ))}
          </div>
        </div>

        {/* KPI 3: Thích ứng theo kỹ năng (Nghe: Tâm lý & Điểm nghẽn; Đọc: Nhịp độ thực tế vs Mục tiêu) */}
        {isListeningOnly ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Tâm lý & Điểm nghẽn Nghe hiểu
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900 tabular-nums">
                {wrongCount} câu sai
              </span>
              {switchedCount > 0 ? (
                <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold tabular-nums">
                  {switchedCount} đổi Đúng → Sai
                </span>
              ) : null}
            </div>
            <div className="mt-2 text-xs text-slate-600">
              {topListeningTrap ? (
                <span>
                  Bẫy chính:{' '}
                  <strong className="text-indigo-700">
                    {topListeningTrap.label}
                  </strong>{' '}
                  <span className="text-slate-500 tabular-nums">
                    ({topListeningTrap.count} câu)
                  </span>
                </span>
              ) : (
                <span className="text-emerald-700 font-semibold">
                  Không phát hiện bẫy nghe nổi bật
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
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
                    <span className="text-2xl font-bold text-slate-900 tabular-nums">
                      {formatSmartDuration(actualSec)}
                    </span>
                  </div>
                  <div className="mt-2 text-xs tabular-nums">
                    {overSec > 0 ? (
                      <span className="text-rose-700 font-semibold">
                        Vượt chuẩn {formatSmartDuration(targetSec)} (+
                        {formatSmartDuration(overSec)})
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-semibold">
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
        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-rose-50 text-rose-600">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Cảnh báo Hành vi & Lỗ hổng (Red Flags)
                </h2>
                <p className="text-xs text-slate-500">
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
                    className="p-3 rounded-xl border bg-rose-50/70 border-rose-200 text-rose-950 space-y-1.5"
                  >
                    <div className="font-bold flex items-center justify-between text-xs">
                      <span>Đổi đáp án từ Đúng → Sai</span>
                      <span className="tabular-nums text-rose-700">
                        {diagnostics.redFlags.switchedCorrectToWrongRows.length} câu
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {diagnostics.redFlags.switchedCorrectToWrongRows.map((r) => (
                        <button
                          key={r.question.id}
                          type="button"
                          onClick={() => jumpToQuestion(r.question.id)}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-rose-300 text-[11px] font-bold text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer tabular-nums"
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
                    className="p-3 rounded-xl border bg-rose-50/70 border-rose-200 text-rose-950 space-y-1.5"
                  >
                    <div className="font-bold flex items-center justify-between text-xs">
                      <span>Câu bỏ trống chưa chọn đáp án</span>
                      <span className="tabular-nums text-rose-700">
                        {diagnostics.redFlags.unansweredRows.length} câu
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {diagnostics.redFlags.unansweredRows.map((r) => (
                        <button
                          key={r.question.id}
                          type="button"
                          onClick={() => jumpToQuestion(r.question.id)}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-rose-300 text-[11px] font-bold text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer tabular-nums"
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
                    className="p-3 rounded-xl border bg-amber-50/80 border-amber-200 text-amber-950 space-y-1.5"
                  >
                    <div className="font-bold flex items-center justify-between text-xs">
                      <span>Chuỗi câu sai liên tiếp (Mất tập trung)</span>
                      <span className="tabular-nums text-amber-800">
                        {diagnostics.redFlags.maxWrongStreak.length} câu liền
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-amber-800">
                        Đoạn Câu {firstRow?.question.order_index}–
                        {lastRow?.question.order_index}:
                      </span>
                      {diagnostics.redFlags.maxWrongStreak.rows.map((r) => (
                        <button
                          key={r.question.id}
                          type="button"
                          onClick={() => jumpToQuestion(r.question.id)}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-amber-300 text-[11px] font-bold text-amber-900 hover:bg-amber-100 transition-colors cursor-pointer tabular-nums"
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
                    className="p-3 rounded-xl border bg-amber-50/80 border-amber-200 text-amber-950 space-y-1.5"
                  >
                    <div className="font-bold flex items-center justify-between text-xs">
                      <span>Đúng nhưng tích &ldquo;Khoanh đại&rdquo;</span>
                      <span className="tabular-nums text-amber-800">
                        {diagnostics.redFlags.luckyGuessCorrectRows.length} câu
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {diagnostics.redFlags.luckyGuessCorrectRows.map((r) => (
                        <button
                          key={r.question.id}
                          type="button"
                          onClick={() => jumpToQuestion(r.question.id)}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-amber-300 text-[11px] font-bold text-amber-900 hover:bg-amber-100 transition-colors cursor-pointer tabular-nums"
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
                    className="p-3 rounded-xl border bg-rose-50/70 border-rose-200 text-rose-950 flex items-center justify-between text-xs"
                  >
                    <span className="font-bold">Rời màn hình / Chuyển tab</span>
                    <span className="font-bold tabular-nums text-rose-700">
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
                    className="p-3 rounded-xl border bg-rose-50/70 border-rose-200 text-rose-950 space-y-1.5"
                  >
                    <div className="font-bold flex items-center justify-between text-xs">
                      <span>Nhịp độ Đọc bất thường (Chậm / Khoanh vội)</span>
                      <span className="tabular-nums text-rose-700">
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
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-rose-300 text-[11px] font-bold text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer tabular-nums"
                        >
                          Câu {r.question.order_index} ({r.answer.time_spent_seconds}s · Chậm)
                        </button>
                      ))}
                      {diagnostics.redFlags.readingRushedRows.map((r) => (
                        <button
                          key={`rush-${r.question.id}`}
                          type="button"
                          onClick={() => jumpToQuestion(r.question.id)}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-amber-300 text-[11px] font-bold text-amber-900 hover:bg-amber-100 transition-colors cursor-pointer tabular-nums"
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
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-4 text-xs font-medium text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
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
              <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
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

      {/* 4. Per-Question Breakdown & Auto Error Bank Sync */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Bảng mổ xẻ từng câu & Gắn nhãn đồng bộ Kho Câu yếu
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Câu sai và câu khoanh đại được tự động đẩy vào Kho Câu yếu — bấm chọn nhãn lỗi để lưu ngay
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            {diagnostics.rows.some((r) => r.question.part <= 4 && r.needsReview) ? (
              <button
                type="button"
                disabled={reanalyzingListening}
                onClick={async () => {
                  setReanalyzingListening(true);
                  try {
                    let count = 0;
                    for (const row of diagnostics.rows) {
                      const q = row.question;
                      if (q.part > 4) continue;
                      const eb = row.errorItem;
                      if (!eb) continue;
                      const groupMates = effectiveQuestions.filter(
                        (m) =>
                          (Boolean(q.group_id) && m.group_id === q.group_id) ||
                          (Boolean(q.audio_url) && m.audio_url === q.audio_url)
                      );
                      const orderInGroup = groupMates.findIndex((m) => m.id === q.id);
                      const diag = analyzeListeningError({
                        part: q.part,
                        group_id: q.group_id,
                        audio_script: q.audio_script,
                        passage_text: q.passage_text,
                        audio_url: q.audio_url,
                        question_text: q.question_text,
                        options: q.options,
                        correct_option: q.correct_option,
                        selected_option: row.answer?.selected_option ?? eb.selected_option ?? null,
                        explanation: q.explanation,
                        evidence_sentence: q.evidence_sentence,
                        audio_replay_count: row.answer?.audio_replay_count ?? 0,
                        order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
                        groupQuestions: groupMates,
                      });
                      if (eb.tag_verified) {
                        await onUpdateErrorItem(eb.id, {
                          auto_tags: diag.error_tags,
                          auto_confidence: diag.auto_confidence,
                          auto_tag_reason: diag.auto_tag_reason,
                          diagnostic_evidence: diag.diagnostic_evidence,
                        });
                      } else {
                        await onUpdateErrorItem(eb.id, {
                          error_tags: diag.error_tags,
                          auto_tags: diag.error_tags,
                          primary_tag: diag.primary_tag,
                          auto_confidence: diag.auto_confidence,
                          auto_tag_reason: diag.auto_tag_reason,
                          diagnostic_evidence: diag.diagnostic_evidence,
                          sub_skill: diag.sub_skill,
                        });
                      }
                      count += 1;
                    }
                    onNotify(
                      count > 0
                        ? `Đã phân tích chuyên sâu ${count} câu Listening từ Audio Script.`
                        : 'Chưa có câu lỗi Listening nào cần phân tích lại trong bài nộp này.'
                    );
                  } finally {
                    setReanalyzingListening(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {reanalyzingListening
                    ? 'Đang phân tích Script...'
                    : 'Phân tích lại lỗi Listening bằng Script'}
                </span>
              </button>
            ) : null}

            {/* Filter Pills */}
            <div className="inline-flex flex-wrap bg-slate-100 p-0.5 rounded-xl border border-slate-200 gap-0.5">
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
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {activeTrapBucket ? (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
            <span>
              Đang lọc theo bẫy:{' '}
              <strong>{activeTrapBucket.label}</strong> ({visibleRows.length} câu hiển thị)
            </span>
            <button
              type="button"
              onClick={() => setSelectedTrapKey(null)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-indigo-700 font-semibold hover:bg-indigo-100"
            >
              <X className="w-3 h-3" />
              <span>Bỏ lọc bẫy</span>
            </button>
          </div>
        ) : null}

        <HighlightVocabContainer
          enabled={Boolean(onSaveVocabCard)}
          onRequestQuickAdd={(draft) => setQuickVocabDraft(draft)}
          onAddChunkHighlight={(qId, hl) => void handleAddQuestionChunk(qId, hl)}
          className="space-y-3"
        >
          {visibleRows.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
              Không có câu nào khớp bộ lọc hiện tại.{' '}
              <button
                type="button"
                onClick={() => {
                  setTableFilter('all');
                  setSelectedTrapKey(null);
                }}
                className="font-bold text-indigo-600 hover:underline ml-1"
              >
                Xem tất cả {diagnostics.rows.length} câu
              </button>
            </div>
          ) : null}
          {visibleRows.map((row) => {
            const q = row.question;
            const a = row.answer;
            const eb = row.errorItem;
            const waitingTag = eb && eb.error_tags.length === 0;
            const isHighlighted = highlightedQuestionId === q.id;
            const rowIdxInAll = diagnostics.rows.findIndex(
              (r) => r.question.id === q.id
            );

            return (
              <div
                key={q.id}
                id={`question-card-${q.id}`}
                data-vocab-source={q.source_label}
                className={`scroll-mt-20 p-4 rounded-xl border space-y-3 print-break-inside-avoid transition-all duration-300 ${
                  isHighlighted
                    ? 'ring-2 ring-indigo-500 ring-offset-2 border-indigo-400 bg-indigo-50/35'
                    : !a.is_correct
                    ? 'border-rose-200 bg-rose-50/25'
                    : a.is_lucky_guess
                    ? 'border-amber-200 bg-amber-50/25'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 text-xs font-bold bg-slate-900 text-white rounded tabular-nums">
                      Câu {q.order_index} • Part {q.part}
                    </span>
                    <span className="text-xs font-semibold text-slate-700">{q.source_label}</span>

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
                        <span className="px-2 py-0.5 text-[11px] font-bold bg-rose-100 text-rose-800 rounded-full">
                          Sai: Trả lời &ldquo;{stuDisplay}&rdquo; (Đúng: {corDisplay})
                        </span>
                      ) : a.is_lucky_guess ? (
                        <span className="px-2 py-0.5 text-[11px] font-bold bg-amber-100 text-amber-900 rounded-full inline-flex items-center gap-1">
                          <Flag className="w-3 h-3" /> Đúng do Khoanh đại ({corDisplay})
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-[11px] font-bold bg-emerald-100 text-emerald-800 rounded-full">
                          Đúng ({stuDisplay})
                        </span>
                      );
                    })()}

                    {waitingTag ? (
                      <span className="px-2 py-0.5 text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded-full">
                        Error Bank: Chờ gắn nhãn
                      </span>
                    ) : eb ? (
                      <span className="px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-700 rounded-full">
                        Đã đồng bộ Error Bank
                      </span>
                    ) : null}
                  </div>

                  {/* Telemetry badges — ẨN hoàn toàn giây làm bài cho Listening (Part <= 4) */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {q.part >= 5 && a.time_spent_seconds > 0 ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold tabular-nums ${
                          row.isReadingSlow || row.isReadingRushed
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-100 text-slate-700'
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
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        Đổi {a.answer_change_count} lần ({a.initial_option} → {a.selected_option})
                      </span>
                    ) : null}

                    {q.part <= 4 && a.audio_replay_count > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold tabular-nums">
                        <Volume2 className="w-3 h-3" /> Nghe lại {a.audio_replay_count}x
                      </span>
                    ) : null}

                    {eb ? (() => {
                      const { taught, taughtAt } = getErrorTaughtState(eb, taughtMap);
                      const formattedAt = formatTaughtAtVi(taughtAt);
                      return (
                        <button
                          type="button"
                          onClick={() => void handleToggleTaughtForError(eb)}
                          title={
                            taught
                              ? formattedAt
                                ? `Đã giảng cho HS lúc ${formattedAt} · Bấm để chuyển lại Chưa giảng`
                                : 'Đã giảng cho HS · Bấm để chuyển lại Chưa giảng'
                              : 'Bấm để đánh dấu đã giảng câu này cho học sinh'
                          }
                          className={`no-print inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold transition-colors ${
                            taught
                              ? 'bg-[#EBFBF5] text-[#0D6E50] border border-[#119C72]/45 hover:bg-[#DCF7EC]'
                              : 'border border-dashed border-amber-300 bg-amber-50/60 text-amber-800 hover:bg-amber-100/70'
                          }`}
                        >
                          {taught ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#119C72]" />
                          ) : (
                            <Circle className="w-3 h-3" />
                          )}
                          <span>{taught ? 'Đã giảng cho HS' : 'Chưa giảng cho HS'}</span>
                        </button>
                      );
                    })() : null}

                    <button
                      type="button"
                      onClick={() => {
                        setLiveReviewStartIdx(Math.max(0, rowIdxInAll));
                        setLiveReviewOpen(true);
                      }}
                      className="no-print inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                    >
                      <Highlighter className="w-3 h-3" />
                      <span>Chữa câu này</span>
                    </button>
                  </div>
                </div>

                {/* Full Question Stem + Options A-D/A-C + Listening Script & Evidence Drawer */}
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
                  const refreshed = liveListeningRefreshMap.get(q.id)?.diag;
                  const displayPrimaryTag =
                    (eb?.tag_verified ? eb.primary_tag : refreshed?.primary_tag ?? eb?.primary_tag) ??
                    null;
                  const displayAutoReason =
                    refreshed?.auto_tag_reason ?? eb?.auto_tag_reason ?? null;
                  const displayEvidence =
                    refreshed?.diagnostic_evidence ?? eb?.diagnostic_evidence ?? null;

                  const effectiveEbForBadges: ErrorBankRecord | undefined = eb
                    ? {
                        ...eb,
                        primary_tag: displayPrimaryTag,
                        error_tags: eb.tag_verified
                          ? eb.error_tags
                          : refreshed?.error_tags ?? eb.error_tags,
                        auto_tags: refreshed?.error_tags ?? eb.auto_tags,
                        auto_confidence:
                          refreshed?.auto_confidence ?? eb.auto_confidence,
                        auto_tag_reason: displayAutoReason,
                        diagnostic_evidence: displayEvidence,
                      }
                    : undefined;

                  return (
                    <>
                      <GradingQuestionOptionsPanel
                        part={q.part}
                        questionFormat={q.question_format}
                        questionText={q.question_text}
                        customQuestionNode={
                          <div className="space-y-1.5">
                            <ChunkedTextRenderer
                              text={q.question_text}
                              questionId={q.id}
                              targetField="question_text"
                              highlights={questionChunksMap[q.id] ?? q.chunk_highlights ?? []}
                              canEdit
                              onRemoveHighlight={(hlId) =>
                                void handleRemoveQuestionChunk(q.id, hlId)
                              }
                              className="text-sm sm:text-[15px] font-semibold text-slate-900"
                            />
                            {(questionChunksMap[q.id]?.length ?? 0) > 0 ? (
                              <button
                                type="button"
                                onClick={() => void handleClearQuestionChunks(q.id)}
                                className="no-print text-[11px] font-medium text-slate-400 hover:text-rose-600 underline"
                              >
                                Xóa toàn bộ màu của câu
                              </button>
                            ) : null}
                          </div>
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
                        diagnosticEvidence={displayEvidence}
                        primaryTag={displayPrimaryTag}
                        autoTagReason={displayAutoReason}
                        showDiagnosisCallout={Boolean(
                          q.part <= 4 &&
                            (row.needsReview || displayAutoReason || displayEvidence)
                        )}
                        canEditScript={q.part <= 4}
                        questionNumber={
                          extractCanonicalQuestionCode(
                            q.source_label,
                            q.question_text,
                            q.audio_url
                          ).qKey ?? q.order_index
                        }
                        onSaveQuickScript={(nextScript) =>
                          handleSaveQuickScript(row, nextScript)
                        }
                        onBulkSyncDetectedScripts={(entries) =>
                          handleBulkSyncEntries(entries)
                        }
                        onChangeCorrectOption={(newOpt) =>
                          handleChangeCorrectOption(q.id, newOpt)
                        }
                        canEditAudioUrl={q.part <= 4}
                        onSaveQuickAudioUrl={async (nextUrl) => {
                          const clean = nextUrl.trim();
                          setAudioUrlOverrides((prev) => ({ ...prev, [q.id]: clean }));
                          await dataService.updateQuestionAudioUrl(
                            q.id,
                            clean || null,
                            eb?.id ?? null
                          );
                          onNotify('Đã lưu link MP3 gốc cho câu hỏi này!');
                        }}
                      />

                      {/* Quick Error Tagging (Auto-Tag Review + 1-click Verify / Edit) */}
                      <div className="space-y-2 pt-1">
                        {effectiveEbForBadges ? (
                          <ErrorTagBadgesAndActions
                            item={effectiveEbForBadges}
                            compact
                            resolvedScript={resolved.script}
                            telemetry={{
                              switchedCorrectToWrong: row.switchedCorrectToWrong,
                              initialOption: a.initial_option,
                              selectedOption: a.selected_option,
                              isLuckyGuess: a.is_lucky_guess,
                              isUnanswered: row.isUnanswered,
                              audioReplayCount: a.audio_replay_count,
                              timeSpentSeconds: q.part >= 5 ? a.time_spent_seconds : 0,
                            }}
                            onVerify={async (id) => {
                              await onUpdateErrorItem(id, {
                                tag_verified: true,
                                verified_at: new Date().toISOString(),
                              });
                              onNotify('Đã xác nhận nhãn lỗi!');
                            }}
                            onSaveTags={async (id, payload) => {
                              await onUpdateErrorItem(id, {
                                error_tags: payload.error_tags,
                                primary_tag:
                                  payload.primary_tag ?? payload.error_tags[0] ?? null,
                                tag_source: 'teacher',
                                tag_verified: true,
                                verified_at: new Date().toISOString(),
                              });
                              onNotify('Đã lưu nhãn lỗi giáo viên!');
                            }}
                          />
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-slate-500 mr-1">
                              Thêm vào Kho Câu yếu với nhãn:
                            </span>
                            {getTagsForPart(q.part)
                              .slice(0, 6)
                              .map((meta) => (
                                <button
                                  key={meta.id}
                                  type="button"
                                  onClick={() => handleToggleTag(row, meta.id)}
                                  className="px-2 py-0.5 rounded-full text-[11px] font-medium border bg-white text-slate-600 border-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 transition-colors"
                                >
                                  + {getTagShortLabel(meta.id)}
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    </>
                  );
                })()}

                  {eb ? (
                    <div className="no-print flex items-center gap-2">
                      <input
                        type="text"
                        value={noteDrafts[eb.id] ?? eb.teacher_note}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [eb.id]: e.target.value }))
                        }
                        placeholder="Thêm ghi chú sửa bài cho câu này..."
                        className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveTeacherNote(row)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200"
                      >
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Lưu ghi chú</span>
                      </button>
                    </div>
                  ) : null}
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
            className="w-full p-3.5 text-sm bg-slate-50 border border-slate-200 rounded-xl font-sans leading-relaxed focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setZaloModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={handleCopyZalo}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Sao chép gửi Zalo ngay</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Live 1-1 Review & Visual Chunking Presentation Overlay */}
      {liveReviewOpen ? (
        <LiveReviewOverlay
          rows={diagnostics.rows}
          initialIndex={liveReviewStartIdx}
          onClose={() => setLiveReviewOpen(false)}
          onUpdateChunks={handleUpdateChunks}
          onToggleErrorTag={handleToggleTag}
          onRequestQuickVocab={onSaveVocabCard ? (d) => setQuickVocabDraft(d) : undefined}
        />
      ) : null}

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

      <AssignListeningRedoModal
        open={listeningRedoModalOpen}
        onClose={() => setListeningRedoModalOpen(false)}
        student={student}
        defaultTitle={`Làm lại Listening · ${assignment.title}`}
        track={assignment.track ?? 'toeic'}
        sourceSubmissionId={submission.id}
        sourceAssignmentId={assignment.id}
        candidates={wrongListeningCandidates}
        onNotify={(m) => onNotify(m)}
      />

      {/* Quick Answer Key Audit & Bulk Regrade Modal */}
      <QuickAnswerKeyAuditModal
        open={keyAuditModalOpen}
        onClose={() => setKeyAuditModalOpen(false)}
        title={`${assignment.title} (${assignment.code})`}
        questions={effectiveQuestions}
        answers={effectiveAnswers}
        onApplyChanges={handleApplyAuditKeyChanges}
      />

      {/* Bulk Script Paste Modal */}
      <Modal
        open={bulkScriptModalOpen}
        onClose={() => setBulkScriptModalOpen(false)}
        title="Dán Audio Script hàng loạt cả đề"
        subtitle="Hỗ trợ tách tự động theo số câu (VD: 7. / Q7. / Question 7 / 2022-T1-Q7 / 32-34) và đồng bộ chéo toàn Workspace"
        maxWidthClass="max-w-3xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-500">
              {bulkScriptPreviewMatches.length > 0
                ? `Đã khớp ${bulkScriptPreviewMatches.length}/${listeningSubmissionQuestions.length} câu Nghe trong bài nộp này`
                : 'Dán nội dung Script bên trên để xem trước các câu khớp'}
            </span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={savingBulkScripts}
                onClick={() => setBulkScriptModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={savingBulkScripts || !bulkScriptText.trim()}
                onClick={async () => {
                  setSavingBulkScripts(true);
                  setBulkScriptError(null);
                  try {
                    const entries = parseBulkListeningScriptsByQuestionNumber(
                      bulkScriptText
                    );
                    await handleBulkSyncEntries(entries);
                    setBulkScriptModalOpen(false);
                    setBulkScriptText('');
                  } catch (err) {
                    setBulkScriptError(
                      err instanceof Error
                        ? err.message
                        : 'Không thể đồng bộ Script hàng loạt.'
                    );
                  } finally {
                    setSavingBulkScripts(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {savingBulkScripts
                    ? 'Đang đồng bộ...'
                    : `Đồng bộ ngay ${bulkScriptPreviewMatches.length > 0 ? bulkScriptPreviewMatches.length : ''} câu`}
                </span>
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-3">
          <textarea
            rows={10}
            value={bulkScriptText}
            onChange={(e) => {
              setBulkScriptText(e.target.value);
              if (bulkScriptError) setBulkScriptError(null);
            }}
            placeholder={
              "Dán nguyên bộ Script từ Q1 đến Q31 hoặc từng nhóm câu vào đây. Ví dụ:\n\n2022-T1-Q7.\nWhere is the meeting room?\n(A) On the second floor.\n(B) At 2 P.M.\n(C) Yes, I met her.\n\n8.\nWould you like coffee or tea?\n(A) Tea, please.\n(B) In the kitchen.\n(C) Yes, I did."
            }
            className="w-full p-3.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          />

          {bulkScriptPreviewMatches.length > 0 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-1.5 text-xs text-emerald-900">
              <div className="font-bold">
                ✓ Khớp tự động {bulkScriptPreviewMatches.length} câu trong bài này:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {bulkScriptPreviewMatches.map((m) => (
                  <span
                    key={m.question.id}
                    className="px-2 py-0.5 rounded-md bg-white border border-emerald-200 font-semibold text-emerald-800"
                  >
                    Câu {m.question.order_index} ({m.code})
                  </span>
                ))}
              </div>
            </div>
          ) : bulkScriptText.trim() ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
              Chưa khớp câu nào trong bài hiện tại — hãy đảm bảo có số thứ tự đầu câu (VD: <code>7.</code>, <code>Q11.</code>, <code>2022-T1-Q14</code>).
            </div>
          ) : null}

          {bulkScriptError ? (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {bulkScriptError}
            </div>
          ) : null}
        </div>
      </Modal>
    </div>
  );
};
