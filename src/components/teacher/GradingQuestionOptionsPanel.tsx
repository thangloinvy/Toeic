import { QuickParaphraseButton } from '../paraphrase/QuickParaphraseExtractorDrawer';
import { MascotLoadingWait } from '../mascots/MascotLoadingWait';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  Headphones,
  KeyRound,
  Lightbulb,
  Link2,
  Pencil,
  Play,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { getTagLabel } from '../../constants/errorTaxonomy';
import { resolveAudioUrl } from '../../services/audioUrlService';
import {
  AnswerOption,
  DiagnosticHypothesisLayer,
  ErrorTag,
  getChoicesForPart,
  ListeningDiagnosticEvidence,
  QuestionFormat,
  SavedAnswerLoopRange,
  ScriptHighlightSpan,
  ToeicPart,
} from '../../types';
import { detectSuspiciousKeyConflict } from '../../utils/listeningErrorAnalyzer';
import {
  extractCleanPedagogicalExplanation,
  isPlaceholderListeningQuestionText,
  isPlaceholderOptionText,
  parsePart1Script,
  parsePart2Script,
  previewParsedListeningScript,
  splitPipeTeacherNote,
} from '../../utils/listeningScriptParser';
import {
  detectAndExtractMultiQuestionScript,
  isRealHttpAudioUrl,
  type ParsedBulkScriptEntry,
} from '../../utils/questionAudioResolver';
import { AnnotatedScriptViewer } from '../AnnotatedScriptViewer';
import {
  SmartAnswerLoopAudioPlayer,
  type SmartAudioLoopPlaybackState,
} from '../ui/SmartAnswerLoopAudioPlayer';

interface GradingQuestionOptionsPanelProps {
  paraphraseStudentId?: string;
  paraphraseSource?: 'error_bank' | 'submission';
  part: ToeicPart;
  questionFormat?: QuestionFormat;
  questionText: string;
  customQuestionNode?: React.ReactNode;
  options: Partial<Record<AnswerOption, string>>;
  correctOption: string;
  acceptedAnswers?: string[] | null;
  selectedOption?: string | null;
  textAnswer?: string | null;
  multiSelectedOptions?: string[] | null;
  initialOption?: string | null;
  answerChangeCount?: number;
  isCorrect?: boolean;
  audioUrl?: string | null;
  audioScript?: string | null;
  resolvedScript?: string;
  passageText?: string | null;
  explanation?: string | null;
  evidenceSentence?: string | null;
  diagnosticEvidence?: ListeningDiagnosticEvidence | null;
  primaryTag?: ErrorTag | null;
  autoTagReason?: string | null;
  showDiagnosisCallout?: boolean;
  canEditScript?: boolean;
  questionNumber?: string | number | null;
  onSaveQuickScript?: (newScript: string) => Promise<void>;
  onBulkSyncDetectedScripts?: (entries: ParsedBulkScriptEntry[]) => Promise<void>;
  onChangeCorrectOption?: (newCorrectOption: AnswerOption) => Promise<void>;
  onChangeAcceptedAnswers?: (rawAcceptedInput: string) => Promise<void>;
  externalKeyPickerOpen?: boolean;
  onExternalKeyPickerOpenChange?: (open: boolean) => void;
  showBottomKeyButton?: boolean;
  canEditAudioUrl?: boolean;
  onSaveQuickAudioUrl?: (newAudioUrl: string) => Promise<void>;
  isCoSittingMode?: boolean;
  questionId?: string | null;
  errorItemId?: string | null;
  canonicalCode?: string | null;
  onSaveAnswerLoopRange?: (range: SavedAnswerLoopRange | null) => Promise<void> | void;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderInlineEvidencePassage(
  text: string,
  evidenceSentence?: string | null
): React.ReactNode {
  const cleanText = text ?? '';
  const needle = (evidenceSentence ?? '').trim();
  if (!cleanText || needle.length < 4) return cleanText;

  const lower = cleanText.toLowerCase();
  const idx = lower.indexOf(needle.toLowerCase());
  if (idx >= 0) {
    return (
      <>
        {cleanText.slice(0, idx)}
        <mark className="bg-fc-pending-bg/90 text-[var(--fc-study-pending)] font-semibold px-1 py-0.5 rounded">
          {cleanText.slice(idx, idx + needle.length)}
        </mark>
        {cleanText.slice(idx + needle.length)}
      </>
    );
  }
  return cleanText;
}

function renderTrapAndAnswerHighlights(
  text: string,
  spans: ScriptHighlightSpan[]
): React.ReactNode {
  if (!text || spans.length === 0) return text;
  const validSpans = spans.filter((s) => s.quote && s.quote.trim().length >= 2);
  if (validSpans.length === 0) return text;

  const ranges: Array<{ start: number; end: number; span: ScriptHighlightSpan }> = [];
  for (const span of validSpans) {
    const q = span.quote.trim();
    const isWord = /^[A-Za-z0-9'-]+$/.test(q);
    const re = new RegExp(
      isWord ? `\\b${escapeRegExp(q)}\\b` : escapeRegExp(q),
      'gi'
    );
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (!ranges.some((r) => !(end <= r.start || start >= r.end))) {
        ranges.push({ start, end, span });
      }
    }
  }
  if (ranges.length === 0) return text;
  ranges.sort((a, b) => a.start - b.start);

  const out: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach((r, idx) => {
    if (r.start > cursor) {
      out.push(<React.Fragment key={`t-${idx}`}>{text.slice(cursor, r.start)}</React.Fragment>);
    }
    const seg = text.slice(r.start, r.end);
    out.push(
      <span
        key={`h-${idx}`}
        title={r.span.tooltip}
        className={
          r.span.kind === 'trap' || r.span.kind === 'wrong_speaker'
            ? 'bg-fc-error-bg/70 text-[var(--fc-study-error)] border-b border-dashed border-fc-error px-0.5 rounded-xs'
            : r.span.kind === 'pivot'
              ? 'bg-fc-pending-bg text-[var(--fc-study-pending)] font-semibold px-0.5 rounded-xs'
              : 'bg-fc-success-bg/70 text-[var(--fc-study-success-ink)] font-semibold px-0.5 rounded-xs'
        }
      >
        {seg}
      </span>
    );
    cursor = r.end;
  });
  if (cursor < text.length) {
    out.push(<React.Fragment key="t-tail">{text.slice(cursor)}</React.Fragment>);
  }
  return out;
}

export const GradingQuestionOptionsPanel: React.FC<
  GradingQuestionOptionsPanelProps
> = ({
  part,
  questionFormat,
  questionText,
  customQuestionNode,
  options,
  correctOption,
  acceptedAnswers,
  selectedOption,
  textAnswer,
  multiSelectedOptions,
  initialOption,
  answerChangeCount = 0,
  isCorrect,
  audioUrl,
  audioScript,
  resolvedScript = '',
  passageText,
  explanation,
  evidenceSentence,
  diagnosticEvidence,
  primaryTag,
  autoTagReason,
  showDiagnosisCallout = false,
  canEditScript = false,
  questionNumber = null,
  onSaveQuickScript,
  onBulkSyncDetectedScripts,
  onChangeCorrectOption,
  onChangeAcceptedAnswers,
  externalKeyPickerOpen,
  onExternalKeyPickerOpenChange,
  showBottomKeyButton = true,
  canEditAudioUrl = false,
  onSaveQuickAudioUrl,
  isCoSittingMode = false,
  paraphraseSource, paraphraseStudentId,
  questionId = null,
  errorItemId = null,
  canonicalCode = null,
  onSaveAnswerLoopRange,
}) => {
  const [contextExpanded, setContextExpanded] = useState(false);
  const [loopPlaybackState, setLoopPlaybackState] =
    useState<SmartAudioLoopPlaybackState>({
      isLooping: false,
      loopMode: 'off',
      activePhase: null,
      matchedScriptSentence: null,
      loopCount: 0,
    });
  const [editingScript, setEditingScript] = useState(false);
  const [changingKeyOpt, setChangingKeyOpt] = useState<AnswerOption | null>(null);
  const [internalKeyPickerOpen, setInternalKeyPickerOpen] = useState(false);
  const keyPickerOpen =
    externalKeyPickerOpen !== undefined ? externalKeyPickerOpen : internalKeyPickerOpen;
  const setKeyPickerOpen = (next: boolean) => {
    setInternalKeyPickerOpen(next);
    onExternalKeyPickerOpenChange?.(next);
  };
  const [draftKeyOpt, setDraftKeyOpt] = useState<AnswerOption | null>(null);
  const [textKeyDraft, setTextKeyDraft] = useState('');
  const [savingTextKey, setSavingTextKey] = useState(false);
  const [keySaveError, setKeySaveError] = useState<string | null>(null);
  const [scriptDraft, setScriptDraft] = useState(
    audioScript?.trim() || resolvedScript.trim() || ''
  );
  const [savingScript, setSavingScript] = useState(false);
  const [bulkSyncingScript, setBulkSyncingScript] = useState(false);
  const [saveScriptError, setSaveScriptError] = useState<string | null>(null);
  const [audioDrawerOpen, setAudioDrawerOpen] = useState(false);
  const [editingAudioUrl, setEditingAudioUrl] = useState(false);
  const [audioUrlDraft, setAudioUrlDraft] = useState(
    isRealHttpAudioUrl(audioUrl) ? String(audioUrl).trim() : ''
  );
  const [savingAudioUrl, setSavingAudioUrl] = useState(false);

  const scriptTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    // Không ghi đè bản nháp nếu giáo viên đang mở khung soạn thảo
    if (!editingScript) {
      setScriptDraft(audioScript?.trim() || resolvedScript.trim() || '');
    }
  }, [audioScript, resolvedScript, editingScript]);

  useEffect(() => {
    if (!editingScript) return;
    const el = scriptTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minH = part === 2 ? 96 : 132;
    el.style.height = `${Math.max(el.scrollHeight, minH)}px`;
  }, [editingScript, scriptDraft, part]);

  useEffect(() => {
    setAudioUrlDraft(isRealHttpAudioUrl(audioUrl) ? String(audioUrl).trim() : '');
    setAudioDrawerOpen(false);
    setLoopPlaybackState({
      isLooping: false,
      loopMode: 'off',
      activePhase: null,
      matchedScriptSentence: null,
      loopCount: 0,
    });
  }, [audioUrl]);

  useEffect(() => {
    if (
      (part === 3 || part === 4) &&
      loopPlaybackState.isLooping &&
      loopPlaybackState.matchedScriptSentence
    ) {
      setContextExpanded(true);
    }
  }, [part, loopPlaybackState.isLooping, loopPlaybackState.matchedScriptSentence]);

  const cleanScript = (resolvedScript || audioScript || '').trim();
  const parsedPart2 = useMemo(
    () => (part === 2 && cleanScript ? parsePart2Script(cleanScript) : null),
    [part, cleanScript]
  );
  const parsedPart1 = useMemo(
    () => (part === 1 && cleanScript ? parsePart1Script(cleanScript) : []),
    [part, cleanScript]
  );

  // Real original MP3 resolver ONLY — NEVER falls back to tts:// or window.speechSynthesis
  const candidateAudioUrl = resolveAudioUrl(audioUrl);
  const realAudioUrl = isRealHttpAudioUrl(candidateAudioUrl) ? candidateAudioUrl : null;

  // Resolve display question stem (unpacking Part 2 stem when DB stored placeholder)
  const displayPart2Stem =
    part === 2
      ? parsedPart2?.promptText ||
        (!isPlaceholderListeningQuestionText(questionText)
          ? splitPipeTeacherNote(questionText).englishText
          : '')
      : '';

  // Resolve options map cleanly for Part 1 & Part 2 (overlaying parsed script statements)
  const resolvedOptionEntries = useMemo(() => {
    const choices = getChoicesForPart(part);
    const p1Map = new Map(parsedPart1.map((s) => [s.option, s]));
    const highlights = diagnosticEvidence?.script_highlights ?? [];

    return choices.map((opt) => {
      const rawDbOpt = (options?.[opt] ?? '').trim();
      const splitDb = !isPlaceholderOptionText(rawDbOpt)
        ? splitPipeTeacherNote(rawDbOpt)
        : { englishText: '', teacherNote: '' };

      let text = '';
      let note = splitDb.teacherNote;
      let isFromScript = false;

      if (part === 2 && opt !== 'D') {
        const fromScript = parsedPart2?.responses[opt]?.trim() ?? '';
        if (fromScript) {
          text = fromScript;
          isFromScript = true;
          if (parsedPart2?.optionNotes?.[opt]) {
            note = parsedPart2.optionNotes[opt] ?? note;
          }
        } else if (splitDb.englishText) {
          text = splitDb.englishText;
        }
      } else if (part === 1) {
        const p1 = p1Map.get(opt as 'A' | 'B' | 'C' | 'D');
        if (p1?.text) {
          text = p1.text;
          isFromScript = true;
          if (p1.teacherNote) note = p1.teacherNote;
        } else if (splitDb.englishText) {
          text = splitDb.englishText;
        }
      } else {
        text = rawDbOpt;
      }

      const optHighlights = highlights.filter(
        (h) => h.turnIndex === opt || (h.turnIndex === undefined && part <= 4)
      );

      return { opt, text, note, isFromScript, optHighlights };
    });
  }, [part, options, parsedPart2, parsedPart1, diagnosticEvidence]);

  const isTextEntryFormat =
    questionFormat === 'gap_fill' || questionFormat === 'short_answer';
  const corUpper = (correctOption ?? '').trim().toUpperCase();
  const selUpper = (selectedOption ?? '').trim().toUpperCase();
  const initUpper = (initialOption ?? '').trim().toUpperCase();
  const multiUpperSet = useMemo(
    () =>
      new Set(
        (multiSelectedOptions ?? [])
          .map((m) => String(m).trim().toUpperCase())
          .filter(Boolean)
      ),
    [multiSelectedOptions]
  );

  // Combine teacher notes / explanation cleanly without truncating or repeating raw script verbatim
  const pedagogicalNote = useMemo(() => {
    return extractCleanPedagogicalExplanation({
      explanation,
      resolvedScript: cleanScript,
      part,
      parsedPart2,
      parsedPart1,
      options,
      correctOption,
    });
  }, [explanation, cleanScript, part, parsedPart2, parsedPart1, options, correctOption]);

  const hasLongContextDrawer =
    Boolean(passageText?.trim()) ||
    ((part === 3 || part === 4) && Boolean(cleanScript));

  const stemHighlights = (diagnosticEvidence?.script_highlights ?? []).filter(
    (h) => h.turnIndex === 'Q'
  );

  const livePreview = useMemo(
    () => (editingScript ? previewParsedListeningScript(part, scriptDraft) : null),
    [editingScript, part, scriptDraft]
  );

  const activeKeyConflict = useMemo(() => {
    if (
      diagnosticEvidence?.suspicious_key_conflict &&
      diagnosticEvidence.suspicious_key_conflict.currentKey === corUpper
    ) {
      return diagnosticEvidence.suspicious_key_conflict;
    }
    if (part !== 2 || !displayPart2Stem) return null;
    const responsesMap: Partial<Record<'A' | 'B' | 'C' | 'D', string>> = {
      A:
        parsedPart2?.responses.A ||
        (!isPlaceholderOptionText(options.A)
          ? splitPipeTeacherNote(String(options.A ?? '')).englishText
          : ''),
      B:
        parsedPart2?.responses.B ||
        (!isPlaceholderOptionText(options.B)
          ? splitPipeTeacherNote(String(options.B ?? '')).englishText
          : ''),
      C:
        parsedPart2?.responses.C ||
        (!isPlaceholderOptionText(options.C)
          ? splitPipeTeacherNote(String(options.C ?? '')).englishText
          : ''),
    };
    return detectSuspiciousKeyConflict({
      part: 2,
      promptText: displayPart2Stem,
      promptType: parsedPart2?.promptType,
      responses: responsesMap,
      currentKey: corUpper,
      selectedOption: selUpper,
    });
  }, [
    diagnosticEvidence,
    part,
    displayPart2Stem,
    parsedPart2,
    options,
    corUpper,
    selUpper,
  ]);

  const handleQuickKeySwitch = async (nextOpt: AnswerOption) => {
    if (!onChangeCorrectOption || nextOpt === corUpper) return;
    setChangingKeyOpt(nextOpt);
    setKeySaveError(null);
    try {
      await onChangeCorrectOption(nextOpt);
      setKeyPickerOpen(false);
      setDraftKeyOpt(null);
    } catch (err) {
      setKeySaveError(
        err instanceof Error ? err.message : 'Không thể đổi đáp án đề.'
      );
    } finally {
      setChangingKeyOpt(null);
    }
  };

  const handleSaveTextKey = async () => {
    if (!onChangeAcceptedAnswers) return;
    const clean = textKeyDraft.trim();
    if (!clean) {
      setKeySaveError('Vui lòng nhập đáp án đúng mới (nhiều đáp án cách nhau bởi dấu /).');
      return;
    }
    setSavingTextKey(true);
    setKeySaveError(null);
    try {
      await onChangeAcceptedAnswers(clean);
      setKeyPickerOpen(false);
    } catch (err) {
      setKeySaveError(
        err instanceof Error ? err.message : 'Không thể lưu đáp án điền từ mới.'
      );
    } finally {
      setSavingTextKey(false);
    }
  };

  useEffect(() => {
    if (!keyPickerOpen) {
      setKeySaveError(null);
      return;
    }
    const choices = getChoicesForPart(part);
    const current = choices.includes(corUpper as AnswerOption)
      ? (corUpper as AnswerOption)
      : choices[0];
    setDraftKeyOpt(current);
    setTextKeyDraft(
      acceptedAnswers && acceptedAnswers.length > 0
        ? acceptedAnswers.join(' / ')
        : correctOption || ''
    );
  }, [keyPickerOpen, part, corUpper, acceptedAnswers, correctOption]);

  const multiDetect = useMemo(
    () =>
      editingScript
        ? detectAndExtractMultiQuestionScript(scriptDraft, questionNumber)
        : { isMultiQuestion: false, entries: [], matchedEntry: null },
    [editingScript, scriptDraft, questionNumber]
  );

  const handleSaveInlineScript = async () => {
    if (!onSaveQuickScript) return;
    setSavingScript(true);
    setSaveScriptError(null);
    try {
      const textToSave =
        multiDetect.isMultiQuestion && multiDetect.matchedEntry
          ? multiDetect.matchedEntry.script
          : scriptDraft.trim();
      await onSaveQuickScript(textToSave);
      setScriptDraft(textToSave);
      setEditingScript(false);
    } catch (err) {
      setSaveScriptError(
        err instanceof Error && err.message
          ? err.message
          : 'Không thể lưu Audio Script. Văn bản bạn vừa nhập vẫn được giữ nguyên để thử lại.'
      );
    } finally {
      setSavingScript(false);
    }
  };

  const handleTriggerBulkDetectedSync = async () => {
    if (!onBulkSyncDetectedScripts || !multiDetect.isMultiQuestion) return;
    setBulkSyncingScript(true);
    setSaveScriptError(null);
    try {
      await onBulkSyncDetectedScripts(multiDetect.entries);
      if (multiDetect.matchedEntry) {
        setScriptDraft(multiDetect.matchedEntry.script);
      }
      setEditingScript(false);
    } catch (err) {
      setSaveScriptError(
        err instanceof Error && err.message
          ? err.message
          : 'Lỗi khi đồng bộ hàng loạt các câu đã tách.'
      );
    } finally {
      setBulkSyncingScript(false);
    }
  };

  const handleSaveInlineAudioUrl = async () => {
    if (!onSaveQuickAudioUrl) return;
    setSavingAudioUrl(true);
    try {
      await onSaveQuickAudioUrl(audioUrlDraft.trim());
      setEditingAudioUrl(false);
    } finally {
      setSavingAudioUrl(false);
    }
  };

  const hypotheses = diagnosticEvidence?.hypotheses ?? [];
  const layerBadgeStyle = (layer: DiagnosticHypothesisLayer): string => {
    switch (layer) {
      case 'COMPREHENSION / PRAGMATICS':
        return 'bg-fc-selected text-fc-pressed border-fc-selected-border';
      case 'COMPREHENSION / FORM':
        return 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/35';
      case 'LISTENING / PROCESSING':
        return 'bg-fc-selected text-fc-pressed border-fc-selected-border';
      default:
        return 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/30';
    }
  };

  return (
    <div className="space-y-3">
      {paraphraseSource && !isCoSittingMode && <QuickParaphraseButton evidence={{
        sourceModule: paraphraseSource, studentId: paraphraseStudentId, track: 'toeic', questionId: questionId ?? undefined,
        source: evidenceSentence || resolvedScript || audioScript || passageText || '',
        target: [questionText, options[correctOption?.toUpperCase() as AnswerOption]].filter(Boolean).join('\n'),
        distractor: selectedOption && selectedOption !== correctOption ? options[selectedOption.toUpperCase() as AnswerOption] : undefined,
        examRef: canonicalCode ?? undefined,
      }} />}
      {/* 0. Cảnh báo đỏ nổi bật khi phát hiện nghi vấn lệch Đáp án Gốc (không đổ lỗi cho HS) */}
      {!isCoSittingMode && activeKeyConflict ? (
        <div className="rounded-xl border-2 border-fc-error bg-[var(--fc-study-error-bg)] px-3.5 py-3 space-y-2 text-xs text-[var(--fc-study-error)] shadow-2xs">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-[var(--fc-study-error)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 min-w-0 flex-1 leading-relaxed">
              <div className="font-extrabold text-[var(--fc-study-error)]">
                🚨 CẢNH BÁO NGHI VẤN LỆCH ĐÁP ÁN GỐC: {activeKeyConflict.reason_vi}
              </div>
              {activeKeyConflict.studentPickedSuggested ? (
                <div className="text-[11px] font-semibold text-[var(--fc-study-error)]">
                  Học sinh đã chọn đúng phương án ({activeKeyConflict.suggestedOption}) — khả năng rất cao câu này đang bị chấm oan do gán sai đáp án đề!
                </div>
              ) : null}
            </div>
          </div>
          {onChangeCorrectOption ? (
            <div className="flex flex-wrap items-center gap-2 pl-6">
              <button
                type="button"
                disabled={changingKeyOpt !== null}
                onClick={() => void handleQuickKeySwitch(activeKeyConflict.suggestedOption)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold text-white bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] disabled:opacity-50 shadow-2xs transition-colors"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {changingKeyOpt === activeKeyConflict.suggestedOption
                    ? 'Đang đổi key & chấm lại...'
                    : `✓ Đổi đáp án chuẩn sang (${activeKeyConflict.suggestedOption}) & Chấm đúng lại cho HS`}
                </span>
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 1. Stem / Question header + Real Original Audio Mini-Player */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1">
          {part === 2 ? (
            displayPart2Stem ? (
              <div
                className={`space-y-1 rounded-xl transition-all ${
                  loopPlaybackState.isLooping &&
                  loopPlaybackState.activePhase === 'stem'
                    ? 'p-2.5 bg-fc-selected/90 border border-fc-selected-border ring-2 ring-fc-selected-border/60'
                    : ''
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--fc-study-selected)] text-[var(--fc-ui-primary)] border border-[var(--fc-ui-primary)]/20">
                    <Headphones className="w-3 h-3" aria-hidden="true" />
                    <span>Câu hỏi trong băng</span>
                  </span>
                  {loopPlaybackState.isLooping &&
                  loopPlaybackState.activePhase === 'stem' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[var(--fc-study-primary)] text-white animate-pulse">
                      🔊 Đang phát lặp
                    </span>
                  ) : null}
                </div>
                <p className="text-sm sm:text-[15px] font-semibold text-[var(--fc-ui-text)] leading-relaxed break-words">
                  {isCoSittingMode
                    ? displayPart2Stem
                    : renderTrapAndAnswerHighlights(displayPart2Stem, stemHighlights)}
                </p>
              </div>
            ) : (
              <p className="text-xs font-medium italic text-fc-muted">
                (Chưa có câu hỏi gốc trong Audio Script Part 2 — bấm Sửa nhanh Script để bổ sung)
              </p>
            )
          ) : part === 1 && isPlaceholderListeningQuestionText(questionText) ? (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-fc-muted">
              <Headphones className="w-3.5 h-3.5 text-[var(--fc-ui-primary)]" />
              <span>Mô tả tranh TOEIC Part 1 (Đối chiếu 4 phát biểu A–D từ Audio Script)</span>
            </div>
          ) : customQuestionNode ? (
            customQuestionNode
          ) : (
            <p className="text-sm sm:text-[15px] font-semibold text-[var(--fc-ui-text)] leading-relaxed break-words">
              {questionText}
            </p>
          )}
        </div>

        {part <= 4 ? (
          realAudioUrl ? (
            <button
              type="button"
              onClick={() => setAudioDrawerOpen((v) => !v)}
              className={`no-print shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                audioDrawerOpen
                  ? 'bg-[var(--fc-ui-primary)] text-white border-[var(--fc-ui-primary)] shadow-xs'
                  : 'bg-[var(--fc-ui-surface)] text-fc-text border-[var(--fc-study-control)] hover:border-[var(--fc-ui-primary)] hover:text-[var(--fc-ui-primary)]'
              }`}
            >
              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>{audioDrawerOpen ? 'Ẩn trình nghe' : 'Nghe câu này'}</span>
            </button>
          ) : (
            <div className="no-print shrink-0 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-fc-workspace text-fc-muted border border-[var(--fc-ui-divider)]">
                <Headphones className="w-3 h-3 text-fc-muted" aria-hidden="true" />
                <span>Chưa gắn file MP3 gốc</span>
              </span>
              {canEditAudioUrl && onSaveQuickAudioUrl ? (
                <button
                  type="button"
                  onClick={() => setEditingAudioUrl((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)] transition-colors"
                >
                  <Link2 className="w-3 h-3" aria-hidden="true" />
                  <span>{editingAudioUrl ? 'Đóng' : 'Gắn link MP3'}</span>
                </button>
              ) : null}
            </div>
          )
        ) : null}
      </div>

      {part <= 4 && audioDrawerOpen && realAudioUrl ? (
        <SmartAnswerLoopAudioPlayer
          src={realAudioUrl}
          part={part}
          audioScript={cleanScript}
          options={options}
          correctOption={correctOption}
          selectedOption={selectedOption}
          explanation={explanation}
          evidenceSentence={evidenceSentence}
          diagnosticEvidence={diagnosticEvidence}
          questionId={questionId}
          errorItemId={errorItemId}
          canonicalCode={canonicalCode}
          isCoSittingMode={isCoSittingMode}
          autoPlay
          label="Audio gốc của bài tập (Hỗ trợ lặp A–B & Phím tắt Space / L / [ / ])"
          compact
          onSaveLoopRange={onSaveAnswerLoopRange}
          onActiveLoopChange={setLoopPlaybackState}
        />
      ) : null}

      {part <= 4 && editingAudioUrl && canEditAudioUrl && onSaveQuickAudioUrl ? (
        <div className="no-print rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/40 p-2.5 flex flex-wrap items-center gap-2">
          <input
            type="url"
            value={audioUrlDraft}
            onChange={(e) => setAudioUrlDraft(e.target.value)}
            placeholder="Dán link MP3 gốc (VD: https://github.com/.../2022-T1-Q7.mp3)..."
            className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-white border border-[var(--fc-study-selected-border)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-ui-primary)]"
          />
          <button
            type="button"
            disabled={savingAudioUrl}
            onClick={() => void handleSaveInlineAudioUrl()}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[var(--fc-ui-primary)] text-white hover:opacity-95 disabled:opacity-50"
          >
            {savingAudioUrl ? 'Đang lưu...' : 'Lưu link MP3'}
          </button>
        </div>
      ) : null}

      {/* 2. Full Options Grid (A–D / A–C) OR Gap-fill Comparison */}
      {isTextEntryFormat ? (
        isCoSittingMode ? (
          <div className="rounded-xl px-3.5 py-2.5 border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] text-xs font-semibold text-fc-muted mt-2">
            Đang bật Chế độ giảng bài — đáp án & bài làm cũ đã được ẩn.
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 mt-2">
          <div
            className={`rounded-xl px-3.5 py-2.5 border text-sm leading-relaxed break-words ${
              isCorrect
                ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/40 text-[var(--fc-study-success-ink)]'
                : 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/45 text-[var(--fc-study-error)]'
            }`}
          >
            <div className="text-[11px] font-bold uppercase tracking-wide opacity-85 mb-0.5 flex items-center gap-1">
              {isCorrect ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Học sinh điền</span>
            </div>
            <div className="font-semibold">
              &ldquo;{(textAnswer ?? selectedOption ?? '').trim() || 'Bỏ trống'}&rdquo;
            </div>
          </div>

          <div className="rounded-xl px-3.5 py-2.5 border bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/40 text-[var(--fc-study-success-ink)] text-sm leading-relaxed break-words">
            <div className="text-[11px] font-bold uppercase tracking-wide opacity-85 mb-0.5 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Đáp án chuẩn</span>
            </div>
            <div className="font-bold">
              &ldquo;
              {acceptedAnswers && acceptedAnswers.length > 0
                ? acceptedAnswers.join(' / ')
                : correctOption}
              &rdquo;
            </div>
          </div>
        </div>
        )
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 mt-3">
          {resolvedOptionEntries.map(({ opt, text, note, optHighlights }) => {
            const isCorrectOpt = !isCoSittingMode && opt === corUpper;
            const isStudentSel =
              !isCoSittingMode &&
              (multiUpperSet.size > 0
                ? multiUpperSet.has(opt)
                : opt === selUpper);
            const isRegrettableSwitchOrigin =
              !isCoSittingMode &&
              isCorrectOpt &&
              !isStudentSel &&
              Boolean(initUpper) &&
              initUpper === corUpper &&
              answerChangeCount > 0;
            const isLoopingKeyCard =
              !isCoSittingMode &&
              part <= 2 &&
              loopPlaybackState.isLooping &&
              (loopPlaybackState.activePhase === 'key' ||
                loopPlaybackState.activePhase === 'custom') &&
              opt === corUpper;
            const isLoopingDistractorCard =
              !isCoSittingMode &&
              part <= 2 &&
              loopPlaybackState.isLooping &&
              loopPlaybackState.activePhase === 'distractor' &&
              opt === selUpper;

            const cardCls = isLoopingKeyCard
              ? 'bg-fc-selected/90 border-2 border-fc-primary text-fc-pressed ring-2 ring-fc-selected-border/60 shadow-2xs'
              : isLoopingDistractorCard
                ? 'bg-[var(--fc-study-pending-bg)]/90 border-2 border-fc-pending text-[var(--fc-study-pending)] ring-2 ring-fc-pending/60 shadow-2xs'
                : isCorrectOpt
                  ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/40 text-[var(--fc-study-success-ink)]'
                  : isStudentSel
                    ? 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/45 text-[var(--fc-study-error)]'
                    : 'bg-[var(--fc-ui-workspace)]/70 border-[var(--fc-ui-divider)] text-fc-text';

            return (
              <div
                key={opt}
                className={`group/opt rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed transition-all ${cardCls}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 break-words whitespace-normal">
                    <span className="inline-block font-extrabold mr-1.5">
                      ({opt})
                    </span>
                    {text ? (
                      <span className={isCorrectOpt || isStudentSel ? 'font-semibold' : ''}>
                        {!isCoSittingMode && optHighlights.length > 0
                          ? renderTrapAndAnswerHighlights(text, optHighlights)
                          : text}
                      </span>
                    ) : (
                      <span className="italic opacity-65 text-xs">
                        {part <= 2
                          ? `Chưa có text phương án (${opt}) trong Script`
                          : 'Chưa có nội dung phương án'}
                      </span>
                    )}
                  </div>

                  <div className="shrink-0 flex flex-wrap items-center gap-1">
                    {isLoopingKeyCard ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[var(--fc-study-primary)] text-white animate-pulse">
                        🔊 Đang phát lặp
                      </span>
                    ) : null}
                    {isLoopingDistractorCard ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[var(--fc-study-pending)] text-white animate-pulse">
                        🔊 Đang phát câu bẫy
                      </span>
                    ) : null}
                    {isCorrectOpt ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--fc-study-success)]/15 text-[var(--fc-study-success-ink)]">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        <span>
                          {isStudentSel ? 'Đáp án đúng (HS chọn đúng!)' : 'Đáp án đúng'}
                        </span>
                      </span>
                    ) : null}
                    {isStudentSel && !isCorrectOpt ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--fc-study-error)]/15 text-[var(--fc-study-error)]">
                        <X className="w-3 h-3" aria-hidden="true" />
                        <span>HS chọn</span>
                      </span>
                    ) : null}
                    {!isCoSittingMode && !isCorrectOpt && onChangeCorrectOption ? (
                      <button
                        type="button"
                        disabled={changingKeyOpt !== null}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleQuickKeySwitch(opt);
                        }}
                        className="no-print inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold text-[var(--fc-study-primary)] bg-white border border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-primary)] hover:text-white hover:border-[var(--fc-study-primary)] disabled:opacity-50 transition-colors shadow-2xs"
                        title={`Đặt (${opt}) làm đáp án đúng chuẩn cho đề & chấm lại`}
                      >
                        <KeyRound className="w-3 h-3" aria-hidden="true" />
                        <span>
                          {changingKeyOpt === opt
                            ? 'Đang đổi...'
                            : `Đặt (${opt}) làm đáp án đúng`}
                        </span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {isRegrettableSwitchOrigin ? (
                  <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)] text-[11px] font-bold">
                    <AlertTriangle className="w-3.5 h-3.5 text-[var(--fc-study-pending)] shrink-0" aria-hidden="true" />
                    <span>
                      Ban đầu đã chọn đúng rồi lại đổi sang ({selUpper || 'bỏ trống'})!
                    </span>
                  </div>
                ) : null}

                {!isCoSittingMode && note ? (
                  <div className="mt-1 text-xs text-fc-muted/95 font-medium">
                    ↳ {note}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {/* 3. Full explanation / pipe pedagogical note (wrap cleanly, never cut off) */}
      {!isCoSittingMode && pedagogicalNote ? (
        <div className="rounded-xl bg-[var(--fc-study-paper)] border border-[var(--fc-ui-divider)] px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed text-fc-text whitespace-pre-line break-words flex items-start gap-2">
          <Lightbulb className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <span className="font-bold text-[var(--fc-ui-text)] mr-1.5">Giải thích / Ghi chú:</span>
            <span>{pedagogicalNote}</span>
          </div>
        </div>
      ) : null}

      {/* Thanh Đổi Đáp Án Trực Quan ngay trên thẻ (MCQ & Tự gõ từ) */}
      {!isCoSittingMode && (onChangeCorrectOption || onChangeAcceptedAnswers) && (keyPickerOpen || showBottomKeyButton) ? (
        <div
          className="no-print space-y-2"
          onClick={(e) => e.stopPropagation()}
        >
          {keyPickerOpen ? (
            <div className="rounded-xl bg-[var(--fc-study-selected)]/75 border border-[var(--fc-study-selected-border)] p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-extrabold text-[var(--fc-ui-text)]">
                  <KeyRound className="w-4 h-4 text-[var(--fc-study-primary)]" aria-hidden="true" />
                  <span>
                    {isTextEntryFormat
                      ? 'Sửa đáp án đúng câu Tự gõ từ / Điền khuyết'
                      : 'Chọn đáp án chuẩn mới của đề & tự động chấm lại'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setKeyPickerOpen(false)}
                  className="text-xs font-semibold text-fc-muted hover:text-[var(--fc-ui-text)] px-2 py-0.5 rounded-md hover:bg-white"
                >
                  Đóng
                </button>
              </div>

              {isTextEntryFormat ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={textKeyDraft}
                    onChange={(e) => setTextKeyDraft(e.target.value)}
                    placeholder="Nhập đáp án đúng (hỗ trợ nhiều đáp án cách nhau bởi /)..."
                    className="flex-1 min-w-[220px] px-3 py-2 text-xs font-semibold bg-white border border-[var(--fc-study-selected-border)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                  />
                  <button
                    type="button"
                    disabled={savingTextKey || !textKeyDraft.trim()}
                    onClick={() => void handleSaveTextKey()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold bg-[var(--fc-study-success)] text-white hover:bg-[var(--fc-study-success-ink)] disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savingTextKey ? 'Đang lưu...' : '✓ Lưu & Chấm lại'}</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {getChoicesForPart(part).map((opt) => {
                      const isCurrentKey = opt === corUpper;
                      const isPickedByStu =
                        multiUpperSet.size > 0 ? multiUpperSet.has(opt) : opt === selUpper;
                      const isDraftSelected = (draftKeyOpt ?? corUpper) === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          disabled={changingKeyOpt !== null}
                          onClick={() => setDraftKeyOpt(opt)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-extrabold border text-xs transition-all ${
                            isDraftSelected
                              ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)] shadow-xs ring-2 ring-fc-primary/20'
                              : isCurrentKey
                                ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/35'
                                : 'bg-white text-fc-text border-fc-control hover:border-fc-primary'
                          }`}
                        >
                          <span>[ ({opt}) ]</span>
                          {isCurrentKey ? (
                            <span className="text-[10px] font-bold opacity-85">Đề</span>
                          ) : null}
                          {isPickedByStu ? (
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]">
                              HS chọn
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={
                      changingKeyOpt !== null ||
                      !draftKeyOpt ||
                      draftKeyOpt === corUpper
                    }
                    onClick={() => {
                      if (draftKeyOpt) void handleQuickKeySwitch(draftKeyOpt);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-[var(--fc-study-success)] text-white hover:bg-[var(--fc-study-success-ink)] disabled:opacity-45 shadow-xs transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {changingKeyOpt
                        ? 'Đang lưu & chấm lại...'
                        : '✓ Lưu đáp án mới & Chấm lại điểm'}
                    </span>
                  </button>
                </div>
              )}

              {keySaveError ? (
                <div className="rounded-lg bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 px-3 py-1.5 text-xs font-semibold text-[var(--fc-study-error)]">
                  {keySaveError}
                </div>
              ) : null}
            </div>
          ) : showBottomKeyButton ? (
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setKeyPickerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)] transition-colors"
                title="Đổi đáp án chuẩn của đề cho câu này & tự động chấm lại điểm"
              >
                <KeyRound className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" aria-hidden="true" />
                <span>🔑 Sửa đáp án đề (đang là: {corUpper || '?'})</span>
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 4. Listening Diagnostic Callout + Inline Quick Script Editor */}
      {part <= 4 && (showDiagnosisCallout || canEditScript) ? (
        <div className="space-y-2">
          {!isCoSittingMode && !activeKeyConflict && showDiagnosisCallout && (primaryTag || autoTagReason || hypotheses.length > 0) ? (
            <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-gradient-to-r from-indigo-50/90 via-white to-amber-50/50 px-3.5 py-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <Target className="w-4 h-4 text-[var(--fc-ui-primary)] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1 leading-relaxed min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {primaryTag ? (
                        <span className="font-extrabold text-[var(--fc-ui-text)]">
                          Chẩn đoán:{' '}
                          <span className="text-[var(--fc-ui-error)]">
                            {getTagLabel(primaryTag)}
                          </span>
                        </span>
                      ) : null}
                      {diagnosticEvidence?.is_double_trap ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/35 text-[10px] font-extrabold">
                          <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                          <span>
                            {diagnosticEvidence.double_trap_label_vi ||
                              'Dính bẫy kép'}
                          </span>
                        </span>
                      ) : null}
                    </div>
                    {diagnosticEvidence?.stem_speech_act ? (
                      <div className="text-[11px] font-semibold text-[var(--fc-study-primary)]/90">
                        Chức năng câu hỏi: {diagnosticEvidence.stem_speech_act}
                      </div>
                    ) : null}
                    {hypotheses.length === 0 && autoTagReason ? (
                      <p className="text-fc-text break-words">{autoTagReason}</p>
                    ) : null}
                  </div>
                </div>

                {canEditScript && onSaveQuickScript ? (
                  <button
                    type="button"
                    onClick={() => setEditingScript((v) => !v)}
                    className="no-print shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-[var(--fc-study-primary)] bg-white border border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)] transition-colors"
                  >
                    <Pencil className="w-3 h-3" aria-hidden="true" />
                    <span>{editingScript ? 'Đóng khung Script' : 'Sửa nhanh Script câu này'}</span>
                  </button>
                ) : null}
              </div>

              {hypotheses.length > 0 ? (
                <div className="space-y-1.5 pl-1 border-l-2 border-[var(--fc-study-selected-border)] ml-1.5">
                  {hypotheses.map((hyp) => {
                    const isListeningOrProcess =
                      hyp.layer === 'LISTENING / PROCESSING' || hyp.layer === 'PROCESS';
                    return (
                      <div
                        key={`hyp-${hyp.rank}-${hyp.layer}`}
                        className="pl-2.5 py-0.5 space-y-0.5"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isListeningOrProcess ? (
                            <Headphones className="w-3.5 h-3.5 text-fc-hover shrink-0" aria-hidden="true" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5 text-[var(--fc-ui-primary)] shrink-0" aria-hidden="true" />
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold border ${layerBadgeStyle(
                              hyp.layer
                            )}`}
                          >
                            #{hyp.rank} · {hyp.layer}
                          </span>
                          <span className="font-bold text-[var(--fc-ui-text)]">{hyp.title_vi}</span>
                        </div>
                        <p className="text-fc-text leading-relaxed break-words pl-5">
                          {hyp.detail_vi}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {diagnosticEvidence?.remediation_tip_vi ? (
                <div className="rounded-lg bg-[var(--fc-study-paper)] border border-[var(--fc-study-pending)]/25 px-3 py-2 flex items-start gap-2 text-[var(--fc-study-pending)]">
                  <Lightbulb className="w-3.5 h-3.5 text-[var(--fc-study-pending)] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="leading-relaxed">
                    <span className="font-extrabold mr-1">Hướng nhắc HS khắc phục:</span>
                    <span>{diagnosticEvidence.remediation_tip_vi}</span>
                  </div>
                </div>
              ) : null}
            </div>
          ) : canEditScript && onSaveQuickScript ? (
            <div className="no-print flex justify-end">
              <button
                type="button"
                onClick={() => setEditingScript((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)]/70 transition-colors"
              >
                <Pencil className="w-3 h-3" aria-hidden="true" />
                <span>{editingScript ? 'Đóng khung Script' : 'Sửa nhanh Script câu này'}</span>
              </button>
            </div>
          ) : null}

          {editingScript && onSaveQuickScript ? (
            <div className="no-print rounded-xl border-2 border-[var(--fc-study-primary)]/45 bg-white p-3.5 space-y-2.5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-[var(--fc-ui-text)]">
                  Nhập / Dán Audio Script (hỗ trợ câu hỏi `?`, câu trần thuật `.`, mã câu `2022-T1-Q7`, các ký hiệu `(A)` / `[A]` / `A.` / `A -` &amp; ghi chú sau `|`)
                </label>
              </div>
              <textarea
                ref={scriptTextareaRef}
                rows={part === 2 ? 4 : 6}
                value={scriptDraft}
                onChange={(e) => {
                  setScriptDraft(e.target.value);
                  if (saveScriptError) setSaveScriptError(null);
                }}
                placeholder={
                  part === 2
                    ? "Ô Script đang trống — Dán nội dung Script của câu này (hoặc cả đề) vào đây. Ví dụ:\nWould you like coffee or tea?\n(A) Yes, please.\n(B) The tea is hot.\n(C) I'm trying to avoid sugar. | Câu hỏi lựa chọn trả lời gián tiếp"
                    : 'Ô Script đang trống — Dán hoặc chỉnh sửa Audio Script của câu này vào đây...'
                }
                className="w-full px-3 py-2 text-xs sm:text-sm bg-[var(--fc-ui-paper)] border border-[var(--fc-study-control)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-ui-primary)] leading-relaxed resize-none overflow-hidden"
              />

              {/* Multi-question paste detection banner */}
              {multiDetect.isMultiQuestion ? (
                <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/75 px-3 py-2.5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[var(--fc-ui-text)]">
                      ⚡ Phát hiện trọn bộ {multiDetect.entries.length} câu trong đoạn vừa dán
                      {multiDetect.matchedEntry
                        ? ` (tự khớp câu ${multiDetect.matchedEntry.rawHeader || multiDetect.matchedEntry.qKey} cho câu hiện tại)`
                        : ''}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {multiDetect.matchedEntry ? (
                        <button
                          type="button"
                          onClick={() => setScriptDraft(multiDetect.matchedEntry!.script)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] font-semibold hover:bg-[var(--fc-study-selected)]"
                        >
                          Chỉ tách lấy riêng câu này
                        </button>
                      ) : null}
                      {onBulkSyncDetectedScripts ? (
                        <button
                          type="button"
                          disabled={bulkSyncingScript}
                          onClick={() => void handleTriggerBulkDetectedSync()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white font-bold disabled:opacity-50"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>
                            {bulkSyncingScript
                              ? 'Đang đồng bộ...'
                              : `Đồng bộ luôn cho cả đề (${multiDetect.entries.length} câu)!`}
                          </span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}

              <MascotLoadingWait pending={bulkSyncingScript} label="Đang đồng bộ nội dung các câu trong đề." />

              {/* Live Parse Preview Bar */}
              {livePreview && !livePreview.isEmpty ? (
                <div
                  className={`rounded-xl border px-3 py-2 text-xs flex items-start gap-2 ${
                    livePreview.isComplete
                      ? 'bg-[var(--fc-study-success-bg)]/80 border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)]'
                      : 'bg-[var(--fc-study-pending-bg)]/80 border-[var(--fc-study-pending)]/25 text-[var(--fc-study-pending)]'
                  }`}
                >
                  {livePreview.isComplete ? (
                    <Check className="w-3.5 h-3.5 text-[var(--fc-study-success)] shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-[var(--fc-study-pending)] shrink-0 mt-0.5" />
                  )}
                  <div>
                    <span className="font-bold mr-1">
                      {livePreview.isComplete ? '✓ Đã nhận diện:' : 'Xem trước nhận diện:'}
                    </span>
                    <span>{livePreview.summaryText}</span>
                  </div>
                </div>
              ) : null}

              {/* Explicit save error alert — NEVER clears user's typed text */}
              {saveScriptError ? (
                <div className="rounded-xl border border-[var(--fc-study-error)]/35 bg-[var(--fc-study-error-bg)] px-3 py-2 text-xs text-[var(--fc-study-error)] flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-[var(--fc-study-error)] shrink-0 mt-0.5" />
                  <span>{saveScriptError}</span>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingScript || bulkSyncingScript}
                  onClick={() => {
                    setScriptDraft(audioScript?.trim() || resolvedScript.trim() || '');
                    setSaveScriptError(null);
                    setEditingScript(false);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-fc-muted bg-fc-workspace hover:bg-fc-divider"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={savingScript || bulkSyncingScript}
                  onClick={() => void handleSaveInlineScript()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold text-white bg-[var(--fc-ui-primary)] hover:opacity-95 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{savingScript ? 'Đang lưu...' : 'Lưu Script & Phân tích lại'}</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 5. Expandable Passage / Audio Script & Yellow Evidence Drawer */}
      {hasLongContextDrawer ? (
        <div className="no-print border border-[var(--fc-ui-divider)] rounded-xl overflow-hidden bg-[var(--fc-ui-surface)]">
          <button
            type="button"
            onClick={() => setContextExpanded((v) => !v)}
            className="w-full px-3.5 py-2 bg-[var(--fc-ui-workspace)]/60 hover:bg-[var(--fc-ui-workspace)] flex items-center justify-between gap-2 text-xs font-bold text-fc-text transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[var(--fc-ui-primary)]" aria-hidden="true" />
              <span>Xem đoạn văn / Audio Script &amp; Câu bằng chứng</span>
              {evidenceSentence?.trim() ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/30">
                  Có câu bằng chứng
                </span>
              ) : null}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-fc-muted transition-transform ${
                contextExpanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {contextExpanded ? (
            <div className="p-3.5 space-y-3 border-t border-[var(--fc-ui-divider)] bg-white">
              {!isCoSittingMode && evidenceSentence?.trim() ? (
                <div className="rounded-lg bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 px-3 py-2 text-xs text-[var(--fc-study-pending)] leading-relaxed">
                  <b className="mr-1">Câu bằng chứng:</b>
                  <span className="bg-fc-pending-bg/80 px-1 py-0.5 rounded font-semibold">
                    {evidenceSentence.trim()}
                  </span>
                </div>
              ) : null}

              {passageText?.trim() ? (
                <div className="text-xs sm:text-[13px] leading-relaxed text-fc-text whitespace-pre-line break-words">
                  {renderInlineEvidencePassage(
                    passageText,
                    isCoSittingMode ? null : evidenceSentence
                  )}
                </div>
              ) : null}

              {(part === 3 || part === 4) && cleanScript ? (
                <AnnotatedScriptViewer
                  part={part}
                  script={cleanScript}
                  primaryTag={primaryTag}
                  autoTagReason={autoTagReason}
                  evidence={diagnosticEvidence}
                  showCallout={false}
                  compact
                  activeLoopSentence={
                    loopPlaybackState.isLooping
                      ? loopPlaybackState.matchedScriptSentence
                      : null
                  }
                  hideAnswerBadges={isCoSittingMode}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
