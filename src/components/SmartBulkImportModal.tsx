import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Code2,
  Copy,
  Eye,
  EyeOff,
  FileArchive,
  FileText,
  Filter,
  FolderOpen,
  Image as ImageIcon,
  Key,
  Layers,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { focusImportField, importAnswerText, ImportAnswerComparison, ImportIssueSummary } from './ui/BulkImportReview';
import { ImportJobProgress, type ImportJobState, type ImportMediaItem } from './ui/ImportJobProgress';
import { dataService } from '../services/dataService';
import { aiCoachService } from '../services/modules/aiCoachService';
import {
  AnswerOption,
  AssignmentTrack,
  FillWordBankPayload,
  InlineChoicePayload,
  MatchingPayload,
  MultipleChoicePayload,
  MultiSelectPayload,
  OrderingPayload,
  QUESTION_FORMAT_META,
  READING_ACTIVITY_TYPE_LABELS,
  READING_CATEGORY_LABELS,
  ReadingActivityType,
  ReadingBookRecord,
  ReadingGradingMode,
  ReadingSectionCategory,
  ShortAnswerPayload,
  TextHighlightPayload,
  ToeicPart,
  TrueFalsePayload,
  getChoicesForPart,
} from '../types';
import { detectInputFormat } from '../utils/bulkInputNormalizer';
import { FcStepper } from './ui/patterns';
import { DraftQuestionInput } from '../utils/bulkParser';
import {
  SAMPLE_IELTS_JSON,
  SAMPLE_IELTS_MARKDOWN,
  parseIeltsBulkInput,
} from '../utils/ieltsBulkParser';
import {
  ParsedReadingActivityDraft,
  ParsedReadingBookDraft,
  ParsedReadingSectionDraft,
  SAMPLE_READING_JSON,
  SAMPLE_READING_MARKDOWN,
  SectionPedagogicalIntent,
  convertReadingActivityType,
  parseReadingBulkInput,
} from '../utils/readingBulkParser';
import {
  MinerUImageAsset,
  MinerUMarkdownFileEntry,
  MinerUParseOptions,
  MinerUSplitMode,
  MinerUZipDiagnostics,
  compressReadingIllustrationToWebp,
  countMarkdownWords,
  loadMinerUFiles,
  mergeSelectedReadingSections,
  parseMinerUMarkdownToChapters,
  rewriteMarkdownImageUrls,
} from '../utils/readingMinerUImporter';
import {
  SmartOrganizeOptions,
  SmartOrganizeSummary,
  annotateZipImagesAndDetectCover,
  applyAiStructureClassifications,
  applyAnswerKeyMarkdownToDraftSections,
  extractTrailingAnswerKeyFromMarkdown,
  organizeReadingBookSectionsSmart,
  overrideSectionIntent,
  recomputeSmartOrganizeSummary,
} from '../utils/readingZipSmartOrganizer';
import {
  SAMPLE_THPTQG_JSON,
  SAMPLE_THPTQG_MARKDOWN,
  parseThptqgBulkInput,
} from '../utils/thptqgBulkParser';
import {
  SAMPLE_TOEIC_JSON,
  SAMPLE_TOEIC_MARKDOWN,
  parseToeicBulkSmart,
} from '../utils/toeicBulkParser';
import { Modal } from './ui/Modal';

export interface ReadingBulkImportSuccess {
  book: ReadingBookRecord;
  sectionsAdded: number;
  activitiesAdded: number;
  firstSectionId?: string | null;
  mode: 'new_book' | 'append_book';
  mergeMode?: 'append' | 'replace';
}

interface SmartBulkImportModalProps {
  open: boolean;
  onClose: () => void;
  domain: 'reading' | 'toeic';
  // Reading-specific props
  teacherId?: string;
  existingBooks?: ReadingBookRecord[];
  defaultTargetBookId?: string | null;
  defaultReadingTargetMode?: 'new_book' | 'append_book';
  realSubmissionCountByBookId?: Record<string, number>;
  onImportedReading?: (res: ReadingBulkImportSuccess) => Promise<void> | void;
  // TOEIC / Exam-specific props
  defaultAudioBaseUrl?: string;
  defaultTrack?: AssignmentTrack;
  onImportedToeic?: (
    questions: DraftQuestionInput[],
    mode: 'append' | 'replace'
  ) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const ALL_ACTIVITY_TYPES: ReadingActivityType[] = [
  'multiple_choice',
  'multi_select',
  'true_false',
  'fill_word_bank',
  'ordering',
  'matching',
  'inline_choice',
  'text_highlight',
  'short_answer',
  'writing_project',
];

const ALL_CATEGORIES: ReadingSectionCategory[] = [
  'pre_reading',
  'chapter_check',
  'vocabulary',
  'language',
  'discussion',
  'project',
];

const GRADING_MODE_LABELS: Record<ReadingGradingMode, string> = {
  auto: 'Tự chấm (Auto)',
  manual: 'GV tự chấm (tự luận)',
  teacher_review: 'GV nhận xét',
  opinion_only: 'Quan điểm (không chấm sai)',
};

export const SmartBulkImportModal: React.FC<SmartBulkImportModalProps> = ({
  open,
  onClose,
  domain,
  teacherId = 'demo-teacher',
  existingBooks = [],
  defaultTargetBookId = null,
  defaultReadingTargetMode,
  realSubmissionCountByBookId,
  onImportedReading,
  defaultAudioBaseUrl,
  defaultTrack,
  onImportedToeic,
  onNotify,
}) => {
  const [step, setStep] = useState<'input' | 'preview'>('input');
  const [parserTrack, setParserTrack] = useState<'toeic' | 'ielts' | 'thptqg'>(
    defaultTrack === 'ielts' ? 'ielts' : defaultTrack === 'thptqg' ? 'thptqg' : 'toeic'
  );
  const [rawText, setRawText] = useState('');
  const fieldPrefix = useId();
  const sourceId = fieldPrefix + '-source';
  const jobId = fieldPrefix + '-job';
  const toeicKeyField = (idx: number) => fieldPrefix + '-answer-' + idx;
  const readingActivityField = (id: string) => fieldPrefix + '-activity-' + id;
  const [showSampleBox, setShowSampleBox] = useState(false);
  const [parseError, setParseError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [saving, setSaving] = useState(false);

  // Reading target mode & MinerU state
  const [readingTargetMode, setReadingTargetMode] = useState<'new_book' | 'append_book'>('new_book');
  const [readingMergeMode, setReadingMergeMode] = useState<'append' | 'replace'>('append');
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [targetBookId, setTargetBookId] = useState<string>(
    defaultTargetBookId || existingBooks[0]?.id || ''
  );
  const [bookTitleInput, setBookTitleInput] = useState('');
  const [bookLevelInput, setBookLevelInput] = useState('Graded Reader • A2 / B1');
  const [bookDescInput, setBookDescInput] = useState('');
  const [bookCoverUrlInput, setBookCoverUrlInput] = useState('');
  const [minerUImages, setMinerUImages] = useState<MinerUImageAsset[]>([]);
  const [preferMinerUChapterMode, setPreferMinerUChapterMode] = useState(false);
  const [importJob, setImportJob] = useState<ImportJobState | null>(null);
  const [needsImportCheck, setNeedsImportCheck] = useState(false);
  const importLock = useRef(false);
  const fileReadLock = useRef(false);
  const mediaCache = useRef(new WeakMap<Blob, Map<string, string>>());
  const draftMediaKey = useRef<string | null>(null);

  // Smart chapter-split, pedagogical intent, reordering & answer-key state
  const [splitMode, setSplitMode] = useState<MinerUSplitMode>('book_structure');
  const [autoMergeShort, setAutoMergeShort] = useState(true);
  const [shortThreshold, setShortThreshold] = useState(50);
  const [groupFrontMatter, setGroupFrontMatter] = useState(true);
  const [skipMetadataSections, setSkipMetadataSections] = useState(true);
  const [autoReorderBackActivities, setAutoReorderBackActivities] = useState(true);
  const [trimExercisesFromStory, setTrimExercisesFromStory] = useState(true);
  const [autoExtractActivities, setAutoExtractActivities] = useState(false);
  const [customSplitKeywordsText, setCustomSplitKeywordsText] = useState('');
  const [noStandardLandmarksFound, setNoStandardLandmarksFound] = useState(false);
  const [lastAnalyzedViaMinerU, setLastAnalyzedViaMinerU] = useState(false);
  const [detectedAnswerKeyMd, setDetectedAnswerKeyMd] = useState<string | null>(null);
  const [detectedAnswerKeySource, setDetectedAnswerKeySource] = useState<string | null>(null);
  const [answerKeyAppliedSummary, setAnswerKeyAppliedSummary] = useState<string | null>(null);
  const [smartOrganizeSummary, setSmartOrganizeSummary] =
    useState<SmartOrganizeSummary | null>(null);
  const [missingImageRefs, setMissingImageRefs] = useState<string[]>([]);
  const [suggestedCoverAssetId, setSuggestedCoverAssetId] = useState<string | null>(null);
  const [selectedSectionIds, setSelectedSectionIds] = useState<Set<string>>(
    () => new Set()
  );
  const [previewGroupFilter, setPreviewGroupFilter] = useState<
    'all' | 'story' | 'exercise' | 'read_only' | 'skipped' | 'warnings'
  >('all');
  const [zipStageMsg, setZipStageMsg] = useState<string | null>(null);
  const [zipMarkdownFiles, setZipMarkdownFiles] = useState<MinerUMarkdownFileEntry[]>([]);
  const [selectedPrimaryMdPath, setSelectedPrimaryMdPath] = useState<string>('');
  const [selectedAnswerKeyMdPath, setSelectedAnswerKeyMdPath] = useState<string>('');
  const [zipDiagnostics, setZipDiagnostics] = useState<MinerUZipDiagnostics | null>(null);
  const [aiClassifyingStructure, setAiClassifyingStructure] = useState(false);
  const [expandedContentSecIds, setExpandedContentSecIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open || domain !== 'reading') return;
    setParseError('');
    setReplaceConfirmed(false);
    setAutoExtractActivities(false);
    const hasDefaultTarget = Boolean(
      defaultTargetBookId && existingBooks.some((b) => b.id === defaultTargetBookId)
    );
    const resolvedMode: 'new_book' | 'append_book' =
      defaultReadingTargetMode ??
      (hasDefaultTarget ? 'append_book' : 'new_book');
    setReadingTargetMode(resolvedMode);
    if (hasDefaultTarget && defaultTargetBookId) {
      setTargetBookId(defaultTargetBookId);
    } else if (!targetBookId && existingBooks[0]) {
      setTargetBookId(existingBooks[0].id);
    } else if (targetBookId && !existingBooks.some((b) => b.id === targetBookId)) {
      setTargetBookId(existingBooks[0]?.id ?? '');
    }
    if (targetBookId && realSubmissionCountByBookId?.[targetBookId] && readingMergeMode === 'replace') {
      setReadingMergeMode('append');
      setReplaceConfirmed(false);
    }
  }, [open, domain, defaultTargetBookId, defaultReadingTargetMode, existingBooks, targetBookId, realSubmissionCountByBookId, readingMergeMode]);

  // Reading preview draft
  const [readingDraft, setReadingDraft] = useState<ParsedReadingBookDraft | null>(null);
  const [openRawBlocks, setOpenRawBlocks] = useState<Record<string, boolean>>({});
  const [newChipDrafts, setNewChipDrafts] = useState<Record<string, string>>({});
  const [aiExtractingSecIds, setAiExtractingSecIds] = useState<Record<string, boolean>>({});
  const [aiBulkProgress, setAiBulkProgress] = useState<string | null>(null);
  const [aiExtractNotice, setAiExtractNotice] = useState<string | null>(null);

  // TOEIC preview draft
  const [toeicQuestions, setToeicQuestions] = useState<DraftQuestionInput[]>([]);
  const [parsedToeic, setParsedToeic] = useState<DraftQuestionInput[]>([]);
  const [toeicCompare, setToeicCompare] = useState<number | null>(null);
  const beginToeicPreview = (questions: DraftQuestionInput[]) => {
    setParsedToeic(questions);
    setToeicQuestions(questions);
    setToeicCompare(null);
  };
  const displayKey = (q: DraftQuestionInput | undefined) => !q || q.correct_option_missing
    ? 'Chưa xác định đáp án' : importAnswerText(q.accepted_answers?.length ? q.accepted_answers : q.correct_option, 'Chưa xác định đáp án');
  const [toeicWarnings, setToeicWarnings] = useState<string[]>([]);
  const [toeicMergeMode, setToeicMergeMode] = useState<'append' | 'replace'>('append');

  // Live detection pill
  const liveDetection = useMemo(() => {
    const trimmed = rawText.trim();
    if (!trimmed) return null;
    const fmt = detectInputFormat(trimmed);
    if (domain === 'reading') {
      if (fmt === 'json') {
        const secMatches = (trimmed.match(/"activities"\s*:/g) ?? []).length;
        return `Nhận diện định dạng: JSON · Ước tính ${secMatches || '?'} mục`;
      }
      const headMatches = (
        trimmed.match(/^(?:#{1,3}\s+|(?:CHAPTER|UNIT|PART)\s+\d+|Think Ahead|Focus on Vocabulary|Focus on Language|Discussion|Project)/gim) ??
        []
      ).length;
      return `Nhận diện định dạng: Markdown / Text · Ước tính ${Math.max(1, headMatches)} tiêu đề mục`;
    }
    if (fmt === 'json') {
      const qMatches = (trimmed.match(/"question_text"|"question"/g) ?? []).length;
      return `Nhận diện định dạng: JSON · Ước tính ${qMatches || '?'} câu hỏi TOEIC`;
    }
    const qLines = (trimmed.match(/^(?:\*\*)?(?:(?:Question|Câu)\s+\d+|Q\d+|\d+)(?:\*\*)?[.):\-]\s+/gim) ?? []).length;
    return `Nhận diện định dạng: Markdown / Text · Ước tính ${qLines} câu hỏi TOEIC`;
  }, [rawText, domain]);

  const resetAndClose = () => {
    if (importLock.current || fileReadLock.current) return;
    setImportJob(null);
    setNeedsImportCheck(false);
    mediaCache.current = new WeakMap();
    draftMediaKey.current = null;
    setStep('input');
    setParseError('');
    setSaving(false);
    setAutoExtractActivities(false);
    setDetectedAnswerKeyMd(null);
    setDetectedAnswerKeySource(null);
    setAnswerKeyAppliedSummary(null);
    setSmartOrganizeSummary(null);
    setMissingImageRefs([]);
    setSuggestedCoverAssetId(null);
    setZipStageMsg(null);
    setZipMarkdownFiles([]);
    setSelectedPrimaryMdPath('');
    setSelectedAnswerKeyMdPath('');
    setZipDiagnostics(null);
    setPreviewGroupFilter('all');
    setExpandedContentSecIds({});
    onClose();
  };

  const applyZipMarkdownSelections = (
    filesList: MinerUMarkdownFileEntry[],
    primaryPath: string,
    keyPath: string
  ) => {
    const primary = filesList.find((f) => f.path === primaryPath) ?? filesList[0];
    if (!primary) return;
    const keyEntry = keyPath ? filesList.find((f) => f.path === keyPath) ?? null : null;
    const split = extractTrailingAnswerKeyFromMarkdown(primary.content);
    setSelectedPrimaryMdPath(primary.path);
    setSelectedAnswerKeyMdPath(keyEntry?.path ?? '');
    setRawText(split.contentMarkdown);
    setDetectedAnswerKeyMd(
      keyEntry?.content?.trim() || split.answerKeyMarkdown || null
    );
    setDetectedAnswerKeySource(
      keyEntry ? keyEntry.name : split.answerKeyMarkdown ? 'Mục Answer Key cuối file .md' : null
    );
    setAnswerKeyAppliedSummary(null);
  };

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    if (importLock.current || fileReadLock.current) return;
    fileReadLock.current = true;
    try {
      const files = Array.from(fileList);
      if (files.length === 0) return;
      setParseError('');
      setZipStageMsg('Đang đọc tệp nguồn…');

      if (
        domain === 'reading' &&
        (files.length > 1 || files.some((f) => /\.zip$/i.test(f.name)))
      ) {
        setZipStageMsg('Đang kiểm tra gói tệp tải lên...');
        try {
          const loaded = await loadMinerUFiles(files, (stage) => setZipStageMsg(stage));
          setRawText(loaded.markdownText);
          setMinerUImages(loaded.images);
          setDetectedAnswerKeyMd(loaded.answerKeyMarkdown ?? null);
          setDetectedAnswerKeySource(loaded.answerKeyFileName ?? null);
          setAnswerKeyAppliedSummary(null);
          setZipMarkdownFiles(loaded.allMarkdownFiles ?? []);
          setSelectedPrimaryMdPath(loaded.selectedPrimaryMdPath ?? '');
          setSelectedAnswerKeyMdPath(loaded.selectedAnswerKeyMdPath ?? '');
          setZipDiagnostics(loaded.diagnostics ?? null);
          setPreferMinerUChapterMode(true);
          if (loaded.bookNameHint) {
            const hint = loaded.bookNameHint;
            setBookTitleInput(current => current.trim() ? current : hint);
          }
          onNotify?.(
            [
              loaded.images.length > 0
                ? `Đã nạp ${loaded.images.length} ảnh minh họa`
                : 'Đã nạp Markdown',
              loaded.answerKeyMarkdown ? 'phát hiện sẵn khối Answer Key' : '',
            ]
              .filter(Boolean)
              .join(' & ') + '!',
            'success'
          );
        } catch (err) {
          setZipMarkdownFiles([]);
          setZipDiagnostics(null);
          setParseError(
            err instanceof Error ? err.message : 'Không thể giải nén/đọc gói MinerU.'
          );
        }
        return;
      }

      const file = files[0];
      if (domain === 'reading') {
        try {
          setZipStageMsg('Đang đọc file Markdown...');
          const loaded = await loadMinerUFiles([file], (stage) => setZipStageMsg(stage));
          setRawText(loaded.markdownText);
          setMinerUImages(loaded.images);
          setDetectedAnswerKeyMd(loaded.answerKeyMarkdown ?? null);
          setDetectedAnswerKeySource(loaded.answerKeyFileName ?? null);
          setAnswerKeyAppliedSummary(null);
          setZipMarkdownFiles([]);
          setZipDiagnostics(null);
          if (loaded.bookNameHint) {
            const hint = loaded.bookNameHint;
            setBookTitleInput(current => current.trim() ? current : hint);
          }
          if (
            /\.(md|markdown)$/i.test(file.name) ||
            /!\[[^\]]*\]\([^)]+\)/.test(loaded.markdownText)
          ) {
            setPreferMinerUChapterMode(true);
          }
          return;
        } catch {
          // Fallback to plain text read below
        }
      }

      const text = await file.text();
      setRawText(text);
      setMinerUImages([]);
      setDetectedAnswerKeyMd(null);
      setDetectedAnswerKeySource(null);
      setZipMarkdownFiles([]);
      setZipDiagnostics(null);
      if (domain === 'reading') {
        const baseName = file.name.replace(/\.(md|markdown|txt|json)$/i, '').replace(/[_-]+/g, ' ').trim();
        if (baseName) setBookTitleInput(current => current.trim() ? current : baseName);
        if (/\.(md|markdown)$/i.test(file.name) || /!\[[^\]]*\]\([^)]+\)/.test(text)) {
          setPreferMinerUChapterMode(true);
        }
      }
    } catch (error) {
      setParseError(error instanceof Error ? error.message : 'Không thể đọc tệp nguồn.');
    } finally {
      fileReadLock.current = false;
      setZipStageMsg(null);
    }
  };

  const activityHasWarning = (act: ParsedReadingActivityDraft): boolean =>
    act.warnings.length > 0 || (act.grading_mode === 'auto' && !act.answer_key);

  const buildMinerUReadingDraft = (
    markdownText: string,
    overrides?: Partial<MinerUParseOptions> & Partial<SmartOrganizeOptions>
  ): ParsedReadingBookDraft => {
    const resolvedSplitMode = overrides?.splitMode ?? splitMode;
    const resolvedAutoMerge = overrides?.autoMergeShortSections ?? autoMergeShort;
    const resolvedThreshold = overrides?.shortSectionWordThreshold ?? shortThreshold;
    const resolvedGroupFm = overrides?.groupFrontMatter ?? groupFrontMatter;
    const resolvedSkipMeta = overrides?.skipMetadata ?? skipMetadataSections;
    const resolvedReorder =
      overrides?.autoReorderBackActivities ?? autoReorderBackActivities;
    const resolvedTrim =
      overrides?.trimExercisesFromStory ?? trimExercisesFromStory;
    const resolvedAutoExtract =
      overrides?.autoExtractActivities ?? autoExtractActivities;
    const resolvedKeywords =
      overrides?.customKeywords ??
      customSplitKeywordsText
        .split(/[,;\n]/)
        .map((k) => k.trim())
        .filter(Boolean);

    const minerURes = parseMinerUMarkdownToChapters(markdownText, {
      fallbackTitle: bookTitleInput.trim() || undefined,
      splitMode: resolvedSplitMode,
      customKeywords: resolvedKeywords,
      autoMergeShortSections: resolvedAutoMerge,
      shortSectionWordThreshold: resolvedThreshold,
      groupFrontMatter: resolvedGroupFm,
      autoExtractActivities: resolvedAutoExtract,
    });
    setNoStandardLandmarksFound(Boolean(minerURes.noStandardLandmarksFound));

    const initialSections: ParsedReadingSectionDraft[] = minerURes.chapters.map(
      (ch) => ({
        tempId: ch.tempId,
        category: ch.category,
        sectionRole: ch.sectionRole,
        title: ch.title,
        sort_order: ch.sort_order,
        is_unlocked: true,
        content_markdown: ch.content_markdown,
        originalContentMarkdown: ch.content_markdown,
        word_count: ch.word_count,
        activities: ch.activities,
      })
    );

    const organized = organizeReadingBookSectionsSmart(initialSections, {
      skipMetadata: resolvedSkipMeta,
      autoReorderBackActivities: resolvedReorder,
      trimExercisesFromStory: resolvedTrim,
    });
    setSmartOrganizeSummary(organized.summary);

    let finalSections = organized.sections;
    if (detectedAnswerKeyMd?.trim()) {
      const keyRes = applyAnswerKeyMarkdownToDraftSections(
        finalSections,
        detectedAnswerKeyMd
      );
      finalSections = keyRes.sections;
      setAnswerKeyAppliedSummary(
        keyRes.appliedCount > 0
          ? `Đã tự khớp ${keyRes.appliedCount}/${keyRes.totalBlocks} khối đáp án từ ${detectedAnswerKeySource ?? 'Answer Key'}.`
          : `Phát hiện ${keyRes.totalBlocks} khối Answer Key (${detectedAnswerKeySource ?? 'cuối file'}) — bấm "AI tách bài tập" trước rồi bấm "Áp dụng lại Answer Key".`
      );
    } else {
      setAnswerKeyAppliedSummary(null);
    }

    if (minerUImages.length > 0 || finalSections.length > 0) {
      const imgAudit = annotateZipImagesAndDetectCover(finalSections, minerUImages);
      setMinerUImages(imgAudit.images);
      setSuggestedCoverAssetId(imgAudit.suggestedCoverImageId);
      setMissingImageRefs(imgAudit.missingImageRefs);
    }

    const activeTotalWords = finalSections
      .filter((s) => !s.excludedFromImport)
      .reduce((sum, s) => sum + (s.word_count ?? 0), 0);

    return {
      title: bookTitleInput.trim() || minerURes.bookTitle,
      level: bookLevelInput.trim() || 'Graded Reader • A2 / B1',
      description:
        bookDescInput.trim() ||
        `Nhập thông minh (${finalSections.filter((s) => !s.excludedFromImport).length} mục, ${activeTotalWords.toLocaleString()} từ)`,
      cover_url: bookCoverUrlInput.trim() || null,
      sections: finalSections,
      globalWarnings: [],
    };
  };

  const reparsePreviewWithOptions = (
    overrides?: Partial<MinerUParseOptions> & Partial<SmartOrganizeOptions>,
    rawKeywordsText?: string
  ) => {
    if (!rawText.trim()) return;
    if (overrides?.splitMode !== undefined) setSplitMode(overrides.splitMode);
    if (overrides?.autoMergeShortSections !== undefined) {
      setAutoMergeShort(overrides.autoMergeShortSections);
    }
    if (overrides?.shortSectionWordThreshold !== undefined) {
      setShortThreshold(overrides.shortSectionWordThreshold);
    }
    if (overrides?.groupFrontMatter !== undefined) {
      setGroupFrontMatter(overrides.groupFrontMatter);
    }
    if (overrides?.skipMetadata !== undefined) {
      setSkipMetadataSections(overrides.skipMetadata);
    }
    if (overrides?.autoReorderBackActivities !== undefined) {
      setAutoReorderBackActivities(overrides.autoReorderBackActivities);
    }
    if (overrides?.trimExercisesFromStory !== undefined) {
      setTrimExercisesFromStory(overrides.trimExercisesFromStory);
    }
    if (overrides?.autoExtractActivities !== undefined) {
      setAutoExtractActivities(overrides.autoExtractActivities);
    }
    if (rawKeywordsText !== undefined) {
      setCustomSplitKeywordsText(rawKeywordsText);
    }
    try {
      const nextKeywords =
        rawKeywordsText !== undefined
          ? rawKeywordsText
              .split(/[,;\n]/)
              .map((k) => k.trim())
              .filter(Boolean)
          : overrides?.customKeywords;
      const nextDraft = buildMinerUReadingDraft(rawText, {
        ...overrides,
        ...(nextKeywords !== undefined ? { customKeywords: nextKeywords } : {}),
      });
      setReadingDraft(nextDraft);
      setSelectedSectionIds(new Set());
      setPreviewGroupFilter('all');
      setLastAnalyzedViaMinerU(true);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Không thể phân tích lại nội dung.');
    }
  };

  const handleAnalyze = () => {
    if (importLock.current || fileReadLock.current) return;
    setParseError('');
    setSelectedSectionIds(new Set());
    setPreviewGroupFilter('all');
    if (!rawText.trim()) {
      setParseError('Vui lòng dán nội dung Text, Markdown, JSON hoặc tải gói MinerU (.zip) trước khi phân tích.');
      return;
    }

    if (domain === 'reading') {
      try {
        const fmt = detectInputFormat(rawText.trim());
        const hasMarkdownImages = /!\[[^\]]*\]\([^)]+\)/.test(rawText);
        const hasMarkdownHeadings = /^#{1,3}\s+/m.test(rawText);
        const shouldUseMinerU =
          fmt !== 'json' &&
          (preferMinerUChapterMode ||
            minerUImages.length > 0 ||
            hasMarkdownImages ||
            hasMarkdownHeadings);

        if (shouldUseMinerU) {
          const draft = buildMinerUReadingDraft(rawText);
          if (!bookTitleInput.trim()) setBookTitleInput(draft.title);
          if (!bookDescInput.trim()) setBookDescInput(draft.description);
          setLastAnalyzedViaMinerU(true);
          setReadingDraft(draft);
          setStep('preview');
          return;
        }

        const parsed = parseReadingBulkInput(rawText, {
          fallbackTitle: bookTitleInput.trim() || undefined,
          fallbackLevel: bookLevelInput.trim() || undefined,
        });
        if (bookTitleInput.trim()) parsed.title = bookTitleInput.trim();
        else setBookTitleInput(parsed.title);
        if (bookLevelInput.trim()) parsed.level = bookLevelInput.trim();
        if (bookDescInput.trim()) parsed.description = bookDescInput.trim();
        else setBookDescInput(parsed.description);
        setLastAnalyzedViaMinerU(false);
        setNoStandardLandmarksFound(false);
        setReadingDraft(parsed);
        setStep('preview');
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Không thể phân tích nội dung.');
      }
      return;
    }

    if (parserTrack === 'ielts') {
      const res = parseIeltsBulkInput(rawText);
      if (res.errors.length > 0 && res.questions.length === 0) {
        setParseError(res.errors.join(' '));
        return;
      }
      beginToeicPreview(res.questions);
      setToeicWarnings([...res.warnings, ...res.errors]);
      setStep('preview');
      return;
    }

    if (parserTrack === 'thptqg') {
      const res = parseThptqgBulkInput(rawText);
      if (res.errors.length > 0 && res.questions.length === 0) {
        setParseError(res.errors.join(' '));
        return;
      }
      beginToeicPreview(res.questions);
      setToeicWarnings([...res.warnings, ...res.errors]);
      setStep('preview');
      return;
    }

    const res = parseToeicBulkSmart(rawText, { defaultAudioBaseUrl });
    if (res.errors.length > 0 && res.questions.length === 0) {
      setParseError(res.errors.join(' '));
      return;
    }
    beginToeicPreview(res.questions);
    setToeicWarnings([...res.warnings, ...res.errors]);
    setStep('preview');
  };

  const handleCommitReading = async () => {
    if (needsImportCheck || importLock.current || fileReadLock.current) return;
    if (!readingDraft || readingDraft.sections.length === 0) return;
    const activeDraftSections = readingDraft.sections.filter(
      (s) => !s.excludedFromImport
    );
    if (activeDraftSections.length === 0) {
      setParseError(
        'Không còn mục nào được chọn để lưu (tất cả đang bị đánh dấu bỏ qua).'
      );
      return;
    }
    if (readingTargetMode === 'append_book' && !targetBookId) {
      setParseError('Vui lòng chọn cuốn sách đích để nhập chương.');
      return;
    }
    const targetBookRealSubs =
      readingTargetMode === 'append_book' && targetBookId
        ? realSubmissionCountByBookId?.[targetBookId] ?? 0
        : 0;
    if (
      readingTargetMode === 'append_book' &&
      readingMergeMode === 'replace' &&
      targetBookRealSubs > 0
    ) {
      setParseError(
        `Sách này đang có ${targetBookRealSubs} bài làm của học sinh thật nên đã khóa chế độ Thay thế (Replace). Hãy dùng nút "🩺 Chuẩn hóa sách" để dọn sạch an toàn mà giữ nguyên bài làm học sinh.`
      );
      return;
    }
    if (
      readingTargetMode === 'append_book' &&
      readingMergeMode === 'replace' &&
      !replaceConfirmed
    ) {
      setParseError(
        'Vui lòng tick xác nhận thay thế toàn bộ chương cũ trước khi lưu.'
      );
      return;
    }

    importLock.current = true;
    setSaving(true);
    setParseError('');
    focusImportField(jobId);
    const keptImages = minerUImages.filter(im => !im.excluded);
    const droppedImages = minerUImages.filter(im => im.excluded);
    const media: ImportMediaItem[] = keptImages.map(asset => ({ id: asset.id, name: asset.fileName, state: 'queued' }));
    let stage: ImportJobState['stage'] = 'media';
    let currentImage = -1;
    const setMedia = (index: number, state: ImportMediaItem['state']) => {
      media[index] = { ...media[index], state };
      setImportJob({ stage, message: 'Đang chuẩn bị ảnh minh họa', media: [...media] });
    };

    try {
      const urlByRef: Record<string, string> = {};
      const urlByAssetId = new Map<string, string>();
      const excludedRefs = new Set<string>();
      for (const drop of droppedImages) {
        excludedRefs.add(drop.normalizedPath);
        excludedRefs.add(drop.fileName.toLowerCase());
      }

      if (keptImages.length > 0) {
        if (!targetBookId) draftMediaKey.current ??= 'draft_' + Date.now();
        const bookStorageKey = targetBookId || draftMediaKey.current!;
        setImportJob({ stage, message: 'Đang chuẩn bị ảnh minh họa', media: [...media] });
        for (const [idx, asset] of keptImages.entries()) {
          currentImage = idx;
          let assetCache = mediaCache.current.get(asset.blob);
          let uploadedUrl = assetCache?.get(bookStorageKey);
          if (!uploadedUrl) {
            setMedia(idx, 'compressing');
            const compressed = await compressReadingIllustrationToWebp(asset.blob, {
              maxWidth: asset.isHighResTarget ? 1200 : 900,
              quality: 0.82,
            });
            setMedia(idx, 'transferring');
            uploadedUrl = await dataService.uploadReadingMediaImage(
              bookStorageKey, asset.fileName, compressed.blob, compressed.dataUrl
            );
            assetCache ??= new Map();
            assetCache.set(bookStorageKey, uploadedUrl);
            mediaCache.current.set(asset.blob, assetCache);
          }
          setMedia(idx, uploadedUrl.startsWith('data:') ? 'inline' : 'stored');
          urlByRef[asset.normalizedPath] = uploadedUrl;
          urlByRef[asset.fileName.toLowerCase()] = uploadedUrl;
          urlByAssetId.set(asset.id, uploadedUrl);
        }
      }
      currentImage = -1;

      const resolvedCoverUrl =
        bookCoverUrlInput.trim() ||
        (suggestedCoverAssetId ? urlByAssetId.get(suggestedCoverAssetId) ?? null : null) ||
        readingDraft.cover_url ||
        null;

      const finalDraft: ParsedReadingBookDraft = {
        ...readingDraft,
        title: bookTitleInput.trim() || readingDraft.title,
        level: bookLevelInput.trim() || readingDraft.level,
        description: bookDescInput.trim() || readingDraft.description,
        cover_url: resolvedCoverUrl,
        sections: activeDraftSections.map((sec, sIdx) => {
          if (!sec.content_markdown) {
            return { ...sec, sort_order: sIdx + 1 };
          }
          const rewrittenMd = rewriteMarkdownImageUrls(
            sec.content_markdown,
            urlByRef,
            excludedRefs
          );
          return {
            ...sec,
            sort_order: sIdx + 1,
            content_markdown: rewrittenMd,
            word_count: countMarkdownWords(rewrittenMd),
          };
        }),
      };

      stage = 'writing';
      setImportJob({ stage, message: 'Đang lưu sách và bài tập…', media: [...media] });
      const result = await dataService.importReadingBookBulk(
        teacherId,
        finalDraft,
        readingTargetMode === 'append_book' ? targetBookId : null,
        readingTargetMode === 'append_book' ? { mergeMode: readingMergeMode } : undefined
      );
      stage = 'refresh';
      setImportJob({ stage, message: 'Đã lưu ' + result.sectionsAdded + ' mục và ' + result.activitiesAdded + ' bài tập. Đang cập nhật danh sách…', media: [...media] });
      await onImportedReading?.({
        ...result,
        mode: readingTargetMode,
        mergeMode: readingTargetMode === 'append_book' ? readingMergeMode : undefined,
      });
      setRawText('');
      setBookCoverUrlInput('');
      setReadingDraft(null);
      setMinerUImages([]);
      setDetectedAnswerKeyMd(null);
      setDetectedAnswerKeySource(null);
      setAnswerKeyAppliedSummary(null);
      setReplaceConfirmed(false);
      setStep('input');
      setImportJob(null);
      mediaCache.current = new WeakMap();
      draftMediaKey.current = null;
      onClose();
    } catch (err) {
      if (currentImage >= 0) media[currentImage] = { ...media[currentImage], state: 'failed' };
      const failure = err instanceof Error ? err.message : 'Không thể hoàn tất thao tác.';
      if (stage !== 'media') setNeedsImportCheck(true);
      setImportJob({ stage: 'failed', media: [...media],
        message: stage === 'refresh' ? 'Đã lưu sách. Chưa cập nhật được danh sách.'
          : stage === 'writing' ? 'Chưa xác nhận được kết quả lưu sách.' : 'Chưa lưu sách: chuẩn bị ảnh hoặc dữ liệu chưa xong.',
        detail: failure + (stage === 'refresh' ? ' · Đóng cửa sổ và làm mới danh sách; không nhập lại.'
          : stage === 'writing' ? ' · Kiểm tra sách hiện có trước khi nhập lại để tránh trùng mục.'
            : ' · Không tự động thử lại. Khi lưu lại, ảnh đã sẵn sàng không cần xử lý lại.'),
      });
    } finally {
      importLock.current = false;
      setSaving(false);
    }
  };

  const handleCommitToeic = () => {
    if (toeicQuestions.length === 0) return;
    onImportedToeic?.(toeicQuestions, toeicMergeMode);
    setRawText('');
    setToeicQuestions([]);
    setStep('input');
    onClose();
  };

  // Reading preview helpers
  const updateSection = (
    secTempId: string,
    updater: (s: ParsedReadingBookDraft['sections'][number]) => ParsedReadingBookDraft['sections'][number]
  ) => {
    setReadingDraft((prev) =>
      prev
        ? {
            ...prev,
            sections: prev.sections.map((s) => (s.tempId === secTempId ? updater(s) : s)),
          }
        : prev
    );
  };

  const updateActivity = (
    secTempId: string,
    actTempId: string,
    updater: (a: ParsedReadingActivityDraft) => ParsedReadingActivityDraft
  ) => {
    updateSection(secTempId, (s) => ({
      ...s,
      activities: s.activities.map((a) => (a.tempId === actTempId ? updater(a) : a)),
    }));
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    setReadingDraft((prev) => {
      if (!prev) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.sections.length) return prev;
      const next = [...prev.sections];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return {
        ...prev,
        sections: next.map((s, i) => ({ ...s, sort_order: i + 1 })),
      };
    });
  };

  const readingTotals = useMemo(() => {
    if (!readingDraft) return { sections: 0, activities: 0, warningActs: 0, totalWords: 0 };
    const activeSecs = readingDraft.sections.filter((s) => !s.excludedFromImport);
    const activities = activeSecs.reduce((s, sec) => s + sec.activities.length, 0);
    const totalWords = activeSecs.reduce(
      (s, sec) => s + (sec.word_count ?? 0),
      0
    );
    const warningActs = activeSecs.reduce(
      (s, sec) =>
        s +
        sec.activities.filter(
          (a) => a.warnings.length > 0 || (a.grading_mode === 'auto' && !a.answer_key)
        ).length,
      0
    );
    return { sections: activeSecs.length, activities, warningActs, totalWords };
  }, [readingDraft]);

  const mergeWithPrevSection = (idx: number) => {
    if (idx <= 0) return;
    setReadingDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev.sections];
      const cur = next[idx];
      const target = next[idx - 1];
      const combinedMd = [target.content_markdown, cur.content_markdown]
        .filter(Boolean)
        .join('\n\n');
      next[idx - 1] = {
        ...target,
        content_markdown: combinedMd || null,
        word_count: combinedMd ? countMarkdownWords(combinedMd) : target.word_count,
        activities: [...target.activities, ...cur.activities],
      };
      next.splice(idx, 1);
      return {
        ...prev,
        sections: next.map((s, i) => ({ ...s, sort_order: i + 1 })),
      };
    });
  };

  const handleAiExtractSectionActivities = async (secTempId: string) => {
    if (!readingDraft) return;
    const sec = readingDraft.sections.find((s) => s.tempId === secTempId);
    const sourceMd = sec?.aiSourceMarkdown?.trim() || sec?.content_markdown?.trim() || '';
    if (!sec || !sourceMd) return;
    if (
      sec.sectionIntent === 'metadata_skip' ||
      sec.sectionIntent === 'read_only_reference'
    ) {
      return;
    }

    setAiExtractingSecIds((prev) => ({ ...prev, [secTempId]: true }));
    setAiExtractNotice(null);
    try {
      const res = await aiCoachService.extractReadingActivitiesFromMarkdown({
        bookTitle: bookTitleInput.trim() || readingDraft.title,
        sectionTitle: sec.title,
        sectionCategory: sec.category,
        sectionMarkdown: sourceMd,
      });

      if (res.data.activities.length > 0) {
        setReadingDraft((prev) => {
          if (!prev) return prev;
          const updatedSecs = prev.sections.map((item) => {
            if (item.tempId !== secTempId) return item;
            const startOrder = item.activities.length + 1;
            const appended = res.data.activities.map((a, idx) => ({
              ...a,
              sort_order: startOrder + idx,
            }));
            return {
              ...item,
              hasExercises: true,
              activities: [...item.activities, ...appended],
            };
          });
          if (detectedAnswerKeyMd?.trim()) {
            const keyRes = applyAnswerKeyMarkdownToDraftSections(
              updatedSecs,
              detectedAnswerKeyMd
            );
            return { ...prev, sections: keyRes.sections };
          }
          return { ...prev, sections: updatedSecs };
        });
      }
      setAiExtractNotice(
        `${sec.title}: đã bóc tách thêm ${res.data.activities.length} bài tập (${res.meta.provider}).`
      );
    } catch (err) {
      setAiExtractNotice(
        err instanceof Error
          ? `Lỗi AI tại "${sec.title}": ${err.message}`
          : `Không thể gọi AI tại "${sec.title}".`
      );
    } finally {
      setAiExtractingSecIds((prev) => ({ ...prev, [secTempId]: false }));
    }
  };

  const handleAiClassifyStructure = async () => {
    if (!readingDraft || readingDraft.sections.length === 0) return;
    setAiClassifyingStructure(true);
    setAiExtractNotice(null);
    try {
      const res = await aiCoachService.classifyReadingBookStructure({
        bookTitle: bookTitleInput.trim() || readingDraft.title,
        sections: readingDraft.sections.map((s) => ({
          tempId: s.tempId,
          title: s.title,
          wordCount: s.word_count ?? 0,
          excerpt: (s.originalContentMarkdown ?? s.content_markdown ?? '').slice(0, 280),
        })),
      });
      const applied = applyAiStructureClassifications(
        readingDraft.sections,
        res.data.items,
        { skipMetadata: skipMetadataSections }
      );
      setReadingDraft((prev) =>
        prev ? { ...prev, sections: applied.sections } : prev
      );
      setSmartOrganizeSummary(applied.summary);
      setAiExtractNotice(
        applied.changedCount > 0
          ? `🤖 AI đã rà soát toàn sách & điều chỉnh vai trò ${applied.changedCount} mục (dọn sạch bài tập giả ở phần tác giả/NXB/chỉ đọc).`
          : `🤖 AI đã xác nhận cấu trúc ${readingDraft.sections.length} mục hoàn toàn chuẩn xác (${res.meta.provider}).`
      );
    } catch (err) {
      setAiExtractNotice(
        err instanceof Error
          ? `Lỗi AI rà soát cấu trúc: ${err.message}`
          : 'Không thể gọi AI rà soát cấu trúc sách.'
      );
    } finally {
      setAiClassifyingStructure(false);
    }
  };

  const handleChangeSectionIntent = (
    tempId: string,
    nextIntent: SectionPedagogicalIntent
  ) => {
    setReadingDraft((prev) => {
      if (!prev) return prev;
      const nextSecs = overrideSectionIntent(prev.sections, tempId, nextIntent);
      setSmartOrganizeSummary((sum) => recomputeSmartOrganizeSummary(nextSecs, sum));
      return { ...prev, sections: nextSecs };
    });
  };

  const handleAiExtractSelectedSections = async (allEligible = false) => {
    if (!readingDraft) return;
    const targets = readingDraft.sections.filter((s) => {
      if (s.excludedFromImport) return false;
      if (
        s.sectionIntent === 'metadata_skip' ||
        s.sectionIntent === 'read_only_reference'
      ) {
        return false;
      }
      if (!s.aiSourceMarkdown?.trim() && !s.content_markdown?.trim()) return false;
      return allEligible ? s.hasExercises !== false : selectedSectionIds.has(s.tempId);
    });
    if (targets.length === 0) return;

    setAiExtractNotice(null);
    for (let i = 0; i < targets.length; i++) {
      setAiBulkProgress(
        `AI đang phân tích ${i + 1}/${targets.length}: ${targets[i].title}...`
      );
      await handleAiExtractSectionActivities(targets[i].tempId);
    }
    setAiBulkProgress(null);
  };

  const handleReapplyAnswerKeyToDraft = () => {
    if (!readingDraft || !detectedAnswerKeyMd?.trim()) return;
    const res = applyAnswerKeyMarkdownToDraftSections(
      readingDraft.sections,
      detectedAnswerKeyMd
    );
    setReadingDraft({ ...readingDraft, sections: res.sections });
    setAnswerKeyAppliedSummary(
      res.appliedCount > 0
        ? `Đã tự khớp ${res.appliedCount}/${res.totalBlocks} khối đáp án từ ${detectedAnswerKeySource ?? 'Answer Key'}.`
        : `Chưa khớp thêm bài tập nào (tổng ${res.totalBlocks} khối Answer Key).`
    );
  };

  const toggleSelectSection = (tempId: string) => {
    setSelectedSectionIds((prev) => {
      const next = new Set(prev);
      if (next.has(tempId)) next.delete(tempId);
      else next.add(tempId);
      return next;
    });
  };

  const toggleSelectAllSections = (visibleIds: string[]) => {
    setSelectedSectionIds((prev) => {
      const allVisibleSelected =
        visibleIds.length > 0 && visibleIds.every((id) => prev.has(id));
      if (allVisibleSelected) return new Set();
      return new Set(visibleIds);
    });
  };

  const handleMergeSelectedSections = () => {
    if (selectedSectionIds.size < 2) return;
    setReadingDraft((prev) =>
      prev
        ? {
            ...prev,
            sections: mergeSelectedReadingSections(prev.sections, selectedSectionIds),
          }
        : prev
    );
    setSelectedSectionIds(new Set());
  };

  const handleDeleteSelectedSections = () => {
    if (selectedSectionIds.size === 0) return;
    setReadingDraft((prev) =>
      prev
        ? {
            ...prev,
            sections: prev.sections
              .filter((s) => !selectedSectionIds.has(s.tempId))
              .map((s, i) => ({ ...s, sort_order: i + 1 })),
          }
        : prev
    );
    setSelectedSectionIds(new Set());
  };

  const isMetadataSection = (sec: ParsedReadingBookDraft['sections'][number]) =>
    sec.sectionRole === 'front_matter' ||
    sec.sectionRole === 'back_matter' ||
    sec.title.trim().toLowerCase() === 'thông tin đầu sách' ||
    sec.title.trim().toLowerCase().startsWith('thông tin cuối sách');

  const handleRemoveMetadataSections = () => {
    setReadingDraft((prev) =>
      prev
        ? {
            ...prev,
            sections: prev.sections
              .filter((s) => !isMetadataSection(s))
              .map((s, i) => ({ ...s, sort_order: i + 1 })),
          }
        : prev
    );
  };

  const toeicPartSummary = useMemo(() => {
    const counts = new Map<number, number>();
    toeicQuestions.forEach((q) => counts.set(q.part, (counts.get(q.part) ?? 0) + 1));
    return Array.from(counts.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([p, c]) => `Part ${p}: ${c} câu`)
      .join(' · ');
  }, [toeicQuestions]);

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title={
        domain === 'reading'
          ? 'Nhập hàng loạt thông minh — Đọc mở rộng (Text / MD / JSON)'
          : 'Nhập hàng loạt thông minh — Đề TOEIC (Text / MD / JSON)'
      }
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4">
        {/* Stepper bar (Lucian #042) */}
        <div className="pb-2 border-b border-[var(--fc-ui-divider)] space-y-2">
          <FcStepper
            steps={[
              {
                id: 'input',
                label: '1. Dán / Tải file',
                shortLabel: '1. Dán file',
                unlocked: true,
                completed: step !== 'input',
              },
              {
                id: 'preview',
                label: '2. Xem trước & Sửa nhanh',
                shortLabel: '2. Xem trước',
                unlocked: step !== 'input',
                completed: step !== 'input' && step !== 'preview',
              },
              {
                id: 'save',
                label: '3. Lưu hàng loạt',
                shortLabel: '3. Lưu',
                unlocked: step !== 'input' && step !== 'preview',
                completed: false,
              },
            ]}
            activeIndex={step === 'input' ? 0 : step === 'preview' ? 1 : 2}
            onStepClick={(idx) => {
              if (idx === 0 && !importLock.current) setStep('input');
            }}
          />
          {liveDetection && step === 'input' ? (
            <div className="flex justify-end">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-fc-selected text-fc-pressed border border-fc-selected-border text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                {liveDetection}
              </span>
            </div>
          ) : null}
        </div>

        {parseError ? (
          <div role="alert">
            <ImportIssueSummary title="Không thể hoàn tất thao tác" issues={[{
              id: 'import-error', message: parseError, targetId: step === 'input' ? sourceId : undefined,
            }]} />
          </div>
        ) : null}

        {zipStageMsg ? <ImportJobProgress job={{ stage: 'media', message: zipStageMsg }} /> : null}

        {/* ================================================================ */}
        {/* BƯỚC 1: INPUT STAGE                                              */}
        {/* ================================================================ */}
        {step === 'input' ? (
          <div className="space-y-4">
            {/* Reading target selector */}
            {domain === 'reading' ? (
              <div className="p-3.5 rounded-xl bg-fc-workspace border border-fc-divider space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-fc-text">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        checked={readingTargetMode === 'new_book'}
                        onChange={() => setReadingTargetMode('new_book')}
                        className="text-fc-primary"
                      />
                      <span>Chế độ A: Tạo đầu sách mới (Draft)</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        disabled={existingBooks.length === 0}
                        checked={readingTargetMode === 'append_book'}
                        onChange={() => {
                          setReadingTargetMode('append_book');
                          if (!targetBookId && existingBooks[0]) {
                            setTargetBookId(existingBooks[0].id);
                          }
                        }}
                        className="text-fc-primary"
                      />
                      <span>
                        Chế độ B: Nhập vào đầu sách đã có sẵn ({existingBooks.length})
                      </span>
                    </label>
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-fc-pressed cursor-pointer">
                    <input
                      type="checkbox"
                      checked={preferMinerUChapterMode}
                      onChange={(e) => setPreferMinerUChapterMode(e.target.checked)}
                      className="rounded border-fc-control text-fc-primary"
                    />
                    <span>Chế độ truyện MinerU (Giữ toàn văn, ảnh &amp; đếm Word Count)</span>
                  </label>
                </div>

                {readingTargetMode === 'new_book' ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={bookTitleInput}
                        onChange={(e) => setBookTitleInput(e.target.value)}
                        placeholder="Tên sách (tự nhận từ # Title nếu để trống)"
                        className="px-3 py-2 text-xs bg-white border border-fc-divider rounded-lg"
                      />
                      <input
                        type="text"
                        value={bookLevelInput}
                        onChange={(e) => setBookLevelInput(e.target.value)}
                        placeholder="Trình độ (VD: Graded Reader • A2 / B1)"
                        className="px-3 py-2 text-xs bg-white border border-fc-divider rounded-lg"
                      />
                      <input
                        type="text"
                        value={bookDescInput}
                        onChange={(e) => setBookDescInput(e.target.value)}
                        placeholder="Mô tả ngắn (tùy chọn)"
                        className="px-3 py-2 text-xs bg-white border border-fc-divider rounded-lg"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="url"
                        value={bookCoverUrlInput}
                        onChange={(e) => setBookCoverUrlInput(e.target.value)}
                        placeholder="Link ảnh bìa tự thiết kế (tùy chọn, VD: https://.../cover.webp — bỏ trống để tự lấy bìa từ ZIP)"
                        className="flex-1 min-w-[240px] px-3 py-1.5 text-xs bg-white border border-fc-divider rounded-lg"
                      />
                      {bookCoverUrlInput.trim() ? (
                        <img
                          src={bookCoverUrlInput.trim()}
                          alt="Ảnh bìa"
                          className="w-8 h-10 object-cover rounded border border-fc-divider bg-white"
                        />
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {(() => {
                      const pickedBook = existingBooks.find((b) => b.id === targetBookId);
                      return pickedBook ? (
                        <div className="px-3 py-2 rounded-lg bg-fc-pending-bg border border-fc-pending/30 text-xs text-fc-pending font-semibold flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-fc-pending shrink-0" />
                          <span>
                            Bạn đang nối thêm chương vào sách có sẵn: <b>&ldquo;{pickedBook.title}&rdquo;</b>. Nếu muốn up một cuốn sách mới riêng biệt, hãy chọn <b>&ldquo;Chế độ A: Tạo đầu sách mới&rdquo;</b> ở trên.
                          </span>
                        </div>
                      ) : null;
                    })()}
                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        value={targetBookId}
                        onChange={(e) => setTargetBookId(e.target.value)}
                        className="w-full sm:w-96 px-3 py-2 text-xs bg-white border border-fc-selected-border rounded-lg font-bold text-fc-text"
                      >
                        {existingBooks.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.title} ({b.status === 'published' ? 'Đã xuất bản' : 'Bản nháp — Draft'})
                          </option>
                        ))}
                      </select>

                      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-fc-text">
                        {(() => {
                          const targetRealSubs = targetBookId
                            ? realSubmissionCountByBookId?.[targetBookId] ?? 0
                            : 0;
                          const replaceLocked = targetRealSubs > 0;
                          return (
                            <>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="radio"
                                  checked={readingMergeMode === 'append'}
                                  onChange={() => {
                                    setReadingMergeMode('append');
                                    setReplaceConfirmed(false);
                                  }}
                                  className="text-fc-primary"
                                />
                                <span>Thêm nối tiếp (Append)</span>
                              </label>
                              <label
                                className={`inline-flex items-center gap-1.5 ${
                                  replaceLocked
                                    ? 'opacity-50 cursor-not-allowed text-fc-muted'
                                    : 'cursor-pointer text-fc-error'
                                }`}
                                title={
                                  replaceLocked
                                    ? `Khóa vì sách đang có ${targetRealSubs} bài làm học sinh thật`
                                    : 'Xóa toàn bộ chương cũ và ghi đè bằng bộ chương mới'
                                }
                              >
                                <input
                                  type="radio"
                                  disabled={replaceLocked}
                                  checked={readingMergeMode === 'replace'}
                                  onChange={() => {
                                    if (!replaceLocked) setReadingMergeMode('replace');
                                  }}
                                  className="text-fc-error"
                                />
                                <span>Thay thế toàn bộ chương cũ (Replace)</span>
                              </label>
                            </>
                          );
                        })()}
                      </div>
                    </div>

                    {targetBookId && (realSubmissionCountByBookId?.[targetBookId] ?? 0) > 0 ? (
                      <div className="px-3 py-2 rounded-lg bg-fc-success-bg border border-fc-success/30 text-xs text-fc-success-ink font-semibold flex items-center gap-2">
                        <Lock className="w-4 h-4 text-fc-success-ink shrink-0" />
                        <span>
                          Sách đang có <b>{realSubmissionCountByBookId?.[targetBookId]}</b> bài làm của học sinh thật → chế độ <b>Thay thế (Replace)</b> đã được khóa để bảo toàn bài làm. Nếu muốn dọn mục Tác giả/NXB/bài tập giả trên sách này, hãy dùng nút <b>🩺 Chuẩn hóa sách</b> ở ngoài màn hình quản lý sách.
                        </span>
                      </div>
                    ) : null}

                    {readingMergeMode === 'replace' ? (
                      <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-fc-error-bg border border-fc-error/30 text-xs text-fc-error font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={replaceConfirmed}
                          onChange={(e) => setReplaceConfirmed(e.target.checked)}
                          className="rounded border-fc-error/30 text-fc-error"
                        />
                        <span>
                          Xác nhận xóa toàn bộ chương cũ của &ldquo;
                          {existingBooks.find((b) => b.id === targetBookId)?.title ?? ''}
                          &rdquo; và ghi đè bằng bộ chương mới sắp nhập.
                        </span>
                      </label>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}

            {/* Toolbar above textarea */}
            {domain === 'toeic' ? (
              <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-fc-workspace border border-fc-divider">
                <span className="text-xs font-bold text-fc-muted mr-1">
                  Bộ tách đề thông minh:
                </span>
                {(
                  [
                    ['toeic', 'TOEIC (Part 1–7)'],
                    ['ielts', 'IELTS (5 nhóm Reading/Listening)'],
                    ['thptqg', 'THPT QG (Form mới 40 câu)'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setParserTrack(id);
                      setParseError('');
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-bold border transition-colors ${
                      parserTrack === id
                        ? 'bg-fc-primary text-white border-fc-primary'
                        : 'bg-white text-fc-text border-fc-divider hover:bg-fc-workspace'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-fc-hover bg-fc-selected border border-fc-selected-border rounded-lg hover:bg-fc-selected cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {domain === 'reading'
                      ? 'Chọn .zip (MinerU) / .md / .txt / .json'
                      : 'Chọn file .md / .txt / .json'}
                  </span>
                  <input
                    type="file"
                    multiple={domain === 'reading'}
                    accept={
                      domain === 'reading'
                        ? '.zip,.md,.markdown,.txt,.json,.png,.jpg,.jpeg,.webp,application/zip,text/plain,application/json,image/*'
                        : '.md,.markdown,.txt,.json,text/plain,application/json'
                    }
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        void handleFilesSelected(e.target.files);
                        e.target.value = '';
                      }
                    }}
                  />
                </label>

                {domain === 'reading' ? (
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-fc-hover bg-fc-selected border border-fc-selected-border rounded-lg hover:bg-fc-selected cursor-pointer">
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Chọn thư mục MinerU (.md + images/)</span>
                    <input
                      type="file"
                      webkitdirectory=""
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          void handleFilesSelected(e.target.files);
                          e.target.value = '';
                        }
                      }}
                    />
                  </label>
                ) : null}

                <button
                  type="button"
                  onClick={() => setShowSampleBox((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-fc-text bg-white border border-fc-divider rounded-lg hover:bg-fc-workspace"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Xem mẫu chuẩn (Text / MD / JSON)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const sampleMd =
                      domain === 'reading'
                        ? SAMPLE_READING_MARKDOWN
                        : parserTrack === 'ielts'
                        ? SAMPLE_IELTS_MARKDOWN
                        : parserTrack === 'thptqg'
                        ? SAMPLE_THPTQG_MARKDOWN
                        : SAMPLE_TOEIC_MARKDOWN;
                    setRawText(sampleMd);
                    setParseError('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-fc-success-ink bg-fc-success-bg border border-fc-success/30 rounded-lg hover:bg-fc-success-bg"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Dán thử dữ liệu mẫu</span>
                </button>
              </div>
            </div>

            {showSampleBox ? (
              <div className="p-3 rounded-xl bg-fc-rail text-fc-on-primary text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-fc-selected-border">
                    Mẫu JSON chuẩn (
                    {domain === 'reading'
                      ? 'Extensive Reading'
                      : parserTrack.toUpperCase()}
                    )
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const sample =
                        domain === 'reading'
                          ? SAMPLE_READING_JSON
                          : parserTrack === 'ielts'
                          ? SAMPLE_IELTS_JSON
                          : parserTrack === 'thptqg'
                          ? SAMPLE_THPTQG_JSON
                          : SAMPLE_TOEIC_JSON;
                      void navigator.clipboard.writeText(sample);
                      onNotify?.('Đã copy mẫu JSON vào clipboard!', 'success');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-fc-rail hover:bg-fc-muted text-fc-disabled font-semibold"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy mẫu JSON</span>
                  </button>
                </div>
                <pre className="overflow-x-auto max-h-44 text-[11px] leading-relaxed text-fc-disabled">
                  {domain === 'reading'
                    ? SAMPLE_READING_JSON
                    : parserTrack === 'ielts'
                    ? SAMPLE_IELTS_JSON
                    : parserTrack === 'thptqg'
                    ? SAMPLE_THPTQG_JSON
                    : SAMPLE_TOEIC_JSON}
                </pre>
              </div>
            ) : null}

            {domain === 'reading' && zipMarkdownFiles.length >= 2 ? (
              <div className="p-3 rounded-xl bg-fc-selected/70 border border-fc-selected-border space-y-2 text-xs">
                <div className="font-extrabold text-fc-pressed">
                  Phát hiện {zipMarkdownFiles.length} file Markdown trong gói ZIP — có thể đổi file nguồn ngay:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-fc-text mb-1">
                      File nội dung sách chính
                    </label>
                    <select
                      value={selectedPrimaryMdPath}
                      onChange={(e) =>
                        applyZipMarkdownSelections(
                          zipMarkdownFiles,
                          e.target.value,
                          selectedAnswerKeyMdPath === e.target.value
                            ? ''
                            : selectedAnswerKeyMdPath
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-fc-selected-border bg-white text-xs font-semibold text-fc-text"
                    >
                      {zipMarkdownFiles.map((f) => (
                        <option key={f.path} value={f.path}>
                          {f.path} ({Math.max(1, Math.round(f.sizeBytes / 1024))} KB)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-fc-text mb-1">
                      File Answer Key riêng (nếu có)
                    </label>
                    <select
                      value={selectedAnswerKeyMdPath}
                      onChange={(e) =>
                        applyZipMarkdownSelections(
                          zipMarkdownFiles,
                          selectedPrimaryMdPath,
                          e.target.value
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-fc-success/30 bg-white text-xs font-semibold text-fc-text"
                    >
                      <option value="">Tự tách cuối file / Không có</option>
                      {zipMarkdownFiles
                        .filter((f) => f.path !== selectedPrimaryMdPath)
                        .map((f) => (
                          <option key={f.path} value={f.path}>
                            {f.path} ({Math.max(1, Math.round(f.sizeBytes / 1024))} KB)
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              </div>
            ) : null}

            {domain === 'reading' && zipDiagnostics && (zipDiagnostics.skippedCorruptImages.length > 0 || zipDiagnostics.oversizedWarning) ? (
              <div className="p-3 rounded-xl bg-fc-pending-bg border border-fc-pending/30 text-fc-pending text-xs space-y-1">
                {zipDiagnostics.oversizedWarning ? (
                  <div className="font-semibold">⚠️ {zipDiagnostics.oversizedWarning}</div>
                ) : null}
                {zipDiagnostics.skippedCorruptImages.length > 0 ? (
                  <div>
                    ⚠️ Đã tự động bỏ qua {zipDiagnostics.skippedCorruptImages.length} ảnh bị hỏng trong ZIP để không gián đoạn quá trình nhập:{' '}
                    <span className="font-mono">
                      {zipDiagnostics.skippedCorruptImages.slice(0, 3).join(', ')}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}

            {domain === 'reading' && minerUImages.length > 0 ? (
              <div className="p-3 rounded-xl bg-fc-selected/70 border border-fc-selected-border flex flex-wrap items-center justify-between gap-2 text-xs text-fc-pressed">
                <span className="inline-flex items-center gap-1.5 font-bold">
                  <FileArchive className="w-4 h-4 text-fc-primary" />
                  <span>
                    Đã nạp {minerUImages.length} ảnh từ gói MinerU (tự loại{' '}
                    {minerUImages.filter((im) => Boolean(im.autoExcludedReason)).length}{' '}
                    ảnh nghi rác/icon — bạn có thể lọc lại ở bước Xem trước).
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setMinerUImages([])}
                  className="text-fc-error hover:underline font-semibold"
                >
                  Xóa ảnh đã nạp
                </button>
              </div>
            ) : null}

            {/* Drag-and-drop textarea */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  void handleFilesSelected(e.dataTransfer.files);
                }
              }}
              className={`rounded-xl border-2 transition-colors ${
                isDragging
                  ? 'border-fc-primary bg-fc-selected/40'
                  : 'border-fc-divider bg-white'
              }`}
            >
              <textarea
                rows={13}
                id={sourceId} disabled={Boolean(zipStageMsg)} aria-label="Văn bản nguồn nhập hàng loạt"
                value={rawText}
                onChange={(e) => {
                  setRawText(e.target.value);
                  setParseError('');
                }}
                placeholder={
                  domain === 'reading'
                    ? 'Dán trực tiếp Markdown/Text (kể cả từ PDF/OCR), JSON hoặc kéo thả file .md / .txt / .json vào đây...'
                    : 'Dán trực tiếp Text/Markdown đề TOEIC (Part 1–7, hỗ trợ Questions 147-148 refer to..., Script:, Explanation:) hoặc JSON vào đây...'
                }
                className="w-full p-3.5 text-xs font-mono leading-relaxed bg-transparent rounded-xl focus:outline-none resize-y"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-fc-divider">
              <button
                type="button"
                onClick={resetAndClose}
                className="px-4 py-2 text-xs font-semibold text-fc-muted bg-fc-workspace rounded-lg hover:bg-fc-divider"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleAnalyze}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-fc-primary rounded-lg hover:bg-fc-hover"
              >
                <span>Phân tích & Xem trước</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : null}

        {/* ================================================================ */}
        {/* BƯỚC 2A: READING STAGING PREVIEW                                 */}
        {/* ================================================================ */}
        {step === 'preview' && domain === 'reading' && readingDraft ? (
          <div className="space-y-4">
            <fieldset disabled={saving} className="min-w-0 space-y-4">
            {/* Summary bar */}
            <div className="p-3.5 rounded-xl bg-fc-selected/70 border border-fc-selected-border flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-sm font-bold text-fc-pressed">
                  {readingTargetMode === 'new_book'
                    ? `Sách mới: ${bookTitleInput || readingDraft.title}`
                    : `${
                        readingMergeMode === 'replace' ? 'Thay thế chương' : 'Nối vào sách'
                      }: ${
                        existingBooks.find((b) => b.id === targetBookId)?.title ?? ''
                      }`}
                </div>
                <div className="text-xs text-fc-pressed flex flex-wrap items-center gap-2">
                  <span>
                    <b>{readingTotals.sections}</b> mục · <b>{readingTotals.activities}</b> bài tập
                    {readingTotals.totalWords > 0
                      ? ` · ${readingTotals.totalWords.toLocaleString()} từ`
                      : ''}
                  </span>
                  {readingTotals.activities > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setReadingDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                sections: prev.sections.map((s) => ({
                                  ...s,
                                  activities: [],
                                  hasExercises: false,
                                })),
                              }
                            : prev
                        );
                        setAiExtractNotice(
                          'Đã xóa toàn bộ bài tập nháp — sách giữ nguyên nội dung đọc để giáo viên tự chọn/tạo bài tập.'
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-fc-error-bg hover:bg-fc-error/15 border border-fc-error/30 text-fc-error font-semibold transition-colors"
                      title="Xóa nhanh mọi bài tập tự động tạo ra để chỉ giữ nội dung đọc sạch"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Xóa tất cả bài tập nháp ({readingTotals.activities})</span>
                    </button>
                  ) : null}
                  {readingTotals.warningActs > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        const next =
                          previewGroupFilter === 'warnings' ? 'all' : 'warnings';
                        setPreviewGroupFilter(next);
                        if (next === 'warnings') {
                          window.setTimeout(() => {
                            document
                              .querySelector('[data-reading-warning-act="true"]')
                              ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          }, 80);
                        }
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-semibold transition-colors ${
                        previewGroupFilter === 'warnings'
                          ? 'bg-fc-pending text-white border-fc-pending shadow-2xs'
                          : 'bg-fc-pending-bg hover:bg-fc-mark text-fc-pending border-fc-pending/30'
                      }`}
                      title="Bấm để lọc & nhảy nhanh tới các bài đang có lưu ý hoặc chưa cài đáp án"
                    >
                      <Filter className="w-3 h-3" />
                      <span>
                        {previewGroupFilter === 'warnings'
                          ? `Đang lọc ${readingTotals.warningActs} bài có lưu ý · Bấm hiện tất cả`
                          : `${readingTotals.warningActs} bài có lưu ý / chưa cài đáp án`}
                      </span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-success-bg text-fc-success-ink font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      Sẵn sàng lưu
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setStep('input')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-fc-text bg-white border border-fc-divider rounded-lg hover:bg-fc-workspace"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Quay lại sửa text gốc</span>
              </button>
            </div>

            {/* Instant Chapter-Split Mode Controls (Markdown / MinerU) */}
            {(lastAnalyzedViaMinerU || detectInputFormat(rawText.trim()) !== 'json') ? (
              <div className="p-3.5 rounded-xl bg-white border border-fc-divider space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-fc-text">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-fc-primary" />
                    <span>Chế độ tách chương tức thì:</span>
                  </span>
                  <div className="inline-flex flex-wrap gap-1 bg-fc-workspace p-1 rounded-lg border border-fc-divider">
                    {(
                      [
                        ['book_structure', 'Cấu trúc sách chuẩn (Khuyên dùng)'],
                        ['markdown_h1', 'Theo tiêu đề #'],
                        ['markdown_h1_h2', 'Theo tiêu đề # và ##'],
                      ] as const
                    ).map(([modeKey, label]) => (
                      <button
                        key={modeKey}
                        type="button"
                        onClick={() =>
                          reparsePreviewWithOptions({ splitMode: modeKey })
                        }
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                          splitMode === modeKey
                            ? 'bg-fc-primary text-white shadow-2xs'
                            : 'text-fc-text hover:bg-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-fc-text pt-1 border-t border-fc-divider">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoMergeShort}
                      onChange={(e) =>
                        reparsePreviewWithOptions({
                          autoMergeShortSections: e.target.checked,
                        })
                      }
                      className="rounded border-fc-control text-fc-primary"
                    />
                    <span className="font-semibold">Tự động gộp mục ngắn (&lt;</span>
                    <input
                      type="number"
                      min={10}
                      max={300}
                      value={shortThreshold}
                      onChange={(e) => {
                        const val = Math.max(10, Math.min(300, Number(e.target.value) || 50));
                        reparsePreviewWithOptions({ shortSectionWordThreshold: val });
                      }}
                      className="w-12 px-1.5 py-0.5 text-center text-xs font-bold border border-fc-control rounded bg-white"
                    />
                    <span className="font-semibold">từ)</span>
                  </label>

                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={groupFrontMatter}
                      onChange={(e) =>
                        reparsePreviewWithOptions({ groupFrontMatter: e.target.checked })
                      }
                      className="rounded border-fc-control text-fc-primary"
                    />
                    <span className="font-semibold">Gom bìa/bản quyền thành 1 mục</span>
                  </label>

                  <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                    <span className="text-[11px] font-semibold text-fc-muted shrink-0">
                      Từ khóa tách thêm:
                    </span>
                    <input
                      type="text"
                      value={customSplitKeywordsText}
                      onChange={(e) =>
                        reparsePreviewWithOptions(undefined, e.target.value)
                      }
                      placeholder="VD: Act, Scene, Quiz (cách nhau dấu phẩy)"
                      className="flex-1 px-2.5 py-1 text-[11px] bg-fc-workspace border border-fc-divider rounded-lg focus:outline-none focus:ring-1 focus:ring-fc-primary"
                    />
                  </div>

                  {readingDraft.sections.some(isMetadataSection) ? (
                    <button
                      type="button"
                      onClick={handleRemoveMetadataSections}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fc-error-bg hover:bg-fc-error/15 border border-fc-error/30 text-[11px] font-bold text-fc-error"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Bỏ nhanh Thông tin đầu / cuối sách</span>
                    </button>
                  ) : null}
                </div>

                {noStandardLandmarksFound &&
                splitMode === 'book_structure' &&
                readingTotals.totalWords > 800 ? (
                  <div className="text-[11px] text-fc-pending bg-fc-pending-bg border border-fc-pending/30 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Không tìm thấy tiêu đề chuẩn (Chapter / Unit / Activities...). Bạn có thể chuyển sang <b>&ldquo;Theo tiêu đề #&rdquo;</b> hoặc nhập từ khóa tách riêng ở trên để chia nhỏ lại tức thì.
                    </span>
                  </div>
                ) : null}

                {/* Smart Pedagogical Organizer Toggles & Book Structure Summary */}
                <div className="pt-2 border-t border-fc-divider space-y-2">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-fc-text">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                      <input
                        type="checkbox"
                        checked={skipMetadataSections}
                        onChange={(e) =>
                          reparsePreviewWithOptions({ skipMetadata: e.target.checked })
                        }
                        className="rounded border-fc-control text-fc-primary"
                      />
                      <span>Tự bỏ qua mục bìa / bản quyền / mục lục</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                      <input
                        type="checkbox"
                        checked={autoReorderBackActivities}
                        onChange={(e) =>
                          reparsePreviewWithOptions({
                            autoReorderBackActivities: e.target.checked,
                          })
                        }
                        className="rounded border-fc-control text-fc-primary"
                      />
                      <span>Tự sắp xếp lại bài tập (chỉ áp dụng khi sách dồn bài tập cuối sách)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                      <input
                        type="checkbox"
                        checked={trimExercisesFromStory}
                        onChange={(e) =>
                          reparsePreviewWithOptions({
                            trimExercisesFromStory: e.target.checked,
                          })
                        }
                        className="rounded border-fc-control text-fc-primary"
                      />
                      <span>Cắt phần bài tập khỏi cột Truyện (chỉ giữ truyện &amp; tranh)</span>
                    </label>
                    <label
                      className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-fc-muted"
                      title="Mặc định TẮT để hệ thống không tự ý sinh bài tập cho học sinh; chỉ bật nếu bạn muốn parser tự nhặt bài tập từ văn bản."
                    >
                      <input
                        type="checkbox"
                        checked={autoExtractActivities}
                        onChange={(e) =>
                          reparsePreviewWithOptions({
                            autoExtractActivities: e.target.checked,
                          })
                        }
                        className="rounded border-fc-control text-fc-primary"
                      />
                      <span>Tự động trích xuất bài tập nháp từ file (Tắt mặc định)</span>
                    </label>
                  </div>

                  {smartOrganizeSummary ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="px-2 py-0.5 rounded-full bg-fc-selected text-fc-pressed border border-fc-selected-border font-bold">
                        📖 {smartOrganizeSummary.storyCount} chương truyện
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-fc-success-bg text-fc-success-ink border border-fc-success/30 font-bold">
                        📝 {smartOrganizeSummary.exerciseCount} khối bài tập
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-fc-selected text-fc-pressed border border-fc-selected-border font-bold">
                        📘 {smartOrganizeSummary.readOnlyCount} mục Chỉ đọc
                      </span>
                      {smartOrganizeSummary.reorderedOrPairedCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-fc-selected text-fc-pressed border border-fc-selected-border font-bold">
                          🔀 Đã sắp xếp / ghép {smartOrganizeSummary.reorderedOrPairedCount} mục cuối sách
                        </span>
                      ) : smartOrganizeSummary.isBackLoadedBook === false ? (
                        <span className="px-2 py-0.5 rounded-full bg-fc-workspace text-fc-text border border-fc-control font-bold">
                          ✓ Giữ nguyên trật tự gốc của sách
                        </span>
                      ) : null}
                      {smartOrganizeSummary.trimmedStoryCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-fc-success-bg text-fc-success-ink border border-fc-success/30 font-bold">
                          ✂️ Đã làm gọn {smartOrganizeSummary.trimmedStoryCount} chương
                        </span>
                      ) : null}
                      {smartOrganizeSummary.skippedMetadataCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-fc-divider text-fc-text font-bold">
                          🚫 Tự ẩn {smartOrganizeSummary.skippedMetadataCount} mục bìa/bản quyền
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Custom Cover URL Editor (available right on Preview too) */}
                  {readingTargetMode === 'new_book' ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-[11px] font-bold text-fc-muted shrink-0">
                        Ảnh bìa sách:
                      </span>
                      <input
                        type="url"
                        value={bookCoverUrlInput}
                        onChange={(e) => setBookCoverUrlInput(e.target.value)}
                        placeholder={
                          suggestedCoverAssetId
                            ? 'Để trống để tự dùng ảnh bìa nhận diện từ ZIP, hoặc dán link ảnh bìa tự thiết kế...'
                            : 'Dán link ảnh bìa do bạn tự thiết kế (https://...)...'
                        }
                        className="flex-1 min-w-[220px] px-2.5 py-1 text-[11px] bg-fc-workspace border border-fc-divider rounded-lg focus:outline-none focus:ring-1 focus:ring-fc-primary"
                      />
                      {bookCoverUrlInput.trim() ? (
                        <button
                          type="button"
                          onClick={() => setBookCoverUrlInput('')}
                          className="text-[11px] font-semibold text-fc-error hover:underline"
                        >
                          Xóa link bìa
                        </button>
                      ) : null}
                      {(() => {
                        const coverPreview =
                          bookCoverUrlInput.trim() ||
                          minerUImages.find((im) => im.id === suggestedCoverAssetId && !im.excluded)
                            ?.previewUrl;
                        return coverPreview ? (
                          <img
                            src={coverPreview}
                            alt="Xem trước ảnh bìa"
                            className="w-7 h-9 object-cover rounded border border-fc-control bg-white shrink-0"
                          />
                        ) : null;
                      })()}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Auto-Detected Answer Key Banner */}
            {detectedAnswerKeyMd ? (
              <div className="p-3 rounded-xl bg-fc-success-bg border border-fc-success/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-fc-success-ink font-semibold">
                  <Key className="w-4 h-4 text-fc-success-ink shrink-0" />
                  <span>
                    {answerKeyAppliedSummary ??
                      `Phát hiện Answer Key (${detectedAnswerKeySource ?? 'cuối file'}) — đã tách khỏi mục lục học sinh.`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleReapplyAnswerKeyToDraft}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-fc-success hover:bg-fc-success-ink text-white text-[11px] font-bold"
                >
                  <Key className="w-3 h-3" />
                  <span>Áp dụng lại Answer Key vào bài tập</span>
                </button>
              </div>
            ) : null}

            {/* MinerU Image Manager (Preview & Toggle keep/drop junk before WebP compression) */}
            {(minerUImages.length > 0 || missingImageRefs.length > 0) ? (
              <div className="p-3.5 rounded-xl bg-white border border-fc-divider space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-extrabold text-fc-text">
                    <ImageIcon className="w-4 h-4 text-fc-primary" />
                    <span>
                      Ảnh minh họa &amp; Base64 ({minerUImages.filter((x) => !x.excluded).length}/
                      {minerUImages.length} ảnh sẽ nén .webp 1200px Bìa/Nhân vật · 900px truyện)
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setMinerUImages((prev) =>
                        prev.map((im) => ({ ...im, excluded: Boolean(im.autoExcludedReason) }))
                      )
                    }
                    className="text-fc-hover hover:underline font-semibold"
                  >
                    Tự động bỏ ảnh thừa/rác/icon
                  </button>
                </div>

                {missingImageRefs.length > 0 ? (
                  <div className="px-3 py-1.5 rounded-lg bg-fc-error-bg border border-fc-error/30 text-[11px] font-semibold text-fc-error">
                    ⚠️ Thiếu {missingImageRefs.length} ảnh được nhắc trong Markdown nhưng không có trong gói tải lên:{' '}
                    <span className="font-mono">{missingImageRefs.slice(0, 4).join(', ')}</span>
                    {missingImageRefs.length > 4 ? '…' : ''}
                  </div>
                ) : null}

                {minerUImages.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 max-h-48 overflow-y-auto pr-1">
                  {minerUImages.map((img) => (
                    <label
                      key={img.id}
                      className={`rounded-xl border p-2 flex flex-col gap-1 cursor-pointer transition-all text-[11px] ${
                        img.excluded
                          ? 'bg-fc-workspace border-fc-divider opacity-55'
                          : img.isSuggestedCover
                            ? 'bg-fc-selected/60 border-fc-primary'
                            : 'bg-fc-success-bg/40 border-fc-success/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <input
                          type="checkbox"
                          checked={!img.excluded}
                          onChange={(e) =>
                            setMinerUImages((prev) =>
                              prev.map((x) =>
                                x.id === img.id
                                  ? { ...x, excluded: !e.target.checked }
                                  : x
                              )
                            )
                          }
                          className="rounded border-fc-control text-fc-success"
                        />
                        <span className="truncate font-semibold text-fc-text">
                          {img.fileName}
                        </span>
                      </div>
                      {img.previewUrl ? (
                        <img
                          src={img.previewUrl}
                          alt={img.fileName}
                          className="w-full h-14 object-contain bg-white rounded border border-fc-divider"
                        />
                      ) : null}
                      <div className="text-[10px] text-fc-muted truncate">
                        {img.width ? `${img.width}×${img.height} · ` : ''}
                        {Math.max(1, Math.round(img.sizeBytes / 1024))} KB ·{' '}
                        <b>{img.isHighResTarget ? '1200px' : '900px'}</b>
                      </div>
                      {img.isSuggestedCover ? (
                        <span className="px-1.5 py-0.5 rounded bg-fc-primary text-white font-bold text-[10px] truncate">
                          Bìa đề xuất
                        </span>
                      ) : img.usedInSectionTitle ? (
                        <span className="px-1.5 py-0.5 rounded bg-fc-workspace text-fc-text font-semibold text-[10px] truncate">
                          {img.usedInSectionTitle}
                        </span>
                      ) : null}
                      {img.isBase64Embedded ? (
                        <span className="px-1.5 py-0.5 rounded bg-fc-selected text-fc-pressed font-bold text-[10px] truncate">
                          Base64 nhúng
                        </span>
                      ) : null}
                      {img.autoExcludedReason ? (
                        <span className="px-1.5 py-0.5 rounded bg-fc-pending-bg text-fc-pending font-bold text-[10px] truncate">
                          {img.autoExcludedReason}
                        </span>
                      ) : null}
                    </label>
                  ))}
                </div>
                ) : null}
              </div>
            ) : null}

            {/* Quick Group Filter Bar & 1-Call AI Structure Classifier */}
            {(() => {
              const allSecs = readingDraft.sections;
              const counts = {
                all: allSecs.length,
                story: allSecs.filter(
                  (s) => !s.excludedFromImport && s.sectionIntent === 'story_chapter'
                ).length,
                exercise: allSecs.filter(
                  (s) =>
                    !s.excludedFromImport &&
                    (s.sectionIntent === 'exercise_block' ||
                      (s.sectionIntent === 'story_chapter' &&
                        (s.activities.length > 0 || s.hasExercises)))
                ).length,
                read_only: allSecs.filter(
                  (s) => !s.excludedFromImport && s.sectionIntent === 'read_only_reference'
                ).length,
                skipped: allSecs.filter(
                  (s) => s.excludedFromImport || s.sectionIntent === 'metadata_skip'
                ).length,
                warnings: allSecs.filter((s) =>
                  s.activities.some(activityHasWarning)
                ).length,
              };

              const filterTabs: Array<{
                id: typeof previewGroupFilter;
                label: string;
                count: number;
              }> = [
                { id: 'all', label: 'Tất cả', count: counts.all },
                { id: 'story', label: '📖 Chương truyện', count: counts.story },
                { id: 'exercise', label: '📝 Có bài tập', count: counts.exercise },
                { id: 'read_only', label: 'ℹ️ Chỉ đọc', count: counts.read_only },
                { id: 'skipped', label: '🗑️ Đã ẩn bỏ qua', count: counts.skipped },
                { id: 'warnings', label: '⚠️ Có lưu ý', count: counts.warnings },
              ];

              return (
                <div className="p-3 rounded-xl bg-white border border-fc-divider flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {filterTabs.map((ft) => (
                      <button
                        key={ft.id}
                        type="button"
                        onClick={() => setPreviewGroupFilter(ft.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                          previewGroupFilter === ft.id
                            ? 'bg-fc-primary text-white border-fc-primary shadow-2xs'
                            : 'bg-fc-workspace text-fc-text border-fc-divider hover:bg-fc-workspace'
                        }`}
                      >
                        <span>{ft.label}</span>
                        <span
                          className={`px-1 rounded text-[10px] ${
                            previewGroupFilter === ft.id
                              ? 'bg-white/20 text-white'
                              : 'bg-fc-divider/80 text-fc-text'
                          }`}
                        >
                          {ft.count}
                        </span>
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={aiClassifyingStructure}
                    onClick={() => void handleAiClassifyStructure()}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-extrabold border transition-all disabled:opacity-50 ${
                      noStandardLandmarksFound
                        ? 'bg-fc-pending-bg hover:bg-fc-mark border-fc-pending text-fc-pending ring-2 ring-fc-pending/30'
                        : 'bg-fc-selected hover:bg-fc-selected-border border-fc-selected-border text-fc-pressed'
                    }`}
                    title="Gửi danh sách tiêu đề & đoạn trích ngắn lên AI để tự phân loại chuẩn Chương truyện / Bài tập / Chỉ đọc / Bỏ qua NXB & Tác giả (chỉ 1 lượt gọi)"
                  >
                    {aiClassifyingStructure ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {aiClassifyingStructure
                        ? 'AI đang rà soát cấu trúc...'
                        : 'AI rà soát cấu trúc toàn sách'}
                    </span>
                  </button>
                </div>
              );
            })()}

            {/* Bulk Selection Toolbar + Sections list */}
            {(() => {
              const displayedSections = readingDraft.sections.filter((sec) => {
                if (previewGroupFilter === 'story') {
                  return !sec.excludedFromImport && sec.sectionIntent === 'story_chapter';
                }
                if (previewGroupFilter === 'exercise') {
                  return (
                    !sec.excludedFromImport &&
                    (sec.sectionIntent === 'exercise_block' ||
                      (sec.sectionIntent === 'story_chapter' &&
                        (sec.activities.length > 0 || sec.hasExercises)))
                  );
                }
                if (previewGroupFilter === 'read_only') {
                  return (
                    !sec.excludedFromImport &&
                    sec.sectionIntent === 'read_only_reference'
                  );
                }
                if (previewGroupFilter === 'skipped') {
                  return sec.excludedFromImport || sec.sectionIntent === 'metadata_skip';
                }
                if (previewGroupFilter === 'warnings') {
                  return sec.activities.some(activityHasWarning);
                }
                return true;
              });
              const displayedIds = displayedSections.map((s) => s.tempId);
              const allVisibleSelected =
                displayedIds.length > 0 &&
                displayedIds.every((id) => selectedSectionIds.has(id));

              const readingIssues = readingDraft.sections.filter(sec => !sec.excludedFromImport)
                .flatMap(sec => sec.activities.filter(activityHasWarning).map(act => ({
                  id: act.tempId,
                  message: sec.title + ' · ' + act.title + ': ' + (act.warnings.join(' · ') || 'Chưa cài đáp án tự chấm.'),
                  targetId: readingActivityField(act.tempId),
                  onJump: () => setPreviewGroupFilter('all'),
                })));

              return (
                <>
                  <ImportIssueSummary issues={readingIssues} />
                  <div className="px-3.5 py-2 rounded-xl bg-fc-workspace border border-fc-divider flex flex-wrap items-center justify-between gap-2 text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-fc-text">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={() => toggleSelectAllSections(displayedIds)}
                        className="rounded border-fc-control text-fc-primary"
                      />
                      <span>
                        {selectedSectionIds.size > 0
                          ? `Đã chọn ${selectedSectionIds.size}/${readingDraft.sections.length} mục`
                          : `Chọn tất cả (${displayedSections.length} mục)`}
                      </span>
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      {(() => {
                        const eligibleAllCount = readingDraft.sections.filter(
                          (s) =>
                            !s.excludedFromImport &&
                            s.sectionIntent !== 'metadata_skip' &&
                            s.sectionIntent !== 'read_only_reference' &&
                            s.hasExercises !== false &&
                            Boolean(s.aiSourceMarkdown?.trim() || s.content_markdown?.trim())
                        ).length;
                        const hasSelectedEligible = readingDraft.sections.some(
                          (s) =>
                            selectedSectionIds.has(s.tempId) &&
                            !s.excludedFromImport &&
                            s.sectionIntent !== 'metadata_skip' &&
                            s.sectionIntent !== 'read_only_reference' &&
                            Boolean(s.aiSourceMarkdown?.trim() || s.content_markdown?.trim())
                        );
                        return selectedSectionIds.size > 0 ? (
                          <button
                            type="button"
                            disabled={Boolean(aiBulkProgress) || !hasSelectedEligible}
                            onClick={() => void handleAiExtractSelectedSections(false)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-fc-pending-bg hover:bg-fc-mark border border-fc-pending/30 text-fc-pending font-bold text-[11px] disabled:opacity-40 transition-all"
                            title="Dùng AI bóc tách bài tập & đáp án gợi ý từ các mục có bài tập đã chọn (tự bỏ qua mục Chỉ đọc/Bản quyền)"
                          >
                            {aiBulkProgress ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-fc-pending" />
                            )}
                            <span>AI tách bài tập</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(aiBulkProgress) || eligibleAllCount === 0}
                            onClick={() => void handleAiExtractSelectedSections(true)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-fc-pending-bg hover:bg-fc-mark border border-fc-pending/30 text-fc-pending font-bold text-[11px] disabled:opacity-40 transition-all"
                            title="Tự động chạy AI tách bài tập chỉ trên các mục thực sự có bài tập (bỏ qua mục Chỉ đọc & Bản quyền)"
                          >
                            {aiBulkProgress ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-fc-pending" />
                            )}
                            <span>AI tách tất cả mục có bài tập ({eligibleAllCount})</span>
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        disabled={selectedSectionIds.size < 2}
                        onClick={handleMergeSelectedSections}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-fc-primary hover:bg-fc-hover text-white font-bold text-[11px] disabled:opacity-40 transition-all"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Gộp các mục đã chọn</span>
                      </button>
                      <button
                        type="button"
                        disabled={selectedSectionIds.size === 0}
                        onClick={handleDeleteSelectedSections}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-fc-error hover:brightness-90 text-white font-bold text-[11px] disabled:opacity-40 transition-all"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa các mục đã chọn</span>
                      </button>
                    </div>
                  </div>

                  {aiBulkProgress || aiExtractNotice ? (
                    <div className="px-3.5 py-2 rounded-xl bg-fc-pending-bg border border-fc-pending/30 text-xs font-semibold text-fc-pending flex items-center gap-2">
                      {aiBulkProgress ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-fc-pending shrink-0" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-fc-pending shrink-0" />
                      )}
                      <span>{aiBulkProgress ?? aiExtractNotice}</span>
                    </div>
                  ) : null}

                  <div className="max-h-[54vh] overflow-y-auto pr-1 space-y-3 clean-scroll">
                    {displayedSections.length === 0 ? (
                      <div className="p-6 text-center text-xs text-fc-muted bg-white border border-fc-divider rounded-xl">
                        Không có mục nào khớp bộ lọc hiện tại.
                      </div>
                    ) : null}
                    {displayedSections.map((sec) => {
                      const sIdx = readingDraft.sections.findIndex(
                        (item) => item.tempId === sec.tempId
                      );
                      const isSecSelected = selectedSectionIds.has(sec.tempId);
                      const isPeekOpen = Boolean(expandedContentSecIds[sec.tempId]);
                      const isSkippedCard = Boolean(sec.excludedFromImport);
                      return (
                <div
                  key={sec.tempId}
                  className={`rounded-xl border overflow-hidden transition-colors ${
                    isSkippedCard
                      ? 'border-fc-divider bg-fc-workspace/80 opacity-75'
                      : isSecSelected
                        ? 'border-fc-primary bg-fc-selected/20'
                        : 'border-fc-divider bg-white'
                  }`}
                >
                  {/* Section header */}
                  <div className="px-3.5 py-2.5 bg-fc-workspace border-b border-fc-divider flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      <input
                        type="checkbox"
                        checked={isSecSelected}
                        onChange={() => toggleSelectSection(sec.tempId)}
                        title="Tick để gộp hoặc xóa hàng loạt"
                        className="rounded border-fc-control text-fc-primary"
                      />
                      <span className="px-2 py-0.5 text-[11px] font-bold bg-fc-rail text-white rounded">
                        #{sIdx + 1}
                      </span>
                      <select
                        value={sec.sectionIntent ?? 'story_chapter'}
                        onChange={(e) =>
                          handleChangeSectionIntent(
                            sec.tempId,
                            e.target.value as SectionPedagogicalIntent
                          )
                        }
                        title="Đổi vai trò mục này (chuyển sang Chỉ đọc hoặc Bỏ qua sẽ tự xóa sạch bài tập giả)"
                        className={`px-2 py-1 text-[11px] font-bold rounded-lg border ${
                          sec.sectionIntent === 'metadata_skip' || sec.excludedFromImport
                            ? 'bg-fc-divider text-fc-text border-fc-control'
                            : sec.sectionIntent === 'read_only_reference'
                              ? 'bg-fc-selected text-fc-pressed border-fc-selected-border'
                              : sec.sectionIntent === 'exercise_block'
                                ? 'bg-fc-success-bg text-fc-success-ink border-fc-success/30'
                                : 'bg-fc-selected text-fc-pressed border-fc-selected-border'
                        }`}
                      >
                        <option value="story_chapter">📖 Chương truyện</option>
                        <option value="exercise_block">📝 Bài tập</option>
                        <option value="read_only_reference">ℹ️ Chỉ đọc (0 BT)</option>
                        <option value="metadata_skip">🗑️ Bỏ qua không nhập</option>
                      </select>
                      <input
                        type="text"
                        value={sec.title}
                        onChange={(e) =>
                          updateSection(sec.tempId, (s) => ({ ...s, title: e.target.value }))
                        }
                        className="px-2.5 py-1 text-xs font-bold bg-white border border-fc-divider rounded-lg min-w-[160px]"
                      />
                      {!isSkippedCard ? (
                        <select
                          value={sec.category}
                          onChange={(e) =>
                            updateSection(sec.tempId, (s) => ({
                              ...s,
                              category: e.target.value as ReadingSectionCategory,
                            }))
                          }
                          className="px-2 py-1 text-xs bg-white border border-fc-divider rounded-lg"
                        >
                          {ALL_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {READING_CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      {typeof sec.word_count === 'number' && sec.word_count > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-fc-selected text-fc-pressed border border-fc-selected-border text-[11px] font-bold">
                          {sec.word_count.toLocaleString()} từ
                        </span>
                      ) : null}
                      {sec.reorderedNote ? (
                        <span className="px-2 py-0.5 rounded-full bg-fc-selected text-fc-pressed border border-fc-selected-border text-[10px] font-bold">
                          {sec.reorderedNote}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1">
                      {sec.content_markdown ? (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedContentSecIds((prev) => ({
                              ...prev,
                              [sec.tempId]: !prev[sec.tempId],
                            }))
                          }
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold mr-1 ${
                            isPeekOpen
                              ? 'bg-fc-primary border-fc-primary text-white'
                              : 'bg-white border-fc-divider text-fc-text hover:bg-fc-workspace'
                          }`}
                          title="Mở xem nhanh toàn bộ nội dung văn bản gốc của mục này"
                        >
                          {isPeekOpen ? (
                            <EyeOff className="w-3 h-3" />
                          ) : (
                            <Eye className="w-3 h-3" />
                          )}
                          <span>{isPeekOpen ? 'Thu gọn' : 'Xem nội dung'}</span>
                        </button>
                      ) : null}
                      {!isSkippedCard &&
                      sec.sectionIntent !== 'metadata_skip' &&
                      sec.sectionIntent !== 'read_only_reference' &&
                      (sec.aiSourceMarkdown?.trim() || sec.content_markdown?.trim()) ? (
                        <button
                          type="button"
                          disabled={Boolean(aiExtractingSecIds[sec.tempId])}
                          onClick={() => void handleAiExtractSectionActivities(sec.tempId)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-fc-pending-bg border border-fc-pending/30 hover:bg-fc-pending-bg text-[11px] font-bold text-fc-pending mr-1 disabled:opacity-50"
                          title="Dùng AI bóc tách bài tập & gợi ý đáp án từ nội dung Markdown mục này"
                        >
                          {aiExtractingSecIds[sec.tempId] ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3 text-fc-pending" />
                          )}
                          <span>AI tách bài tập</span>
                        </button>
                      ) : null}
                      {sIdx > 0 && !isSkippedCard ? (
                        <button
                          type="button"
                          onClick={() => mergeWithPrevSection(sIdx)}
                          className="px-2 py-0.5 rounded bg-white border border-fc-divider hover:bg-fc-selected text-[11px] font-semibold text-fc-hover mr-1"
                          title="Gộp chương này vào cuối chương phía trên (nếu bị cắt nhầm tiêu đề)"
                        >
                          <Layers className="w-3 h-3 inline mr-0.5" />
                          Gộp lên
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={sIdx === 0}
                        onClick={() => moveSection(sIdx, -1)}
                        className="p-1 text-fc-muted hover:text-fc-text disabled:opacity-30"
                        title="Đưa lên"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={sIdx === readingDraft.sections.length - 1}
                        onClick={() => moveSection(sIdx, 1)}
                        className="p-1 text-fc-muted hover:text-fc-text disabled:opacity-30"
                        title="Đưa xuống"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setReadingDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  sections: prev.sections.filter((x) => x.tempId !== sec.tempId),
                                }
                              : prev
                          )
                        }
                        className="p-1 text-fc-error hover:text-fc-error"
                        title="Xóa mục này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Section Story Markdown Preview (collapsed cleanly when skipped unless user expands) */}
                  {sec.content_markdown && (!isSkippedCard || isPeekOpen) ? (
                    <div className="px-3.5 py-2.5 bg-fc-workspace/70 border-b border-fc-divider text-xs text-fc-text space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-fc-text">
                          Nội dung mục này ({sec.word_count ?? countMarkdownWords(sec.content_markdown)} từ):
                        </div>
                        {sec.originalContentMarkdown &&
                        sec.originalContentMarkdown !== sec.content_markdown ? (
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-fc-success-bg text-fc-success-ink text-[10px] font-bold">
                              ✂️ Đã cắt phần bài tập khỏi cột Truyện
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateSection(sec.tempId, (s) => ({
                                  ...s,
                                  content_markdown: s.originalContentMarkdown,
                                  word_count: s.originalContentMarkdown
                                    ? countMarkdownWords(s.originalContentMarkdown)
                                    : s.word_count,
                                }))
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-fc-hover hover:underline"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Khôi phục văn bản gốc</span>
                            </button>
                          </div>
                        ) : null}
                      </div>
                      <p
                        className={`whitespace-pre-line font-sans text-fc-muted ${
                          isPeekOpen
                            ? 'max-h-60 overflow-y-auto bg-white p-2.5 rounded-lg border border-fc-divider'
                            : 'line-clamp-3'
                        }`}
                      >
                        {sec.content_markdown}
                      </p>
                    </div>
                  ) : null}

                  {/* Activities */}
                  {sec.activities.length > 0 && !isSkippedCard ? (
                  <div className="p-3 space-y-3">
                    {sec.activities.map((act) => {
                      const rawOpen = Boolean(openRawBlocks[act.tempId]);
                      const wbPayload =
                        act.activity_type === 'fill_word_bank'
                          ? (act.payload as FillWordBankPayload)
                          : null;
                      const mcqPayload =
                        act.activity_type === 'multiple_choice'
                          ? (act.payload as MultipleChoicePayload)
                          : null;
                      const tfPayload =
                        act.activity_type === 'true_false'
                          ? (act.payload as TrueFalsePayload)
                          : null;
                      const msPayload =
                        act.activity_type === 'multi_select'
                          ? (act.payload as MultiSelectPayload)
                          : null;
                      const icPayload =
                        act.activity_type === 'inline_choice'
                          ? (act.payload as InlineChoicePayload)
                          : null;
                      const matchPayload =
                        act.activity_type === 'matching'
                          ? (act.payload as MatchingPayload)
                          : null;
                      const ordPayload =
                        act.activity_type === 'ordering'
                          ? (act.payload as OrderingPayload)
                          : null;
                      const hlPayload =
                        act.activity_type === 'text_highlight'
                          ? (act.payload as TextHighlightPayload)
                          : null;
                      const saPayload =
                        act.activity_type === 'short_answer'
                          ? (act.payload as ShortAnswerPayload)
                          : null;

                      const hasWarn = activityHasWarning(act);
                      return (
                        <div
                          key={act.tempId}
                          data-reading-warning-act={hasWarn ? 'true' : undefined}
                          className={`p-3 rounded-xl border space-y-2.5 ${
                            hasWarn && previewGroupFilter === 'warnings'
                              ? 'border-fc-pending bg-fc-pending-bg/40 ring-2 ring-fc-pending/60'
                              : 'border-fc-divider bg-fc-workspace/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 text-[11px] font-bold rounded bg-fc-selected text-fc-pressed">
                                {act.title}
                              </span>
                              <select
                                value={act.activity_type}
                                onChange={(e) =>
                                  updateActivity(sec.tempId, act.tempId, (a) =>
                                    convertReadingActivityType(
                                      a,
                                      e.target.value as ReadingActivityType
                                    )
                                  )
                                }
                                className="px-2 py-1 text-xs font-semibold bg-white border border-fc-selected-border text-fc-pressed rounded-lg"
                              >
                                {ALL_ACTIVITY_TYPES.map((t) => (
                                  <option key={t} value={t}>
                                    {READING_ACTIVITY_TYPE_LABELS[t]}
                                  </option>
                                ))}
                              </select>
                              <select
                                id={readingActivityField(act.tempId)} aria-label={'Chế độ chấm ' + act.title}
                                value={act.grading_mode}
                                onChange={(e) =>
                                  updateActivity(sec.tempId, act.tempId, (a) => ({
                                    ...a,
                                    grading_mode: e.target.value as ReadingGradingMode,
                                  }))
                                }
                                className="px-2 py-1 text-xs bg-white border border-fc-divider rounded-lg"
                              >
                                {(Object.keys(GRADING_MODE_LABELS) as ReadingGradingMode[]).map(
                                  (m) => (
                                    <option key={m} value={m}>
                                      {GRADING_MODE_LABELS[m]}
                                    </option>
                                  )
                                )}
                              </select>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenRawBlocks(prev => prev[act.tempId] ? {} : { [act.tempId]: true })
                                }
                                aria-expanded={rawOpen}
                                className="fc-link inline-flex items-center gap-1 text-xs font-semibold"
                              >
                                <FileText className="w-3 h-3" aria-hidden="true" />
                                <span>{rawOpen ? 'Ẩn đối chiếu' : 'Đối chiếu đáp án với nguồn'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSection(sec.tempId, (s) => ({
                                    ...s,
                                    activities: s.activities.filter((x) => x.tempId !== act.tempId),
                                  }))
                                }
                                className="p-1 text-fc-error hover:text-fc-error"
                                title="Xóa bài tập này"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <input
                            type="text"
                            value={act.instruction}
                            onChange={(e) =>
                              updateActivity(sec.tempId, act.tempId, (a) => ({
                                ...a,
                                instruction: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-fc-divider rounded-lg font-medium"
                          />

                          {act.warnings.length > 0 ? (
                            <div className="text-[11px] text-fc-pending bg-fc-pending-bg border border-fc-pending/30 px-2.5 py-1.5 rounded-lg">
                              {act.warnings.join(' • ')}
                            </div>
                          ) : null}

                          {/* Quick editor: Word Bank */}
                          {wbPayload ? (
                            <div className="space-y-2 text-xs">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-fc-muted">Word Bank:</span>
                                {wbPayload.word_bank.map((w, wIdx) => (
                                  <span
                                    key={`${w}-${wIdx}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-selected text-fc-pressed border border-fc-selected-border font-medium"
                                  >
                                    {w}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateActivity(sec.tempId, act.tempId, (a) => {
                                          const p = a.payload as FillWordBankPayload;
                                          return {
                                            ...a,
                                            payload: {
                                              ...p,
                                              word_bank: p.word_bank.filter((_, i) => i !== wIdx),
                                            },
                                          };
                                        })
                                      }
                                      className="text-fc-selected-border hover:text-fc-error"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </span>
                                ))}
                                <div className="inline-flex items-center gap-1">
                                  <input
                                    type="text"
                                    value={newChipDrafts[act.tempId] ?? ''}
                                    onChange={(e) =>
                                      setNewChipDrafts((p) => ({
                                        ...p,
                                        [act.tempId]: e.target.value,
                                      }))
                                    }
                                    placeholder="+ thêm từ"
                                    className="w-24 px-2 py-0.5 text-[11px] bg-white border border-fc-divider rounded"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const val = (newChipDrafts[act.tempId] ?? '').trim();
                                      if (!val) return;
                                      updateActivity(sec.tempId, act.tempId, (a) => {
                                        const p = a.payload as FillWordBankPayload;
                                        return {
                                          ...a,
                                          payload: {
                                            ...p,
                                            word_bank: [...p.word_bank, val],
                                          },
                                        };
                                      });
                                      setNewChipDrafts((p) => ({ ...p, [act.tempId]: '' }));
                                    }}
                                    className="p-0.5 rounded bg-fc-primary text-white"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                                <label className="ml-2 inline-flex items-center gap-1 text-[11px] text-fc-muted cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={wbPayload.reusable}
                                    onChange={(e) =>
                                      updateActivity(sec.tempId, act.tempId, (a) => ({
                                        ...a,
                                        payload: {
                                          ...(a.payload as FillWordBankPayload),
                                          reusable: e.target.checked,
                                        },
                                      }))
                                    }
                                  />
                                  <span>Dùng lặp từ</span>
                                </label>
                              </div>
                              <div className="text-[11px] text-fc-muted">
                                Biến thể: <b>{wbPayload.variant}</b> ·{' '}
                                {wbPayload.variant === 'cloze_passage'
                                  ? `${wbPayload.blank_ids?.length ?? 0} chỗ trống`
                                  : `${wbPayload.items?.length ?? 0} câu`}
                                {wbPayload.example_text ? ` · Có câu ví dụ` : ''}
                              </div>
                            </div>
                          ) : null}

                          {/* Quick answer_key setter for Multiple Choice */}
                          {mcqPayload ? (
                            <div className="space-y-1.5 text-xs">
                              {mcqPayload.items.map((it, idx) => {
                                const curKey =
                                  act.answer_key && !Array.isArray(act.answer_key)
                                    ? String(
                                        (act.answer_key as Record<string, string>)[it.id] ?? '',
                                      )
                                        .trim()
                                        .toUpperCase()
                                    : '';
                                return (
                                  <div
                                    key={it.id}
                                    className="bg-white px-2.5 py-2 rounded border border-fc-divider space-y-1.5"
                                  >
                                    <div className="font-medium text-fc-text">
                                      <span className="font-mono text-fc-primary mr-1.5">
                                        {idx + 1}.
                                      </span>
                                      {it.prompt}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {(it.options || []).map((opt) => {
                                        const keyUpper = opt.id.trim().toUpperCase();
                                        const isSelected = curKey === keyUpper;
                                        return (
                                          <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() =>
                                              updateActivity(sec.tempId, act.tempId, (a) => {
                                                const prevObj =
                                                  a.answer_key &&
                                                  typeof a.answer_key === 'object' &&
                                                  !Array.isArray(a.answer_key)
                                                    ? {
                                                        ...(a.answer_key as Record<
                                                          string,
                                                          string
                                                        >),
                                                      }
                                                    : {};
                                                return {
                                                  ...a,
                                                  answer_key: {
                                                    ...prevObj,
                                                    [it.id]: opt.id,
                                                  },
                                                  warnings: [],
                                                };
                                              })
                                            }
                                            className={`px-2 py-0.5 rounded text-left border transition-colors ${
                                              isSelected
                                                ? 'bg-fc-success text-white border-fc-success font-semibold'
                                                : 'bg-fc-workspace text-fc-text border-fc-divider hover:bg-fc-workspace'
                                            }`}
                                          >
                                            <span className="font-mono font-bold mr-1">
                                              {keyUpper}.
                                            </span>
                                            {opt.text}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}

                          {/* Quick answer_key setter for True/False */}
                          {tfPayload ? (
                            <div className="space-y-1.5 text-xs">
                              {tfPayload.items.map((it) => {
                                const curKey =
                                  act.answer_key && !Array.isArray(act.answer_key)
                                    ? (act.answer_key as Record<string, boolean>)[it.id]
                                    : undefined;
                                return (
                                  <div
                                    key={it.id}
                                    className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded border border-fc-divider"
                                  >
                                    <span className="text-fc-text">
                                      <b>{it.id}.</b> {it.text}
                                    </span>
                                    <div className="inline-flex items-center gap-1 shrink-0">
                                      {([true, false] as const).map((val) => (
                                        <button
                                          key={String(val)}
                                          type="button"
                                          onClick={() =>
                                            updateActivity(sec.tempId, act.tempId, (a) => {
                                              const prevMap =
                                                a.answer_key && !Array.isArray(a.answer_key)
                                                  ? { ...(a.answer_key as Record<string, boolean>) }
                                                  : {};
                                              prevMap[it.id] = val;
                                              return {
                                                ...a,
                                                answer_key: prevMap,
                                                warnings: [],
                                              };
                                            })
                                          }
                                          className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                                            curKey === val
                                              ? val
                                                ? 'bg-fc-success text-white border-fc-success'
                                                : 'bg-fc-error text-white border-fc-error'
                                              : 'bg-fc-workspace text-fc-muted border-fc-divider'
                                          }`}
                                        >
                                          {val ? 'T' : 'F'}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}

                          {/* Quick preview for Multi-select */}
                          {msPayload ? (
                            <div className="space-y-1 text-xs">
                              {msPayload.max_select ? (
                                <div className="text-[11px] font-semibold text-fc-hover">
                                  Giới hạn chọn: {msPayload.max_select} câu đúng
                                </div>
                              ) : null}
                              {msPayload.items.map((it) => {
                                const selectedArr = Array.isArray(act.answer_key)
                                  ? act.answer_key
                                  : [];
                                const isChecked = selectedArr.includes(it.id);
                                return (
                                  <label
                                    key={it.id}
                                    className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded border border-fc-divider cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() =>
                                        updateActivity(sec.tempId, act.tempId, (a) => {
                                          const cur = Array.isArray(a.answer_key)
                                            ? [...a.answer_key]
                                            : [];
                                          const next = cur.includes(it.id)
                                            ? cur.filter((x) => x !== it.id)
                                            : [...cur, it.id];
                                          return {
                                            ...a,
                                            answer_key: next.length > 0 ? next : null,
                                            warnings: next.length > 0 ? [] : a.warnings,
                                          };
                                        })
                                      }
                                    />
                                    <span className="text-fc-text">
                                      <b>{it.id}.</b> {it.text}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          ) : null}

                          {/* Compact summary for other types */}
                          {icPayload ? (
                            <div className="text-[11px] text-fc-muted space-y-1">
                              {icPayload.items.map((it) => (
                                <div key={it.id}>
                                  <b>{it.id}.</b> {it.template}
                                </div>
                              ))}
                            </div>
                          ) : null}

                          {matchPayload ? (
                            <div className="text-[11px] text-fc-muted">
                              Cột trái: <b>{matchPayload.left_items.length}</b> mục ↔ Cột phải:{' '}
                              <b>{matchPayload.right_items.length}</b> mục
                            </div>
                          ) : null}

                          {ordPayload ? (
                            <div className="text-[11px] text-fc-muted">
                              {ordPayload.items.length} thẻ kéo thả
                              {ordPayload.top_label
                                ? ` (${ordPayload.top_label} → ${ordPayload.bottom_label ?? ''})`
                                : ''}
                            </div>
                          ) : null}

                          {hlPayload ? (
                            <div className="text-[11px] text-fc-success-ink bg-fc-success-bg border border-fc-success/30 px-2.5 py-1.5 rounded">
                              DECODE: mục tiêu <b>{hlPayload.target_hint || '(tùy chọn)'}</b> · Đã tự
                              tính <b>{Array.isArray(act.answer_key) ? act.answer_key.length : 0}</b>{' '}
                              vị trí đáp án.
                            </div>
                          ) : null}

                          {saPayload ? (
                            <div className="text-[11px] text-fc-muted">
                              {saPayload.reading_box
                                ? `Bài đọc mẫu "${saPayload.reading_box.title}" + `
                                : ''}
                              {saPayload.dialogue_lines
                                ? `Hội thoại ${saPayload.dialogue_lines.length} lượt + `
                                : ''}
                              {saPayload.questions?.length ?? 0} câu hỏi mở
                            </div>
                          ) : null}

                          {rawOpen ? (
                            <>
                              <ImportAnswerComparison
                                source={answerKeyAppliedSummary && detectedAnswerKeyMd ? detectedAnswerKeyMd : rawText}
                                sourceLabel={answerKeyAppliedSummary && detectedAnswerKeyMd ? 'Văn bản Answer Key đã chọn' : 'Toàn bộ văn bản đầu vào'}
                                result={importAnswerText(act.answer_key)}
                                note="Đây là văn bản đầu vào, chưa định vị chính xác dòng đáp án cho từng câu." />
                              {act.rawBlock?.trim() ? (
                                <details className="rounded-lg border border-[var(--fc-ui-divider)] px-2.5 text-xs">
                                  <summary className="min-h-11 cursor-pointer py-3 font-semibold">Đoạn đã trích khi phân tích</summary>
                                  <pre tabIndex={0} className="max-h-36 overflow-auto whitespace-pre-wrap pb-2 [overflow-wrap:anywhere]">{act.rawBlock}</pre>
                                </details>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                  ) : null}
                </div>
                      );
                    })}
                  </div>
                </>
              );
            })()}

            </fieldset>
            {importJob ? <ImportJobProgress id={jobId} job={importJob} /> : null}

            {/* Commit footer */}
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-fc-divider">
              <span className="text-xs text-fc-muted">
                Sách mới sẽ được tạo ở trạng thái <b>Bản nháp (Draft)</b> để bạn Preview trước khi xuất bản.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetAndClose}
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-fc-muted bg-fc-workspace rounded-lg hover:bg-fc-divider disabled:opacity-60"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={saving || needsImportCheck || readingTotals.sections === 0}
                  onClick={() => void handleCommitReading()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-fc-success rounded-lg hover:bg-fc-success-ink disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {saving
                      ? 'Đang xử lý…'
                      : `Lưu toàn bộ vào hệ thống (${readingTotals.sections} mục / ${readingTotals.activities} bài tập)`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* ================================================================ */}
        {/* BƯỚC 2B: TOEIC STAGING PREVIEW                                   */}
        {/* ================================================================ */}
        {step === 'preview' && domain === 'toeic' ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-fc-selected/70 border border-fc-selected-border flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-bold text-fc-pressed">
                  Đã tách được {toeicQuestions.length} câu hỏi TOEIC ({toeicPartSummary})
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-fc-text">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input
                      type="radio"
                      checked={toeicMergeMode === 'append'}
                      onChange={() => setToeicMergeMode('append')}
                    />
                    <span>Thêm nối tiếp vào bài này</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input
                      type="radio"
                      checked={toeicMergeMode === 'replace'}
                      onChange={() => setToeicMergeMode('replace')}
                    />
                    <span>Thay thế toàn bộ câu trong bài này</span>
                  </label>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStep('input')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-fc-text bg-white border border-fc-divider rounded-lg hover:bg-fc-workspace"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Quay lại sửa text gốc</span>
              </button>
            </div>

            <ImportIssueSummary issues={toeicQuestions.flatMap((q, idx) => q.correct_option_missing ? [{
              id: String(idx), message: (q.source_label || 'Câu ' + (idx + 1)) + ': Chưa có đáp án đúng.',
              targetId: toeicKeyField(idx),
            }] : [])} />
            <ImportIssueSummary title="Lưu ý khi phân tích nguồn"
              issues={toeicWarnings.filter(w => !w.includes('Chưa có đáp án đúng')).map((message, idx) => ({ id: String(idx), message }))} />

            <div className="max-h-[50vh] overflow-y-auto pr-1 space-y-2.5 clean-scroll">
              {toeicQuestions.map((q, idx) => {
                const changed = displayKey(q) !== displayKey(parsedToeic[idx]);
                return (
                <div key={idx} data-testid={'bulk-question-' + idx}
                  className="p-3 rounded-xl border border-fc-divider bg-white space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={q.part}
                        onChange={(e) =>
                          setToeicQuestions((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, part: Number(e.target.value) as ToeicPart }
                                : item
                            )
                          )
                        }
                        className="px-2 py-1 text-xs font-bold bg-fc-selected border border-fc-selected-border text-fc-pressed rounded"
                      >
                        {([1, 2, 3, 4, 5, 6, 7] as ToeicPart[]).map((p) => (
                          <option key={p} value={p}>
                            Part {p}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={q.source_label}
                        onChange={(e) =>
                          setToeicQuestions((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, source_label: e.target.value } : item
                            )
                          )
                        }
                        className="w-32 px-2 py-1 text-xs font-semibold border border-fc-divider rounded"
                      />
                      {q.question_format ? (
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                            QUESTION_FORMAT_META[q.question_format]?.badgeClass ??
                            'bg-fc-workspace text-fc-text border-fc-divider'
                          }`}
                        >
                          {QUESTION_FORMAT_META[q.question_format]?.shortLabel ??
                            q.question_format}
                        </span>
                      ) : null}
                      {q.word_limit_rule ? (
                        <span className="px-2 py-0.5 rounded bg-fc-pending-bg border border-fc-pending/30 text-fc-pending text-[10px] font-semibold">
                          {q.word_limit_rule}
                        </span>
                      ) : null}
                      {q.group_id ? (
                        <span className="px-2 py-0.5 rounded bg-fc-workspace text-fc-muted text-[10px] font-mono">
                          Nhóm: {q.group_id}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-fc-muted">Đáp án:</span>
                      {q.question_format === 'gap_fill' ||
                      q.question_format === 'short_answer' ||
                      q.question_format === 'mcq_multi' ||
                      q.question_format === 'tfng_ynng' ||
                      q.question_format === 'matching' ? (
                        <input
                          type="text"
                          id={toeicKeyField(idx)} aria-label={'Đáp án ' + (q.source_label || 'câu ' + (idx + 1))}
                          aria-invalid={Boolean(q.correct_option_missing) || undefined}
                          value={
                            q.accepted_answers && q.accepted_answers.length > 0
                              ? q.accepted_answers.join(' / ')
                              : q.correct_option
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            setToeicQuestions((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      correct_option: val,
                                      accepted_answers: val
                                        .split(/\s*\/\s*|\s*,\s*/)
                                        .map((s) => s.trim())
                                        .filter(Boolean),
                                      correct_option_missing: !val.trim(),
                                    }
                                  : item
                              )
                            );
                          }}
                          className="w-44 px-2 py-1 text-xs font-semibold border border-fc-success/30 bg-fc-success-bg rounded"
                        />
                      ) : (
                        getChoicesForPart(q.part).map((opt: AnswerOption) => (
                          <button
                            id={opt === 'A' ? toeicKeyField(idx) : undefined}
                            aria-label={'Đáp án ' + opt + ' · ' + (q.source_label || 'câu ' + (idx + 1))}
                            aria-pressed={!q.correct_option_missing && q.correct_option === opt}
                            key={opt}
                            type="button"
                            onClick={() =>
                              setToeicQuestions((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        correct_option: opt,
                                        correct_option_missing: false,
                                      }
                                    : item
                                )
                              )
                            }
                            className={`w-6 h-6 rounded text-xs font-bold border ${
                              !q.correct_option_missing && q.correct_option === opt
                                ? 'bg-fc-success text-white border-fc-success'
                                : 'bg-white text-fc-muted border-fc-divider'
                            }`}
                          >
                            {opt}
                          </button>
                        ))
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setToeicQuestions(prev => prev.filter((_, i) => i !== idx));
                          setParsedToeic(prev => prev.filter((_, i) => i !== idx));
                          setToeicCompare(null);
                        }}
                        className="p-1 text-fc-error hover:text-fc-error ml-1"
                        title="Xóa câu này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {q.correct_option_missing || changed || toeicCompare === idx ? (
                    <>
                      <button type="button" className="fc-link px-1 text-xs font-bold" aria-expanded={toeicCompare === idx}
                        onClick={() => setToeicCompare(current => current === idx ? null : idx)}>
                        {toeicCompare === idx ? 'Ẩn đối chiếu đáp án' : 'Đối chiếu đáp án với nguồn'}
                      </button>
                      {toeicCompare === idx ? (
                        <ImportAnswerComparison source={rawText} sourceLabel="Toàn bộ văn bản gốc"
                          result={displayKey(q)} resultLabel="Đáp án trong bản xem trước"
                          note={'Kết quả phân tích ban đầu: ' + displayKey(parsedToeic[idx]) + '. Chưa định vị riêng dòng nguồn cho câu này.'} />
                      ) : null}
                    </>
                  ) : null}
                  <p className="font-medium text-fc-text whitespace-pre-line">{q.question_text}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-fc-text">
                    {Object.entries(q.options ?? {})
                      .filter(([, text]) => Boolean(String(text ?? '').trim()))
                      .map(([optKey, optText]) => (
                        <div key={optKey} className="truncate">
                          <b>({optKey})</b> {optText}
                        </div>
                      ))}
                  </div>
                  {q.audio_script ? (
                    <div className="text-[11px] bg-fc-selected/60 border border-fc-selected-border px-2 py-1 rounded text-fc-pressed line-clamp-2">
                      <b>Audio Script:</b> {q.audio_script}
                    </div>
                  ) : null}
                  {q.passage_text ? (
                    <div className="text-[11px] bg-fc-workspace border border-fc-divider px-2 py-1 rounded text-fc-text line-clamp-2">
                      <b>Đoạn văn:</b> {q.passage_text}
                    </div>
                  ) : null}
                  {q.explanation ? (
                    <div className="text-[11px] text-fc-muted line-clamp-2">
                      <b>Giải thích:</b> {q.explanation}
                    </div>
                  ) : null}
                </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-fc-divider">
              <button
                type="button"
                onClick={resetAndClose}
                className="px-4 py-2 text-xs font-semibold text-fc-muted bg-fc-workspace rounded-lg hover:bg-fc-divider"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={toeicQuestions.length === 0}
                onClick={handleCommitToeic}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-fc-success rounded-lg hover:bg-fc-success-ink disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  Nạp {toeicQuestions.length} câu trong bản xem trước (
                  {toeicMergeMode === 'append' ? 'Thêm nối tiếp' : 'Thay thế'})
                </span>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
};
