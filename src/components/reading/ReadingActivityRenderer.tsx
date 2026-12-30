import { ReadingWriting, WritingBox, WritingPrompt } from './ReadingWriting';
import { readingInstructionVi } from './readingInstructions';
import { ExerciseInstruction, InstructionLanguage, useInstructionLanguage } from '../shared/ExerciseInstruction';
import { ReadingTimeline } from './ReadingTimeline';
import { DialogueOrder } from './DialogueOrder';
import { DialogueExerciseBoard, type DialogueExerciseProps } from './DialogueExerciseBoard';
import { dialogueTurns, usesDialogueOrder } from './dialogueOrderModel';
import { usesReadingTimeline, moveEvent } from './readingTimelineModel';
import { wordKey, wordLimits } from './sentenceConnectorModel';
import { readingTemplateKeyKind } from '../../utils/readingTemplateKey';
import { FollowUpNotes, ListEditor, numberedList, CorrectionFields, PassageFields } from './ReadingFollowUp';
import { TrueFalseResponse } from '../shared/TrueFalseResponse';
import { needsCorrection, validCorrection } from '../../utils/trueFalse';
import { splitUnderlined, type ReadingContext } from './readingContexts';
import { DecodeMeanings, Dialogue, InlineWord, OriginalPhrase, ResearchNotes, StorySequence } from './ReadingTemplates';
import { ReadingJudgmentReview } from './ReadingJudgmentReview';
import { ListeningTrueFalseTemplate } from './ListeningTrueFalseTemplate';
import { isListeningTrueFalseActivity } from '../../utils/listeningTrueFalseTemplate';
import { ReadingItemReflectionPanel } from './ReadingReflectionMatrixCard';
import type { LabeledEvidenceMark } from '../../utils/evidenceHighlightHelper';
import { ExerciseChoice } from '../exam/ExerciseChoice';
import { MascotGuideTip } from '../mascots/MascotGuideTip';
import React, { useId, useEffect, useMemo, useRef, useState } from 'react';
import { ReadingActivityFeedback } from './ReadingActivityFeedback';
import { ReadingCitationLinks } from './ReadingCitationLinks';
import { FcQuestionFeedbackButton, FcSentenceFocus } from '../ui/patterns';
import { WorksheetInlineLinks } from '../shared/WorksheetInlineLinks';
import { splitWorksheetLinks } from '../../utils/worksheetLinks';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  GripVertical,
  Headphones,
  Keyboard,
  MapPin,
  MessageSquareQuote,
  RotateCcw,
  Shuffle,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  getActivityGeneralNote,
  getQuestionFeedback,
  questionRequiresReadingRedo,
} from '../../utils/readingFeedbackCodec';
import { WordDiffComparison } from './WordDiffComparison';
import { MultiSelectRemediationPanel } from './MultiSelectRemediationPanel';
import { resolveAudioUrl } from '../../services/audioUrlService';
import {
  buildSameOriginAudioProxyUrl,
  getInitialPlayableAudioUrl,
  isGitHubReleaseDownloadUrl,
  recoverPlayableAudioSrc,
} from '../../utils/audioPlaybackHelper';
import { normalizeReadingImageUrl } from '../../utils/readingSectionImageEditor';
import { UnifiedReadingMatchingBoard } from '../shared/UnifiedMatchingBoard';
import { SentenceMatching } from './SentenceMatching';
import { SentenceStoryBoard, type SentenceStoryProps } from './SentenceStory';
import { StoryOpinionPanel } from './StoryOpinionPanel';
import { SentenceConnectors } from './SentenceConnectors';
import type { SentenceFlow } from './useSentenceLinks';
import { sentenceMatchingTemplate } from './sentenceMatchModel';
import { ReadingWordSearchBoard } from './ReadingWordSearchBoard';
import {
  FillWordBankPayload,
  InlineChoicePayload,
  isManualReadingGradingMode,
  MatchingPayload,
  MultipleChoicePayload,
  MultiSelectPayload,
  MultiSelectRemediationState,
  OrderingPayload,
  ReadingActivityRecord,
  ReadingManualEvaluationEntry,
  ReadingStudentActivityAnswer,
  ReadingSubmissionGradingStatus,
  ReadingSubmissionStatus,
  ReadingTeacherItemNotesMap,
  ShortAnswerPayload,
  ShortAnswerStudentResponse,
  TextHighlightPayload,
  TrueFalsePayload,
  WritingProjectPayload,
  WritingProjectStudentResponse,
} from '../../types/reading';
import {
  countWordsInText,
  evaluateGapAnswerDetail,
  evaluateReadingActivity,
  extractUnscrambleTokensFromPrompt,
  joinUnscrambleTokens,
  normalizeClozePassageTokens,
  resolveTrueFalseItemReview,
  splitSentenceByBlanks,
  tokenizeHighlightPassage,
} from '../../utils/readingEngine';
import {
  computeMultiSelectRemediationProgress,
  getMultiSelectRemediationTasks,
} from '../../utils/multiSelectRemediationEngine';

export type ReadingRendererMode = 'taking' | 'review' | 'preview' | 'key_editor';

interface ReadingActivityRendererProps {
  activity: ReadingActivityRecord;
  conversation?: DialogueExerciseProps;
  sentenceFlow?: SentenceFlow;
  sentenceStory?: SentenceStoryProps;
  readingContext?: ReadingContext;
  mode: ReadingRendererMode;
  value: ReadingStudentActivityAnswer;
  onChange?: (next: ReadingStudentActivityAnswer) => void;
  showAnswerPreview?: boolean;
  showTeacherSamples?: boolean;
  presentation?: "paper";
  separateModel?: boolean;
  reviewEvidence?: readonly LabeledEvidenceMark[];
  linkedAnswers?: { responses: Readonly<Record<string, string>>; onChange: (itemId: string, response: string) => void };
  itemNavigation?: {
    page?: number;
    activeItemId: string | null;
    standalone: boolean;
    labels: ReadonlyMap<string, string>;
  };
  teacherItemNote?: string;
  teacherItemNotes?: ReadingTeacherItemNotesMap;
  citationSource?: { sectionId: string; bookTitle: string; sectionTitle: string; contentMarkdown: string };
  isRedoRequired?: boolean;
  redoDrafts?: Record<string, string>;
  onRedoDraftChange?: (compositeKey: string, val: string) => void;
  onBlockedPaste?: () => void;
  explanationOpen?: boolean;
  onToggleExplanation?: () => void;
  bookId?: string;
  bookTitle?: string;
  sectionTitle?: string;
  studentId?: string;
  studentName?: string;
  submissionStatus?: ReadingSubmissionStatus;
  submissionGradingStatus?: ReadingSubmissionGradingStatus;
  manualEvaluation?: ReadingManualEvaluationEntry;
  remediationState?: MultiSelectRemediationState | null;
  onSaveMultiSelectRemediation?: (next: MultiSelectRemediationState) => Promise<void> | void;
  trueFalseReasons?: Record<string, string>;
  onTrueFalseReasonsChange?: (next: Record<string, string>) => void;
  savingRemediation?: boolean;
  externalSelectedEvidence?: { itemId: string; text: string; nonce: number } | null;
  onActiveEvidenceTargetChange?: (itemId: string | null) => void;
  activeEvidenceItemId?: string | null;
  retryRequestItemId?: string | null;
  onRetryConsumed?: () => void;
  onJumpToEvidence?: (evidenceText: string) => void;
  sectionPassage?: string;
  passageInWorksheetPane?: boolean;
  onQuickSaveVocabWord?: (draft: { word: string; meaning: string; exampleSentence?: string }) => void;
}

interface WordChipUnscrambleControlProps {
  tokens: string[];
  value: string;
  disabled?: boolean;
  onChange: (nextVal: string) => void;
}

const WordChipUnscrambleControl: React.FC<WordChipUnscrambleControlProps> = ({
  tokens,
  value,
  disabled = false,
  onChange,
}) => {
  const { lang, vi, toggle } = useInstructionLanguage();
  const [manualTyping, setManualTyping] = useState(false);
  const [pickedIndices, setPickedIndices] = useState<number[]>(() => {
    const remaining = String(value ?? '').trim().toLowerCase();
    if (!remaining) return [];
    const matched: number[] = [];
    let cursor = remaining;
    for (let step = 0; step < tokens.length; step++) {
      let foundIdx = -1;
      for (let idx = 0; idx < tokens.length; idx++) {
        if (matched.includes(idx)) continue;
        const tokLow = tokens[idx].toLowerCase();
        if (cursor.startsWith(tokLow)) {
          foundIdx = idx;
          cursor = cursor.slice(tokLow.length).trimStart();
          break;
        }
      }
      if (foundIdx === -1) break;
      matched.push(foundIdx);
    }
    return matched;
  });

  const handlePickIndex = (idx: number) => {
    if (disabled) return;
    if (pickedIndices.includes(idx)) return;
    const next = [...pickedIndices, idx];
    setPickedIndices(next);
    onChange(joinUnscrambleTokens(next.map((i) => tokens[i])));
  };

  const handleRemovePosition = (pos: number) => {
    if (disabled) return;
    const next = pickedIndices.filter((_, i) => i !== pos);
    setPickedIndices(next);
    onChange(joinUnscrambleTokens(next.map((i) => tokens[i])));
  };

  const handleClear = () => {
    if (disabled) return;
    setPickedIndices([]);
    onChange('');
  };

  if (manualTyping) {
    return (
      <div className="space-y-1.5">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setManualTyping(false)}
            className="inline-flex items-center gap-1 text-xs font-bold text-[var(--fc-study-primary)] hover:underline"
          >
            <Shuffle className="w-3 h-3" />
            <span>Chuyển sang chạm ghép thẻ từ</span>
          </button>
        </div>
        <textarea
          rows={2}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Gõ lại câu hoàn chỉnh..."
          className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-white border border-[var(--fc-ui-divider)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
        />
      </div>
    );
  }

  return (
    <div className="p-3 rounded-xl bg-[var(--fc-study-selected)]/60 border border-[var(--fc-study-selected-border)] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-wide text-[var(--fc-study-primary)]">
          <Shuffle className="w-3.5 h-3.5" />
          <span lang={lang}>{vi ? 'Chạm từng thẻ từ để sắp xếp câu' : 'Tap the words to build a sentence.'}</span>
          {toggle}
        </span>
        <div className="flex items-center gap-2">
          {pickedIndices.length > 0 && !disabled ? (
            <button
              type="button"
              onClick={handleClear}
              className="text-xs font-bold text-[var(--fc-study-error)] hover:underline"
            >
              Xóa ghép
            </button>
          ) : null}
          {!disabled ? (
            <button
              type="button"
              onClick={() => setManualTyping(true)}
              className="inline-flex items-center gap-1 text-xs font-bold text-fc-muted hover:text-[var(--fc-study-primary)]"
            >
              <Keyboard className="w-3 h-3" />
              <span>Gõ tay</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Selected answer area */}
      <div className="min-h-[42px] p-2 rounded-lg bg-white border border-[var(--fc-study-selected-border)] flex flex-wrap items-center gap-1.5">
        {pickedIndices.length === 0 ? (
          <span className="text-xs text-fc-muted italic px-1">
            <span lang={lang}>{vi ? 'Chạm các thẻ từ bên dưới theo đúng thứ tự...' : 'Tap the words below in the right order…'}</span>
          </span>
        ) : (
          pickedIndices.map((tokIdx, pos) => (
            <button
              key={`${tokIdx}-${pos}`}
              type="button"
              disabled={disabled}
              onClick={() => handleRemovePosition(pos)}
              className="px-2.5 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-error)] text-white text-xs sm:text-sm font-bold shadow-2xs transition-colors disabled:opacity-70"
              title="Bấm để bỏ từ này"
            >
              {tokens[tokIdx]}
            </button>
          ))
        )}
      </div>

      {/* Available word chips */}
      <div className="flex flex-wrap gap-1.5">
        {tokens.map((tok, idx) => {
          const used = pickedIndices.includes(idx);
          return (
            <button
              key={`${tok}-${idx}`}
              type="button"
              disabled={disabled || used}
              onClick={() => handlePickIndex(idx)}
              className={`px-2.5 py-1 rounded-lg text-xs sm:text-sm font-bold border transition-all ${
                used
                  ? 'bg-fc-workspace text-fc-muted border-[var(--fc-ui-divider)] line-through cursor-default'
                  : 'bg-white text-fc-text border-fc-control hover:border-[var(--fc-study-primary)]/60 hover:bg-[var(--fc-study-selected)] shadow-2xs'
              }`}
            >
              {tok}
            </button>
          );
        })}
      </div>

      {value ? (
        <div className="text-xs text-fc-muted">
          Câu đang ghép: <b className="text-[var(--fc-ui-text)]">{value}</b>
        </div>
      ) : null}
    </div>
  );
};

export function renderRichTextWithInlineImages(
  raw: string,
  textClassName: string
): React.ReactNode {
  const parts = String(raw ?? '').split(/(!\[[^\]]*\]\(\s*<?[^\s)>"]+>?(?:\s+"[^"]*")?\s*\))/g);
  return (
    <div className="space-y-2.5">
      {parts.map((part, idx) => {
        const imgMatch = part.match(
          /^!\[([^\]]*)\]\(\s*<?([^\s)>"]+)>?(?:\s+"[^"]*")?\s*\)$/
        );
        if (imgMatch?.[2]) {
          return (
            <figure key={idx} className="my-1.5 flex justify-center">
              <img
                src={normalizeReadingImageUrl(imgMatch[2])}
                alt={imgMatch[1].trim() || 'Minh họa'}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="max-h-72 w-auto max-w-full rounded-xl border border-[var(--fc-study-selected-border)] shadow-xs bg-white object-contain"
              />
            </figure>
          );
        }
        const cleaned = part.replace(/^\n+|\n+$/g, '');
        if (!cleaned) return null;
        return (
          <p key={idx} className={textClassName}>
            <WorksheetInlineLinks text={cleaned} />
          </p>
        );
      })}
    </div>
  );
}

const InlineActivityAudioBar: React.FC<{ url: string; label: string }> = ({
  url,
  label,
}) => {
  const initialUrl = getInitialPlayableAudioUrl(url);
  const initialStage =
    isGitHubReleaseDownloadUrl(url) && initialUrl !== url
      ? initialUrl === buildSameOriginAudioProxyUrl(url)
        ? 1
        : 2
      : 0;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [rate, setRate] = useState<number>(1);
  const [activeSrc, setActiveSrc] = useState<string>(initialUrl);
  const [recovering, setRecovering] = useState(false);
  const [loadError, setLoadError] = useState<string>('');
  const recoveryStageRef = useRef<number>(initialStage);
  const objectUrlRef = useRef<string | null>(null);

  const revokeObjectUrl = () => {
    if (objectUrlRef.current) {
      try {
        URL.revokeObjectURL(objectUrlRef.current);
      } catch {
        // ignore
      }
      objectUrlRef.current = null;
    }
  };

  useEffect(() => {
    revokeObjectUrl();
    const nextInitial = getInitialPlayableAudioUrl(url);
    recoveryStageRef.current =
      isGitHubReleaseDownloadUrl(url) && nextInitial !== url
        ? nextInitial === buildSameOriginAudioProxyUrl(url)
          ? 1
          : 2
        : 0;
    setRecovering(false);
    setLoadError('');
    setActiveSrc(nextInitial);
    return () => {
      revokeObjectUrl();
    };
  }, [url]);

  const handleRateChange = (nextRate: number) => {
    setRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const maxStage = isGitHubReleaseDownloadUrl(url) ? 3 : 2;

  const tryRecoverActivityAudio = async () => {
    if (recoveryStageRef.current >= maxStage) {
      setLoadError('Không thể phát trực tiếp audio bài nghe này.');
      return;
    }
    setRecovering(true);
    setLoadError('');
    try {
      const recovered = await recoverPlayableAudioSrc(url, recoveryStageRef.current);
      if (!recovered) {
        recoveryStageRef.current = maxStage;
        setLoadError('Không thể phát trực tiếp audio bài nghe này.');
        return;
      }
      recoveryStageRef.current = recovered.stage;
      revokeObjectUrl();
      if (recovered.isObjectUrl) objectUrlRef.current = recovered.src;
      setActiveSrc(recovered.src);
    } finally {
      setRecovering(false);
    }
  };

  return (
    <div
      data-testid="reading-activity-audio-bar"
      className="rounded-xl border border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)]/60 px-3 py-2.5 space-y-2"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--fc-study-pending)] shrink-0">
          <Headphones className="w-4 h-4 text-fc-pending" />
          <span>{label}</span>
        </div>
        <audio
          key={activeSrc}
          ref={audioRef}
          src={activeSrc}
          controls
          controlsList="nodownload"
          preload="metadata"
          onPlay={() => {
            setLoadError('');
            if (audioRef.current) audioRef.current.playbackRate = rate;
          }}
          onLoadedMetadata={() => setLoadError('')}
          onError={() => {
            void tryRecoverActivityAudio();
          }}
          className="flex-1 min-w-[200px] h-8"
        />
        <div className="inline-flex items-center gap-1 bg-white rounded-lg border border-[var(--fc-study-pending)]/25 p-0.5 shrink-0">
          {[0.8, 1, 1.2].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => handleRateChange(r)}
              className={`px-1.5 py-0.5 rounded text-xs font-extrabold tabular-nums ${
                rate === r
                  ? 'bg-[var(--fc-study-pending)] text-white'
                  : 'text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]'
              }`}
            >
              {r}x
            </button>
          ))}
        </div>
      </div>
      {recovering ? (
        <div className="text-xs font-semibold text-[var(--fc-study-pending)]">
          Đang tối ưu luồng phát bài nghe...
        </div>
      ) : loadError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[var(--fc-study-error)]">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => {
              recoveryStageRef.current = 0;
              setLoadError('');
              void tryRecoverActivityAudio();
            }}
            className="px-2 py-0.5 rounded bg-[var(--fc-study-pending)] text-white hover:opacity-90 font-bold"
          >
            Thử lại
          </button>
        </div>
      ) : null}
    </div>
  );
};

function renderFormattedExampleText(raw: string) {
  const parts = raw.split(/(\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <strong key={i} className="font-extrabold text-[var(--fc-study-primary)] underline underline-offset-4">
          {part.slice(1, -1)}
        </strong>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function renderUnderlinedSentence(raw: string) {
  const parts = raw.split(/(<u>.*?<\/u>)/gi);
  return parts.map((part, i) => {
    const m = part.match(/^<u>(.*?)<\/u>$/i);
    if (m) {
      return (
        <u
          key={i}
          className="decoration-2 decoration-[var(--fc-study-primary)] underline-offset-4 font-bold text-[var(--fc-ui-text)] bg-[var(--fc-study-selected)] px-1 rounded"
        >
          {m[1]}
        </u>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export const ReadingActivityRenderer: React.FC<ReadingActivityRendererProps> = ({
  activity,
  conversation,
  sentenceFlow,
  sentenceStory,
  readingContext,
  mode,
  value,
  onChange,
  showAnswerPreview = false,
  showTeacherSamples = false,
  presentation,
  separateModel,
  reviewEvidence,
  teacherItemNote,
  teacherItemNotes,
  citationSource,
  isRedoRequired = false,
  redoDrafts,
  onRedoDraftChange,
  onBlockedPaste,
  explanationOpen,
  onToggleExplanation,
  bookId,
  bookTitle,
  sectionTitle,
  studentId,
  studentName,
  submissionStatus,
  submissionGradingStatus,
  manualEvaluation,
  remediationState = null,
  onSaveMultiSelectRemediation,
  trueFalseReasons = {},
  onTrueFalseReasonsChange,
  savingRemediation = false,
  externalSelectedEvidence = null,
  onActiveEvidenceTargetChange,
  activeEvidenceItemId = null,
  retryRequestItemId = null,
  onRetryConsumed,
  onJumpToEvidence,
  sectionPassage,
  passageInWorksheetPane = false,
  onQuickSaveVocabWord,
  itemNavigation,
  linkedAnswers,
}) => {
  const interactive = mode === 'taking' || mode === 'preview' || mode === 'key_editor';
  const isReview = mode === 'review' || (mode === 'preview' && showAnswerPreview);
  const isExplainVisible = explanationOpen ?? true;
  const [requestedTipFor, setRequestedTipFor] = useState<string | null>(null);

  const evaluation = useMemo(
    () => evaluateReadingActivity(activity, value),
    [activity, value]
  );
  const multiSelectRemediation = useMemo(
    () => getMultiSelectRemediationTasks(activity, value),
    [activity, value]
  );
  const remediationProgress = useMemo(
    () =>
      computeMultiSelectRemediationProgress(
        multiSelectRemediation.tasks,
        remediationState
      ),
    [multiSelectRemediation.tasks, remediationState]
  );

  // Local states for smooth UX
  const [activeBlankId, setActiveBlankId] = useState<string | null>(null);
  const [dragOrderIdx, setDragOrderIdx] = useState<number | null>(null);
  const [modelExpanded, setModelExpanded] = useState(true);
  const [openRetryItemId, setOpenRetryItemId] = useState<string | null>(null);
  useEffect(() => {
    if (!retryRequestItemId) return;
    setOpenRetryItemId(retryRequestItemId);
    onRetryConsumed?.();
  }, [retryRequestItemId, onRetryConsumed]);

  const renderModeBadge = () => {
    if (mode === 'key_editor') {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-fc-selected border border-[var(--fc-study-primary)]/45 text-xs font-bold text-[var(--fc-study-primary)]">
          Đang chọn đáp án chuẩn
        </span>
      );
    }
    if (activity.grading_mode === 'opinion_only') {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-fc-selected border border-fc-selected-border text-xs font-semibold text-fc-pressed">
          Quan điểm / Thảo luận
        </span>
      );
    }
    if (isManualReadingGradingMode(activity.grading_mode)) {
      if (mode === 'review') {
        const isGraded =
          submissionGradingStatus === 'teacher_graded' ||
          submissionStatus === 'reviewed';
        if (isGraded) {
          const verdictLabel =
            manualEvaluation?.verdict === 'pass'
              ? '✓ GV chấm: Đạt'
              : manualEvaluation?.verdict === 'needs_revision'
                ? '↺ GV chấm: Cần sửa lại'
                : manualEvaluation?.verdict === 'partial'
                  ? '◐ GV chấm: Đạt một phần'
                  : '✓ Giáo viên đã chấm & nhận xét';
          const scoreBadge =
            manualEvaluation?.score !== null &&
            manualEvaluation?.score !== undefined
              ? ` (${manualEvaluation.score}${
                  manualEvaluation.max_score ? `/${manualEvaluation.max_score}` : ''
                })`
              : '';
          return (
            <span
              className={`px-2.5 py-0.5 rounded-full border text-xs font-bold ${
                manualEvaluation?.verdict === 'needs_revision'
                  ? 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)]'
                  : 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)]'
              }`}
            >
              {verdictLabel}
              {scoreBadge}
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-xs font-bold text-[var(--fc-study-pending)]">
            <Clock className="w-3 h-3" />
            <span>Chờ giáo viên chấm</span>
          </span>
        );
      }
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 text-xs font-semibold text-[var(--fc-study-pending)]">
          Bài tự luận • GV chấm
        </span>
      );
    }
    // auto
    if (isReview) {
      if (evaluation.hasKey) {
        if (presentation === 'paper' && mode === 'review') {
          if (
            activity.activity_type === 'multi_select' &&
            multiSelectRemediation.needsRemediation
          ) {
            return remediationProgress.allPassed ? (
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-success)] text-white text-xs font-extrabold">
                Đã hoàn thành sửa lỗi ✓
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)] text-xs font-bold tabular-nums">
                Sửa lỗi: {remediationProgress.passedCount}/{remediationProgress.totalCount}
              </span>
            );
          }
          return null;
        }
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 text-xs font-bold text-[var(--fc-study-success-ink)] tabular-nums">
              Điểm tự động: {evaluation.score}/{evaluation.total}
            </span>
            {activity.activity_type === 'multi_select' &&
            multiSelectRemediation.needsRemediation ? (
              remediationProgress.allPassed ? (
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-success)] text-white text-xs font-extrabold">
                  Đã hoàn thành sửa lỗi ✓
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)] text-xs font-bold tabular-nums">
                  Sửa lỗi: {remediationProgress.passedCount}/{remediationProgress.totalCount}
                </span>
              )
            ) : null}
          </div>
        );
      }
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-fc-workspace border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-muted">
          <Clock className="w-3 h-3" />
          <span>Đã lưu • Chờ giáo viên xác nhận đáp án</span>
        </span>
      );
    }
    return null;
  };

  // ==========================================================================
  // 1. MULTI_SELECT
  // ==========================================================================
  const renderMultiSelect = () => {
    const p = activity.payload as MultiSelectPayload;
    const selectedSet = new Set(
      Array.isArray(value) ? value.map((v) => String(v)) : []
    );
    const keySet = new Set(
      Array.isArray(activity.answer_key)
        ? activity.answer_key.map((v) => String(v))
        : []
    );

    const toggleItem = (id: string) => {
      if (!interactive || !onChange) return;
      const next = new Set(selectedSet);
      if (next.has(id)) {
        next.delete(id);
      } else {
        if (mode !== 'key_editor' && p.max_select && next.size >= p.max_select) {
          return;
        }
        next.add(id);
      }
      onChange(Array.from(next));
    };

    return (
      <div className="space-y-2.5">
        {p.max_select ? (
          <div className="text-xs font-semibold text-[var(--fc-study-primary)]">
            <ExerciseInstruction en={<>Choose exactly <b>{p.max_select}</b> {p.max_select === 1 ? 'sentence' : 'sentences'}.</>}
              vi={<>Chọn đúng <b>{p.max_select}</b> câu</>} /> ({selectedSet.size}/{p.max_select} đã chọn)
          </div>
        ) : null}

        <div className="space-y-2">
          {p.items.map((item) => {
            const checked = selectedSet.has(item.id);
            const isTrueKey = keySet.has(item.id);

            let rowStyle = 'bg-white border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-primary)]/45';
            if (checked) {
              rowStyle = 'bg-[var(--fc-study-selected)]/70 border-[var(--fc-study-primary)]/60';
            }
            if (isReview && evaluation.hasKey) {
              if (checked && isTrueKey) {
                rowStyle = 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/60';
              } else if (checked && !isTrueKey) {
                rowStyle = 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/60';
              } else if (!checked && isTrueKey) {
                rowStyle = 'bg-[var(--fc-study-pending-bg)] border-[var(--fc-study-pending)]/30 border-dashed';
              }
            }

            return (
              <div
                key={item.id}
                role={interactive ? 'checkbox' : undefined}
                aria-checked={checked}
                tabIndex={interactive ? 0 : -1}
                onClick={() => toggleItem(item.id)}
                onKeyDown={(e) => {
                  if (interactive && (e.key === ' ' || e.key === 'Enter')) {
                    e.preventDefault();
                    toggleItem(item.id);
                  }
                }}
                className={`exercise-check-row p-3.5 rounded-xl border flex items-start justify-between gap-3 transition-all ${
                  interactive ? 'cursor-pointer' : ''
                } ${rowStyle}`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-5 h-5 rounded-[4px] border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                      checked
                        ? 'bg-[var(--fc-study-primary)] border-[var(--fc-study-primary)] text-white'
                        : 'bg-white border-fc-control'
                    }`}
                  >
                    {checked ? <Check className="w-3.5 h-3.5" /> : null}
                  </div>
                  <div className="space-y-1">
                    <span className="text-sm text-fc-text leading-relaxed block">
                      {item.text}
                    </span>
                    {isReview &&
                    (isExplainVisible || showTeacherSamples) &&
                    item.evidence &&
                    onJumpToEvidence ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToEvidence(item.evidence!);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-xs font-bold text-[var(--fc-study-primary)]"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>Xem bằng chứng trong truyện</span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {isReview && evaluation.hasKey ? (
                  <div className="shrink-0 text-xs font-bold">
                    {checked && isTrueKey ? (
                      <span className="text-[var(--fc-study-success-ink)] inline-flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" /> Đúng
                      </span>
                    ) : checked && !isTrueKey ? (
                      <span className="text-[var(--fc-study-error)] inline-flex items-center gap-1">
                        <XCircle className="w-4 h-4" /> Thừa
                      </span>
                    ) : !checked && isTrueKey ? (
                      <span className="text-[var(--fc-study-pending)]">Đáp án đúng ✓</span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {isReview && evaluation.hasKey ? (() => {
          const pickedLabels = p.items
            .map((it, idx) => (selectedSet.has(it.id) ? `#${idx + 1}` : null))
            .filter(Boolean) as string[];
          const correctLabels = p.items
            .map((it, idx) => (keySet.has(it.id) ? `#${idx + 1}` : null))
            .filter(Boolean) as string[];
          const isExact =
            pickedLabels.length === correctLabels.length &&
            pickedLabels.every((lbl, i) => lbl === correctLabels[i]);

          return (
            <div className="p-3 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              <div className="inline-flex items-center gap-1.5">
                <span className="font-semibold text-fc-muted">
                  {showTeacherSamples ? 'Câu trả lời của HS:' : 'Em chọn:'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md font-bold border ${
                    pickedLabels.length === 0
                      ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25'
                      : isExact
                        ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25'
                        : 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25'
                  }`}
                >
                  {pickedLabels.length > 0 ? pickedLabels.join(', ') : 'Chưa chọn'}
                </span>
              </div>

              <div className="inline-flex items-center gap-1.5">
                <span className="font-semibold text-fc-muted">Đáp án đúng:</span>
                <span className="px-2 py-0.5 rounded-md font-bold bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/35">
                  ✓ {correctLabels.length > 0 ? correctLabels.join(', ') : '—'}
                </span>
              </div>
            </div>
          );
        })() : null}

        {isReview && evaluation.hasKey && multiSelectRemediation.needsRemediation ? (
          <MultiSelectRemediationPanel
            activity={activity}
            tasks={multiSelectRemediation.tasks}
            passage={p.passage?.trim() ? p.passage : sectionPassage}
            savedState={remediationState}
            readOnly={Boolean(showTeacherSamples)}
            saving={savingRemediation}
            externalSelectedEvidence={externalSelectedEvidence}
            onActiveEvidenceTargetChange={onActiveEvidenceTargetChange}
            onJumpToEvidence={onJumpToEvidence}
            onSaveState={onSaveMultiSelectRemediation}
          />
        ) : null}
      </div>
    );
  };

  // ==========================================================================
  // 1b. MULTIPLE_CHOICE (A/B/C/D trắc nghiệm 1 đáp án)
  // ==========================================================================
  const navAnchor = (id: string, filterable = true) => itemNavigation ? {
    'data-reading-nav-anchor': id,
    'data-reading-item-active': filterable && itemNavigation.standalone ? itemNavigation.activeItemId === id : undefined,
    tabIndex: -1,
  } : {};

  const renderMultipleChoice = () => {
    const p = activity.payload as MultipleChoicePayload;
    const speakers = readingContext?.kind === 'speakers';
    const items = speakers ? readingContext.items : p?.items ?? [];
    const ansMap =
      value && !Array.isArray(value) && typeof value === 'object'
        ? (value as Record<string, string>)
        : {};
    const keyMap =
      activity.answer_key &&
      !Array.isArray(activity.answer_key) &&
      typeof activity.answer_key === 'object'
        ? (activity.answer_key as Record<string, string>)
        : {};

    const handlePickOption = (qId: string, optId: string) => {
      if (!interactive || !onChange) return;
      onChange({ ...ansMap, [qId]: optId });
    };

    return (
      <div className="space-y-3.5" data-testid="reading-multiple-choice">
        {!passageInWorksheetPane && p.passage?.trim() ? (
          <div className="p-3.5 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] text-sm text-fc-text leading-relaxed whitespace-pre-line">
            {p.passage}
          </div>
        ) : null}

        {speakers && <div className="rt-head"><h4>{readingContext.ordered ? 'Hội thoại em đã xếp' : 'Chọn người nói'}</h4><span>Đã chọn {items.filter(i => ansMap[i.id]).length}/{items.length}</span></div>}
        {items.map((item, qIdx) => {
          if ((speakers && !isReview) || linkedAnswers) {
            const chunks = item.prompt.split(/_{2,}|\.{3,}|\{\{[^}]+\}\}/u);
            const picker = <select className="rt-input" value={ansMap[item.id] ?? ''} disabled={!interactive}
              aria-label={(speakers ? 'Người nói lượt ' : 'Từ hỏi câu ') + (qIdx + 1)}
              onChange={e => handlePickOption(item.id, e.target.value)}>
              <option value="">{speakers ? 'Chọn người nói' : 'Chọn từ hỏi'}</option>
              {item.options.map(o => <option key={o.id} value={o.id}>{o.text}</option>)}
            </select>;
            return <div key={item.id} {...navAnchor(item.id, !speakers)} className="exercise-question space-y-2">
              <div className="leading-loose"><b>{qIdx + 1}. </b>
                {speakers ? <>{picker}<p lang="en">{item.prompt}</p></> : <>{chunks[0]}{picker}{chunks[1]}</>}
              </div>
              {renderLinkedAnswer(item.id, qIdx)}
            </div>;
          }
          const rawStudentPick = String(ansMap[item.id] ?? '').trim().toLowerCase();
          const rawKeyPick = String(keyMap[item.id] ?? '').trim().toLowerCase();
          const hasQuestionKey = evaluation.hasKey && Boolean(rawKeyPick);
          const isQuestionCorrect =
            hasQuestionKey && Boolean(rawStudentPick) && rawStudentPick === rawKeyPick;
          const explanationText = activity.item_explanations?.[item.id];

          return (
            <div
              key={item.id || qIdx}
              {...navAnchor(item.id)}
              className="exercise-question space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="text-[15px] sm:text-base font-bold text-[var(--fc-ui-text)] leading-relaxed">
                  <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 mr-2 rounded-lg bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-xs font-extrabold text-[var(--fc-study-primary)]">
                    {itemNavigation?.labels.get(item.id) ?? (item.id || qIdx + 1)}
                  </span>
                  <span>{item.prompt}</span>
                </div>

                {isReview && hasQuestionKey ? (
                  isQuestionCorrect ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)] text-xs font-extrabold shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Đúng
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/35 text-[var(--fc-study-error)] text-xs font-extrabold shrink-0">
                      <XCircle className="w-3.5 h-3.5" /> Sai
                    </span>
                  )
                ) : isReview && evaluation.hasKey && presentation === 'paper' ? (
                  <span className="book-bd-chip is-neutral">Không tính điểm</span>
                ) : null}
              </div>

              <div className="exercise-options">
                {item.options.map((opt, oIdx) => {
                  const optNorm = opt.id.trim().toLowerCase();
                  const optLetter = optNorm.toUpperCase() || String.fromCharCode(65 + oIdx);
                  const isPicked = rawStudentPick === optNorm;
                  const isRightOpt = hasQuestionKey && rawKeyPick === optNorm;

                  return (
                    <ExerciseChoice key={opt.id} label={optLetter} selected={isPicked} disabled={!interactive}
                      outcome={isReview && hasQuestionKey
                        ? isRightOpt ? 'correct' : isPicked ? 'wrong' : 'neutral'
                        : undefined}
                      onSelect={() => handlePickOption(item.id, opt.id)}>
                      {opt.image_url && <img className="rt-picture" src={opt.image_url} alt={opt.text} />}
                      {opt.text}
                    </ExerciseChoice>
                  );
                })}
              </div>

              {isReview && (hasQuestionKey || explanationText) ? (
                <div className="pt-2 border-t border-[var(--fc-ui-divider)]/70 space-y-1.5 text-xs">
                  {hasQuestionKey ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span>
                        <span className="font-semibold text-fc-muted">
                          {showTeacherSamples ? 'HS chọn:' : 'Em chọn:'}{' '}
                        </span>
                        <b className={isQuestionCorrect ? 'text-[var(--fc-study-success-ink)]' : 'text-[var(--fc-study-error)]'}>
                          {rawStudentPick ? rawStudentPick.toUpperCase() : 'Chưa chọn'}
                        </b>
                      </span>
                      <span>
                        <span className="font-semibold text-fc-muted">Đáp án đúng: </span>
                        <b className="px-2 py-0.5 rounded bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/35">
                          ✓ {rawKeyPick.toUpperCase()}
                        </b>
                      </span>
                    </div>
                  ) : null}
                  {explanationText && isExplainVisible ? (
                    <div className="text-fc-text bg-white/80 border border-[var(--fc-ui-divider)] rounded-lg px-3 py-2 leading-relaxed">
                      <b>Giải thích:</b> {explanationText}
                    </div>
                  ) : null}
                  {hasQuestionKey && !isQuestionCorrect && !showTeacherSamples ? (
                    openRetryItemId === item.id ? (
                      <ReadingItemReflectionPanel
                        itemLabel={`Câu ${itemNavigation?.labels.get(item.id) ?? (item.id || qIdx + 1)}`}
                        mode="choice"
                        options={item.options.map((o, oIdx) => ({
                          id: o.id.trim().toLowerCase(),
                          label: `${o.id.trim().toUpperCase() || String.fromCharCode(65 + oIdx)}. ${o.text}`,
                        }))}
                        originalAnswerLabel={
                          rawStudentPick ? rawStudentPick.toUpperCase() : 'Chưa chọn'
                        }
                        isAnswerCorrectFn={(draft) =>
                          draft.trim().toLowerCase() === rawKeyPick
                        }
                        passage={p.passage ?? sectionPassage}
                        sampleEvidence={explanationText ?? undefined}
                        externalPickedEvidence={
                          externalSelectedEvidence &&
                          externalSelectedEvidence.itemId === item.id
                            ? {
                                text: externalSelectedEvidence.text,
                                nonce: externalSelectedEvidence.nonce,
                              }
                            : null
                        }
                        pickingEvidence={activeEvidenceItemId === item.id}
                        onStartPickEvidence={
                          onActiveEvidenceTargetChange
                            ? () =>
                                onActiveEvidenceTargetChange(
                                  activeEvidenceItemId === item.id ? null : item.id
                                )
                            : undefined
                        }
                        onFindEvidence={onJumpToEvidence}
                        onClose={() => {
                          setOpenRetryItemId(null);
                          onActiveEvidenceTargetChange?.(null);
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        data-testid="review-retry-item-btn"
                        onClick={() => setOpenRetryItemId(item.id)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-3.5 text-xs font-semibold text-[var(--fc-study-primary)] hover:border-[var(--fc-study-primary)]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Thử lại câu này</span>
                      </button>
                    )
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  };

  // ==========================================================================
  // 2. TRUE_FALSE
  // ==========================================================================
  const renderTrueFalse = () => {
    const p = activity.payload as TrueFalsePayload;
    const ansMap =
      value && !Array.isArray(value) && typeof value === 'object'
        ? (value as Record<string, boolean>)
        : {};

    if (isListeningTrueFalseActivity(activity)) {
      return (
        <ListeningTrueFalseTemplate
          activity={activity}
          mode={mode === 'preview' && !showAnswerPreview ? 'taking' : mode}
          answers={ansMap}
          onChangeAnswers={interactive && onChange ? (next) => onChange(next) : undefined}
          falseReasons={trueFalseReasons}
          onChangeFalseReasons={interactive ? onTrueFalseReasonsChange : undefined}
          studentId={studentId}
          showTeacherSamples={showTeacherSamples}
          showExplanations={isExplainVisible}
          labelMap={itemNavigation?.labels}
          page={itemNavigation?.page}
          getNavAnchorProps={navAnchor}
        />
      );
    }

    const keyMap =
      activity.answer_key &&
      !Array.isArray(activity.answer_key) &&
      typeof activity.answer_key === 'object'
        ? (activity.answer_key as Record<string, boolean>)
        : {};

    const correction = mode !== 'key_editor' && needsCorrection(activity);
    if (mode === 'review' && reviewEvidence && !showTeacherSamples) {
      return (
        <ReadingJudgmentReview
          corrections={correction ? trueFalseReasons : undefined}
          items={p.items}
          answers={ansMap}
          answerKey={keyMap}
          explanations={isExplainVisible ? activity.item_explanations : undefined}
          evidence={reviewEvidence}
          passage={sectionPassage}
          selectedItemId={itemNavigation?.activeItemId}
          hideInternalNav={Boolean(itemNavigation)}
          retryOpenItemId={openRetryItemId}
          onToggleRetryItem={setOpenRetryItemId}
          externalPickedEvidence={externalSelectedEvidence}
          onActiveEvidenceTargetChange={onActiveEvidenceTargetChange}
          activeEvidenceItemId={activeEvidenceItemId}
          onFind={onJumpToEvidence}
        />
      );
    }

    const setChoice = (id: string, boolVal: boolean) => {
      if (!interactive || !onChange) return;
      onChange({ ...ansMap, [id]: boolVal });
    };

    return (
      <div className="space-y-2.5">
        {p.items.map((item, idx) => {
          const review = resolveTrueFalseItemReview(ansMap[item.id], keyMap[item.id]);
          const picked = review.studentAnswer;
          const cardTone =
            isReview && review.hasKey
              ? review.isCorrect
                ? 'bg-[var(--fc-study-success-bg)]/50 border-[var(--fc-study-success)]/35'
                : 'bg-[var(--fc-study-error-bg)]/50 border-[var(--fc-study-error)]/35'
              : 'bg-white border-[var(--fc-ui-divider)]';
          const explanationText = activity.item_explanations?.[item.id];

          return (
            <div
              key={item.id}
              {...navAnchor(item.id)}
              data-page-hidden={itemNavigation?.page !== undefined && Math.floor(idx / 3) !== itemNavigation.page || undefined}
              data-answered={picked !== null && (!correction || picked || validCorrection(trueFalseReasons[item.id], item.text))}
              className={`exercise-row book-judgment flex flex-col gap-2.5 ${cardTone}`}
            >
              <TrueFalseResponse
                label={itemNavigation?.labels.get(item.id) ?? String(idx + 1)}
                statement={item.text} picked={picked} correction={correction}
                rewrite={trueFalseReasons[item.id] ?? ''} fieldId={`tf-${activity.id}-${item.id}`}
                disabled={!interactive} review={isReview} correct={review.correctAnswer}
                onPick={choice => setChoice(item.id, choice)}
                onRewrite={text => onTrueFalseReasonsChange?.({ ...trueFalseReasons, [item.id]: text })}
              >
                <div className="book-statement text-sm text-fc-text leading-relaxed">
                  <span className="font-bold text-fc-muted mr-1.5">{itemNavigation?.labels.get(item.id) ?? idx + 1}{presentation !== 'paper' && '.'}</span>
                  {item.text}
                </div>
              </TrueFalseResponse>

              {isReview ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-[var(--fc-ui-divider)]/70 text-xs">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="font-semibold text-fc-muted">
                      {showTeacherSamples ? 'Câu trả lời của HS:' : 'Em trả lời:'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold border ${
                        review.status === 'correct'
                          ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/35'
                          : review.status === 'wrong'
                            ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/35'
                            : review.status === 'unanswered'
                              ? 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/30'
                              : 'bg-fc-workspace text-fc-text border-fc-control'
                      }`}
                    >
                      {review.status === 'correct'
                        ? `✓ ${review.studentLabel} — chính xác`
                        : review.status === 'wrong'
                          ? `✗ ${review.studentLabel} — chưa chính xác`
                          : review.status === 'unanswered'
                            ? '✗ Chưa trả lời'
                            : review.studentLabel}
                    </span>
                  </div>

                  {review.hasKey && review.correctLabel ? (
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-semibold text-fc-muted">Đáp án đúng:</span>
                      <span className="px-2 py-0.5 rounded-md font-bold bg-[var(--fc-study-success)] text-white border border-[var(--fc-study-success)]">
                        ✓ {review.correctLabel}
                      </span>
                    </div>
                  ) : activity.grading_mode === 'auto' ? (
                    <span className="px-2 py-0.5 rounded-md bg-fc-workspace text-fc-muted border border-[var(--fc-ui-divider)] font-semibold">
                      Chưa cài đáp án chuẩn
                    </span>
                  ) : null}
                </div>
              ) : null}

              {isReview && (isExplainVisible || showTeacherSamples) && explanationText ? (
                <div className="px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 text-xs text-[var(--fc-study-pending)] font-medium flex flex-wrap items-center justify-between gap-2">
                  <span>💡 Giải thích: {explanationText}</span>
                  {onJumpToEvidence ? (
                    <button
                      type="button"
                      onClick={() => onJumpToEvidence(explanationText)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-xs font-bold text-[var(--fc-study-pending)] shrink-0"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>Tìm trong truyện</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  };

  // ==========================================================================
  // 3. FILL_WORD_BANK (sentence_list | replace_underlined | cloze_passage)
  // ==========================================================================
  const linkedId = useId();
  const renderLinkedAnswer = (itemId: string, index: number) => {
    if (!linkedAnswers || !Object.hasOwn(linkedAnswers.responses, itemId)) return null;
    const fieldId = linkedId + '-' + index;
    return (
      <div className="space-y-2 mt-2" data-paper-question={presentation === 'paper' || undefined}>
        <label htmlFor={fieldId} className="block text-sm sm:text-base font-bold text-[var(--fc-ui-text)]">
          Your answer
        </label>
        <textarea
          id={fieldId}
          aria-label={'Your answer ' + (index + 1)}
          className="w-full px-3.5 py-2.5 text-[16px] leading-relaxed bg-white border border-[var(--fc-ui-divider)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
          rows={2}
          disabled={!interactive}
          value={linkedAnswers.responses[itemId] ?? ''}
          onChange={(event) => linkedAnswers.onChange(itemId, event.target.value)}
        />
      </div>
    );
  };
  const renderFillWordBank = () => {
    const p = activity.payload as FillWordBankPayload;
    const ansMap =
      value && !Array.isArray(value) && typeof value === 'object'
        ? (value as Record<string, string>)
        : {};
    const keyMap =
      activity.answer_key &&
      !Array.isArray(activity.answer_key) &&
      typeof activity.answer_key === 'object'
        ? (activity.answer_key as Record<string, string>)
        : {};

    if (sentenceFlow?.link.targetId === activity.id) {
      return (
        <SentenceConnectors
          flow={sentenceFlow}
          value={ansMap}
          onChange={isReview ? undefined : onChange}
          answerKey={isReview && evaluation.hasKey ? keyMap : undefined}
        />
      );
    }

    const normalizedCloze =
      p.variant === 'cloze_passage' && p.passage
        ? normalizeClozePassageTokens(p.passage)
        : { passage: p.passage ?? '', blankIds: [] as string[] };
    const options = presentation === 'paper' ? wordLimits(p, activity.instruction, readingTemplateKeyKind(activity))
      : (p.word_bank ?? []).map(word => ({ word, limit: p.reusable ? Infinity : 1 }));
    const safeWordBank = options.map(o => o.word);
    const counts = new Map<string, number>();
    for (const value of Object.values(ansMap)) {
      if (typeof value === 'string') counts.set(wordKey(value), (counts.get(wordKey(value)) ?? 0) + 1);
    }
    const usage = (word: string) => counts.get(wordKey(word)) ?? 0;
    const reusable = options.every(o => !Number.isFinite(o.limit));
    const quota = (word: string) => options.find(o => wordKey(o.word) === wordKey(word))?.limit ?? Infinity;

    const allBlankIds =
      p.variant === 'cloze_passage'
        ? (p.blank_ids?.length ?? 0) > 0
          ? p.blank_ids!
          : normalizedCloze.blankIds.length > 0
            ? normalizedCloze.blankIds
            : ['1', '2', '3', '4', '5']
        : (p.items ?? []).map((i) => i.id);

    const usedWordsLower = new Set(safeWordBank.filter(w => usage(w) >= quota(w)).map(w => w.toLowerCase()));

    const setBlankWord = (blankId: string, word: string) => {
      if (!interactive || !onChange) return;
      const next = { ...ansMap };
      if (!word) {
        delete next[blankId];
      } else {
        next[blankId] = word;
      }
      onChange(next);
    };

    const handleWordChipClick = (word: string) => {
      if (!interactive || !onChange) return;
      if (usedWordsLower.has(word.toLowerCase())) return;
      const targetId = itemNavigation?.standalone && itemNavigation.activeItemId
        ? itemNavigation.activeItemId
        : activeBlankId && allBlankIds.includes(activeBlankId)
          ? activeBlankId
          : allBlankIds.find((id) => !ansMap[id]) ?? allBlankIds[0];
      if (!targetId) return;
      setBlankWord(targetId, word);
      const nextEmpty = allBlankIds.find((id) => id !== targetId && !ansMap[id]);
      setActiveBlankId(nextEmpty ?? null);
    };

    const renderSelectControl = (blankId: string, inlineLabel?: string) => {
      const currentVal = ansMap[blankId] ?? '';
      const expected = keyMap[blankId];
      const gapDetail = evaluateGapAnswerDetail(currentVal, expected);
      const isCorrect = gapDetail.isCorrect;

      let selectBorder = 'border-[var(--fc-study-primary)]/45 bg-[var(--fc-study-selected)]/60 text-[var(--fc-ui-text)]';
      if (activeBlankId === blankId && interactive) {
        selectBorder = 'border-[var(--fc-study-primary)] bg-white ring-2 ring-fc-selected-border text-[var(--fc-ui-text)]';
      }
      if (isReview && evaluation.hasKey) {
        selectBorder = isCorrect
          ? 'border-[var(--fc-study-success)] bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
          : gapDetail.isNearMiss
            ? 'border-[var(--fc-study-pending)] bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
            : 'border-fc-error bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]';
      }

      return (
        <span {...(inlineLabel ? navAnchor(blankId, false) : {})} className="inline-flex flex-wrap items-center gap-1.5 align-baseline mx-1">
          {inlineLabel ? (
            <span className="text-xs font-bold text-fc-muted">({inlineLabel})</span>
          ) : null}
          {safeWordBank.length > 0 ? (
            <select
              aria-label={'Câu ' + blankId}
              disabled={!interactive}
              value={currentVal}
              onFocus={() => setActiveBlankId(blankId)}
              onChange={(e) => setBlankWord(blankId, e.target.value)}
              className={`px-2.5 py-1 rounded-lg border text-xs sm:text-sm font-bold focus:outline-none transition-all ${selectBorder}`}
            >
              <option value="">— Chọn từ —</option>
              {safeWordBank.map((w) => {
                const usedElsewhere =
                  w.toLowerCase() !== currentVal.toLowerCase() &&
                  usedWordsLower.has(w.toLowerCase());
                return (
                  <option key={w} value={w} disabled={usedElsewhere}>
                    {w}
                    {usedElsewhere ? ' (đã dùng)' : ''}
                  </option>
                );
              })}
            </select>
          ) : (
            <input
              type="text"
              aria-label={'Câu ' + blankId}
              disabled={!interactive}
              value={currentVal}
              onFocus={() => setActiveBlankId(blankId)}
              onChange={(e) => setBlankWord(blankId, e.target.value)}
              placeholder="Gõ đáp án..."
              className={`px-2.5 py-1 rounded-lg border text-xs sm:text-sm font-bold focus:outline-none transition-all min-w-[140px] ${selectBorder}`}
            />
          )}

          {isReview && evaluation.hasKey && expected && !isCorrect ? (
            <>
              {gapDetail.isNearMiss ? (
                <span className="text-xs font-bold text-[var(--fc-study-pending)] bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 px-1.5 py-0.5 rounded">
                  {gapDetail.hintReason === 'apostrophe_hyphen'
                    ? 'Gần đúng · dấu nháy/gạch nối'
                    : 'Gần đúng · lệch 1 ký tự'}
                </span>
              ) : null}
              <span className="text-xs font-extrabold text-[var(--fc-study-success-ink)] bg-[var(--fc-study-success-bg)] px-1.5 py-0.5 rounded">
                ✓ {gapDetail.primaryExpected}
              </span>
            </>
          ) : null}
        </span>
      );
    };

    return (
      <div className="space-y-4">
        {/* Word Bank Box (only show chips when word_bank is configured; otherwise guide typing) */}
        {safeWordBank.length > 0 ? (
          <div className="book-word-bank p-3.5 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] space-y-2">
            <div className="text-xs font-semibold text-fc-muted">
              <ExerciseInstruction
                en={<>Tap a word in the word bank or choose one in a blank.{reusable && ' You can use words more than once.'}</>}
                vi={<>Bấm từ để điền nhanh hoặc chọn trong ô trống.{reusable && ' Các từ có thể dùng nhiều lần.'}</>} />
            </div>
            <div className="flex flex-wrap gap-2">
              {safeWordBank.map((word) => {
                const isUsed = usedWordsLower.has(word.toLowerCase());
                return (
                  <button
                    key={word}
                    type="button"
                    disabled={!interactive || isUsed}
                    onClick={() => handleWordChipClick(word)}
                    className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold border transition-all ${
                      isUsed
                        ? 'bg-fc-workspace text-fc-muted border-[var(--fc-ui-divider)] line-through cursor-default'
                        : 'bg-white text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)] hover:border-[var(--fc-study-primary)]/60 shadow-2xs'
                    }`}
                  >
                    {word}{quota(word) > 1 && Number.isFinite(quota(word)) && <small> · {usage(word)}/{quota(word)}</small>}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="px-3.5 py-2.5 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 text-xs font-semibold text-[var(--fc-study-pending)]">
            <ExerciseInstruction en="Type the missing words or phrases in the blanks below."
              vi="Điền trực tiếp từ/cụm từ còn thiếu vào các ô trống bên dưới." />
          </div>
        )}

        {/* Example sentence if provided (e.g. Câu 0 / Focus on Language Ex 1) */}
        {p.example_text?.trim() ? (
          <div className="px-3.5 py-2.5 rounded-xl bg-[var(--fc-study-selected)]/60 border border-[var(--fc-study-selected-border)] text-xs sm:text-sm italic text-fc-text">
            <span className="not-italic font-bold text-[var(--fc-study-primary)] mr-1.5">Example (Câu 0):</span>
            {renderFormattedExampleText(
              p.example_text.trim().replace(/^(?:example\s*[:\-]\s*|\(?0\)?[.):\-]\s+)/i, '')
            )}
          </div>
        ) : null}

        {/* Variant 1: sentence_list */}
        {p.variant === 'sentence_list' && p.items && p.columns?.length === 2 ? (
          <table className="w-full text-left">
            <thead><tr>{p.columns.map(col => <th className="p-2" key={col}>{col}</th>)}</tr></thead>
            <tbody>{p.items.map(row => <tr key={row.id} {...navAnchor(row.id,false)}>
              <th className="p-2">{row.text.replace(/_{2,}/gu, '')}</th><td>{renderSelectControl(row.id)}</td>
            </tr>)}</tbody>
          </table>
        ) : p.variant === 'sentence_list' && p.items ? (
          <div className="space-y-2.5">
            {p.items.map((item, idx) => {
              const segments = splitSentenceByBlanks(item.text);
              const chipTokens =
                safeWordBank.length === 0
                  ? extractUnscrambleTokensFromPrompt(item.text)
                  : null;
              return (
                <div
                  key={item.id}
                  {...navAnchor(item.id)}
                  className="exercise-row text-base leading-loose space-y-2"
                >
                  <div>
                    <span className="font-bold text-fc-muted mr-1.5">{itemNavigation?.labels.get(item.id) ?? idx + 1}.</span>
                    {segments.length > 1 ? (
                      <>
                        <span>{segments[0]}</span>
                        {renderSelectControl(item.id)}
                        <span>{segments.slice(1).join('')}</span>
                      </>
                    ) : chipTokens && interactive ? (
                      <span>{item.text}</span>
                    ) : (
                      <>
                        <span>{item.text} </span>
                        {renderSelectControl(item.id)}
                      </>
                    )}
                  </div>
                  {chipTokens && interactive && segments.length <= 1 ? (
                    <WordChipUnscrambleControl
                      tokens={chipTokens}
                      value={ansMap[item.id] ?? ''}
                      disabled={!interactive}
                      onChange={(nextVal) => setBlankWord(item.id, nextVal)}
                    />
                  ) : null}
                  {renderLinkedAnswer(item.id, idx)}
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Variant 2: replace_underlined */}
        {p.variant === 'replace_underlined' && p.items ? (
          <div className="space-y-2.5">
            {p.items.map((item, idx) => {
              const parts = presentation === 'paper' ? splitUnderlined(item.text) : null;
              const label = itemNavigation?.labels.get(item.id) ?? String(idx + 1);
              const word = ansMap[item.id] ?? '';
              if (parts) {
                const detail = isReview && evaluation.hasKey && keyMap[item.id]
                  ? evaluateGapAnswerDetail(word, keyMap[item.id]) : null;
                return (
                  <div key={item.id} {...navAnchor(item.id)} className="rt-replacement">
                    <div lang="en"><b>{label}.</b>{parts.before}
                      {isReview ? <strong>{word || parts.original}</strong> : !safeWordBank.length ? (
                        <input className="rt-input" aria-label={'Câu ' + label + ' · Thay ' + parts.original}
                          placeholder={parts.original} value={word} size={Math.min(26,Math.max(7,word.length,parts.original.length))}
                          onChange={e => setBlankWord(item.id, e.target.value)} />
                      ) : (
                        <InlineWord label={'Câu ' + label} original={parts.original} value={word}
                          words={safeWordBank} unavailable={usedWordsLower}
                          focus={() => setActiveBlankId(item.id)} change={next => setBlankWord(item.id, next)} />
                      )}{parts.after}
                    </div>
                    {word && <OriginalPhrase text={parts.original}
                      reset={isReview ? undefined : () => setBlankWord(item.id, '')} />}
                    {detail && <span className={detail.isCorrect ? 'text-fc-success-ink' : 'text-fc-error'}>
                      {detail.isCorrect ? 'Chính xác' : 'Đáp án đúng: ' + detail.primaryExpected}
                    </span>}
                  </div>
                );
              }
              return <div
                key={item.id}
                {...navAnchor(item.id)}
                className="exercise-row flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="text-sm text-fc-text leading-relaxed">
                  <span className="font-bold text-fc-muted mr-1.5">{itemNavigation?.labels.get(item.id) ?? idx + 1}.</span>
                  {renderUnderlinedSentence(item.text)}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-bold text-fc-muted">→</span>
                  {renderSelectControl(item.id)}
                </div>
              </div>;
            })}
          </div>
        ) : null}

        {/* Variant 3: cloze_passage */}
        {p.variant === 'cloze_passage' && normalizedCloze.passage ? (
          <div className="exercise-row text-base text-fc-text leading-[2.3] whitespace-pre-line break-words">
            {normalizedCloze.passage.split(/(\{\{\d+\}\})/g).map((chunk, i) => {
              const m = chunk.match(/^\{\{(\d+)\}\}$/);
              if (m) {
                return (
                  <React.Fragment key={i}>
                    {renderSelectControl(m[1], m[1])}
                  </React.Fragment>
                );
              }
              return <span key={i}>{chunk}</span>;
            })}
          </div>
        ) : null}
      </div>
    );
  };

  // ==========================================================================
  // 4. ORDERING (Drag & Drop + Up/Down Arrows + Auto vs Opinion Scale)
  // ==========================================================================
  const anonymousDialogue = readingContext?.kind === 'anonymousDialogue';
  const dialogueOrder = presentation === 'paper' && mode !== 'key_editor' &&
    readingContext?.kind !== 'sentences' && usesDialogueOrder(activity, anonymousDialogue);
  const timeline = presentation === 'paper' && mode !== 'key_editor' && !dialogueOrder && usesReadingTimeline(activity);
  const renderOrdering = () => {
    if (conversation) return <DialogueExerciseBoard key={activity.id + mode} {...conversation} />;
    const raw = activity.payload as OrderingPayload;
    const p = readingContext?.kind === 'sentences' ? { ...raw, items: readingContext.items } : raw;
    const dialogue = /conversation|dialogue|hội thoại/iu.test(activity.instruction);
    const letter = /^my dear|^dear /iu.test(p.top_label ?? '') ? p.top_label : undefined;
    const defaultIds = p.items.map((i) => i.id);
    const currentOrder: string[] =
      Array.isArray(value) && value.length === defaultIds.length
        ? value.map(String)
        : defaultIds;

    const itemById = new Map(p.items.map((i) => [i.id, i]));
    const expectedOrder = Array.isArray(activity.answer_key)
      ? activity.answer_key.map(String)
      : null;

    if (dialogueOrder) return <DialogueOrder key={activity.id + mode + isReview}
      turns={dialogueTurns(p.items, anonymousDialogue)} value={value} review={isReview}
      expected={isReview && evaluation.hasKey ? expectedOrder : undefined} onChange={onChange} />;

    const moveItem = (fromIdx: number, toIdx: number) => {
      if (!interactive || !onChange) return;
      if (toIdx < 0 || toIdx >= currentOrder.length || fromIdx === toIdx) return;
      onChange(moveEvent(currentOrder, fromIdx, toIdx));
    };

    const renderSequence = (children: React.ReactNode) =>
      presentation === 'paper' && activity.grading_mode !== 'opinion_only' && (!p.top_label || letter) && !p.bottom_label && !p.items.some(i => i.image_url)
        ? <StorySequence dialogue={dialogue} letter={letter} entries={currentOrder.map(id => itemById.get(id)?.text ?? '')}
            confirm={!isReview && onChange && (!Array.isArray(value) || value.length !== currentOrder.length) ? () => onChange(currentOrder) : undefined}>
            {children}
          </StorySequence>
        : children;

    return (
      <div className="space-y-2.5">
        {readingContext?.kind === 'sentences' && readingContext.missing > 0 && <p className="rt-notes">
          <ExerciseInstruction
            en={<>Incomplete sentences: {readingContext.missing}. Go back to parts A and B to add the missing endings or linking words.</>}
            vi={<>Còn {readingContext.missing} câu chưa đủ hai vế hoặc từ nối. Em có thể quay lại phần A và B để hoàn thành.</>} /></p>}
        {p.top_label ? (
          <div className="px-3 py-1.5 rounded-lg bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-xs font-extrabold text-[var(--fc-study-error)] inline-block">
            ↑ {p.top_label}
          </div>
        ) : null}

        {timeline ? <ReadingTimeline key={activity.id + mode}
          items={p.items} instruction={activity.instruction} instructionVi={activity.payload.instruction_vi} value={value} review={isReview}
          expected={isReview && evaluation.hasKey ? expectedOrder : undefined} onChange={onChange} />
          : renderSequence(
        <div className="space-y-2">
          {currentOrder.map((id, idx) => {
            const item = itemById.get(id);
            if (!item) return null;

            const isAutoReview =
              isReview && activity.grading_mode === 'auto' && Boolean(expectedOrder);
            const isPosCorrect = isAutoReview && expectedOrder?.[idx] === id;

            let rowStyle = 'bg-white border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-primary)]/45';
            if (isAutoReview) {
              rowStyle = isPosCorrect
                ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/60'
                : 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/60';
            } else if (activity.grading_mode === 'opinion_only') {
              rowStyle = 'bg-fc-selected/40 border-fc-selected-border';
            }

            return (
              <div
                key={id}
                draggable={interactive}
                onDragStart={() => setDragOrderIdx(idx)}
                onDragOver={(e) => {
                  if (interactive) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragOrderIdx !== null && dragOrderIdx !== idx) {
                    moveItem(dragOrderIdx, idx);
                  }
                  setDragOrderIdx(null);
                }}
                onDragEnd={() => setDragOrderIdx(null)}
                className={`exercise-sort-row p-3 rounded-xl border flex items-center justify-between gap-3 transition-all ${
                  interactive ? 'cursor-grab active:cursor-grabbing' : ''
                } ${rowStyle}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {interactive ? (
                    <GripVertical className="w-4 h-4 text-fc-muted shrink-0" />
                  ) : null}
                  <span className="w-6 h-6 rounded-lg bg-fc-rail text-white text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                    {idx + 1}
                  </span>
                  {item.label ? (
                    <span className="px-1.5 py-0.5 rounded bg-fc-workspace text-xs font-mono font-bold text-fc-muted shrink-0">
                      ({item.label})
                    </span>
                  ) : null}
                  <span className="text-sm text-fc-text leading-snug">
                    {item.image_url && <img className="rt-picture" src={item.image_url} alt={item.text} />}{item.text}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {interactive ? (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, idx - 1)}
                        className="p-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] hover:bg-fc-workspace disabled:opacity-35"
                        title="Đẩy lên"
                      >
                        <ArrowUp className="w-3.5 h-3.5 text-fc-text" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === currentOrder.length - 1}
                        onClick={() => moveItem(idx, idx + 1)}
                        className="p-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] hover:bg-fc-workspace disabled:opacity-35"
                        title="Đẩy xuống"
                      >
                        <ArrowDown className="w-3.5 h-3.5 text-fc-text" />
                      </button>
                    </>
                  ) : null}

                  {isAutoReview && expectedOrder ? (
                    isPosCorrect ? (
                      <CheckCircle2 className="w-4 h-4 text-[var(--fc-study-success)] ml-1" />
                    ) : (
                      <span className="text-xs font-bold text-[var(--fc-study-success-ink)] bg-[var(--fc-study-success-bg)] px-2 py-0.5 rounded ml-1">
                        Đúng: ({expectedOrder[idx]})
                      </span>
                    )
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        )}
        {p.bottom_label ? (
          <div className="px-3 py-1.5 rounded-lg bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-xs font-extrabold text-[var(--fc-study-success-ink)] inline-block">
            ↓ {p.bottom_label}
          </div>
        ) : null}
      </div>
    );
  };

  // ==========================================================================
  // 5. MATCHING
  // ==========================================================================
  const renderMatching = () => {
    if (sentenceStory) return <SentenceStoryBoard {...sentenceStory} bookTitle={bookTitle} sectionTitle={sectionTitle} />;
    const p = activity.payload as MatchingPayload;
    const ansMap =
      value && !Array.isArray(value) && typeof value === 'object'
        ? (value as Record<string, string>)
        : {};
    if (!isReview && (mode === 'taking' || mode === 'preview')) {
      if (readingContext?.kind === 'decode' && onChange && p.left_items.length === p.right_items.length) {
        return <DecodeMeanings context={readingContext} payload={p} value={ansMap} onChange={onChange} />;
      }
      const template = sentenceFlow?.link.template ?? sentenceMatchingTemplate(activity, p);
      if (template) {
        return (
          <SentenceMatching
            key={activity.id}
            template={template}
            flow={sentenceFlow}
            value={ansMap}
            onChange={onChange}
          />
        );
      }
    }
    const keyMap =
      activity.answer_key &&
      !Array.isArray(activity.answer_key) &&
      typeof activity.answer_key === 'object'
        ? (activity.answer_key as Record<string, string>)
        : {};

    return (
      <UnifiedReadingMatchingBoard
        leftItems={p.left_items}
        rightItems={p.right_items}
        allowReuse={readingTemplateKeyKind(activity) === 'reusable'}
        value={ansMap}
        answerKey={keyMap}
        itemExplanations={activity.item_explanations}
        showExplanations={isExplainVisible || showTeacherSamples}
        interactive={interactive}
        isReview={isReview}
        hasKey={evaluation.hasKey}
        opinionOnly={activity.grading_mode === 'opinion_only'}
        onChange={onChange ? (next) => onChange(next) : undefined}
        onJumpToEvidence={onJumpToEvidence}
        onQuickSaveWord={
          onQuickSaveVocabWord
            ? (draft) =>
                onQuickSaveVocabWord({
                  word: draft.word,
                  meaning: draft.meaning,
                  exampleSentence: sectionTitle || bookTitle || '',
                })
            : undefined
        }
      />
    );
  };

  // ==========================================================================
  // 6. INLINE_CHOICE (Chọn 1 trong 2 từ ngay trong câu)
  // ==========================================================================
  const renderInlineChoice = () => {
    const p = activity.payload as InlineChoicePayload;
    const ansMap =
      value && !Array.isArray(value) && typeof value === 'object'
        ? (value as Record<string, string>)
        : {};
    const keyMap =
      activity.answer_key &&
      !Array.isArray(activity.answer_key) &&
      typeof activity.answer_key === 'object'
        ? (activity.answer_key as Record<string, string>)
        : {};

    const pickOption = (id: string, opt: string) => {
      if (!interactive || !onChange) return;
      onChange({ ...ansMap, [id]: opt });
    };

    return (
      <div className="space-y-2.5">
        {p.items.map((item, idx) => {
          const picked = ansMap[item.id] ?? '';
          const expected = keyMap[item.id];
          const [before, after] = item.template.split(/\{\{[^}]+\}\}/);

          return (
            <div
              key={item.id}
              {...navAnchor(item.id)}
              className="exercise-row text-base leading-loose"
            >
              <span className="font-bold text-fc-muted mr-1.5">{itemNavigation?.labels.get(item.id) ?? idx + 1}.</span>
              <span>{before}</span>
              {presentation === 'paper' && picked && !isReview && onChange ? (
                <InlineWord value={picked} label={'Câu ' + (itemNavigation?.labels.get(item.id) ?? idx + 1)}
                  words={item.options} change={option => pickOption(item.id, option)} />
              ) : (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-1 rounded-xl bg-fc-workspace border border-[var(--fc-ui-divider)] align-baseline">
                {item.options.map((opt, oIdx) => {
                  const isPicked = picked.toLowerCase() === opt.toLowerCase();
                  const isExpected =
                    Boolean(expected) && expected.toLowerCase() === opt.toLowerCase();

                  let pillClass =
                    'text-fc-text hover:bg-white hover:text-[var(--fc-study-primary)]';
                  if (isPicked) {
                    pillClass = 'bg-[var(--fc-study-primary)] text-white shadow-2xs';
                  }
                  if (isReview && evaluation.hasKey) {
                    if (isPicked && isExpected) {
                      pillClass = 'bg-[var(--fc-study-success)] text-white';
                    } else if (isPicked && !isExpected) {
                      pillClass = 'bg-[var(--fc-study-error)] text-white line-through';
                    } else if (!isPicked && isExpected) {
                      pillClass = 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] ring-1 ring-fc-success';
                    }
                  }

                  return (
                    <React.Fragment key={opt}>
                      {oIdx > 0 ? (
                        <span className="text-fc-muted text-xs font-bold">/</span>
                      ) : null}
                      <button
                        type="button"
                        disabled={!interactive}
                        aria-pressed={isPicked}
                        onClick={() => pickOption(item.id, opt)}
                        className={`px-2.5 py-0.5 rounded-lg text-xs sm:text-sm italic font-bold transition-all ${pillClass}`}
                      >
                        {opt}
                      </button>
                    </React.Fragment>
                  );
                })}
              </span>
              )}
              <span>{after}</span>
              {renderLinkedAnswer(item.id, idx)}
              {isReview &&
              evaluation.hasKey &&
              expected &&
              picked.toLowerCase() !== expected.toLowerCase() &&
              !showTeacherSamples ? (
                <div className="mt-2">
                  {openRetryItemId === item.id ? (
                    <ReadingItemReflectionPanel
                      itemLabel={`Câu ${itemNavigation?.labels.get(item.id) ?? idx + 1}`}
                      mode="choice"
                      options={item.options.map((opt) => ({
                        id: opt.toLowerCase(),
                        label: opt,
                      }))}
                      originalAnswerLabel={picked || 'Chưa chọn'}
                      isAnswerCorrectFn={(draft) =>
                        draft.trim().toLowerCase() === expected.trim().toLowerCase()
                      }
                      passage={sectionPassage}
                      sampleEvidence={activity.item_explanations?.[item.id] ?? undefined}
                      externalPickedEvidence={
                        externalSelectedEvidence &&
                        externalSelectedEvidence.itemId === item.id
                          ? {
                              text: externalSelectedEvidence.text,
                              nonce: externalSelectedEvidence.nonce,
                            }
                          : null
                      }
                      pickingEvidence={activeEvidenceItemId === item.id}
                      onStartPickEvidence={
                        onActiveEvidenceTargetChange
                          ? () =>
                              onActiveEvidenceTargetChange(
                                activeEvidenceItemId === item.id ? null : item.id
                              )
                          : undefined
                      }
                      onFindEvidence={onJumpToEvidence}
                      onClose={() => {
                        setOpenRetryItemId(null);
                        onActiveEvidenceTargetChange?.(null);
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      data-testid="review-retry-item-btn"
                      onClick={() => setOpenRetryItemId(item.id)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-3.5 text-xs font-semibold text-[var(--fc-study-primary)] hover:border-[var(--fc-study-primary)]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Thử lại câu này</span>
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  };

  // ==========================================================================
  // 7. TEXT_HIGHLIGHT (DECODE - Bấm gạch chân từ mục tiêu trong đoạn văn)
  // ==========================================================================
  const renderTextHighlight = () => {
    const p = activity.payload as TextHighlightPayload;
    if (p.variant === 'word_search' && p.word_search) {
      return (
        <ReadingWordSearchBoard
          data={p.word_search}
          value={Array.isArray(value) ? value.map((v) => String(v)) : []}
          answerKey={
            Array.isArray(activity.answer_key)
              ? activity.answer_key.map((v) => String(v))
              : []
          }
          interactive={interactive}
          isReview={isReview}
          hasKey={evaluation.hasKey}
          onChange={onChange ? (next) => onChange(next) : undefined}
          onQuickSaveWord={
            onQuickSaveVocabWord
              ? (draft) =>
                  onQuickSaveVocabWord({
                    word: draft.word,
                    meaning: draft.meaning,
                    exampleSentence: sectionTitle || bookTitle || '',
                  })
              : undefined
          }
        />
      );
    }

    const tokens = tokenizeHighlightPassage(p.text);
    const selectedSet = new Set(
      Array.isArray(value) ? value.map((v) => String(v)) : []
    );
    const keySet = new Set(
      Array.isArray(activity.answer_key)
        ? activity.answer_key.map((v) => String(v))
        : []
    );

    const toggleToken = (idx: number) => {
      if (!interactive || !onChange) return;
      const key = String(idx);
      const next = new Set(selectedSet);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      onChange(
        Array.from(next).sort((a, b) => Number(a) - Number(b))
      );
    };

    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fc-muted">
          <span>
            <ExerciseInstruction en="Tap a word in the passage to underline it."
              vi="Nhấp trực tiếp vào từ trong đoạn văn để gạch chân." /> ({selectedSet.size} từ đã chọn)
          </span>
          {p.target_hint ? (
            <span className="font-semibold text-[var(--fc-study-primary)]">
              Từ mục tiêu: <i>{p.target_hint}</i>
            </span>
          ) : null}
        </div>

        <div className="exercise-row text-base text-[var(--fc-ui-text)] leading-loose select-none">
          {tokens.map((tok) => {
            const k = String(tok.index);
            const picked = selectedSet.has(k);
            const isTarget = keySet.has(k);

            let wordClass =
              'hover:bg-[var(--fc-study-mark)]/40 rounded px-0.5 transition-colors';
            if (picked) {
              wordClass =
                'bg-[var(--fc-study-mark)] text-[var(--fc-ui-text)] font-semibold underline decoration-2 decoration-[var(--fc-study-primary)] underline-offset-4 rounded px-1';
            }

            if (isReview && evaluation.hasKey) {
              if (picked && isTarget) {
                wordClass =
                  'bg-fc-success-bg text-[var(--fc-study-success-ink)] font-extrabold underline decoration-2 decoration-fc-success-ink underline-offset-4 rounded px-1';
              } else if (picked && !isTarget) {
                wordClass =
                  'bg-fc-error-bg text-[var(--fc-study-error)] font-bold line-through rounded px-1';
              } else if (!picked && isTarget) {
                wordClass =
                  'bg-fc-selected text-fc-pressed font-extrabold underline decoration-dashed decoration-2 decoration-fc-primary underline-offset-4 rounded px-1';
              }
            }

            return (
              <React.Fragment key={tok.index}>
                <span>{tok.leadingPunct}</span>
                <button
                  type="button"
                  disabled={!interactive}
                  onClick={() => toggleToken(tok.index)}
                  className={`inline font-serif sm:font-sans ${
                    interactive ? 'cursor-pointer' : 'cursor-default'
                  } ${wordClass}`}
                >
                  {tok.wordCore}
                </button>
                <span>{tok.trailingPunct} </span>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    );
  };

  const renderStudentQuestionFeedbackCard = (params: {
    itemKey: string;
    itemIdx: number;
    originalText: string;
    existingRewrite?: string;
  }) => {
    const qFb = getQuestionFeedback(
      teacherItemNotes,
      activity.id,
      params.itemKey,
      params.itemIdx
    );
    if (!qFb || submissionGradingStatus === 'pending_review') return null;

    const compositeKey = `${activity.id}__${params.itemKey}`;
    const needsRedoInput = Boolean(
      isRedoRequired && onRedoDraftChange && questionRequiresReadingRedo(teacherItemNotes, activity.id, params.itemKey, params.itemIdx)
    );
    const currentRewrite =
      redoDrafts?.[compositeKey] ?? params.existingRewrite ?? '';

    return (
      <div data-reading-feedback={params.itemKey} tabIndex={-1} className="mt-2.5 rounded-2xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/30 p-4 sm:p-5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--fc-study-success)]">
            <MessageSquareQuote className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Phản hồi của Thầy/Cô</span>
          </span>
          {qFb.error_chips && qFb.error_chips.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {qFb.error_chips.map((chip) => (
                <span
                  key={chip}
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                    chip.includes('Ý tưởng')
                      ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/35'
                      : 'bg-white text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25'
                  }`}
                >
                  {chip}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {qFb.corrected_sentence?.trim() ? (
          <WordDiffComparison
            variant="student-two-line"
            originalText={params.originalText}
            correctedText={qFb.corrected_sentence.trim()}
          />
        ) : null}

        {qFb.comment?.trim() ? (
          <div className="text-[16.5px] sm:text-[18px] leading-[1.7] text-[var(--fc-ui-text)] whitespace-pre-line font-medium">
            {qFb.comment}
          </div>
        ) : null}

        {qFb.source_citations?.length && submissionStatus === 'reviewed' ? <ReadingCitationLinks citations={qFb.source_citations} source={citationSource} /> : null}

        {needsRedoInput ? (
          <div className="rounded-xl bg-[var(--fc-study-pending-bg)] border-2 border-[var(--fc-study-pending)]/30 p-3.5 sm:p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[var(--fc-study-pending)]">
                <RotateCcw className="w-4 h-4 text-[var(--fc-study-pending)]" aria-hidden="true" />
                <span>Viết lại câu đúng để ghi nhớ</span>
              </span>
            </div>
            <textarea
              rows={2}
              value={currentRewrite}
              onChange={(e) => onRedoDraftChange?.(compositeKey, e.target.value)}
              onPaste={(e) => {
                e.preventDefault();
                onBlockedPaste?.();
              }}
              onDrop={(e) => {
                e.preventDefault();
                onBlockedPaste?.();
              }}
              placeholder="Gõ lại câu diễn đạt chuẩn của thầy/cô bằng tay vào đây..."
              className="w-full px-3.5 py-2.5 text-[16px] sm:text-[17px] leading-[1.6] bg-white border border-[var(--fc-study-pending)]/30 rounded-xl text-[var(--fc-ui-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-ui-primary)]"
            />
          </div>
        ) : params.existingRewrite?.trim() ? (
          <div className="rounded-xl bg-[var(--fc-study-selected)]/80 border border-[var(--fc-study-selected-border)] px-3.5 py-2.5 space-y-1">
            <div className="text-xs font-extrabold uppercase text-[var(--fc-study-primary)]">
              ✓ Câu em đã viết lại để ghi nhớ:
            </div>
            <div className="text-[16px] leading-relaxed font-semibold text-[var(--fc-ui-text)]">
              {params.existingRewrite}
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  // ==========================================================================
  // 8. SHORT_ANSWER (Hội thoại / Reading Box / Trả lời câu hỏi mở / Thảo luận)
  // ==========================================================================
  const openQuestionId = useId();
  const opinion = readingContext?.kind === 'opinion' && mode === 'taking' && onChange ? readingContext : undefined;
  const renderShortAnswer = () => {
    const raw = activity.payload as ShortAnswerPayload;
    const photos = readingContext?.kind === 'pictures' && !isReview ? readingContext.images : undefined;
    const p = photos ? { ...raw, questions: photos.map(photo => raw.questions!.find(q => q.id === photo.id)!) } : raw;
    const ans: ShortAnswerStudentResponse =
      value && !Array.isArray(value) && typeof value === 'object'
        ? (value as ShortAnswerStudentResponse)
        : {};
    const responses = ans.responses ?? {};

    const updateAnswer = (patch: Partial<ShortAnswerStudentResponse>) => {
      if (!interactive || !onChange) return;
      onChange({ ...ans, ...patch });
    };

    if (opinion) return (
      <section {...navAnchor(opinion.questionId)} className="sb-card story-opinion" aria-label={opinion.title}>
        <article>
          <header><h2>{opinion.title}</h2></header>
          <StoryOpinionPanel opinion={opinion} onChange={patch => updateAnswer({
            ...patch, responses: { ...responses, ...patch.responses },
          })} />
        </article>
      </section>
    );

    return (
      <div className="space-y-4">
        {readingContext?.kind === 'reference' && <FollowUpNotes context={readingContext} />}
        {/* Reading Box (e.g. Charlie Chaplin profile) */}
        {!passageInWorksheetPane && p.reading_box && !(presentation === 'paper' && interactive && !isReview && p.questions?.some(q =>
          numberedList(p.reading_box, activity.instruction + '\n' + q.prompt, responses[q.id] ?? ''))) ? (
          <div className="p-4 rounded-2xl bg-[var(--fc-study-selected)]/60 border border-[var(--fc-study-selected-border)] space-y-1.5">
            {p.reading_box.title ? (
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[var(--fc-study-primary)]">
                <BookOpen className="w-3.5 h-3.5" />
                <span>{p.reading_box.title}</span>
              </div>
            ) : null}
            {renderRichTextWithInlineImages(
              p.reading_box.text,
              'text-sm sm:text-[15px] text-fc-text leading-relaxed whitespace-pre-line break-words'
            )}
          </div>
        ) : null}

        {/* Dialogue Block (Discussion Ex 1) */}
        {readingContext?.kind === 'dialogue' && (
          <Dialogue lines={readingContext.lines} responses={responses}
            ids={p.questions?.map(q => q.id)}
            change={isReview ? undefined : next => updateAnswer({ responses: next })} />
        )}
        {presentation === 'paper' && p.dialogue_lines?.length ? (
          <>
            <Dialogue lines={p.dialogue_lines} />
            {interactive && !isReview && p.questions?.filter(q => /two questions from the dialogue/iu.test(q.prompt)).map(q =>
              <div key={q.id} className="flex flex-wrap gap-2">
                {p.dialogue_lines?.flatMap(line => line.text.match(/[^.?!]+\?/gu) ?? []).map(raw => {
                  const text = raw.trim();
                  const selected = (responses[q.id] ?? '').split('\n').filter(Boolean);
                  const picked = selected.includes(text);
                  return <button key={text} className="rt-input" type="button" aria-pressed={picked}
                    disabled={!picked && selected.length >= 2}
                    onClick={() => updateAnswer({ responses: { ...responses, [q.id]: (picked ? selected.filter(s => s !== text) : [...selected, text]).join('\n') } })}>
                    {picked ? '✓ ' : ''}{text}
                  </button>;
                })}
              </div>)}
          </>
        ) : p.dialogue_lines && p.dialogue_lines.length > 0 ? (
          <div className="p-4 rounded-2xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] space-y-2.5">
            {p.dialogue_lines.map((line, idx) => (
              <div key={idx} className="flex items-start gap-2.5 text-sm">
                <span
                  className={`w-6 h-6 rounded-full text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5 ${
                    line.speaker === 'A'
                      ? 'bg-[var(--fc-study-primary)] text-white'
                      : 'bg-[var(--fc-study-success)] text-white'
                  }`}
                >
                  {line.speaker}
                </span>
                <p className="text-fc-text leading-relaxed whitespace-pre-line break-words">
                  {line.text}
                </p>
              </div>
            ))}
          </div>
        ) : null}

        {/* Choice Prompt (Speaker A vs Speaker B) */}
        {p.choice_prompt && !itemNavigation?.standalone ? (
          <div className="space-y-2">
            <div className="text-xs font-bold text-fc-text">
              {p.choice_prompt.label}
            </div>
            <div className="flex flex-wrap gap-2">
              {p.choice_prompt.options.map((opt) => {
                const active = ans.choice === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={!interactive}
                    onClick={() => updateAnswer({ choice: opt })}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-all ${
                      active
                        ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)] shadow-xs'
                        : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Teacher Reference Note (shown in Teacher Review / Sample mode or when Explanation toggled open) */}
        {(showTeacherSamples || (isReview && isExplainVisible)) && p.reference_note ? (
          <div className="p-3 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-xs text-[var(--fc-study-success-ink)] whitespace-pre-line break-words">
            <b>Gợi ý / Giải thích:</b> {p.reference_note}
          </div>
        ) : null}

        {/* Open Questions */}
        {p.questions && p.questions.length > 0 ? (
          <div className="space-y-4" data-paper-questions={presentation === "paper" || undefined}>
            {p.questions.map((q, qIdx) => {
              const studentAnsText = responses[q.id] ?? '';
              const writing = presentation === 'paper' && interactive && !isReview && p.writing_template;
              const gap = !writing && presentation === 'paper' && interactive && !isReview && q.prompt.match(/^([^_]*?)_{3,}([^_]*)$/u);
              const list = presentation === 'paper' && interactive && !isReview && numberedList(p.reading_box, activity.instruction + '\n' + q.prompt, studentAnsText);
              const existingRedoText = ans.redo_rewrites?.[q.id];
              const chipTokens = interactive && !writing
                ? extractUnscrambleTokensFromPrompt(q.prompt)
                : null;
              return (
                <div key={q.id} {...navAnchor(q.id, readingContext?.kind !== 'dialogue' && !p.dialogue_lines?.length && !photos)} className="space-y-2" data-paper-question={presentation === "paper" || undefined}>
                  {photos && <img className="rt-picture" src={photos[qIdx].url} alt={q.prompt} />}
                  {gap ? <label className="block leading-loose" lang="en">
                    <b>{qIdx+1}. </b>{gap[1].replace(/^\d+[.)]\s*/u,'').replace(/\(\d+\)\s*$/u,'')}
                    <input className="rt-input" value={studentAnsText} aria-label={'Câu ' + (qIdx + 1)}
                      size={Math.min(34,Math.max(12,studentAnsText.length+2))}
                      onChange={e => updateAnswer({ responses: { ...responses, [q.id]: e.target.value } })} />
                    {gap[2]}
                  </label> : <>
                  <label data-numbered={presentation === 'paper' && !/^\s*\d+\s*[.):]/u.test(q.prompt) || undefined}
                    htmlFor={interactive && !chipTokens ? `${openQuestionId}-${qIdx}` : undefined}
                    className="block text-sm sm:text-base font-bold text-[var(--fc-ui-text)] whitespace-pre-line break-words">
                    {presentation === 'paper' && !/^\s*\d+\s*[.):]/u.test(q.prompt) && <b className="edition-question-number">{itemNavigation?.labels.get(q.id) ?? qIdx + 1}.</b>}
                    {writing ? <WritingPrompt kind={writing} prompt={q.prompt} /> :
                      presentation === 'paper' ? q.prompt.replace(new RegExp('^(?:Question\\s+)?' + (qIdx + 1) + '(?::|\\s)\\s*','iu'),'') : q.prompt}
                  </label>
                  {interactive ? (
                    writing ? (
                      <ReadingWriting id={openQuestionId + '-' + qIdx} question={q} payload={p} answer={ans}
                        manual={isManualReadingGradingMode(activity.grading_mode)} update={updateAnswer} />
                    ) : readingContext?.kind === 'corrections' ? (
                      <CorrectionFields context={readingContext} value={studentAnsText}
                        change={text => updateAnswer({ responses: { ...responses, [q.id]: text } })} />
                    ) : list ? (
                      <ListEditor {...list} change={text => updateAnswer({ responses: { ...responses, [q.id]: text } })} />
                    ) : chipTokens ? (
                      <WordChipUnscrambleControl
                        tokens={chipTokens}
                        value={studentAnsText}
                        disabled={!interactive}
                        onChange={(nextVal) =>
                          updateAnswer({
                            responses: { ...responses, [q.id]: nextVal },
                          })
                        }
                      />
                    ) : (
                      <textarea
                        id={`${openQuestionId}-${qIdx}`}
                        className="w-full px-3.5 py-2.5 text-[16px] leading-relaxed bg-white border border-[var(--fc-ui-divider)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                        rows={2}
                        value={studentAnsText}
                        onChange={(e) =>
                          updateAnswer({
                            responses: { ...responses, [q.id]: e.target.value },
                          })
                        }
                        placeholder={q.placeholder ?? (presentation === "paper" ? undefined : 'Type your answer in English...')}
                      />
                    )
                  ) : (
                    <div className="rounded-2xl bg-[var(--fc-ui-workspace)] p-4 ring-1 ring-[var(--fc-ui-divider)] text-[17px] leading-relaxed font-medium text-[var(--fc-ui-text)] whitespace-pre-wrap break-words">
                      {studentAnsText.trim() ? (
                        studentAnsText
                      ) : (
                        <span className="text-sm italic text-fc-muted font-normal">
                          Chưa nhập câu trả lời.
                        </span>
                      )}
                    </div>
                  )}
                  </>}
                  {(showTeacherSamples || (isReview && isExplainVisible)) && q.sample_answer ? (
                    <div className="text-sm text-[var(--fc-study-success-ink)] font-medium whitespace-pre-line break-words">
                      ✓ Đáp án tham khảo: <b>{q.sample_answer}</b>
                    </div>
                  ) : null}
                  {isReview
                    ? renderStudentQuestionFeedbackCard({
                        itemKey: q.id,
                        itemIdx: qIdx,
                        originalText: studentAnsText,
                        existingRewrite: existingRedoText,
                      })
                    : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Discussion Completion Checkbox */}
        {p.checklist_label ? (
          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[var(--fc-study-success-bg)]/60 border border-[var(--fc-study-success)]/25 text-xs sm:text-sm font-semibold text-[var(--fc-study-success-ink)] cursor-pointer">
            <input
              type="checkbox"
              disabled={!interactive}
              checked={Boolean(ans.checked)}
              onChange={(e) => updateAnswer({ checked: e.target.checked })}
              className="rounded border-[var(--fc-study-success)]/60 text-[var(--fc-study-success)] focus:ring-fc-success"
            />
            <span>{p.checklist_label}</span>
          </label>
        ) : null}
      </div>
    );
  };

  // ==========================================================================
  // 9. WRITING_PROJECT (Model Profile + Writing Box + Live Word Counter)
  // ==========================================================================
  const renderWritingProject = () => {
    const p = activity.payload as WritingProjectPayload;
    const ans: WritingProjectStudentResponse =
      value &&
      !Array.isArray(value) &&
      typeof value === 'object' &&
      'text' in value
        ? (value as WritingProjectStudentResponse)
        : { text: '' };

    const model = p.model_profile?.text ?? '';
    if (presentation === 'paper' && interactive && !isReview && model.split(/_{3,}/u).length > 2 &&
        /complete (?:this|the) passage/iu.test(activity.instruction) && (!ans.text || ans.fields)) {
      return <PassageFields model={model} values={ans.fields ?? []} change={(text, fields) => onChange?.({ ...ans, text, fields })} />;
    }
    const wordCount = countWordsInText(ans.text ?? '');
    const withNotes = (editor: React.ReactNode) => readingContext?.kind === 'research' ? (
      <div className="rt-writing-wrap">
        <div className="rt-writing"><ResearchNotes {...readingContext} />{editor}</div>
      </div>
    ) : editor;

    return (
      <div className="space-y-4">
        {readingContext?.kind === 'reference' && <>
          <FollowUpNotes context={readingContext} />
          {interactive && readingContext.prompts?.map((prompt,i) => <label className="block" key={i}>{prompt}
            <input className="rt-input w-full" value={ans.notes?.[i] ?? ''} onChange={e => {
              const notes = [...(ans.notes ?? [])];
              notes[i] = e.target.value;
              onChange?.({ ...ans, notes });
            }} />
          </label>)}
        </>}
        {p.model_profile && !separateModel ? (
          <div className="rounded-2xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/50 overflow-hidden">
            <button
              type="button"
              onClick={() => setModelExpanded((v) => !v)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-left bg-[var(--fc-study-selected)]/80 hover:bg-fc-selected/60 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-fc-pressed">
                <Sparkles className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                <span>{p.model_profile.title}</span>
              </span>
              {modelExpanded ? (
                <ChevronUp className="w-4 h-4 text-[var(--fc-study-primary)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--fc-study-primary)]" />
              )}
            </button>
            {modelExpanded ? (
              <div className="p-4 text-sm text-fc-text leading-relaxed border-t border-[var(--fc-study-selected-border)]">
                <FcSentenceFocus
                  text={p.model_profile.text}
                  compactHeader
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {p.prompt_hint ? (
          <p className="text-xs text-fc-muted italic whitespace-pre-line break-words">
            {p.prompt_hint}
          </p>
        ) : null}

        {withNotes(
        <div className="space-y-2">
          {interactive && presentation === 'paper' ? (
            <>
              <WritingBox value={ans.text ?? ''} placeholder={p.placeholder}
                manual={isManualReadingGradingMode(activity.grading_mode)}
                change={text => onChange?.({ ...ans, text })} />
              {model && <ExerciseInstruction en="Use the model to write a complete paragraph." vi="Viết đoạn văn hoàn chỉnh theo mẫu." />}
            </>
          ) : interactive ? (
            <>
              <textarea
                rows={6}
                value={ans.text ?? ''}
                onChange={(e) => {
                  if (!onChange) return;
                  onChange({ ...ans, text: e.target.value });
                }}
                placeholder={p.placeholder ?? 'Write your profile paragraph here...'}
                className="w-full px-4 py-3 text-[16px] leading-relaxed bg-white border border-[var(--fc-ui-divider)] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
              />
              <div className="flex items-center justify-between text-xs text-fc-muted px-1">
                <ExerciseInstruction en="Use the model to write a complete paragraph." vi="Viết đoạn văn hoàn chỉnh theo mẫu." />
                <span className="font-bold text-[var(--fc-study-primary)] tabular-nums">
                  Số từ (Word Count): {wordCount} từ
                </span>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <div className="rounded-2xl bg-[var(--fc-ui-workspace)] p-4 sm:p-5 ring-1 ring-[var(--fc-ui-divider)] text-[17px] leading-relaxed font-medium text-[var(--fc-ui-text)] whitespace-pre-wrap break-words">
                {ans.text?.trim() ? (
                  ans.text
                ) : (
                  <span className="text-sm italic text-fc-muted font-normal">
                    Chưa nhập đoạn văn.
                  </span>
                )}
              </div>
              <div className="text-right text-xs font-bold text-[var(--fc-study-primary)] tabular-nums px-1">
                Số từ: {wordCount} từ
              </div>
              {isReview
                ? renderStudentQuestionFeedbackCard({
                    itemKey: 'project',
                    itemIdx: 0,
                    originalText: ans.text ?? '',
                    existingRewrite: ans.redo_rewrite,
                  })
                : null}
            </div>
          )}
        </div>
        )}
      </div>
    );
  };

  const isPaper = presentation === 'paper';
  const feedbackContext = {
    moduleType: 'extensive_reading' as const,
    containerId: bookId ?? activity.section_id,
    containerTitle: [bookTitle, sectionTitle].filter(Boolean).join(' · ') || 'Sách Đọc mở rộng',
    itemId: activity.id,
    itemLabel: conversation?.exercise.title || sentenceStory?.story.title || (readingContext?.kind === 'opinion' && readingContext.title)
      || activity.title || 'Hoạt động đọc',
    studentId, studentName,
    contextSnapshot: {
      question_text: activity.instruction,
      student_answer: value ? JSON.stringify(value).slice(0, 400) : null,
    },
  };
  const studentPaper = presentation === 'paper' && (mode === 'taking' || mode === 'review');
  const isCompactPaperReview = mode === 'review' && isPaper && !showTeacherSamples;
  const activityTitle = activity.title && !isCompactPaperReview && !conversation && !sentenceStory && !opinion ? (
    <div className={isPaper && /^(?:reading comprehension|chapter \d+ check)$/iu.test(activity.title.trim())
      ? 'sr-only' : 'text-xs font-extrabold uppercase tracking-wider text-[var(--fc-study-primary)]'}>
      {activity.title}
    </div>
  ) : null;
  const { lang, vi, toggle } = useInstructionLanguage();
  const taking = !isReview && mode !== 'key_editor';
  const translation = taking && !conversation && !timeline && !sentenceStory && !opinion
    ? activity.payload?.instruction_vi?.trim() || readingInstructionVi(activity.instruction) : undefined;
  const instructionHasLinks = splitWorksheetLinks(activity.instruction).some(part => part.kind === 'link');
  const hideCompactReviewHeader =
    isCompactPaperReview &&
    activity.activity_type === 'true_false' &&
    Boolean(reviewEvidence);

  return (
    <InstructionLanguage.Provider value={taking ? translation ? lang : null : 'vi'}>
    <div
      data-activity-format={activity.activity_type}
      data-paper-activity={presentation === "paper" || undefined}
      className={`exercise-activity space-y-4 ${
        mode === 'review' || isReview
          ? 'reading-review-enlarged text-base leading-relaxed'
          : ''
      }`}
    >
      {hideCompactReviewHeader || conversation || timeline || sentenceStory || opinion ? activityTitle : (
      <div
        data-activity-instruction
        className={
          isCompactPaperReview
            ? 'flex items-center justify-between gap-2 pb-2 border-b border-fc-divider'
            : 'flex flex-col items-start gap-2 pb-3 border-b border-fc-divider'
        }
      >
        <div className="w-full space-y-1 min-w-0">
          {activityTitle}
          {translation ? (
            <div className="fc-instruction w-full">
              <h3 lang={lang} className="min-w-0 flex-1 whitespace-pre-line break-words text-base font-bold leading-snug">
                {vi ? translation : activity.instruction}
              </h3>
              {toggle}
            </div>
          ) : instructionHasLinks ? (
            <div className="text-sm sm:text-base text-[var(--fc-ui-text)] leading-relaxed whitespace-pre-wrap break-words">
              <WorksheetInlineLinks text={activity.instruction} />
            </div>
          ) : activity.instruction.length >= 160 ? (
            <div className="mt-1">
              <FcSentenceFocus
                text={activity.instruction}
                compactHeader
              />
            </div>
          ) : (
            <h3 className={isCompactPaperReview
              ? 'text-xs sm:text-sm font-semibold text-[var(--fc-ui-muted)] leading-snug truncate'
              : 'text-sm sm:text-base font-bold text-[var(--fc-ui-text)] leading-snug whitespace-pre-line break-words'}>
              {activity.instruction}
            </h3>
          )}
        </div>
        {!studentPaper && !isCompactPaperReview && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <FcQuestionFeedbackButton {...feedbackContext} compact />
            {renderModeBadge()}
          </div>
        )}
      </div>
      )}

      {activity.payload?.audio_url?.trim() && !isListeningTrueFalseActivity(activity) ? (() => {
        const resolvedUrl = resolveAudioUrl(activity.payload.audio_url.trim());
        if (!resolvedUrl) return null;
        return (
          <InlineActivityAudioBar
            url={resolvedUrl}
            label={activity.payload.audio_label?.trim() || 'Audio cho bài tập nghe này'}
          />
        );
      })() : null}

      {!conversation && !anonymousDialogue && readingContext?.kind !== 'speakers' && activity.activity_type !== 'fill_word_bank' && activity.payload?.example_text?.trim() ? (
        <div className="px-3.5 py-2.5 rounded-xl bg-[var(--fc-study-selected)]/60 border border-[var(--fc-study-selected-border)] text-xs sm:text-sm italic text-fc-text">
          <span className="not-italic font-bold text-[var(--fc-study-primary)] mr-1.5">Example (Câu 0):</span>
          {renderFormattedExampleText(
            activity.payload.example_text
              .trim()
              .replace(/^(?:example\s*[:\-]\s*|\(?0\)?[.):\-]\s+)/i, '')
          )}
        </div>
      ) : null}

      {activity.activity_type === 'multi_select' ? renderMultiSelect() : null}
      {activity.activity_type === 'multiple_choice' ? renderMultipleChoice() : null}
      {activity.activity_type === 'true_false' ? renderTrueFalse() : null}
      {activity.activity_type === 'fill_word_bank' ? renderFillWordBank() : null}
      {activity.activity_type === 'ordering' ? renderOrdering() : null}
      {activity.activity_type === 'matching' ? renderMatching() : null}
      {activity.activity_type === 'inline_choice' ? renderInlineChoice() : null}
      {activity.activity_type === 'text_highlight' ? renderTextHighlight() : null}
      {activity.activity_type === 'short_answer' ? renderShortAnswer() : null}
      {activity.activity_type === 'writing_project' ? renderWritingProject() : null}

      {/* Nút Xem / Ẩn giải thích & nhận xét khi ở chế độ Xem lại */}
      {(() => {
        const shortP =
          activity.activity_type === 'short_answer'
            ? (activity.payload as ShortAnswerPayload)
            : null;
        const canRevealManualReference =
          showTeacherSamples ||
          Boolean(activity.allow_student_reference) ||
          submissionStatus === 'reviewed' ||
          submissionGradingStatus === 'teacher_graded';
        const hasPossibleAnswers = Boolean(
          canRevealManualReference &&
            (activity.possible_answers?.answers?.length ||
              activity.possible_answers?.raw_text ||
              activity.teacher_reference)
        );
        const hasItemExplanations = Boolean(
          activity.item_explanations &&
            Object.keys(activity.item_explanations).length > 0
        );
        const hasShortSamples = Boolean(
          shortP?.reference_note ||
            shortP?.questions?.some((q) => Boolean(q.sample_answer))
        );
        const resolvedGeneralNote = (
          teacherItemNote?.trim() ||
          getActivityGeneralNote(teacherItemNotes, activity.id).trim()
        );
        const hasNote = Boolean(resolvedGeneralNote);
        const hasToggleableDetails = Boolean(
          !conversation && isReview && (hasShortSamples || hasPossibleAnswers || hasItemExplanations)
        );

        return (
          <>
            {(showTeacherSamples || (isReview && isExplainVisible)) &&
            hasPossibleAnswers ? (
              <div className="rounded-xl bg-[var(--fc-study-success-bg)]/80 border border-[var(--fc-study-success)]/25 p-3.5 space-y-1.5 text-xs sm:text-sm text-[var(--fc-study-success-ink)]">
                <div className="font-extrabold text-[var(--fc-study-success-ink)] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>Gợi ý / Đáp án tham khảo (Possible answers)</span>
                </div>
                {activity.possible_answers?.answers?.length ? (
                  <ul className="space-y-1 pl-1">
                    {activity.possible_answers.answers.map((pa, paIdx) => (
                      <li key={`${pa.number ?? paIdx}`}>
                        {pa.number ? <b>{pa.number}. </b> : null}
                        {pa.text}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {!activity.possible_answers?.answers?.length &&
                activity.teacher_reference ? (
                  <p className="whitespace-pre-line">{activity.teacher_reference}</p>
                ) : null}
                {activity.possible_answers?.note ? (
                  <p className="text-xs text-[var(--fc-study-success-ink)]/90 italic">
                    {activity.possible_answers.note}
                  </p>
                ) : null}
              </div>
            ) : null}

            {isReview && onToggleExplanation && hasToggleableDetails ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {mode === 'review' && !showTeacherSamples && isExplainVisible &&
                  requestedTipFor === activity.id && <MascotGuideTip />}
                <button
                  type="button"
                  aria-expanded={isExplainVisible}
                  onClick={() => {
                    setRequestedTipFor(isExplainVisible ? null : activity.id);
                    onToggleExplanation();
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                    isExplainVisible
                      ? 'bg-fc-workspace text-fc-text border-fc-control hover:bg-fc-divider'
                      : 'bg-white text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)]'
                  }`}
                >
                  {isExplainVisible ? (
                    <>
                      <EyeOff className="w-4 h-4" />
                      <span>Ẩn giải thích</span>
                      <ChevronUp className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <Eye className="w-4 h-4" />
                      <span>Xem giải thích</span>
                      <ChevronDown className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            ) : null}

            {hasNote ? (
              <div data-reading-feedback="" tabIndex={-1} className="rounded-2xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 p-4 sm:p-5 flex items-start gap-3 shadow-2xs">
                <MessageSquareQuote className="w-5 h-5 text-[var(--fc-ui-primary)] shrink-0 mt-1" aria-hidden="true" />
                <div className="space-y-1 min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--fc-ui-primary)]">
                    Nhận xét của Thầy/Cô cho {activity.title || 'bài tập này'}
                  </div>
                  <p className="text-[16.5px] sm:text-[18px] leading-[1.7] text-[var(--fc-ui-text)] whitespace-pre-line font-medium">
                    {resolvedGeneralNote}
                  </p>
                </div>
              </div>
            ) : null}
          </>
        );
      })()}
      {studentPaper && <ReadingActivityFeedback context={feedbackContext}
        questions={readingContext?.kind === 'opinion'
          ? readingContext.patterns.map((_, i) => String(i + 1))
          : sentenceStory ? sentenceStory.story.rows.map((_, i) => String(i + 1))
          : Array.from(itemNavigation?.labels.values() ?? [])} />}
    </div>
    </InstructionLanguage.Provider>
  );
};
