import { glossaryRows } from '../../utils/readingStoryParser';
import { ReadingGlossary } from './ReadingGlossary';
import './readingEdition.css';
import { ReadingPaperHeading } from './ReadingPaper';
import { Modal } from '../ui/Modal';
import { ReadingStoryContents, getStoryJumps } from './ReadingStoryContents';
import { ReadingAssistant } from './ReadingAssistant';
import type { VocabCardRecord } from '../../types';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Columns2,
  FileText,
  Gauge,
  Highlighter,
  Image as ImageIcon,
  ImageOff,
  MapPin,
  Maximize2,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Users,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ReadingSectionRecord } from '../../types/reading';
import { resolveAudioUrl } from '../../services/audioUrlService';
import {
  buildSameOriginAudioProxyUrl,
  getInitialPlayableAudioUrl,
  isGitHubReleaseDownloadUrl,
  recoverPlayableAudioSrc,
} from '../../utils/audioPlaybackHelper';
import { speakEnglishWord } from '../../utils/vocabStudy';
import {
  formatAudioTimestamp,
  resolveEffectiveSectionAudio,
} from '../../utils/readingAudioSegmenter';
import { findEvidenceBlockIndex } from '../../utils/readingEvidenceLocator';
import {
  getEvidenceColorClasses,
  splitTextWithLabeledMarks,
  type LabeledEvidenceMark,
} from '../../utils/evidenceHighlightHelper';
import {
  StoryFootnoteItem,
  attachGlossaryTermsToTokens,
  buildParagraphFootnoteMaps,
  isCharacterOrIntroSection,
  parseReadingStoryBlocks,
  parseStoryInlineTokens,
} from '../../utils/readingStoryParser';
import {
  MIN_TIMED_READING_SECONDS,
  calculateReadingWpm,
  formatReadingDuration,
  formatStopwatchClock,
} from '../../utils/readingWpmHelper';

export interface LiveTimedReadingSnapshot {
  elapsedSeconds: number;
  running: boolean;
  finalized: boolean;
}

export type ReadingThemeMode = 'light' | 'sepia' | 'dark';
export type SplitLayoutChoice = 'balanced' | 'story_wide' | 'story_full';

interface ReadingChapterStoryPanelProps {
  section: ReadingSectionRecord;
  plainPassage?: string;
  paper?: boolean;
  illustration?: string;
  hideIllustrations?: boolean;
  onToggleHideIllustrations?: () => void;
  mobileOutlet?: HTMLDivElement | null;
  onDismissTools?: () => void;
  toolOutlet?: HTMLDivElement | null;
  settingsContent?: React.ReactNode;
  onRevealStory?: () => void;
  vocabCards?: VocabCardRecord[];
  bookAudioUrl?: string | null;
  allBookSections?: ReadonlyArray<
    Pick<ReadingSectionRecord, 'audio_start_sec' | 'audio_end_sec'>
  >;
  characterSections?: ReadingSectionRecord[];
  savedDurationSeconds?: number;
  savedWpm?: number;
  isSubmittedView: boolean;
  fontSize?: 'sm' | 'md' | 'lg';
  layoutMode?: 'split' | 'full';
  splitLayoutChoice?: SplitLayoutChoice;
  onChangeSplitLayoutChoice?: (next: SplitLayoutChoice) => void;
  highlightForEvidenceActive?: boolean;
  highlightedEvidence?: { query: string; nonce: number } | null;
  nonCopyableEvidenceLabels?: boolean;
  evidenceMarks?: readonly LabeledEvidenceMark[];
  allowListeningCloze?: boolean;
  rememberPreferences?: boolean;
  liveTimerRef?: React.MutableRefObject<LiveTimedReadingSnapshot>;
  onQuickSaveGlossaryWord?: (draft: {
    word: string;
    meaning: string;
    exampleSentence: string;
  }) => void;
  onTimedReadingUpdate?: (
    durationSeconds: number,
    wpm: number,
    isFinalized: boolean
  ) => void;
}

const READING_THEME_STORAGE_KEY = 'toeic_reading_theme_v1';

interface ActiveGlossaryPopoverState {
  key: string;
  headword: string;
  gloss: string;
  rawText: string;
  sentence: string;
}

function stripRawMarkupForContext(raw: string): string {
  return String(raw ?? '')
    .replace(/<(?:sup|sub)\b[^>]*>[\s\S]*?<\/(?:sup|sub)>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const ReadingChapterStoryPanel: React.FC<
  ReadingChapterStoryPanelProps
> = ({
  section,
  plainPassage,
  paper = false,
  illustration,
  hideIllustrations = false,
  onToggleHideIllustrations,
  mobileOutlet,
  onDismissTools,
  toolOutlet,
  settingsContent,
  onRevealStory,
  nonCopyableEvidenceLabels = false,
  vocabCards = [],
  bookAudioUrl = null,
  allBookSections,
  characterSections = [],
  savedDurationSeconds = 0,
  savedWpm = 0,
  isSubmittedView,
  fontSize = 'md',
  layoutMode = 'full',
  splitLayoutChoice,
  onChangeSplitLayoutChoice,
  highlightForEvidenceActive = false,
  highlightedEvidence = null,
  evidenceMarks = [],
  allowListeningCloze = false,
  rememberPreferences = true,
  liveTimerRef,
  onQuickSaveGlossaryWord,
  onTimedReadingUpdate,
}) => {
  const toolsId = useId();
  const audioControlsId = useId();
  const [audioControlsOpen, setAudioControlsOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const storyText = useRef<HTMLDivElement>(null);
  const wordCount = Math.max(0, section.word_count ?? 0);
  const storyMarkdown = section.content_markdown?.trim() ?? '';
  const hasStoryContent = Boolean(storyMarkdown || plainPassage);
  const isCharacterIntro = isCharacterOrIntroSection(section);

  const [themeMode, setThemeMode] = useState<ReadingThemeMode>(() => {
    try {
      const saved = localStorage.getItem(READING_THEME_STORAGE_KEY);
      return saved === 'sepia' || saved === 'dark' ? saved : 'light';
    } catch {
      return 'light';
    }
  });
  const changeThemeMode = (next: ReadingThemeMode) => {
    setThemeMode(next);
    if (!rememberPreferences) return;
    try {
      localStorage.setItem(READING_THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const [storyExpanded, setStoryExpanded] = useState(true);
  const [elapsed, setElapsed] = useState<number>(Math.max(0, savedDurationSeconds));
  const [running, setRunning] = useState(false);
  const [finalizedWpm, setFinalizedWpm] = useState<number>(Math.max(0, savedWpm));
  const [finalizedDuration, setFinalizedDuration] = useState<number>(
    Math.max(0, savedDurationSeconds)
  );
  const [timerHint, setTimerHint] = useState<string | null>(null);
  const [zoomedImage, setZoomedImage] = useState<{ url: string; alt: string } | null>(
    null
  );
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [characterDrawerOpen, setCharacterDrawerOpen] = useState(false);
  const [activePopover, setActivePopover] =
    useState<ActiveGlossaryPopoverState | null>(null);
  const [expandedFootnotes, setExpandedFootnotes] = useState<
    Record<number, boolean>
  >({});

  const lastSectionIdRef = useRef<string>(section.id);
  const blockRefs = useRef<Record<number, HTMLElement | null>>({});
  const [activeHighlightIdx, setActiveHighlightIdx] = useState<number | null>(null);
  const [highlightMissNotice, setHighlightMissNotice] = useState<string | null>(null);

  // Audio player state (Teacher-provided MP3 only)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const effectiveAudio = useMemo(
    () => resolveEffectiveSectionAudio(section, bookAudioUrl, allBookSections),
    [section, bookAudioUrl, allBookSections]
  );
  const resolvedAudioUrl = useMemo(
    () => (effectiveAudio ? resolveAudioUrl(effectiveAudio.url) : null),
    [effectiveAudio]
  );
  const initialPlayableAudioUrl = useMemo(
    () => (resolvedAudioUrl ? getInitialPlayableAudioUrl(resolvedAudioUrl) : null),
    [resolvedAudioUrl]
  );
  const initialRecoveryStage = useMemo(() => {
    if (!resolvedAudioUrl || !isGitHubReleaseDownloadUrl(resolvedAudioUrl)) return 0;
    if (!initialPlayableAudioUrl || initialPlayableAudioUrl === resolvedAudioUrl) return 0;
    return initialPlayableAudioUrl === buildSameOriginAudioProxyUrl(resolvedAudioUrl)
      ? 1
      : 2;
  }, [initialPlayableAudioUrl, resolvedAudioUrl]);
  const segStartSec = effectiveAudio?.startSec ?? 0;
  const segEndSec = effectiveAudio?.endSec ?? null;
  const audioPosStorageKey = `toeic_reading_audio_pos:${section.book_id}:${section.id}`;
  const lastAudioSaveMsRef = useRef<number>(0);

  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioFinished, setAudioFinished] = useState(false);
  const [audioCurrentSec, setAudioCurrentSec] = useState(segStartSec);
  const [audioFileDurationSec, setAudioFileDurationSec] = useState(0);
  const [audioRate, setAudioRate] = useState<number>(1);
  const [audioError, setAudioError] = useState<string>('');
  const [activeAudioSrc, setActiveAudioSrc] = useState<string | null>(
    initialPlayableAudioUrl
  );
  const [recoveringAudio, setRecoveringAudio] = useState(false);
  const pendingSeekSecRef = useRef<number | null>(null);
  const prevResolvedAudioUrlRef = useRef<string | null>(resolvedAudioUrl);
  const recoveryStageRef = useRef<number>(initialRecoveryStage);
  const recoveryObjectUrlRef = useRef<string | null>(null);
  const autoPlayAfterRecoverRef = useRef<boolean>(false);

  const revokeRecoveryObjectUrl = () => {
    if (recoveryObjectUrlRef.current) {
      try {
        URL.revokeObjectURL(recoveryObjectUrlRef.current);
      } catch {
        // ignore
      }
      recoveryObjectUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokeRecoveryObjectUrl();
    };
  }, []);

  const applyAudioSeekSafely = (el: HTMLAudioElement, targetSec: number) => {
    const safeSec = Math.max(0, targetSec);
    if (el.readyState >= 1) {
      try {
        el.currentTime = safeSec;
        pendingSeekSecRef.current = null;
        return;
      } catch {
        // Defer seek if browser rejects setting currentTime during buffering
      }
    }
    pendingSeekSecRef.current = safeSec;
  };

  const tryRecoverChapterAudio = async (autoPlay: boolean): Promise<boolean> => {
    const maxStage =
      resolvedAudioUrl && isGitHubReleaseDownloadUrl(resolvedAudioUrl) ? 3 : 2;
    if (!resolvedAudioUrl || recoveryStageRef.current >= maxStage) {
      return false;
    }
    setRecoveringAudio(true);
    setAudioError('');
    try {
      const recovered = await recoverPlayableAudioSrc(
        resolvedAudioUrl,
        recoveryStageRef.current
      );
      if (!recovered) {
        recoveryStageRef.current = maxStage;
        return false;
      }
      recoveryStageRef.current = recovered.stage;
      revokeRecoveryObjectUrl();
      if (recovered.isObjectUrl) {
        recoveryObjectUrlRef.current = recovered.src;
      }
      autoPlayAfterRecoverRef.current = autoPlay;
      setActiveAudioSrc(recovered.src);
      return true;
    } finally {
      setRecoveringAudio(false);
    }
  };

  const persistAudioPos = (sec: number) => {
    if (!rememberPreferences) return;
    try {
      window.localStorage.setItem(audioPosStorageKey, String(Math.floor(sec)));
    } catch {
      // ignore storage errors
    }
  };

  const clearSavedAudioPos = () => {
    if (!rememberPreferences) return;
    try {
      window.localStorage.removeItem(audioPosStorageKey);
    } catch {
      // ignore storage errors
    }
  };

  const readSavedAudioPos = (maxEnd: number): number | null => {
    if (!rememberPreferences) return null;
    try {
      const raw = window.localStorage.getItem(audioPosStorageKey);
      if (!raw) return null;
      const num = Number(raw);
      if (!Number.isFinite(num)) return null;
      if (num > segStartSec + 2 && (maxEnd <= segStartSec || num < maxEnd - 2)) {
        return num;
      }
      return null;
    } catch {
      return null;
    }
  };

  // Reload audio element ONLY when the actual audio URL changes (avoids aborting playback on same-file chapter seeks)
  useEffect(() => {
    setAudioPlaying(false);
    setAudioFinished(false);
    setAudioError('');
    pendingSeekSecRef.current = segStartSec > 0 ? segStartSec : null;
    if (prevResolvedAudioUrlRef.current !== resolvedAudioUrl) {
      prevResolvedAudioUrlRef.current = resolvedAudioUrl;
      revokeRecoveryObjectUrl();
      recoveryStageRef.current = initialRecoveryStage;
      autoPlayAfterRecoverRef.current = false;
      setRecoveringAudio(false);
      setActiveAudioSrc(initialPlayableAudioUrl);
      setAudioFileDurationSec(0);
      setAudioCurrentSec(segStartSec);
      if (audioRef.current) {
        audioRef.current.pause();
        try {
          audioRef.current.load();
        } catch {
          // ignore
        }
      }
    }
  }, [initialPlayableAudioUrl, initialRecoveryStage, resolvedAudioUrl, segStartSec]);

  // Sync timer & popover reset whenever section changes
  useEffect(() => {
    if (lastSectionIdRef.current !== section.id) {
      lastSectionIdRef.current = section.id;
      setRunning(false);
      setTimerHint(null);
      setElapsed(Math.max(0, savedDurationSeconds));
      setFinalizedDuration(Math.max(0, savedDurationSeconds));
      setFinalizedWpm(Math.max(0, savedWpm));
      setStoryExpanded(true);
      setActivePopover(null);
      setExpandedFootnotes({});
      setActiveHighlightIdx(null);
      setHighlightMissNotice(null);
      setAudioPlaying(false);
      setAudioFinished(false);
      const savedPos = readSavedAudioPos(segEndSec ?? 0);
      const initSec = savedPos ?? segStartSec;
      setAudioCurrentSec(initSec);
      setAudioError('');
      if (audioRef.current) {
        audioRef.current.pause();
        applyAudioSeekSafely(audioRef.current, initSec);
      }
    } else if (savedWpm > 0 && finalizedWpm === 0 && !running) {
      setFinalizedWpm(savedWpm);
      setFinalizedDuration(Math.max(0, savedDurationSeconds));
      setElapsed(Math.max(0, savedDurationSeconds));
    }
  }, [section.id, savedDurationSeconds, savedWpm, finalizedWpm, running, segStartSec, segEndSec]);

  // Expand story automatically when student triggers evidence highlighting
  useEffect(() => {
    if (highlightForEvidenceActive && !storyExpanded) {
      setStoryExpanded(true);
    }
  }, [highlightForEvidenceActive, storyExpanded]);

  // 1-second stopwatch tick while running
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  // Keep parent live ref synchronized
  useEffect(() => {
    if (liveTimerRef) {
      liveTimerRef.current = {
        elapsedSeconds: elapsed,
        running,
        finalized: finalizedWpm > 0,
      };
    }
  }, [elapsed, running, finalizedWpm, liveTimerRef]);

  // The zoom dialog handles its own Escape via the shared modal stack.
  useEffect(() => {
    if (zoomedImage || (!activePopover && !characterDrawerOpen)) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activePopover) setActivePopover(null);
        else if (characterDrawerOpen) setCharacterDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomedImage, activePopover, characterDrawerOpen]);

  // Lock background scroll cleanly while Character Drawer or Zoom Lightbox is open
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!characterDrawerOpen && !zoomedImage) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [characterDrawerOpen, zoomedImage]);

  // Dismiss popover on outside click
  useEffect(() => {
    if (!activePopover) return;
    const onDocClick = () => setActivePopover(null);
    window.addEventListener('click', onDocClick);
    return () => window.removeEventListener('click', onDocClick);
  }, [activePopover]);

  const blocks = useMemo(
    () => plainPassage
      ? plainPassage.split(/\n\s*\n/).map(text => ({ kind: 'paragraph' as const, text }))
      : storyMarkdown ? parseReadingStoryBlocks(storyMarkdown) : [],
    [plainPassage, storyMarkdown]
  );

  const storyPrefix = useId();
  const idForJump = useCallback((index: number) => `${storyPrefix}-story-${index}`, [storyPrefix]);
  const storyJumps = useMemo(() => getStoryJumps(blocks), [blocks]);
  const jumpIndexes = useMemo(() => new Set(storyJumps.map(jump => jump.index)), [storyJumps]);
  const jumpProps = (index: number) => jumpIndexes.has(index) ? { id: idForJump(index), tabIndex: -1 } : {};

  const blockFootnoteMaps = useMemo(
    () => buildParagraphFootnoteMaps(blocks),
    [blocks]
  );

  // Two-way Jump-to-Evidence: locate and highlight paragraph matching query
  useEffect(() => {
    if (!highlightedEvidence?.query?.trim()) return;
    setStoryExpanded(true);
    const hitIdx = findEvidenceBlockIndex(blocks, highlightedEvidence.query);
    if (hitIdx !== null) {
      setHighlightMissNotice(null);
      setActiveHighlightIdx(hitIdx);
      const scrollTimer = window.setTimeout(() => {
        blockRefs.current[hitIdx]?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 60);
      const clearTimer = window.setTimeout(() => {
        setActiveHighlightIdx((cur) => (cur === hitIdx ? null : cur));
      }, 3400);
      return () => {
        window.clearTimeout(scrollTimer);
        window.clearTimeout(clearTimer);
      };
    }
    setActiveHighlightIdx(null);
    setHighlightMissNotice(
      'Không tìm thấy câu trích dẫn khớp trực tiếp trong chương này.'
    );
    const missTimer = window.setTimeout(() => setHighlightMissNotice(null), 3000);
    return () => window.clearTimeout(missTimer);
  }, [highlightedEvidence, blocks]);

  const effectiveSegmentEnd =
    segEndSec ?? (audioFileDurationSec > segStartSec ? audioFileDurationSec : 0);
  const segmentLength = Math.max(0, effectiveSegmentEnd - segStartSec);
  const chapterElapsedSec = Math.max(
    0,
    Math.min(
      segmentLength > 0 ? segmentLength : Number.MAX_SAFE_INTEGER,
      audioCurrentSec - segStartSec
    )
  );

  const togglePlayChapterAudio = async () => {
    const el = audioRef.current;
    if (!el || !resolvedAudioUrl) return;
    setAudioError('');
    if (audioPlaying) {
      el.pause();
      setAudioPlaying(false);
      persistAudioPos(el.currentTime);
      return;
    }
    try {
      if (el.error) {
        el.load();
      }
      if (
        audioFinished ||
        el.currentTime < segStartSec ||
        (effectiveSegmentEnd > segStartSec && el.currentTime >= effectiveSegmentEnd - 0.3)
      ) {
        applyAudioSeekSafely(el, segStartSec);
        setAudioCurrentSec(segStartSec);
      }
      setAudioFinished(false);
      el.playbackRate = audioRate;
      await el.play();
      if (pendingSeekSecRef.current !== null && el.readyState >= 1) {
        applyAudioSeekSafely(el, pendingSeekSecRef.current);
      }
      setAudioPlaying(true);
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      if (errName !== 'NotAllowedError' && recoveryStageRef.current < 2) {
        const switched = await tryRecoverChapterAudio(true);
        if (switched) {
          return;
        }
      }
      setAudioError(
        errName === 'NotAllowedError'
          ? 'Trình duyệt đang chặn phát tự động. Em hãy bấm lại nút "Nghe truyện".'
          : 'Không thể phát trực tiếp audio này. Hãy bấm "Thử lại" hoặc báo Thầy/Cô kiểm tra lại nguồn audio.'
      );
      setAudioPlaying(false);
    }
  };

  const rewindAudio5s = () => {
    const el = audioRef.current;
    if (!el) return;
    const next = Math.max(segStartSec, el.currentTime - 5);
    el.currentTime = next;
    setAudioCurrentSec(next);
    setAudioFinished(false);
    persistAudioPos(next);
  };

  const forwardAudio5s = () => {
    const el = audioRef.current;
    if (!el) return;
    const maxBound =
      effectiveSegmentEnd > segStartSec
        ? effectiveSegmentEnd
        : Number.MAX_SAFE_INTEGER;
    const next = Math.min(maxBound, Math.max(segStartSec, el.currentTime + 5));
    el.currentTime = next;
    setAudioCurrentSec(next);
    if (effectiveSegmentEnd > segStartSec && next >= effectiveSegmentEnd - 0.2) {
      el.pause();
      setAudioPlaying(false);
      setAudioFinished(true);
      clearSavedAudioPos();
    } else {
      persistAudioPos(next);
    }
  };

  const changeAudioRate = (nextRate: number) => {
    setAudioRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  if (!hasStoryContent && wordCount <= 0 && !resolvedAudioUrl) {
    return null;
  }

  const handleFinishReading = () => {
    if (elapsed < MIN_TIMED_READING_SECONDS) {
      setTimerHint(
        `Hãy đọc ít nhất ${MIN_TIMED_READING_SECONDS} giây trước khi bấm Đã đọc xong để tính WPM chính xác.`
      );
      return;
    }
    const wpm = calculateReadingWpm(wordCount, elapsed);
    setRunning(false);
    setTimerHint(null);
    setFinalizedWpm(wpm);
    setFinalizedDuration(elapsed);
    onTimedReadingUpdate?.(elapsed, wpm, true);
  };

  const handleRestartTimer = () => {
    setRunning(true);
    setElapsed(0);
    setFinalizedWpm(0);
    setFinalizedDuration(0);
    setTimerHint(null);
  };

  const textSizeClass =
    fontSize === 'sm'
      ? 'text-[15.5px] leading-[1.72]'
      : fontSize === 'lg'
        ? 'text-[19px] leading-[1.82]'
        : 'text-[17px] leading-[1.78]';

  const firstIllustration = blocks.findIndex(block => block.kind === 'image');
  const isBook = paper;
  // Theme styles
  const themeCardClass =
    themeMode === 'sepia'
      ? 'bg-[#FBF6EC] border-[#E4D7BE]'
      : themeMode === 'dark'
        ? 'bg-[#181A20] border-fc-muted [--fc-focus:var(--fc-study-surface)]'
        : 'bg-white border-fc-divider';
  const themeHeaderClass =
    themeMode === 'sepia'
      ? 'bg-[#F3E9D6] border-[#E4D7BE]'
      : themeMode === 'dark'
        ? 'bg-[#21242D] border-fc-muted'
        : 'bg-fc-workspace border-fc-divider';
  const themeProseClass =
    themeMode === 'sepia'
      ? 'text-[#2B2118]'
      : themeMode === 'dark'
        ? 'text-fc-disabled'
        : 'text-fc-text';
  const themeHeadingClass =
    themeMode === 'sepia'
      ? 'text-[#1F160E]'
      : themeMode === 'dark'
        ? 'text-white'
        : 'text-fc-text';

  const renderEvidenceText = (text: string): React.ReactNode => {
    if (evidenceMarks.length > 0 && text.trim().length > 0) {
      const splitPieces = splitTextWithLabeledMarks(text, evidenceMarks);
      if (splitPieces.some((p) => Boolean(p.mark))) {
        return (
          <>
            {splitPieces.map((piece, pIdx) => {
              if (!piece.mark) {
                return <React.Fragment key={pIdx}>{piece.text}</React.Fragment>;
              }
              const style = getEvidenceColorClasses(
                piece.mark.questionLabel,
                piece.mark.color
              );
              return (
                <mark
                  key={pIdx}
                  className={style.markClass}
                  title={`Bằng chứng cho ${piece.mark.questionLabel}`}
                >
                  <span
                    data-evidence-label={nonCopyableEvidenceLabels ? piece.mark.questionLabel : undefined}
                    aria-hidden={nonCopyableEvidenceLabels || undefined}
                    className={`inline-flex items-center px-1.5 py-0 mr-1 rounded text-xs font-extrabold leading-tight align-baseline select-none ${nonCopyableEvidenceLabels ? 'before:content-[attr(data-evidence-label)]' : ''} ${style.badgeClass}`}
                  >
                    {nonCopyableEvidenceLabels ? null : piece.mark.questionLabel}
                  </span>
                  {piece.text}
                </mark>
              );
            })}
          </>
        );
      }
    }
    return text;
  };

  const renderRichTokens = (
    rawText: string,
    blockKey: string,
    footnoteMap: Map<string, StoryFootnoteItem>
  ): React.ReactNode => {
    const baseTokens = parseStoryInlineTokens(rawText);
    const segments = attachGlossaryTermsToTokens(baseTokens, footnoteMap);
    const contextSentence = stripRawMarkupForContext(rawText);

    return segments.map((seg, idx) => {
      if (seg.kind === 'glossary_term') {
        const popKey = `${blockKey}-g-${idx}`;
        const isOpen = activePopover?.key === popKey;
        const wordSpan = (
          <span
            className={`border-b-2 border-dotted cursor-pointer transition-colors ${
              themeMode === 'dark'
                ? 'border-fc-primary hover:bg-fc-pressed/50'
                : 'border-fc-primary hover:bg-fc-selected/90'
            } ${
              seg.styleVariant === 'strong'
                ? 'font-bold'
                : seg.styleVariant === 'em'
                  ? 'italic'
                  : seg.styleVariant === 'u'
                    ? 'underline underline-offset-4'
                    : ''
            } rounded-xs px-0.5`}
          >
            {seg.displayWord}
            <sup className="ml-0.5 inline-flex items-center px-1 rounded bg-fc-selected text-xs font-extrabold text-fc-pressed leading-tight align-super select-none">
              {seg.marker}
            </sup>
          </span>
        );

        return (
          <span key={idx} className="relative inline-block">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActivePopover((prev) =>
                  prev?.key === popKey
                    ? null
                    : {
                        key: popKey,
                        headword: seg.headword,
                        gloss: seg.gloss,
                        rawText: seg.rawFootnoteText,
                        sentence: contextSentence,
                      }
                );
              }}
              className="inline text-left font-inherit focus:outline-none"
              title="Bấm xem nghĩa từ & lưu Flashcard"
            >
              {wordSpan}
            </button>

            {isOpen && activePopover ? (
              <span
                role="dialog"
                aria-label={`Chú thích từ ${activePopover.headword}`}
                onClick={(e) => e.stopPropagation()}
                className="select-none absolute left-0 top-full mt-1.5 z-40 w-72 sm:w-80 rounded-2xl bg-white text-fc-text border-2 border-fc-selected-border shadow-xl p-3.5 space-y-2.5 text-left font-normal"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-extrabold text-fc-pressed">
                      {activePopover.headword}
                    </div>
                    <p className="text-xs text-fc-text leading-relaxed mt-0.5">
                      {activePopover.gloss || 'Từ vựng đánh dấu trong truyện'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActivePopover(null)}
                    className="p-1 rounded-lg text-fc-muted hover:bg-fc-workspace hover:text-fc-text"
                    aria-label="Đóng chú thích"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-fc-divider">
                  <button
                    type="button"
                    onClick={() =>
                      void speakEnglishWord(activePopover.headword || seg.displayWord)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-fc-workspace hover:bg-fc-divider text-xs font-bold text-fc-text"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-fc-primary" />
                    <span>Phát âm</span>
                  </button>

                  {onQuickSaveGlossaryWord ? (
                    <button
                      type="button"
                      onClick={() => {
                        const chosen = activePopover;
                        setActivePopover(null);
                        onQuickSaveGlossaryWord({
                          word: chosen.headword || seg.displayWord,
                          meaning: chosen.gloss || chosen.rawText,
                          exampleSentence: chosen.sentence,
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-fc-primary hover:bg-fc-hover text-xs font-bold text-white"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Lưu Flashcard</span>
                    </button>
                  ) : null}
                </div>
              </span>
            ) : null}
          </span>
        );
      }

      if (seg.kind === 'strong') {
        return (
          <strong key={idx} className="font-bold">
            {seg.text}
          </strong>
        );
      }
      if (seg.kind === 'em') {
        return (
          <em key={idx} className="italic">
            {seg.text}
          </em>
        );
      }
      if (seg.kind === 'u') {
        return (
          <u key={idx} className="decoration-2 decoration-fc-primary underline-offset-4">
            {seg.text}
          </u>
        );
      }
      if (seg.kind === 'sup') {
        return (
          <sup
            key={idx}
            className="ml-0.5 mr-0.5 inline-flex items-center px-1 rounded bg-fc-selected border border-fc-selected-border/80 text-xs font-extrabold text-fc-hover leading-tight align-super select-none"
          >
            {seg.text}
          </sup>
        );
      }
      if (seg.kind === 'sub') {
        return (
          <sub key={idx} className="text-xs align-sub select-none">
            {seg.text}
          </sub>
        );
      }
      if (seg.kind === 'br') {
        return <br key={idx} />;
      }
      return <React.Fragment key={idx}>{renderEvidenceText(seg.text)}</React.Fragment>;
    });
  };

  const hasSectionImages = Boolean(illustration) || blocks.some((blk) => blk.kind === 'image');
  const themePicker = (
    <div className="inline-flex items-center gap-0.5 bg-white/80 p-0.5 rounded-lg border border-fc-divider">
      <button
        type="button"
        aria-pressed={themeMode === 'light'}
        onClick={() => changeThemeMode('light')}
        className={`px-2 py-0.5 rounded text-xs font-bold inline-flex items-center gap-1 ${
          themeMode === 'light'
            ? 'bg-fc-primary text-white'
            : 'text-fc-muted hover:text-fc-text'
        }`}
        title="Nền sáng"
      >
        <Sun className="w-3 h-3" />
        <span className="hidden sm:inline">Sáng</span>
      </button>
      <button
        type="button"
        aria-pressed={themeMode === 'sepia'}
        onClick={() => changeThemeMode('sepia')}
        className={`px-2 py-0.5 rounded text-xs font-bold ${
          themeMode === 'sepia'
            ? 'bg-fc-pending text-white'
            : 'text-fc-pending/80 hover:text-fc-pending'
        }`}
        title="Giấy kem dịu mắt"
      >
        Sepia
      </button>
      <button
        type="button"
        aria-pressed={themeMode === 'dark'}
        onClick={() => changeThemeMode('dark')}
        className={`px-2 py-0.5 rounded text-xs font-bold inline-flex items-center gap-1 ${
          themeMode === 'dark'
            ? 'bg-fc-rail text-white'
            : 'text-fc-muted hover:text-fc-text'
        }`}
        title="Nền tối đọc ban đêm"
      >
        <Moon className="w-3 h-3" />
        <span className="hidden sm:inline">Tối</span>
      </button>
    </div>
  );
  const paperControls = isBook ? (
    <>
      {resolvedAudioUrl && (
        <button type="button" className="edition-hear"
          aria-controls={audioControlsId}
          onClick={() => {
            onRevealStory?.();
            setAudioControlsOpen(true);
            void togglePlayChapterAudio();
          }}>
          <span>{audioPlaying ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}</span>
          {audioPlaying ? 'Tạm dừng' : 'Nghe chương'}
        </button>
      )}
      {hasSectionImages && onToggleHideIllustrations && (
        <button
          type="button"
          data-testid="reading-toggle-images-btn"
          aria-pressed={hideIllustrations}
          onClick={onToggleHideIllustrations}
          className="edition-img-toggle"
          title={hideIllustrations ? 'Hiện lại hình minh họa' : 'Ẩn hình minh họa để tập trung đọc chữ'}
        >
          {hideIllustrations ? <ImageIcon className="size-4 shrink-0" aria-hidden /> : <ImageOff className="size-4 shrink-0" aria-hidden />}
          <span className="hidden lg:inline">{hideIllustrations ? 'Hiện hình' : 'Ẩn hình'}</span>
        </button>
      )}
      <button type="button" className="edition-tools-toggle" aria-label="Tùy chỉnh bài đọc"
        aria-expanded={toolsOpen} aria-controls={toolsId}
        onClick={() => { onRevealStory?.(); setToolsOpen(open => !open); }}><span aria-hidden="true">Aa</span><span className="hidden lg:inline">Cỡ chữ</span></button>
      {onChangeSplitLayoutChoice && (
        <button type="button" className="edition-wide-toggle" aria-pressed={splitLayoutChoice === 'story_full'}
          onClick={() => {
            onRevealStory?.();
            onChangeSplitLayoutChoice(splitLayoutChoice === 'story_full' ? 'balanced' : 'story_full');
          }}>{splitLayoutChoice === 'story_full' ? 'Hai cột' : 'Đọc rộng'}</button>
      )}
    </>
  ) : null;
  return (
    <div
      data-testid="reading-chapter-story-panel"
      data-edition={isBook ? themeMode : undefined}
      data-type-size={isBook ? fontSize : undefined}
      className={`border-2 rounded-2xl overflow-hidden shadow-2xs transition-colors ${themeCardClass}`}
    >
      {isBook && mobileOutlet && createPortal(
        <>
          {themePicker}
          {hasSectionImages && onToggleHideIllustrations && (
            <button type="button" aria-pressed={hideIllustrations} onClick={onToggleHideIllustrations}>
              {hideIllustrations ? <ImageIcon className="size-4" /> : <ImageOff className="size-4" />}
              {hideIllustrations ? 'Hiện hình minh họa' : 'Ẩn hình minh họa'}
            </button>
          )}
          {resolvedAudioUrl && (
            <button type="button" onClick={() => {
              onDismissTools?.();
              onRevealStory?.();
              setAudioControlsOpen(true);
              void togglePlayChapterAudio();
            }}>
              {audioPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
              {audioPlaying ? 'Tạm dừng' : 'Nghe chương'}
            </button>
          )}
          <button type="button" onClick={() => {
            onDismissTools?.();
            onRevealStory?.();
            setToolsOpen(true);
            requestAnimationFrame(() => document.getElementById(toolsId)?.scrollIntoView({ block: 'center' }));
          }}>
            <BookOpen className="size-4" /> Mở công cụ trong bài đọc
          </button>
        </>, mobileOutlet)}
      {paperControls && (toolOutlet ? createPortal(paperControls, toolOutlet) : null)}
      {isBook && hasStoryContent && !storyExpanded && (
        <button type="button" onClick={() => setStoryExpanded(true)}>Mở bài đọc</button>
      )}
      <div
        id={toolsId}
        hidden={isBook && !toolsOpen && !running && !elapsed && !finalizedWpm}
        className={`px-4 sm:px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2.5 ${themeHeaderClass}`}
      >
        <div hidden={isBook && !toolsOpen} className="flex flex-wrap items-center gap-2">
          {isBook && storyJumps.length > 1 && storyExpanded && <ReadingStoryContents key={section.id}
            jumps={storyJumps} storyRoot={storyText} idForJump={idForJump} theme={themeMode} compact />}
          {settingsContent}
          {isBook && wordCount > 0 && <span className={`text-xs ${themeHeadingClass}`}>{wordCount.toLocaleString('vi-VN')} từ</span>}
          {!isBook && <>
          <span
            className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold ${themeHeadingClass}`}
          >
            <BookOpen className="w-4 h-4 text-fc-primary" />
            <span>Bài đọc</span>
          </span>

          {wordCount > 0 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-selected border border-fc-selected-border text-xs font-bold text-fc-pressed tabular-nums">
              <FileText className="w-3 h-3" />
              <span>{wordCount.toLocaleString('vi-VN')} từ</span>
            </span>
          ) : null}

          </>}
          {characterSections.length > 0 && !(isCharacterIntro && layoutMode === 'full') ? (
            <button
              type="button"
              onClick={() => setCharacterDrawerOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-fc-selected-border hover:bg-fc-selected text-xs font-bold text-fc-hover"
              title="Mở nhanh trang Giới thiệu nhân vật"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Nhân vật</span>
            </button>
          ) : null}

          {themePicker}

          {onChangeSplitLayoutChoice && splitLayoutChoice ? (
            <div className="hidden lg:inline-flex items-center gap-0.5 bg-white/80 p-0.5 rounded-lg border border-fc-divider">
              <button
                type="button"
                aria-pressed={splitLayoutChoice === 'balanced'}
                onClick={() => onChangeSplitLayoutChoice('balanced')}
                className={`px-2 py-0.5 rounded text-xs font-bold inline-flex items-center gap-1 ${
                  splitLayoutChoice === 'balanced'
                    ? 'bg-fc-primary text-white'
                    : 'text-fc-muted hover:text-fc-text'
                }`}
                title="Chia đều 50/50"
              >
                <Columns2 className="w-3 h-3" />
                <span>50/50</span>
              </button>
              <button
                type="button"
                aria-pressed={splitLayoutChoice === 'story_wide'}
                onClick={() => onChangeSplitLayoutChoice('story_wide')}
                className={`px-2 py-0.5 rounded text-xs font-bold ${
                  splitLayoutChoice === 'story_wide'
                    ? 'bg-fc-primary text-white'
                    : 'text-fc-muted hover:text-fc-text'
                }`}
                title="Ưu tiên khung truyện 65%"
              >
                65/35
              </button>
              <button
                type="button"
                aria-pressed={splitLayoutChoice === 'story_full'}
                onClick={() => onChangeSplitLayoutChoice('story_full')}
                className={`px-2 py-0.5 rounded text-xs font-bold inline-flex items-center gap-1 ${
                  splitLayoutChoice === 'story_full'
                    ? 'bg-fc-primary text-white'
                    : 'text-fc-muted hover:text-fc-text'
                }`}
                title="Đọc toàn màn hình trước khi làm bài"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Đọc rộng</span>
              </button>
            </div>
          ) : null}

          {hasStoryContent ? (
            <button
              type="button"
              aria-expanded={storyExpanded}
              aria-label={storyExpanded ? 'Thu gọn bài đọc' : 'Mở bài đọc'}
              onClick={() => setStoryExpanded((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-fc-divider hover:bg-fc-workspace text-xs font-bold text-fc-text"
            >
              {storyExpanded ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Thu gọn</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Mở bài đọc</span>
                </>
              )}
            </button>
          ) : null}
        </div>

        {/* Timed Reading Controls */}
        {wordCount > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {finalizedWpm > 0 ? (
              <div className="inline-flex flex-wrap items-center gap-2">
                <span
                  data-testid="timed-reading-wpm-badge"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-fc-success-bg border border-fc-success/30 text-xs font-extrabold text-fc-success-ink tabular-nums"
                >
                  <Gauge className="w-3.5 h-3.5" />
                  <span>
                    {finalizedWpm} WPM · {formatReadingDuration(finalizedDuration)}
                  </span>
                </span>
                {!isSubmittedView ? (
                  <button
                    type="button"
                    onClick={handleRestartTimer}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-fc-divider hover:bg-fc-workspace text-xs font-bold text-fc-muted"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Đo lại</span>
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="inline-flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center justify-center gap-1 min-w-[74px] px-2.5 py-1 rounded-lg bg-white border border-fc-divider text-xs font-extrabold text-fc-text tabular-nums shrink-0">
                  <Clock
                    className={`w-3.5 h-3.5 shrink-0 ${
                      running ? 'text-fc-primary' : 'text-fc-muted'
                    }`}
                  />
                  <span>{formatStopwatchClock(elapsed)}</span>
                </span>

                {!running ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTimerHint(null);
                      setRunning(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fc-primary hover:bg-fc-hover text-white text-xs font-bold shadow-2xs"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{elapsed > 0 ? 'Đọc tiếp' : 'Bấm giờ đọc'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRunning(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fc-pending-bg hover:bg-fc-mark border border-fc-pending/30 text-fc-pending text-xs font-bold"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Tạm dừng</span>
                  </button>
                )}

                {running || elapsed > 0 ? (
                  <button
                    type="button"
                    onClick={handleFinishReading}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fc-success hover:bg-fc-success-ink text-white text-xs font-extrabold shadow-2xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Đã đọc xong</span>
                  </button>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </div>

      {/* Teacher-provided MP3 Audio Player (Pinned Dock + segment clamping) */}
      {resolvedAudioUrl ? (
        <div
          data-testid="reading-chapter-audio-player"
          id={audioControlsId}
          hidden={isBook && !audioControlsOpen}
          className="px-4 py-2.5 bg-fc-selected/95 border-b border-fc-selected-border flex flex-wrap items-center gap-2.5 shadow-2xs"
        >
          <audio
            key={activeAudioSrc ?? 'empty'}
            ref={audioRef}
            src={activeAudioSrc ?? undefined}
            preload="metadata"
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              setAudioError('');
              const fileDur = Number.isFinite(el.duration) ? el.duration : 0;
              if (fileDur > 0) {
                setAudioFileDurationSec(fileDur);
              }
              const saved = readSavedAudioPos(segEndSec ?? fileDur);
              const startTarget = pendingSeekSecRef.current ?? saved ?? segStartSec;
              pendingSeekSecRef.current = null;
              if (startTarget > 0 && Math.abs(el.currentTime - startTarget) > 0.5) {
                try {
                  el.currentTime = startTarget;
                  setAudioCurrentSec(startTarget);
                } catch {
                  pendingSeekSecRef.current = startTarget;
                }
              }
            }}
            onCanPlay={(e) => {
              const el = e.currentTarget;
              if (pendingSeekSecRef.current !== null && el.readyState >= 1) {
                applyAudioSeekSafely(el, pendingSeekSecRef.current);
              }
              if (autoPlayAfterRecoverRef.current) {
                autoPlayAfterRecoverRef.current = false;
                el.playbackRate = audioRate;
                void el
                  .play()
                  .then(() => setAudioPlaying(true))
                  .catch(() => setAudioPlaying(false));
              }
            }}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              const cur = el.currentTime;
              setAudioCurrentSec((prev) =>
                Math.abs(cur - prev) >= 0.25 ? cur : prev
              );
              const now = Date.now();
              if (now - lastAudioSaveMsRef.current >= 2000) {
                lastAudioSaveMsRef.current = now;
                persistAudioPos(el.currentTime);
              }
              if (segEndSec !== null && el.currentTime >= segEndSec) {
                el.pause();
                el.currentTime = segEndSec;
                setAudioCurrentSec(segEndSec);
                setAudioPlaying(false);
                setAudioFinished(true);
                clearSavedAudioPos();
              }
            }}
            onEnded={() => {
              setAudioPlaying(false);
              setAudioFinished(true);
              clearSavedAudioPos();
            }}
            onError={(e) => {
              if (recoveryStageRef.current < 2) {
                void tryRecoverChapterAudio(audioPlaying || autoPlayAfterRecoverRef.current).then(
                  (switched) => {
                    if (!switched) {
                      setAudioError(
                        'Không thể phát trực tiếp audio này. Hãy bấm "Thử lại" hoặc báo Thầy/Cô kiểm tra lại nguồn audio.'
                      );
                      setAudioPlaying(false);
                    }
                  }
                );
                return;
              }
              const code = e.currentTarget.error?.code;
              const detail =
                code === 2
                  ? 'Lỗi mạng khi tải luồng audio'
                  : code === 3
                    ? 'Lỗi giải mã âm thanh'
                    : code === 4
                      ? 'Trình duyệt chưa phát được luồng audio này'
                      : 'Không thể phát audio từ nguồn đã cài';
              setAudioError(`${detail}. Hãy bấm "Thử lại" hoặc báo Thầy/Cô kiểm tra nguồn MP3.`);
              setAudioPlaying(false);
            }}
          />

          {!isBook && <button
            type="button"
            onClick={() => void togglePlayChapterAudio()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-fc-primary hover:bg-fc-hover text-white text-xs font-extrabold shadow-2xs shrink-0"
          >
            {audioPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>Tạm dừng</span>
              </>
            ) : audioFinished ? (
              <>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Nghe lại chương này</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5" />
                <span>Nghe truyện</span>
              </>
            )}
          </button>}
          <button
            type="button"
            onClick={rewindAudio5s}
            className="px-2 py-1 rounded-lg bg-white border border-fc-selected-border hover:bg-fc-selected text-xs font-bold text-fc-pressed shrink-0"
            title="Tua lùi 5 giây"
          >
            -5s
          </button>
          <button
            type="button"
            onClick={forwardAudio5s}
            className="px-2 py-1 rounded-lg bg-white border border-fc-selected-border hover:bg-fc-selected text-xs font-bold text-fc-pressed shrink-0"
            title="Tua tiến 5 giây"
          >
            +5s
          </button>

          <div className="flex items-center gap-2 flex-1 basis-[200px] min-w-0">
            <input
              type="range"
              min={0}
              max={Math.max(1, segmentLength || Math.round(audioFileDurationSec) || 1)}
              step={1}
              value={Math.floor(chapterElapsedSec)}
              onChange={(e) => {
                const offset = Number(e.target.value);
                const target = segStartSec + offset;
                if (audioRef.current) {
                  audioRef.current.currentTime = target;
                }
                setAudioCurrentSec(target);
              }}
              aria-label="Thanh tua audio chương truyện"
              className="w-full min-w-0 flex-1 accent-fc-primary cursor-pointer"
            />
            <span className="text-xs font-bold text-fc-pressed tabular-nums whitespace-nowrap min-w-[84px] text-right shrink-0">
              {formatAudioTimestamp(chapterElapsedSec)}
              {segmentLength > 0 ? ` / ${formatAudioTimestamp(segmentLength)}` : ''}
            </span>
          </div>

          {isBook ? (
            <select aria-label="Tốc độ nghe" className="edition-rate"
              value={audioRate} onChange={event => changeAudioRate(Number(event.target.value))}>
              {[0.75, 0.9, 1, 1.15].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
            </select>
          ) : (
          <div className="inline-flex items-center gap-0.5 bg-white p-0.5 rounded-lg border border-fc-selected-border shrink-0">
            {[0.75, 0.9, 1, 1.15].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => changeAudioRate(r)}
                className={`px-1.5 py-0.5 rounded text-xs font-extrabold tabular-nums ${
                  audioRate === r
                    ? 'bg-fc-primary text-white'
                    : 'text-fc-pressed hover:bg-fc-selected'
                }`}
              >
                {r}x
              </button>
            ))}
          </div>

          )}
          {segEndSec !== null ? (
            <span className="text-xs font-bold text-fc-hover bg-white px-2 py-0.5 rounded-full border border-fc-selected-border tabular-nums">
              Mốc {formatAudioTimestamp(segStartSec)}–{formatAudioTimestamp(segEndSec)}
            </span>
          ) : null}

          {recoveringAudio ? (
            <div className="w-full text-xs font-semibold text-fc-hover">
              Đang tối ưu luồng phát audio để nghe trực tiếp...
            </div>
          ) : audioError ? (
            <div className="w-full space-y-2 pt-1 text-xs font-semibold text-fc-error">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{audioError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setAudioError('');
                    revokeRecoveryObjectUrl();
                    recoveryStageRef.current = 0;
                    setActiveAudioSrc(resolvedAudioUrl);
                    void tryRecoverChapterAudio(true).then((switched) => {
                      if (!switched) {
                        if (audioRef.current) {
                          audioRef.current.load();
                        }
                        void togglePlayChapterAudio();
                      }
                    });
                  }}
                  className="px-2.5 py-1 rounded bg-fc-primary text-white hover:bg-fc-hover font-bold shrink-0"
                >
                  Thử lại
                </button>
              </div>
              {activeAudioSrc ? (
                <audio
                  src={activeAudioSrc}
                  controls
                  controlsList="nodownload"
                  preload="metadata"
                  className="w-full h-8"
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {timerHint ? (
        <div className="px-4 py-2 bg-fc-pending-bg border-b border-fc-pending/30 text-xs font-semibold text-fc-pending">
          {timerHint}
        </div>
      ) : null}

      {highlightForEvidenceActive && hasStoryContent ? (
        <div className="px-4 py-2.5 bg-fc-selected border-b border-fc-selected-border flex items-center gap-2 text-xs font-bold text-fc-pressed">
          <Highlighter className="w-4 h-4 text-fc-primary shrink-0" />
          <span>
            Chế độ tìm bằng chứng đang bật: Hãy bôi đen 1–2 câu trong truyện bên dưới rồi bấm &ldquo;Điền vào ô Bằng chứng&rdquo; (tối đa 250 ký tự).
          </span>
        </div>
      ) : null}

      {highlightMissNotice ? (
        <div className="px-4 py-2 bg-fc-pending-bg border-b border-fc-pending/30 flex items-center gap-2 text-xs font-semibold text-fc-pending">
          <MapPin className="w-3.5 h-3.5 text-fc-pending shrink-0" />
          <span>{highlightMissNotice}</span>
        </div>
      ) : null}

      {hasStoryContent &&
        storyExpanded &&
        !highlightForEvidenceActive &&
        allowListeningCloze && (
          <ReadingAssistant
            key={section.id}
            root={storyText}
            cards={vocabCards}
            allowListeningCloze={allowListeningCloze}
          />
        )}
      {!isBook && hasStoryContent && storyExpanded && storyJumps.length > 1 && (
        <ReadingStoryContents key={section.id} jumps={storyJumps} storyRoot={storyText}
          idForJump={idForJump} theme={themeMode} />
      )}
      {hasStoryContent && storyExpanded ? (
        <div ref={storyText}
          data-testid={plainPassage ? 'worksheet-reading-passage' : undefined}
          tabIndex={0}
          role="region"
          aria-label={plainPassage ? 'Văn bản của phiếu bài tập' : `Bài đọc: ${section.title}`}
          className={`editorial-reading-prose p-5 sm:p-7 space-y-4 select-text clean-scroll overscroll-y-contain ${
            layoutMode === 'split'
              ? 'max-h-[65vh] lg:max-h-[calc(100vh-16rem)] overflow-y-auto'
              : isCharacterIntro
                ? 'overflow-y-visible'
                : 'max-h-[75vh] overflow-y-auto'
          }`}
        >
          {isBook && <ReadingPaperHeading section={section} />}
          {isBook && illustration && !hideIllustrations && <img className="book-illustration" src={illustration} alt="" width={1920} height={640} />}
          {blocks.map((blk, idx) => {
            const footnoteMap = blockFootnoteMaps[idx] ?? new Map();

            if (blk.kind === 'heading') {
              return blk.level <= 2 ? (
                <h3
                  key={idx}
                  {...jumpProps(idx)}
                  className={`scroll-mt-4 text-lg sm:text-xl font-extrabold pt-1 ${themeHeadingClass}`}
                >
                  {renderRichTokens(blk.text, `h-${idx}`, footnoteMap)}
                </h3>
              ) : (
                <h4
                  key={idx}
                  {...jumpProps(idx)}
                  className={`scroll-mt-4 text-base font-bold pt-0.5 ${
                    themeMode === 'dark' ? 'text-fc-selected-border' : 'text-fc-pressed'
                  }`}
                >
                  {renderRichTokens(blk.text, `h-${idx}`, footnoteMap)}
                </h4>
              );
            }

            if (blk.kind === 'image') {
              if (hideIllustrations) return null;
              return (
                <figure key={idx} className="edition-plate">
                  <button
                    type="button"
                    aria-label={blk.alt ? `Phóng to: ${blk.alt}` : 'Phóng to hình ảnh'}
                    onClick={event => {
                      event.currentTarget.focus({ preventScroll: true });
                      setZoomScale(1);
                      setZoomedImage({ url: blk.url, alt: blk.alt });
                    }}
                  >
                    <img
                      src={blk.url}
                      alt={blk.alt}
                      loading={idx === firstIllustration && idx < 4 ? 'eager' : 'lazy'}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className={isCharacterIntro ? 'max-h-[82vh]' : 'max-h-[540px]'}
                    />
                    <span aria-hidden="true"><ZoomIn className="size-4" /></span>
                  </button>
                  {blk.alt && !/^minh họa chương truyện$/i.test(blk.alt) ? (
                    <figcaption>{blk.alt}</figcaption>
                  ) : null}
                </figure>
              );
            }

            if (blk.kind === 'table') {
              const terms = glossaryRows(section, blk);
              if (terms) return <ReadingGlossary key={section.id + idx} terms={terms}
                saved={vocabCards ?? []} onSave={onQuickSaveGlossaryWord} />;
              return (
                <div
                  key={idx}
                  data-testid="reading-story-table"
                  className="my-3 overflow-x-auto rounded-xl border border-fc-divider bg-white shadow-2xs"
                >
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead className="bg-fc-workspace border-b border-fc-divider text-fc-text">
                      <tr>
                        {blk.headers.map((h, hIdx) => (
                          <th
                            key={hIdx}
                            className="px-2.5 py-2 font-bold whitespace-nowrap border-r last:border-r-0 border-fc-divider"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-fc-divider text-fc-text">
                      {blk.rows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-fc-workspace/60">
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="px-2.5 py-1.5 border-r last:border-r-0 border-fc-divider break-words"
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            }

            if (blk.kind === 'callout') {
              const isHighlighted = activeHighlightIdx === idx;
              return (
                <div
                  key={idx}
                  ref={(el) => {
                    blockRefs.current[idx] = el;
                  }}
                  data-testid="reading-story-callout"
                  className={`my-3 rounded-xl border-l-4 px-4 py-3.5 space-y-1 transition-all duration-300 ${
                    isHighlighted
                      ? 'border-fc-pending ring-2 ring-fc-pending bg-fc-pending-bg/80 text-fc-text shadow-sm'
                      : themeMode === 'dark'
                        ? 'border-fc-primary bg-fc-pressed/50 text-fc-selected'
                        : themeMode === 'sepia'
                          ? 'border-fc-primary bg-[#EFE3CC] text-[#2B2118]'
                          : 'border-fc-primary bg-fc-selected/75 text-fc-text'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-fc-primary">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{blk.label}</span>
                    </div>
                    {isHighlighted ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-pending text-white text-xs font-extrabold">
                        <MapPin className="w-3 h-3" />
                        <span>Bằng chứng trong truyện</span>
                      </span>
                    ) : null}
                  </div>
                  <p className={`${textSizeClass} font-medium`}>
                    {renderRichTokens(blk.text, `c-${idx}`, footnoteMap)}
                  </p>
                </div>
              );
            }

            if (blk.kind === 'footnote_group') {
              const isExpanded = Boolean(expandedFootnotes[idx]);
              return (
                <div
                  key={idx}
                  data-testid="reading-story-footnotes"
                  className={`my-2 rounded-xl border select-none overflow-hidden ${
                    themeMode === 'dark'
                      ? 'bg-fc-pending/30 border-fc-pending/60'
                      : 'bg-fc-pending-bg/60 border-fc-pending/80'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedFootnotes((prev) => ({
                        ...prev,
                        [idx]: !isExpanded,
                      }))
                    }
                    className={`w-full px-4 py-2 flex items-center justify-between gap-2 text-left text-xs font-extrabold uppercase tracking-wider ${
                      themeMode === 'dark'
                        ? 'text-fc-pending hover:bg-fc-pending/50'
                        : 'text-fc-pending hover:bg-fc-pending-bg/60'
                    }`}
                  >
                    <span>
                      Chú thích từ vựng trang này ({blk.items.length} từ — chạm vào từ gạch chân trong bài để xem nhanh)
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" />
                    )}
                  </button>

                  {isExpanded ? (
                    <div className="px-4 pb-3 pt-1 space-y-1 border-t border-fc-pending/50">
                      {blk.items.map((note, noteIdx) => (
                        <div
                          key={noteIdx}
                          className={`flex items-start gap-2 text-xs sm:text-[13px] leading-relaxed ${
                            themeMode === 'dark' ? 'text-fc-disabled' : 'text-fc-text'
                          }`}
                        >
                          {note.marker ? (
                            <span className="mt-0.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-fc-pending-bg/80 text-fc-pending text-xs font-extrabold shrink-0">
                              {note.marker}
                            </span>
                          ) : (
                            <span className="mt-2 w-1.5 h-1.5 rounded-full bg-fc-pending shrink-0" />
                          )}
                          <span className="font-medium">{note.text}</span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            }

            const isHighlighted = activeHighlightIdx === idx;
            return (
              <p
                key={idx}
                {...jumpProps(idx)}
                ref={(el) => {
                  blockRefs.current[idx] = el;
                }}
                className={`scroll-mt-4 ${textSizeClass} break-words [overflow-wrap:anywhere] ${
                  isHighlighted
                    ? 'bg-fc-pending-bg/85 text-fc-text ring-2 ring-fc-pending rounded-xl px-3 py-2 -mx-3 transition-all duration-300 shadow-xs'
                    : themeProseClass
                } font-normal`}
              >
                {isHighlighted ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 mr-2 rounded-full bg-fc-pending text-white text-xs font-extrabold align-middle select-none">
                    <MapPin className="w-3 h-3" />
                    <span>Bằng chứng</span>
                  </span>
                ) : null}
                {plainPassage ? <span className="whitespace-pre-line">{renderEvidenceText(blk.text)}</span>
                  : renderRichTokens(blk.text, `p-${idx}`, footnoteMap)}
              </p>
            );
          })}
        </div>
      ) : null}

      {/* Character Reference Drawer Modal (Portaled to body at z-[999] so header/tabs never overlap) */}
      {characterDrawerOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Giới thiệu nhân vật"
              onClick={() => setCharacterDrawerOpen(false)}
              className="fixed inset-0 z-[999] bg-fc-rail/75 backdrop-blur-xs flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-2xl border border-fc-divider shadow-2xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden"
              >
                <div className="px-5 py-3.5 bg-fc-workspace border-b border-fc-divider flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-fc-primary" />
                    <span className="text-sm font-extrabold text-fc-text">
                      Giới thiệu nhân vật &amp; Mở đầu sách
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCharacterDrawerOpen(false)}
                    className="p-1.5 rounded-lg text-fc-muted hover:bg-fc-divider hover:text-fc-text"
                    aria-label="Đóng khung nhân vật"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-5 overflow-y-auto space-y-5 clean-scroll">
                  {characterSections.map((charSec) => {
                    const charBlocks = parseReadingStoryBlocks(
                      charSec.content_markdown ?? ''
                    );
                    const charFootnoteMaps = buildParagraphFootnoteMaps(charBlocks);
                    return (
                      <div
                        key={charSec.id}
                        className="border border-fc-divider rounded-xl p-4 space-y-3 bg-white"
                      >
                        <h4 className="text-sm font-extrabold text-fc-pressed">
                          {charSec.title}
                        </h4>
                        {charBlocks.map((cb, cbIdx) => {
                          const charFnMap = charFootnoteMaps[cbIdx] ?? new Map();
                          if (cb.kind === 'image') {
                            return (
                              <img
                                key={cbIdx}
                                src={cb.url}
                                alt={cb.alt}
                                referrerPolicy="no-referrer"
                                onClick={() => {
                                  setZoomScale(1);
                                  setZoomedImage({ url: cb.url, alt: cb.alt });
                                }}
                                className="w-full max-h-[70vh] object-contain rounded-xl border border-fc-divider cursor-zoom-in bg-fc-workspace"
                              />
                            );
                          }
                          if (cb.kind === 'table') {
                            return (
                              <div
                                key={cbIdx}
                                className="overflow-x-auto rounded-lg border border-fc-divider"
                              >
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead className="bg-fc-workspace border-b border-fc-divider">
                                    <tr>
                                      {cb.headers.map((h, hIdx) => (
                                        <th
                                          key={hIdx}
                                          className="px-2.5 py-1.5 font-bold whitespace-nowrap border-r last:border-r-0 border-fc-divider"
                                        >
                                          {h}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-fc-divider">
                                    {cb.rows.map((r, rIdx) => (
                                      <tr key={rIdx}>
                                        {r.map((cell, cIdx) => (
                                          <td
                                            key={cIdx}
                                            className="px-2.5 py-1.5 border-r last:border-r-0 border-fc-divider break-words"
                                          >
                                            {cell}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            );
                          }
                          if (cb.kind === 'heading') {
                            return (
                              <h5
                                key={cbIdx}
                                className="text-sm font-bold text-fc-text leading-snug break-words"
                              >
                                {renderRichTokens(
                                  cb.text,
                                  `char-h-${charSec.id}-${cbIdx}`,
                                  charFnMap
                                )}
                              </h5>
                            );
                          }
                          if (cb.kind === 'paragraph') {
                            return (
                              <p
                                key={cbIdx}
                                className="text-sm text-fc-text leading-relaxed break-words [overflow-wrap:anywhere]"
                              >
                                {renderRichTokens(
                                  cb.text,
                                  `char-p-${charSec.id}-${cbIdx}`,
                                  charFnMap
                                )}
                              </p>
                            );
                          }
                          return null;
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>,
            document.body
          )
        : null}

      {/* The shared modal stack traps focus and restores the original plate on close. */}
      {zoomedImage && typeof document !== 'undefined'
        ? createPortal(
            <div className="fixed inset-0 z-[1000]">
              <Modal open title={zoomedImage.alt || 'Phóng to hình minh họa'}
                onClose={() => setZoomedImage(null)} maxWidthClass="max-w-6xl"
                bodyClassName="flex flex-col bg-fc-rail">
                <div className="flex flex-wrap items-center justify-center gap-1.5 p-2 text-white">
                  <button
                    type="button"
                    onClick={() =>
                      setZoomScale((s) => Math.max(1, Number((s - 0.25).toFixed(2))))
                    }
                    disabled={zoomScale <= 1}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 disabled:opacity-40 text-xs font-bold"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                    <span>Thu nhỏ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomScale(1)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold tabular-nums"
                  >
                    {Math.round(zoomScale * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setZoomScale((s) => Math.min(2.25, Number((s + 0.5).toFixed(2))))
                    }
                    disabled={zoomScale >= 2.25}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 disabled:opacity-40 text-xs font-bold"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>Phóng to</span>
                  </button>
                </div>
                <div className="min-h-0 overflow-auto p-2" tabIndex={0} role="region" aria-label="Hình minh họa">
                  <img
                    src={zoomedImage.url}
                    alt={zoomedImage.alt}
                    referrerPolicy="no-referrer"
                    style={{
                      width: zoomScale === 1 ? 'auto' : `${Math.round(zoomScale * 100)}%`,
                      maxWidth: zoomScale === 1 ? '100%' : 'none',
                      maxHeight: zoomScale === 1 ? 'calc(90dvh - 10rem)' : 'none',
                    }}
                    className="mx-auto rounded-lg object-contain"
                  />
                </div>
              </Modal>
            </div>,
            document.body
          )
        : null}
    </div>
  );
};
