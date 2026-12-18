import { MascotGuideTip } from '../mascots/MascotGuideTip';
import React, { useId, useEffect, useMemo, useRef, useState } from 'react';
import { ReadingPaperDisclosure } from './ReadingPaper';
import { LucianQuestionFeedbackButton, LucianSentenceFocus } from '../ui/lucian';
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
} from '../../utils/readingFeedbackCodec';
import { WordDiffComparison } from './WordDiffComparison';
import { MultiSelectRemediationPanel } from './MultiSelectRemediationPanel';
import { resolveAudioUrl } from '../../services/audioUrlService';
import { recoverPlayableAudioSrc } from '../../utils/audioPlaybackHelper';
import { normalizeReadingImageUrl } from '../../utils/readingSectionImageEditor';
import { UnifiedReadingMatchingBoard } from '../shared/UnifiedMatchingBoard';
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
  mode: ReadingRendererMode;
  value: ReadingStudentActivityAnswer;
  onChange?: (next: ReadingStudentActivityAnswer) => void;
  showAnswerPreview?: boolean;
  showTeacherSamples?: boolean;
  presentation?: "paper";
  itemNavigation?: { activeItemId: string | null; standalone: boolean; labels: ReadonlyMap<string, string> };
  teacherItemNote?: string;
  teacherItemNotes?: ReadingTeacherItemNotesMap;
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
  savingRemediation?: boolean;
  externalSelectedEvidence?: { itemId: string; text: string; nonce: number } | null;
  onActiveEvidenceTargetChange?: (itemId: string | null) => void;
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
            className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 hover:underline"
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
          className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>
    );
  }

  return (
    <div className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-200/80 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wide text-indigo-800">
          <Shuffle className="w-3.5 h-3.5" />
          <span>Chạm từng thẻ từ để sắp xếp câu</span>
        </span>
        <div className="flex items-center gap-2">
          {pickedIndices.length > 0 && !disabled ? (
            <button
              type="button"
              onClick={handleClear}
              className="text-[11px] font-bold text-rose-700 hover:underline"
            >
              Xóa ghép
            </button>
          ) : null}
          {!disabled ? (
            <button
              type="button"
              onClick={() => setManualTyping(true)}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-indigo-700"
            >
              <Keyboard className="w-3 h-3" />
              <span>Gõ tay</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Selected answer area */}
      <div className="min-h-[42px] p-2 rounded-lg bg-white border border-indigo-200 flex flex-wrap items-center gap-1.5">
        {pickedIndices.length === 0 ? (
          <span className="text-xs text-slate-400 italic px-1">
            Chạm các thẻ từ bên dưới theo đúng thứ tự...
          </span>
        ) : (
          pickedIndices.map((tokIdx, pos) => (
            <button
              key={`${tokIdx}-${pos}`}
              type="button"
              disabled={disabled}
              onClick={() => handleRemovePosition(pos)}
              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-rose-600 text-white text-xs sm:text-sm font-bold shadow-2xs transition-colors disabled:opacity-70"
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
                  ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-default'
                  : 'bg-white text-slate-800 border-slate-300 hover:border-indigo-400 hover:bg-indigo-50 shadow-2xs'
              }`}
            >
              {tok}
            </button>
          );
        })}
      </div>

      {value ? (
        <div className="text-xs text-slate-600">
          Câu đang ghép: <b className="text-slate-900">{value}</b>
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
                className="max-h-72 w-auto max-w-full rounded-xl border border-indigo-200/80 shadow-xs bg-white object-contain"
              />
            </figure>
          );
        }
        const cleaned = part.replace(/^\n+|\n+$/g, '');
        if (!cleaned) return null;
        return (
          <p key={idx} className={textClassName}>
            {cleaned}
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
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [rate, setRate] = useState<number>(1);
  const [activeSrc, setActiveSrc] = useState<string>(url);
  const [recovering, setRecovering] = useState(false);
  const [loadError, setLoadError] = useState<string>('');
  const recoveryStageRef = useRef<number>(0);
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
    recoveryStageRef.current = 0;
    setRecovering(false);
    setLoadError('');
    setActiveSrc(url);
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

  const tryRecoverActivityAudio = async () => {
    if (recoveryStageRef.current >= 2) {
      setLoadError('Không thể phát trực tiếp audio bài nghe này.');
      return;
    }
    setRecovering(true);
    setLoadError('');
    try {
      const recovered = await recoverPlayableAudioSrc(url, recoveryStageRef.current);
      if (!recovered) {
        recoveryStageRef.current = 2;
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
      className="rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2.5 space-y-2"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-950 shrink-0">
          <Headphones className="w-4 h-4 text-amber-600" />
          <span>{label}</span>
        </div>
        <audio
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
        <div className="inline-flex items-center gap-1 bg-white rounded-lg border border-amber-200 p-0.5 shrink-0">
          {[0.8, 1, 1.2].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => handleRateChange(r)}
              className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold tabular-nums ${
                rate === r
                  ? 'bg-amber-600 text-white'
                  : 'text-amber-900 hover:bg-amber-50'
              }`}
            >
              {r}x
            </button>
          ))}
        </div>
      </div>
      {recovering ? (
        <div className="text-[11px] font-semibold text-amber-900">
          Đang tối ưu luồng phát bài nghe...
        </div>
      ) : loadError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-rose-700">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => {
              recoveryStageRef.current = 0;
              setLoadError('');
              void tryRecoverActivityAudio();
            }}
            className="px-2 py-0.5 rounded bg-amber-600 text-white hover:bg-amber-700 font-bold"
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
        <strong key={i} className="font-extrabold text-indigo-700 underline underline-offset-4">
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
          className="decoration-2 decoration-indigo-600 underline-offset-4 font-bold text-indigo-950 bg-indigo-50 px-1 rounded"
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
  mode,
  value,
  onChange,
  showAnswerPreview = false,
  showTeacherSamples = false,
  presentation,
  teacherItemNote,
  teacherItemNotes,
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
  savingRemediation = false,
  externalSelectedEvidence = null,
  onActiveEvidenceTargetChange,
  onJumpToEvidence,
  sectionPassage,
  passageInWorksheetPane = false,
  onQuickSaveVocabWord,
  itemNavigation,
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

  const renderModeBadge = () => {
    if (mode === 'key_editor') {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 border border-indigo-300 text-[11px] font-bold text-indigo-800">
          Đang chọn đáp án chuẩn
        </span>
      );
    }
    if (activity.grading_mode === 'opinion_only') {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[11px] font-semibold text-sky-800">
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
              className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
                manualEvaluation?.verdict === 'needs_revision'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {verdictLabel}
              {scoreBadge}
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-[11px] font-bold text-amber-900">
            <Clock className="w-3 h-3" />
            <span>Chờ giáo viên chấm</span>
          </span>
        );
      }
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
          Bài tự luận • GV chấm
        </span>
      );
    }
    // auto
    if (isReview) {
      if (evaluation.hasKey) {
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-[11px] font-bold text-emerald-900 tabular-nums">
              Điểm tự động: {evaluation.score}/{evaluation.total}
            </span>
            {activity.activity_type === 'multi_select' &&
            multiSelectRemediation.needsRemediation ? (
              remediationProgress.allPassed ? (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-extrabold">
                  Đã hoàn thành sửa lỗi ✓
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold tabular-nums">
                  Sửa lỗi: {remediationProgress.passedCount}/{remediationProgress.totalCount}
                </span>
              )
            ) : null}
          </div>
        );
      }
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600">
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
          <div className="text-xs font-semibold text-indigo-700">
            Chọn đúng <b>{p.max_select}</b> câu ({selectedSet.size}/{p.max_select} đã chọn)
          </div>
        ) : null}

        <div className="space-y-2">
          {p.items.map((item) => {
            const checked = selectedSet.has(item.id);
            const isTrueKey = keySet.has(item.id);

            let rowStyle = 'bg-white border-slate-200 hover:border-indigo-300';
            if (checked) {
              rowStyle = 'bg-indigo-50/70 border-indigo-400';
            }
            if (isReview && evaluation.hasKey) {
              if (checked && isTrueKey) {
                rowStyle = 'bg-emerald-50 border-emerald-400';
              } else if (checked && !isTrueKey) {
                rowStyle = 'bg-rose-50 border-rose-400';
              } else if (!checked && isTrueKey) {
                rowStyle = 'bg-amber-50/70 border-amber-300 border-dashed';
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
                className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 transition-all ${
                  interactive ? 'cursor-pointer' : ''
                } ${rowStyle}`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                      checked
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white border-slate-300'
                    }`}
                  >
                    {checked ? <Check className="w-3.5 h-3.5" /> : null}
                  </div>
                  <div className="space-y-1">
                    <span className="text-sm text-slate-800 leading-relaxed block">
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
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-700"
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
                      <span className="text-emerald-700 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" /> Đúng
                      </span>
                    ) : checked && !isTrueKey ? (
                      <span className="text-rose-700 inline-flex items-center gap-1">
                        <XCircle className="w-4 h-4" /> Thừa
                      </span>
                    ) : !checked && isTrueKey ? (
                      <span className="text-amber-800">Đáp án đúng ✓</span>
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
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              <div className="inline-flex items-center gap-1.5">
                <span className="font-semibold text-slate-600">
                  {showTeacherSamples ? 'Câu trả lời của HS:' : 'Em chọn:'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md font-bold border ${
                    pickedLabels.length === 0
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : isExact
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {pickedLabels.length > 0 ? pickedLabels.join(', ') : 'Chưa chọn'}
                </span>
              </div>

              <div className="inline-flex items-center gap-1.5">
                <span className="font-semibold text-slate-600">Đáp án đúng:</span>
                <span className="px-2 py-0.5 rounded-md font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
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
    const items = p?.items ?? [];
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
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 leading-relaxed whitespace-pre-line">
            {p.passage}
          </div>
        ) : null}

        {items.map((item, qIdx) => {
          const rawStudentPick = String(ansMap[item.id] ?? '').trim().toLowerCase();
          const rawKeyPick = String(keyMap[item.id] ?? '').trim().toLowerCase();
          const hasQuestionKey = evaluation.hasKey && Boolean(rawKeyPick);
          const isQuestionCorrect =
            hasQuestionKey && Boolean(rawStudentPick) && rawStudentPick === rawKeyPick;
          const explanationText = activity.item_explanations?.[item.id];

          const cardTone =
            isReview && hasQuestionKey
              ? isQuestionCorrect
                ? 'bg-emerald-50/45 border-emerald-300'
                : 'bg-rose-50/45 border-rose-300'
              : 'bg-white border-slate-200';

          return (
            <div
              key={item.id || qIdx}
              {...navAnchor(item.id)}
              className={`p-4 rounded-2xl border space-y-3 transition-colors ${cardTone}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="text-[15px] sm:text-base font-bold text-slate-900 leading-relaxed">
                  <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 mr-2 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-extrabold text-indigo-800">
                    {itemNavigation?.labels.get(item.id) ?? (item.id || qIdx + 1)}
                  </span>
                  <span>{item.prompt}</span>
                </div>

                {isReview && hasQuestionKey ? (
                  isQuestionCorrect ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-extrabold shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Đúng
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 border border-rose-300 text-rose-900 text-xs font-extrabold shrink-0">
                      <XCircle className="w-3.5 h-3.5" /> Sai
                    </span>
                  )
                ) : null}
              </div>

              <div className="space-y-2">
                {item.options.map((opt, oIdx) => {
                  const optNorm = opt.id.trim().toLowerCase();
                  const optLetter = optNorm.toUpperCase() || String.fromCharCode(65 + oIdx);
                  const isPicked = rawStudentPick === optNorm;
                  const isRightOpt = hasQuestionKey && rawKeyPick === optNorm;

                  let rowClass =
                    'bg-slate-50/75 border-slate-200 text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40';
                  let badgeClass = 'bg-white border-slate-300 text-slate-700';

                  if (isReview && hasQuestionKey) {
                    if (isPicked && isRightOpt) {
                      rowClass =
                        'bg-emerald-100/90 border-emerald-500 text-emerald-950 font-semibold shadow-2xs';
                      badgeClass = 'bg-emerald-600 border-emerald-600 text-white';
                    } else if (isPicked && !isRightOpt) {
                      rowClass =
                        'bg-rose-100/80 border-rose-400 text-rose-950 line-through';
                      badgeClass = 'bg-rose-600 border-rose-600 text-white';
                    } else if (isRightOpt) {
                      rowClass =
                        'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-400/40 text-emerald-950 font-semibold';
                      badgeClass = 'bg-emerald-600 border-emerald-600 text-white';
                    } else {
                      rowClass = 'bg-white/60 border-slate-200/80 text-slate-400';
                      badgeClass = 'bg-slate-100 border-slate-200 text-slate-400';
                    }
                  } else if (isPicked) {
                    rowClass =
                      'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-400/35 text-indigo-950 font-semibold shadow-2xs';
                    badgeClass = 'bg-indigo-600 border-indigo-600 text-white';
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!interactive}
                      aria-pressed={isPicked}
                      onClick={() => handlePickOption(item.id, opt.id)}
                      className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-3 transition-all ${
                        interactive ? 'cursor-pointer' : 'cursor-default'
                      } ${rowClass}`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg border text-xs font-extrabold inline-flex items-center justify-center shrink-0 ${badgeClass}`}
                      >
                        {optLetter}
                      </span>
                      <span className="flex-1 text-sm sm:text-[15px] leading-snug">
                        {opt.text}
                      </span>
                      {isReview && hasQuestionKey && isRightOpt ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : isReview && hasQuestionKey && isPicked && !isRightOpt ? (
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      ) : isPicked && !isReview ? (
                        <Check className="w-4 h-4 text-indigo-600 shrink-0" />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {isReview && (hasQuestionKey || explanationText) ? (
                <div className="pt-2 border-t border-slate-200/70 space-y-1.5 text-xs">
                  {hasQuestionKey ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span>
                        <span className="font-semibold text-slate-600">
                          {showTeacherSamples ? 'HS chọn:' : 'Em chọn:'}{' '}
                        </span>
                        <b className={isQuestionCorrect ? 'text-emerald-700' : 'text-rose-700'}>
                          {rawStudentPick ? rawStudentPick.toUpperCase() : 'Chưa chọn'}
                        </b>
                      </span>
                      <span>
                        <span className="font-semibold text-slate-600">Đáp án đúng: </span>
                        <b className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300">
                          ✓ {rawKeyPick.toUpperCase()}
                        </b>
                      </span>
                    </div>
                  ) : null}
                  {explanationText && isExplainVisible ? (
                    <div className="text-slate-700 bg-white/80 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
                      <b>Giải thích:</b> {explanationText}
                    </div>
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
    const keyMap =
      activity.answer_key &&
      !Array.isArray(activity.answer_key) &&
      typeof activity.answer_key === 'object'
        ? (activity.answer_key as Record<string, boolean>)
        : {};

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
                ? 'bg-emerald-50/50 border-emerald-300'
                : 'bg-rose-50/50 border-rose-300'
              : 'bg-white border-slate-200';
          const explanationText = activity.item_explanations?.[item.id];

          return (
            <div
              key={item.id}
              {...navAnchor(item.id)}
              className={`p-3.5 rounded-xl border flex flex-col gap-2.5 ${cardTone}`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm text-slate-800 leading-relaxed">
                  <span className="font-bold text-slate-500 mr-1.5">{itemNavigation?.labels.get(item.id) ?? idx + 1}.</span>
                  {item.text}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {(
                    [
                      [true, 'True'],
                      [false, 'False'],
                    ] as const
                  ).map(([boolVal, label]) => {
                    const isPickedBtn = picked === boolVal;
                    const isCorrectBtn = review.hasKey && review.correctAnswer === boolVal;

                    let btnClass =
                      'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100';
                    let btnPrefix = '';

                    if (isReview && review.hasKey) {
                      if (isPickedBtn && review.isCorrect) {
                        btnClass =
                          'bg-emerald-600 text-white border-emerald-600 shadow-2xs';
                        btnPrefix = '✓ ';
                      } else if (isPickedBtn && !review.isCorrect) {
                        btnClass =
                          'bg-rose-600 text-white border-rose-600 line-through shadow-2xs';
                        btnPrefix = '✗ ';
                      } else if (isCorrectBtn && !review.isCorrect) {
                        btnClass =
                          'bg-emerald-100 text-emerald-900 border-emerald-500 ring-2 ring-emerald-400/50';
                        btnPrefix = '✓ ';
                      } else {
                        btnClass = 'bg-white/70 text-slate-400 border-slate-200';
                      }
                    } else if (isPickedBtn) {
                      btnClass = boolVal
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                        : 'bg-rose-600 text-white border-rose-600 shadow-2xs';
                    }

                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={!interactive}
                        onClick={() => setChoice(item.id, boolVal)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-all ${btnClass}`}
                      >
                        {btnPrefix}
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {isReview ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-slate-200/70 text-xs">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="font-semibold text-slate-600">
                      {showTeacherSamples ? 'Câu trả lời của HS:' : 'Em trả lời:'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold border ${
                        review.status === 'correct'
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          : review.status === 'wrong'
                            ? 'bg-rose-100 text-rose-900 border-rose-300'
                            : review.status === 'unanswered'
                              ? 'bg-amber-50 text-amber-900 border-amber-300'
                              : 'bg-slate-100 text-slate-800 border-slate-300'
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
                      <span className="font-semibold text-slate-600">Đáp án đúng:</span>
                      <span className="px-2 py-0.5 rounded-md font-bold bg-emerald-600 text-white border border-emerald-600">
                        ✓ {review.correctLabel}
                      </span>
                    </div>
                  ) : activity.grading_mode === 'auto' ? (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200 font-semibold">
                      Chưa cài đáp án chuẩn
                    </span>
                  ) : null}
                </div>
              ) : null}

              {isReview && (isExplainVisible || showTeacherSamples) && explanationText ? (
                <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 font-medium flex flex-wrap items-center justify-between gap-2">
                  <span>💡 Giải thích: {explanationText}</span>
                  {onJumpToEvidence ? (
                    <button
                      type="button"
                      onClick={() => onJumpToEvidence(explanationText)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900 shrink-0"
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

    const normalizedCloze =
      p.variant === 'cloze_passage' && p.passage
        ? normalizeClozePassageTokens(p.passage)
        : { passage: p.passage ?? '', blankIds: [] as string[] };
    const safeWordBank = Array.isArray(p.word_bank) ? p.word_bank : [];

    const allBlankIds =
      p.variant === 'cloze_passage'
        ? (p.blank_ids?.length ?? 0) > 0
          ? p.blank_ids!
          : normalizedCloze.blankIds.length > 0
            ? normalizedCloze.blankIds
            : ['1', '2', '3', '4', '5']
        : (p.items ?? []).map((i) => i.id);

    const usedWordsLower = new Set(
      Object.values(ansMap)
        .filter(Boolean)
        .map((w) => w.trim().toLowerCase())
    );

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
      if (!p.reusable && usedWordsLower.has(word.toLowerCase())) return;
      const targetId =
        activeBlankId && allBlankIds.includes(activeBlankId)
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

      let selectBorder = 'border-indigo-300 bg-indigo-50/60 text-indigo-950';
      if (activeBlankId === blankId && interactive) {
        selectBorder = 'border-indigo-600 bg-white ring-2 ring-indigo-200 text-indigo-950';
      }
      if (isReview && evaluation.hasKey) {
        selectBorder = isCorrect
          ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
          : gapDetail.isNearMiss
            ? 'border-amber-500 bg-amber-50 text-amber-950'
            : 'border-rose-500 bg-rose-50 text-rose-950';
      }

      return (
        <span {...(inlineLabel ? navAnchor(blankId, false) : {})} className="inline-flex flex-wrap items-center gap-1.5 align-baseline mx-1">
          {inlineLabel ? (
            <span className="text-xs font-bold text-slate-400">({inlineLabel})</span>
          ) : null}
          {(p.word_bank ?? []).length > 0 ? (
            <select
              disabled={!interactive}
              value={currentVal}
              onFocus={() => setActiveBlankId(blankId)}
              onChange={(e) => setBlankWord(blankId, e.target.value)}
              className={`px-2.5 py-1 rounded-lg border text-xs sm:text-sm font-bold focus:outline-none transition-all ${selectBorder}`}
            >
              <option value="">— Chọn từ —</option>
              {safeWordBank.map((w) => {
                const usedElsewhere =
                  !p.reusable &&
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
                <span className="text-[11px] font-bold text-amber-900 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded">
                  {gapDetail.hintReason === 'apostrophe_hyphen'
                    ? 'Gần đúng · dấu nháy/gạch nối'
                    : 'Gần đúng · lệch 1 ký tự'}
                </span>
              ) : null}
              <span className="text-xs font-extrabold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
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
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <span>Word Bank (Bấm từ để điền nhanh hoặc chọn trong ô trống)</span>
              {p.reusable ? (
                <span className="text-indigo-600 normal-case">
                  • Các từ có thể dùng nhiều lần
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {safeWordBank.map((word) => {
                const isUsed = !p.reusable && usedWordsLower.has(word.toLowerCase());
                return (
                  <button
                    key={word}
                    type="button"
                    disabled={!interactive || isUsed}
                    onClick={() => handleWordChipClick(word)}
                    className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold border transition-all ${
                      isUsed
                        ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-default'
                        : 'bg-white text-indigo-800 border-indigo-200 hover:bg-indigo-50 hover:border-indigo-400 shadow-2xs'
                    }`}
                  >
                    {word}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs font-semibold text-amber-900">
            Điền trực tiếp từ/cụm từ còn thiếu vào các ô trống bên dưới.
          </div>
        )}

        {/* Example sentence if provided (e.g. Câu 0 / Focus on Language Ex 1) */}
        {p.example_text?.trim() ? (
          <div className="px-3.5 py-2.5 rounded-xl bg-indigo-50/50 border border-indigo-100 text-xs sm:text-sm italic text-slate-700">
            <span className="not-italic font-bold text-indigo-700 mr-1.5">Example (Câu 0):</span>
            {renderFormattedExampleText(
              p.example_text.trim().replace(/^(?:example\s*[:\-]\s*|\(?0\)?[.):\-]\s+)/i, '')
            )}
          </div>
        ) : null}

        {/* Variant 1: sentence_list */}
        {p.variant === 'sentence_list' && p.items ? (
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
                  className="p-3.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-800 leading-loose space-y-2"
                >
                  <div>
                    <span className="font-bold text-slate-500 mr-1.5">{itemNavigation?.labels.get(item.id) ?? idx + 1}.</span>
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
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Variant 2: replace_underlined */}
        {p.variant === 'replace_underlined' && p.items ? (
          <div className="space-y-2.5">
            {p.items.map((item, idx) => (
              <div
                key={item.id}
                  {...navAnchor(item.id)}
                className="p-3.5 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="text-sm text-slate-800 leading-relaxed">
                  <span className="font-bold text-slate-500 mr-1.5">{itemNavigation?.labels.get(item.id) ?? idx + 1}.</span>
                  {renderUnderlinedSentence(item.text)}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-bold text-slate-400">→</span>
                  {renderSelectControl(item.id)}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {/* Variant 3: cloze_passage */}
        {p.variant === 'cloze_passage' && normalizedCloze.passage ? (
          <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200 text-sm sm:text-base text-slate-800 leading-[2.3] whitespace-pre-line break-words">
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
  const renderOrdering = () => {
    const p = activity.payload as OrderingPayload;
    const defaultIds = p.items.map((i) => i.id);
    const currentOrder: string[] =
      Array.isArray(value) && value.length === defaultIds.length
        ? value.map(String)
        : defaultIds;

    const itemById = new Map(p.items.map((i) => [i.id, i]));
    const expectedOrder = Array.isArray(activity.answer_key)
      ? activity.answer_key.map(String)
      : null;

    const moveItem = (fromIdx: number, toIdx: number) => {
      if (!interactive || !onChange) return;
      if (toIdx < 0 || toIdx >= currentOrder.length || fromIdx === toIdx) return;
      const next = [...currentOrder];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      onChange(next);
    };

    return (
      <div className="space-y-2.5">
        {p.top_label ? (
          <div className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-extrabold text-rose-800 inline-block">
            ↑ {p.top_label}
          </div>
        ) : null}

        <div className="space-y-2">
          {currentOrder.map((id, idx) => {
            const item = itemById.get(id);
            if (!item) return null;

            const isAutoReview =
              isReview && activity.grading_mode === 'auto' && Boolean(expectedOrder);
            const isPosCorrect = isAutoReview && expectedOrder?.[idx] === id;

            let rowStyle = 'bg-white border-slate-200 hover:border-indigo-300';
            if (isAutoReview) {
              rowStyle = isPosCorrect
                ? 'bg-emerald-50 border-emerald-400'
                : 'bg-rose-50 border-rose-400';
            } else if (activity.grading_mode === 'opinion_only') {
              rowStyle = 'bg-sky-50/40 border-sky-200';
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
                className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-all ${
                  interactive ? 'cursor-grab active:cursor-grabbing' : ''
                } ${rowStyle}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {interactive ? (
                    <GripVertical className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : null}
                  <span className="w-6 h-6 rounded-lg bg-slate-900 text-white text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                    {idx + 1}
                  </span>
                  {item.label ? (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-xs font-mono font-bold text-slate-600 shrink-0">
                      ({item.label})
                    </span>
                  ) : null}
                  <span className="text-sm text-slate-800 leading-snug">{item.text}</span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {interactive ? (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, idx - 1)}
                        className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-35"
                        title="Đẩy lên"
                      >
                        <ArrowUp className="w-3.5 h-3.5 text-slate-700" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === currentOrder.length - 1}
                        onClick={() => moveItem(idx, idx + 1)}
                        className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-35"
                        title="Đẩy xuống"
                      >
                        <ArrowDown className="w-3.5 h-3.5 text-slate-700" />
                      </button>
                    </>
                  ) : null}

                  {isAutoReview && expectedOrder ? (
                    isPosCorrect ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 ml-1" />
                    ) : (
                      <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded ml-1">
                        Đúng: ({expectedOrder[idx]})
                      </span>
                    )
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        {p.bottom_label ? (
          <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-800 inline-block">
            ↓ {p.bottom_label}
          </div>
        ) : null}
      </div>
    );
  };

  // ==========================================================================
  // 5. MATCHING (Unified Vocab Match Tile Design: Drag & Drop + Bidirectional Click)
  // ==========================================================================
  const renderMatching = () => {
    const p = activity.payload as MatchingPayload;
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

    return (
      <UnifiedReadingMatchingBoard
        leftItems={p.left_items}
        rightItems={p.right_items}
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
              className="p-3.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-800 leading-loose"
            >
              <span className="font-bold text-slate-500 mr-1.5">{itemNavigation?.labels.get(item.id) ?? idx + 1}.</span>
              <span>{before}</span>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-1 rounded-xl bg-slate-100 border border-slate-200 align-baseline">
                {item.options.map((opt, oIdx) => {
                  const isPicked = picked.toLowerCase() === opt.toLowerCase();
                  const isExpected =
                    Boolean(expected) && expected.toLowerCase() === opt.toLowerCase();

                  let pillClass =
                    'text-slate-700 hover:bg-white hover:text-indigo-700';
                  if (isPicked) {
                    pillClass = 'bg-indigo-600 text-white shadow-2xs';
                  }
                  if (isReview && evaluation.hasKey) {
                    if (isPicked && isExpected) {
                      pillClass = 'bg-emerald-600 text-white';
                    } else if (isPicked && !isExpected) {
                      pillClass = 'bg-rose-600 text-white line-through';
                    } else if (!isPicked && isExpected) {
                      pillClass = 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-500';
                    }
                  }

                  return (
                    <React.Fragment key={opt}>
                      {oIdx > 0 ? (
                        <span className="text-slate-400 text-xs font-bold">/</span>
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
              <span>{after}</span>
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
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Nhấp trực tiếp vào từ trong đoạn văn để gạch chân ({selectedSet.size} từ đã chọn)
          </span>
          {p.target_hint ? (
            <span className="font-semibold text-indigo-700">
              Từ mục tiêu: <i>{p.target_hint}</i>
            </span>
          ) : null}
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/30 border border-amber-200/80 text-base text-slate-900 leading-loose select-none">
          {tokens.map((tok) => {
            const k = String(tok.index);
            const picked = selectedSet.has(k);
            const isTarget = keySet.has(k);

            let wordClass =
              'hover:bg-amber-100/70 rounded px-0.5 transition-colors';
            if (picked) {
              wordClass =
                'bg-amber-200 text-slate-950 font-extrabold underline decoration-2 decoration-indigo-600 underline-offset-4 rounded px-1';
            }

            if (isReview && evaluation.hasKey) {
              if (picked && isTarget) {
                wordClass =
                  'bg-emerald-200 text-emerald-950 font-extrabold underline decoration-2 decoration-emerald-700 underline-offset-4 rounded px-1';
              } else if (picked && !isTarget) {
                wordClass =
                  'bg-rose-200 text-rose-950 font-bold line-through rounded px-1';
              } else if (!picked && isTarget) {
                wordClass =
                  'bg-sky-100 text-sky-900 font-extrabold underline decoration-dashed decoration-2 decoration-sky-600 underline-offset-4 rounded px-1';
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
    if (!qFb) return null;

    const compositeKey = `${activity.id}__${params.itemKey}`;
    const needsRedoInput = Boolean(
      isRedoRequired &&
        onRedoDraftChange &&
        (qFb.redo_required ||
          qFb.corrected_sentence?.trim() ||
          qFb.comment?.trim() ||
          (qFb.error_chips && qFb.error_chips.length > 0))
    );
    const currentRewrite =
      redoDrafts?.[compositeKey] ?? params.existingRewrite ?? '';

    return (
      <div className="mt-2.5 rounded-2xl bg-[#F4FBF8] border-2 border-[#119C72]/30 p-4 sm:p-5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#0E7F5D]">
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
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                      : 'bg-white text-rose-700 border-rose-200'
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
          <div className="text-[16.5px] sm:text-[18px] leading-[1.7] text-[#16151B] whitespace-pre-line font-medium">
            {qFb.comment}
          </div>
        ) : null}

        {needsRedoInput ? (
          <div className="rounded-xl bg-amber-50/80 border-2 border-amber-300 p-3.5 sm:p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-amber-950">
                <RotateCcw className="w-4 h-4 text-[#D6731E]" aria-hidden="true" />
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
              className="w-full px-3.5 py-2.5 text-[16px] sm:text-[17px] leading-[1.6] bg-white border border-amber-300 rounded-xl text-[#16151B] focus:outline-none focus:ring-2 focus:ring-[var(--ux-accent)]"
            />
          </div>
        ) : params.existingRewrite?.trim() ? (
          <div className="rounded-xl bg-indigo-50/80 border border-indigo-200 px-3.5 py-2.5 space-y-1">
            <div className="text-xs font-extrabold uppercase text-indigo-800">
              ✓ Câu em đã viết lại để ghi nhớ:
            </div>
            <div className="text-[16px] leading-relaxed font-semibold text-indigo-950">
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
  const renderShortAnswer = () => {
    const p = activity.payload as ShortAnswerPayload;
    const ans: ShortAnswerStudentResponse =
      value && !Array.isArray(value) && typeof value === 'object'
        ? (value as ShortAnswerStudentResponse)
        : {};
    const responses = ans.responses ?? {};

    const updateAnswer = (patch: Partial<ShortAnswerStudentResponse>) => {
      if (!interactive || !onChange) return;
      onChange({ ...ans, ...patch });
    };

    return (
      <div className="space-y-4">
        {/* Reading Box (e.g. Charlie Chaplin profile) */}
        {!passageInWorksheetPane && p.reading_box ? (
          <div className="p-4 rounded-2xl bg-indigo-50/50 border border-indigo-200 space-y-1.5">
            {p.reading_box.title ? (
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-indigo-800">
                <BookOpen className="w-3.5 h-3.5" />
                <span>{p.reading_box.title}</span>
              </div>
            ) : null}
            {renderRichTextWithInlineImages(
              p.reading_box.text,
              'text-sm sm:text-[15px] text-slate-800 leading-relaxed whitespace-pre-line break-words'
            )}
          </div>
        ) : null}

        {/* Dialogue Block (Discussion Ex 1) */}
        {p.dialogue_lines && p.dialogue_lines.length > 0 ? (
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            {p.dialogue_lines.map((line, idx) => (
              <div key={idx} className="flex items-start gap-2.5 text-sm">
                <span
                  className={`w-6 h-6 rounded-full text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5 ${
                    line.speaker === 'A'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-emerald-600 text-white'
                  }`}
                >
                  {line.speaker}
                </span>
                <p className="text-slate-800 leading-relaxed whitespace-pre-line break-words">
                  {line.text}
                </p>
              </div>
            ))}
          </div>
        ) : null}

        {/* Choice Prompt (Speaker A vs Speaker B) */}
        {p.choice_prompt && !itemNavigation?.standalone ? (
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700">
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
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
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
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 whitespace-pre-line break-words">
            <b>Gợi ý / Giải thích:</b> {p.reference_note}
          </div>
        ) : null}

        {/* Open Questions */}
        {p.questions && p.questions.length > 0 ? (
          <div className="space-y-4" data-paper-questions={presentation === "paper" || undefined}>
            {p.questions.map((q, qIdx) => {
              const studentAnsText = responses[q.id] ?? '';
              const existingRedoText = ans.redo_rewrites?.[q.id];
              const chipTokens = interactive
                ? extractUnscrambleTokensFromPrompt(q.prompt)
                : null;
              return (
                <div key={q.id} {...navAnchor(q.id)} className="space-y-2" data-paper-question={presentation === "paper" || undefined}>
                  <label data-numbered={presentation === 'paper' && !/^\s*\d+\s*[.):]/u.test(q.prompt) || undefined}
                    htmlFor={interactive && !chipTokens ? `${openQuestionId}-${qIdx}` : undefined}
                    className="block text-sm sm:text-base font-bold text-[#16151B] whitespace-pre-line break-words">
                    {presentation === 'paper' && !/^\s*\d+\s*[.):]/u.test(q.prompt) && <b className="edition-question-number">{itemNavigation?.labels.get(q.id) ?? qIdx + 1}.</b>}
                    {q.prompt}
                  </label>
                  {interactive ? (
                    chipTokens ? (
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
                        className="w-full px-3.5 py-2.5 text-[16px] leading-relaxed bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                    <div className="rounded-2xl bg-[var(--ux-surface-2)] p-4 ring-1 ring-[var(--ux-line)] text-[17px] leading-relaxed font-medium text-[#16151B] whitespace-pre-wrap break-words">
                      {studentAnsText.trim() ? (
                        studentAnsText
                      ) : (
                        <span className="text-sm italic text-slate-400 font-normal">
                          Chưa nhập câu trả lời.
                        </span>
                      )}
                    </div>
                  )}
                  {(showTeacherSamples || (isReview && isExplainVisible)) && q.sample_answer ? (
                    <div className="text-sm text-emerald-800 font-medium whitespace-pre-line break-words">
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
          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs sm:text-sm font-semibold text-emerald-950 cursor-pointer">
            <input
              type="checkbox"
              disabled={!interactive}
              checked={Boolean(ans.checked)}
              onChange={(e) => updateAnswer({ checked: e.target.checked })}
              className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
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

    const wordCount = countWordsInText(ans.text ?? '');

    return (
      <div className="space-y-4">
        {p.model_profile ? (
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 overflow-hidden">
            <button
              type="button"
              onClick={() => setModelExpanded((v) => !v)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-left bg-indigo-50/80 hover:bg-indigo-100/60 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-900">
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                <span>{p.model_profile.title}</span>
              </span>
              {modelExpanded ? (
                <ChevronUp className="w-4 h-4 text-indigo-700" />
              ) : (
                <ChevronDown className="w-4 h-4 text-indigo-700" />
              )}
            </button>
            {modelExpanded ? (
              <div className="p-4 text-sm text-slate-800 leading-relaxed border-t border-indigo-100">
                <LucianSentenceFocus
                  text={p.model_profile.text}
                  compactHeader
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {p.prompt_hint ? (
          <p className="text-xs text-slate-600 italic whitespace-pre-line break-words">
            {p.prompt_hint}
          </p>
        ) : null}

        <div className="space-y-2">
          {interactive ? (
            <>
              <textarea
                rows={6}
                value={ans.text ?? ''}
                onChange={(e) => {
                  if (!onChange) return;
                  onChange({ ...ans, text: e.target.value });
                }}
                placeholder={p.placeholder ?? 'Write your profile paragraph here...'}
                className="w-full px-4 py-3 text-[16px] leading-relaxed bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                <span>Viết đoạn văn hoàn chỉnh theo mẫu</span>
                <span className="font-bold text-indigo-700 tabular-nums">
                  Số từ (Word Count): {wordCount} từ
                </span>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <div className="rounded-2xl bg-[var(--ux-surface-2)] p-4 sm:p-5 ring-1 ring-[var(--ux-line)] text-[17px] leading-relaxed font-medium text-[#16151B] whitespace-pre-wrap break-words">
                {ans.text?.trim() ? (
                  ans.text
                ) : (
                  <span className="text-sm italic text-slate-400 font-normal">
                    Chưa nhập đoạn văn.
                  </span>
                )}
              </div>
              <div className="text-right text-xs font-bold text-indigo-700 tabular-nums px-1">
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
      </div>
    );
  };

  const activityMeta = (
    <div className="flex flex-wrap items-center gap-2 shrink-0">
      <LucianQuestionFeedbackButton
        moduleType="extensive_reading"
        containerId={bookId ?? activity.section_id}
        containerTitle={[bookTitle, sectionTitle].filter(Boolean).join(' · ') || 'Sách Đọc mở rộng'}
        itemId={activity.id}
        itemLabel={activity.title || `Hoạt động Đọc (${activity.activity_type})`}
        studentId={studentId}
        studentName={studentName}
        compact
        contextSnapshot={{
          question_text: activity.instruction,
          student_answer: value ? JSON.stringify(value).slice(0, 400) : null,
        }}
      />
      {renderModeBadge()}
    </div>
  );

  return (
    <div
      data-paper-activity={presentation === "paper" || undefined}
      className={`bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4 ${
        mode === 'review' || isReview
          ? 'reading-review-enlarged text-base leading-relaxed'
          : ''
      }`}
    >
      <div data-activity-instruction className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
        <div className="space-y-1">
          {activity.title ? (
            <div className={presentation === 'paper' && /^reading comprehension$/iu.test(activity.title.trim())
              ? 'sr-only' : 'text-[11px] font-extrabold uppercase tracking-wider text-indigo-600'}>
              {activity.title}
            </div>
          ) : null}
          {activity.instruction.length >= 160 ? (
            <div className="mt-1">
              <LucianSentenceFocus
                text={activity.instruction}
                compactHeader
              />
            </div>
          ) : (
            <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug whitespace-pre-line break-words">
              {activity.instruction}
            </h3>
          )}
        </div>
        {presentation === 'paper' ? (
          <ReadingPaperDisclosure label="Chi tiết hoạt động" className="edition-activity-meta">
            {activityMeta}
          </ReadingPaperDisclosure>
        ) : activityMeta}
      </div>

      {activity.payload?.audio_url?.trim() ? (() => {
        const resolvedUrl = resolveAudioUrl(activity.payload.audio_url.trim());
        if (!resolvedUrl) return null;
        return (
          <InlineActivityAudioBar
            url={resolvedUrl}
            label={activity.payload.audio_label?.trim() || 'Audio cho bài tập nghe này'}
          />
        );
      })() : null}

      {activity.activity_type !== 'fill_word_bank' && activity.payload?.example_text?.trim() ? (
        <div className="px-3.5 py-2.5 rounded-xl bg-indigo-50/50 border border-indigo-100 text-xs sm:text-sm italic text-slate-700">
          <span className="not-italic font-bold text-indigo-700 mr-1.5">Example (Câu 0):</span>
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
          isReview && (hasShortSamples || hasPossibleAnswers || hasItemExplanations)
        );

        return (
          <>
            {(showTeacherSamples || (isReview && isExplainVisible)) &&
            hasPossibleAnswers ? (
              <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3.5 space-y-1.5 text-xs sm:text-sm text-emerald-950">
                <div className="font-extrabold text-emerald-800 flex items-center gap-1.5">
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
                  <p className="text-xs text-emerald-800/90 italic">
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
                      ? 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                      : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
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
              <div className="rounded-2xl bg-[#FFFDF9] border-2 border-amber-300/80 p-4 sm:p-5 flex items-start gap-3 shadow-2xs">
                <MessageSquareQuote className="w-5 h-5 text-[var(--ux-accent)] shrink-0 mt-1" aria-hidden="true" />
                <div className="space-y-1 min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--ux-accent)]">
                    Nhận xét của Thầy/Cô cho {activity.title || 'bài tập này'}
                  </div>
                  <p className="text-[16.5px] sm:text-[18px] leading-[1.7] text-[#16151B] whitespace-pre-line font-medium">
                    {resolvedGeneralNote}
                  </p>
                </div>
              </div>
            ) : null}
          </>
        );
      })()}
    </div>
  );
};
