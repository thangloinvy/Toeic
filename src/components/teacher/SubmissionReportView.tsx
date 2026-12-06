import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  FileSpreadsheet,
  Flag,
  Headphones,
  Highlighter,
  MessageSquareShare,
  MonitorPlay,
  Printer,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  getTagShortLabel,
  getTagsForPart,
} from '../../constants/errorTaxonomy';
import {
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
  formatDurationVi,
} from '../../utils/reporting';
import { formatDateVi } from '../../utils/srs';
import { Modal } from '../ui/Modal';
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
import { resolveListeningScript } from '../../utils/listeningScriptParser';
import {
  fetchGitHubReleaseAudioAssets,
  getSavedAudioBaseUrl,
  type GitHubReleaseAsset,
} from '../../services/audioUrlService';
import {
  buildWorkspaceQuestionLookup,
  resolveQuestionRealAudioAndScript,
} from '../../utils/questionAudioResolver';

interface SubmissionReportViewProps {
  submission: SubmissionRecord;
  assignment: AssignmentRecord;
  student: StudentRecord;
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
  onNotify: (msg: string) => void;
}

export const SubmissionReportView: React.FC<SubmissionReportViewProps> = ({
  submission,
  assignment,
  student,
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
  onNotify,
}) => {
  const [tableFilter, setTableFilter] = useState<'focus' | 'all'>('focus');
  const [reanalyzingListening, setReanalyzingListening] = useState(false);
  const [zaloModalOpen, setZaloModalOpen] = useState(false);
  const [liveReviewOpen, setLiveReviewOpen] = useState(false);
  const [listeningRedoModalOpen, setListeningRedoModalOpen] = useState(false);
  const [liveReviewStartIdx, setLiveReviewStartIdx] = useState(0);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [quickVocabDraft, setQuickVocabDraft] = useState<QuickAddVocabDraft | null>(null);
  const [scriptOverrides, setScriptOverrides] = useState<Record<string, string>>({});
  const [audioUrlOverrides, setAudioUrlOverrides] = useState<Record<string, string>>({});
  const [githubAssets, setGithubAssets] = useState<GitHubReleaseAsset[]>([]);
  const autoSyncedKeysRef = useRef<Set<string>>(new Set());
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
          return {
            ...q,
            audio_script: overriddenScript || resolvedMedia.inheritedScript || null,
            audio_url: resolvedMedia.audioUrl ?? overriddenUrl,
          };
        }

        return {
          ...q,
          audio_script: overriddenScript,
          audio_url: overriddenUrl,
        };
      }),
    [questions, scriptOverrides, audioUrlOverrides, workspaceLookup, githubAssets]
  );

  const diagnostics = useMemo(
    () => analyzeSubmission(submission, effectiveQuestions, answers, errorBank),
    [submission, effectiveQuestions, answers, errorBank]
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

  const handleSaveQuickScript = async (row: AnalyzedAnswerRow, nextScript: string) => {
    const q = row.question;
    const cleanScript = nextScript.trim();
    setScriptOverrides((prev) => ({ ...prev, [q.id]: cleanScript }));
    await dataService.updateQuestionAudioScript(q.id, cleanScript || null);

    const updatedQ = { ...q, audio_script: cleanScript || null };
    const updatedGroup = effectiveQuestions.map((m) =>
      m.id === q.id ? updatedQ : m
    );
    const groupMates = updatedGroup.filter(
      (m) =>
        (Boolean(q.group_id) && m.group_id === q.group_id) ||
        (Boolean(q.audio_url) && m.audio_url === q.audio_url)
    );
    const orderInGroup = groupMates.findIndex((m) => m.id === q.id);

    if (row.errorItem) {
      const diag = autoTagErrorQuestion({
        part: q.part,
        group_id: q.group_id,
        question_text: q.question_text,
        passage_text: q.passage_text,
        audio_script: cleanScript || null,
        audio_url: q.audio_url,
        options: q.options,
        correct_option: q.correct_option,
        explanation: q.explanation,
        evidence_sentence: q.evidence_sentence,
        source_label: q.source_label,
        order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
        groupQuestions: groupMates,
        selected_option: row.answer?.selected_option ?? row.errorItem.selected_option ?? null,
        initial_option: row.answer?.initial_option ?? null,
        is_correct: row.answer?.is_correct ?? false,
        is_lucky_guess: row.answer?.is_lucky_guess ?? false,
        time_spent_seconds: row.answer?.time_spent_seconds ?? 0,
        answer_change_count: row.answer?.answer_change_count ?? 0,
        audio_replay_count: row.answer?.audio_replay_count ?? 0,
      });

      const patch: Partial<ErrorBankRecord> = row.errorItem.tag_verified
        ? {
            audio_script: cleanScript || null,
            auto_tags: diag.error_tags,
            auto_confidence: diag.auto_confidence,
            auto_tag_reason: diag.auto_tag_reason,
            diagnostic_evidence: diag.diagnostic_evidence ?? null,
          }
        : {
            audio_script: cleanScript || null,
            error_tags: diag.error_tags,
            auto_tags: diag.error_tags,
            primary_tag: diag.primary_tag,
            auto_confidence: diag.auto_confidence,
            auto_tag_reason: diag.auto_tag_reason,
            diagnostic_evidence: diag.diagnostic_evidence ?? null,
            sub_skill: diag.sub_skill,
          };
      await onUpdateErrorItem(row.errorItem.id, patch);
    }

    onNotify('Đã lưu Audio Script và phân tích lại lỗi câu này!');
  };

  const visibleRows = useMemo(() => {
    if (tableFilter === 'all') return diagnostics.rows;
    const focus = diagnostics.rows.filter((r) => r.needsReview);
    return focus.length > 0 ? focus : diagnostics.rows;
  }, [diagnostics.rows, tableFilter]);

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
    submission.score_total > 0
      ? Math.round((submission.score_correct / submission.score_total) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {/* Top Action Bar (hidden when printing A4) */}
      <div className="no-print bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Danh sách bài nộp</span>
          </button>
          <div>
            <div className="text-sm font-bold text-slate-900">{assignment.title}</div>
            <div className="text-xs text-slate-500">
              Học sinh: <b>{student.name}</b> • Nộp lúc{' '}
              {formatDateVi(submission.submitted_at)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setLiveReviewStartIdx(0);
              setLiveReviewOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            <MonitorPlay className="w-3.5 h-3.5" />
            <span>Chữa bài trực tiếp (Chunking)</span>
          </button>

          <button
            type="button"
            disabled={wrongListeningCandidates.length === 0}
            onClick={() => setListeningRedoModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-extrabold text-white bg-[var(--ux-accent)] hover:opacity-95 disabled:opacity-45 rounded-lg shadow-2xs transition-opacity"
            title={
              wrongListeningCandidates.length === 0
                ? 'Học sinh không có câu Listening sai nào trong bài nộp này'
                : 'Giao bài Làm lại 2 bước (Chép chính tả câu chốt + Nghe làm lại câu sai)'
            }
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>
              Yêu cầu Làm lại Câu Nghe sai ({wrongListeningCandidates.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setZaloModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
          >
            <MessageSquareShare className="w-3.5 h-3.5" />
            <span>Copy báo cáo gửi Zalo</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500" />
            <span>Xuất PDF / In</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportSubmissionCsv(student, assignment, diagnostics.rows);
              onNotify('Đã tải file CSV (mở chuẩn tiếng Việt trên Excel).');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Xuất CSV / Excel</span>
          </button>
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
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Điểm số bài làm
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {submission.score_correct}/{submission.score_total}
            </span>
            <span className="text-sm font-semibold text-blue-600 tabular-nums">({pct}%)</span>
            {(() => {
              const scaledLbl = formatScaledScoreLabel({
                track: assignment.track,
                score_scale_type: submission.score_scale_type,
                scaled_score: submission.scaled_score,
                score_correct: submission.score_correct,
                score_total: submission.score_total,
              });
              return scaledLbl ? (
                <span className="ml-auto px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-sm font-extrabold tabular-nums">
                  {scaledLbl}
                </span>
              ) : null;
            })()}
          </div>
          <div className="text-xs text-slate-500 mt-2">
            Điểm tích lũy: {student.current_listening + student.current_reading} /{' '}
            {student.target_score}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wider">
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

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Thời gian thực tế vs Mục tiêu
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {formatDurationVi(submission.total_seconds)}
            </span>
          </div>
          <div className="mt-2 text-xs">
            {submission.total_seconds > assignment.time_limit_minutes * 60 ? (
              <span className="text-rose-700 font-semibold">
                Vượt mục tiêu {assignment.time_limit_minutes} phút (+
                {Math.round((submission.total_seconds - assignment.time_limit_minutes * 60) / 60)}{' '}
                phút)
              </span>
            ) : (
              <span className="text-emerald-700 font-semibold">
                Đạt chuẩn mục tiêu {assignment.time_limit_minutes} phút
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 2. Red Flags Smart Warning Box + 3. Time-Log Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 print-break-inside-avoid">
        {/* Red Flags (5 cols) */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-rose-50 text-rose-600">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Hộp Cảnh báo thông minh (Red Flags)
              </h2>
              <p className="text-xs text-slate-500">
                Tự động trích xuất bất thường từ dữ liệu hành vi học sinh
              </p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div
              className={`p-3 rounded-xl border ${
                diagnostics.redFlags.luckyGuessCorrectRows.length > 0
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              <div className="font-bold flex items-center justify-between">
                <span>1. Đúng nhưng tích "Khoanh đại"</span>
                <span className="tabular-nums">
                  {diagnostics.redFlags.luckyGuessCorrectRows.length} câu
                </span>
              </div>
              {diagnostics.redFlags.luckyGuessCorrectRows.length > 0 ? (
                <div className="mt-1 text-[11px]">
                  Cần chữa như câu sai:{' '}
                  <b>
                    {diagnostics.redFlags.luckyGuessCorrectRows
                      .map((r) => `Câu ${r.question.order_index} (${r.question.source_label})`)
                      .join(', ')}
                  </b>
                </div>
              ) : null}
            </div>

            <div
              className={`p-3 rounded-xl border ${
                diagnostics.redFlags.slowPart5Rows.length > 0 ||
                diagnostics.redFlags.rushedPart5Rows.length > 0
                  ? 'bg-rose-50 border-rose-200 text-rose-950'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              <div className="font-bold flex items-center justify-between">
                <span>2. Part 5 quá chậm (&gt;35s) hoặc quá vội (&lt;5s)</span>
                <span className="tabular-nums">
                  {diagnostics.redFlags.slowPart5Rows.length +
                    diagnostics.redFlags.rushedPart5Rows.length}{' '}
                  câu
                </span>
              </div>
              {diagnostics.redFlags.slowPart5Rows.length > 0 ? (
                <div className="mt-1 text-[11px]">
                  Kẹt tách cụm (&gt;35s):{' '}
                  <b>
                    {diagnostics.redFlags.slowPart5Rows
                      .map((r) => `Câu ${r.question.order_index} (${r.answer.time_spent_seconds}s)`)
                      .join(', ')}
                  </b>
                </div>
              ) : null}
              {diagnostics.redFlags.rushedPart5Rows.length > 0 ? (
                <div className="mt-0.5 text-[11px]">
                  Khoanh ẩu (&lt;5s):{' '}
                  <b>
                    {diagnostics.redFlags.rushedPart5Rows
                      .map((r) => `Câu ${r.question.order_index} (${r.answer.time_spent_seconds}s)`)
                      .join(', ')}
                  </b>
                </div>
              ) : null}
            </div>

            <div
              className={`p-3 rounded-xl border ${
                diagnostics.redFlags.switchedCorrectToWrongRows.length > 0
                  ? 'bg-rose-50 border-rose-200 text-rose-950'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              <div className="font-bold flex items-center justify-between">
                <span>3. Đổi đáp án từ Đúng sang Sai</span>
                <span className="tabular-nums">
                  {diagnostics.redFlags.switchedCorrectToWrongRows.length} câu
                </span>
              </div>
              {diagnostics.redFlags.switchedCorrectToWrongRows.length > 0 ? (
                <div className="mt-1 text-[11px]">
                  {diagnostics.redFlags.switchedCorrectToWrongRows
                    .map(
                      (r) =>
                        `Câu ${r.question.order_index}: đổi ${r.answer.initial_option} → ${r.answer.selected_option}`
                    )
                    .join(', ')}
                </div>
              ) : null}
            </div>

            <div
              className={`p-3 rounded-xl border ${
                diagnostics.redFlags.tabSwitchCount > 0
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              <div className="font-bold flex items-center justify-between">
                <span>4. Số lần rời màn hình / chuyển tab</span>
                <span className="tabular-nums">{diagnostics.redFlags.tabSwitchCount} lần</span>
              </div>
            </div>
          </div>
        </div>

        {/* Time-Log Chart (7 cols) */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-sm font-bold text-slate-900">
              Biểu đồ Time-Log theo từng Part (Thực tế vs Mục tiêu)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              So sánh thời gian ghi nhận (phút) với ngưỡng chuẩn Part 5 ≤14p, Part 6 ≤8p, Single ≤30p, Double ≤12p
            </p>
          </div>

          <div className="h-[235px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={diagnostics.timeLogComparison}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                />
                <Tooltip
                  contentStyle={{ borderRadius: '10px', borderColor: '#e2e8f0', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="actualMinutes"
                  name="Thực tế (phút)"
                  fill="#e11d48"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={28}
                />
                <Bar
                  dataKey="targetMinutes"
                  name="Mục tiêu (phút)"
                  fill="#2563eb"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 4. Per-Question Breakdown & Auto Error Bank Sync */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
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

            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setTableFilter('focus')}
                className={`px-3 py-1 rounded-md text-xs font-medium ${
                  tableFilter === 'focus'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ưu tiên cần chữa ({diagnostics.rows.filter((r) => r.needsReview).length})
              </button>
              <button
                type="button"
                onClick={() => setTableFilter('all')}
                className={`px-3 py-1 rounded-md text-xs font-medium ${
                  tableFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả câu ({diagnostics.rows.length})
              </button>
            </div>
          </div>
        </div>

        <HighlightVocabContainer
          enabled={Boolean(onSaveVocabCard)}
          onRequestQuickAdd={(draft) => setQuickVocabDraft(draft)}
          onAddChunkHighlight={(qId, hl) => void handleAddQuestionChunk(qId, hl)}
          className="space-y-3"
        >
          {visibleRows.map((row) => {
            const q = row.question;
            const a = row.answer;
            const eb = row.errorItem;
            const waitingTag = eb && eb.error_tags.length === 0;
            const rowIdxInAll = diagnostics.rows.findIndex(
              (r) => r.question.id === q.id
            );

            return (
              <div
                key={q.id}
                data-vocab-source={q.source_label}
                className={`p-4 rounded-xl border space-y-3 print-break-inside-avoid ${
                  !a.is_correct
                    ? 'border-rose-200 bg-rose-50/25'
                    : a.is_lucky_guess
                      ? 'border-amber-200 bg-amber-50/25'
                      : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 text-xs font-bold bg-slate-900 text-white rounded">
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
                          Sai: Trả lời "{stuDisplay}" (Đúng: {corDisplay})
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

                  {/* Telemetry badges */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold tabular-nums ${
                        row.isSlowPart5 || row.isRushedPart5
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      {a.time_spent_seconds}s
                    </span>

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

                    {a.audio_replay_count > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">
                        <Volume2 className="w-3 h-3" /> Nghe lại {a.audio_replay_count}x
                      </span>
                    ) : null}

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
                        onSaveQuickScript={(nextScript) =>
                          handleSaveQuickScript(row, nextScript)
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
    </div>
  );
};
