import { effectiveExamElapsed } from '../../utils/studentDelivery';
import { parseListeningCues } from '../../utils/listeningCues';
import { recordFailure } from '../../utils/diagnostics';
import { isLiveSupabaseMode } from '../../services/supabaseClient';
import { ExamDebrief } from './StudyCoach';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  Flag,
  FileText,
  Headphones,
  HelpCircle,
  Home,
  KeyRound,
  LayoutList,
  Lock,
  MessageSquareQuote,
  PlayCircle,
  RotateCcw,
  Send,
  SquareCheck,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  dataService,
  getExamDraftStorageKey,
} from '../../services/dataService';
import {
  AudioPrefetchQueue,
  extractPrefetchPlanForUnit,
  resolvePlayablePrefetchUrl,
} from '../../utils/audioPrefetchQueue';
import {
  buildEmergencySubmissionBackupJson,
  buildExamDraftKey,
  createDebouncedDraftSaver,
  examDraftStore,
  generateClientAttemptId,
  isTransientNetworkSubmitError,
  type PersistedExamDraft,
} from '../../utils/examDraftStore';
import {
  getSavedStudentSessionSync,
  isInvalidStudentPinError,
  saveStudentSessionSync,
  subscribeStudentSession,
} from '../../utils/studentSessionStorage';
import { examPreReadMachine, useMachine } from '../../machines';
import {
  AnswerOption,
  ASSIGNMENT_TYPE_LABELS,
  QUESTION_FORMAT_META,
  getChoicesForPart,
  QuestionChunkHighlight,
  StudentAnswerSubmitItem,
  StudentExamStartPayload,
  StudentFeedbackNotificationRecord,
  StudentPublicExamInfo,
  StudentQuestionPayload,
  StudentSubmissionResult,
  TagAttemptSubmitItem,
  TimeLogByPartSeconds,
} from '../../types';
import {
  autoTagErrorQuestion,
  classifyQuestionTargetTags,
} from '../../utils/errorAutoTagger';
import {
  computeInterleavedMap,
  evaluateCbtThreshold,
} from '../../utils/transferMasteryEngine';
import { analyzeListeningError } from '../../utils/listeningErrorAnalyzer';
import {
  getListeningOptionLabelText,
  resolveListeningMaskDisplay,
} from '../../utils/listeningMaskPolicy';
import { resolveListeningScript } from '../../utils/listeningScriptParser';
import { AnnotatedScriptViewer } from '../AnnotatedScriptViewer';
import { ExamSubmitDialog } from './ExamSubmitDialog';
import {
  getExamTimeoutBannerCopy,
  resolveExamTimeoutStage,
} from '../../utils/examTimeoutPolicy';
import { buildListeningReviewMarkers } from '../../utils/listeningReviewTimeline';
import { ExamSubmissionStatus } from './ExamSubmissionStatus';
import { ExamReviewChoices } from './ExamReviewChoices';
import { reviewAnswerText, needsManualExamReview, examReviewCounts, examReviewBreakdown, type RecentExamReview, type RecentExamReceipt } from './examResultReview';
import { ChunkedTextRenderer } from '../vocab/ChunkedTextRenderer';
import { HighlightVocabContainer } from '../vocab/HighlightVocabContainer';
import { QuickAddVocabDraft } from '../vocab/QuickAddVocabModal';
import { StudentAddSharedVocabModal } from '../vocab/StudentAddSharedVocabModal';
import { AudioPlayer } from './AudioPlayer';
import { PassageSplitReviewBlock } from './PassageSplitReviewBlock';
import { ExerciseChoice } from '../exam/ExerciseChoice';
import { ExamIndex } from '../exam/ExamIndex';
import { FcErrorAlert } from '../ui/FcErrorAlert';
import { ExamQuestionFormatRenderer } from '../exam/question-types/ExamQuestionFormatRenderer';
import { SplitReadingAnnotator } from '../exam/question-types/SplitReadingAnnotator';
import { ThptRichPassageRenderer } from '../exam/question-types/ThptRichPassageRenderer';
import { StudentFontScaleControl } from './StudentFontScaleControl';
import { FeedbackReadTracker } from './FeedbackReadTracker';
import { feedbackReceiptService } from '../../services/modules/feedbackReceiptService';
import { FcQuestionFeedbackButton } from '../ui/patterns/FcQuestionFeedbackButton';
import { formatScaledScoreLabel } from '../../utils/examScoringEngine';
import {
  extractQuestionNumber,
  groupQuestionsForDisplay,
  QuestionDisplayUnit,
  splitReadingPassages,
} from '../../utils/questionGrouping';

interface StudentExamPortalProps {
  assignmentCode: string | null;
  onGoToTeacherPortal: () => void;
  onGoToStudentHub?: () => void;
  onReturnAfterSubmission?: (receipt: RecentExamReceipt, review: RecentExamReview | null) => void;
  recentReview?: RecentExamReview | null;
  onGoToVocabPortal?: (studentId?: string | null) => void;
  onSelectAssignmentCode: (code: string) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

interface ExamDraftState {
  pin: string;
  clientAttemptId?: string;
  startedAt: string;
  currentIndex: number;
  elapsedTotal: number;
  remainingSeconds?: number;
  status?: 'in_progress' | 'pending_sync';
  answers: Record<string, AnswerOption | (string & {})>;
  textAnswers?: Record<string, string>;
  multiAnswers?: Record<string, string[]>;
  initialOptions: Record<string, AnswerOption | (string & {})>;
  luckyGuesses: Record<string, boolean>;
  timeSpentByQ: Record<string, number>;
  answerChanges: Record<string, number>;
  audioReplays: Record<string, number>;
  tabSwitchCount: number;
  timeLogByPart: TimeLogByPartSeconds;
}

interface OfflineSyncBannerState {
  active: boolean;
  isOnline: boolean;
  retrying: boolean;
  lastError: string | null;
  pendingAt: string | null;
}

function draftKey(code: string): string {
  return getExamDraftStorageKey(code);
}

function getPartTimeKey(q: StudentQuestionPayload): keyof TimeLogByPartSeconds {
  if (q.part === 1) return 'part1';
  if (q.part === 2) return 'part2';
  if (q.part === 3) return 'part3';
  if (q.part === 4) return 'part4';
  if (q.part === 5) return 'part5';
  if (q.part === 6) return 'part6';
  const text = q.passage_text ?? '';
  if (text.includes('[Document 3]') || text.includes('Passage 3')) return 'part7_triple';
  if (text.includes('[Document 2]') || text.includes('Passage 2')) return 'part7_double';
  return 'part7_single';
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const StudentExamPortal: React.FC<StudentExamPortalProps> = ({
  assignmentCode,
  onGoToTeacherPortal,
  onGoToStudentHub,
  onReturnAfterSubmission,
  recentReview,
  onGoToVocabPortal,
  onSelectAssignmentCode,
  onNotify,
}) => {
  const [codeInput, setCodeInput] = useState(assignmentCode ?? '');
  const [publicInfo, setPublicInfo] = useState<StudentPublicExamInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [infoError, setInfoError] = useState('');

  // Highlight-to-Add Vocab (Đề xuất từ vào Kho chung)
  const [studentProposeDraft, setStudentProposeDraft] =
    useState<QuickAddVocabDraft | null>(null);
  const [dueVocabCount, setDueVocabCount] = useState<number>(0);

  // Show / Hide Explanations on Submitted Review (Default: Hidden)
  const [showAllExplanations, setShowAllExplanations] = useState(false);
  const [expandedExplanations, setExpandedExplanations] = useState<
    Record<string, boolean>
  >({});

  // Speaker / Headphone Test on Ready Screen
  const [speakerTesting, setSpeakerTesting] = useState(false);
  const [speakerTested, setSpeakerTested] = useState(false);
  const [pendingDraftState, setPendingDraftState] = useState<ExamDraftState | null>(null);

  // Timed Question Hide (Luyện đọc nhanh câu hỏi) — atomic pre-read state machine
  const [preReadState, sendPreRead] = useMachine(examPreReadMachine);
  const preReadDuration = preReadState.durationSeconds;
  const preReadRemaining = preReadState.remainingSeconds;
  const preReadRunning = preReadState.status === 'running';
  // Student toggle override per Listening question (khi allow_student_toggle_mask != false)
  const [listeningRevealMap, setListeningRevealMap] = useState<Record<string, boolean>>({});

  // Persistent Visual Chunk Highlights (lưu vào questions.chunk_highlights)
  const [chunkHighlightsMap, setChunkHighlightsMap] = useState<
    Record<string, QuestionChunkHighlight[]>
  >({});

  const openQuickVocabModal = (draft: QuickAddVocabDraft) => {
    setStudentProposeDraft(draft);
  };

  const [savedSession, setSavedSession] = useState(() => getSavedStudentSessionSync());
  const [pin, setPin] = useState(() => getSavedStudentSessionSync()?.pin ?? '');
  const pinRef = useRef(pin);
  pinRef.current = pin;
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const [autoStartError, setAutoStartError] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [allowDraftPinEntry, setAllowDraftPinEntry] = useState(false);

  const [phase, setPhase] = useState<'pin' | 'ready' | 'taking' | 'submitted'>(recentReview ? 'submitted' : 'pin');
  const [examPayload, setExamPayload] = useState<StudentExamStartPayload | null>(recentReview?.payload ?? null);
  const [examFeedbackNotifs, setExamFeedbackNotifs] = useState<
    StudentFeedbackNotificationRecord[]
  >([]);
  const [clueStepMap, setClueStepMap] = useState<
    Record<string, { signal: string; clueText: string; unlocked: boolean }>
  >({});

  const isGuidedReadingRedo = Boolean(
    examPayload?.assignment?.code?.toUpperCase().startsWith('REDO-R-')
  );

  useEffect(() => {
    if (!examPayload) return;
    const init: Record<string, QuestionChunkHighlight[]> = {};
    for (const q of examPayload.questions) {
      if (Array.isArray(q.chunk_highlights) && q.chunk_highlights.length > 0) {
        init[q.id] = q.chunk_highlights;
      }
    }
    setChunkHighlightsMap(init);
    if (examPayload.assignment.pre_read_seconds && examPayload.assignment.pre_read_seconds > 0) {
      sendPreRead({
        type: 'CONFIGURE_DURATION',
        durationSeconds: examPayload.assignment.pre_read_seconds,
      });
    }
    let cancelled = false;
    void feedbackReceiptService
      .fetchStudentFeedbackNotifications(examPayload.student.id)
      .then((rows) => {
        if (cancelled) return;
        const asgId = examPayload.assignment.id;
        const asgCode = (examPayload.assignment.code ?? '').trim().toUpperCase();
        const matched = rows.filter(
          (n) =>
            n.module_type === 'exam' &&
            ((asgId && n.container_id === asgId) ||
              (asgCode && (n.section_key ?? '').trim().toUpperCase() === asgCode))
        );
        setExamFeedbackNotifs(matched);
      })
      .catch(() => {
        if (!cancelled) setExamFeedbackNotifs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [examPayload, sendPreRead]);

  // Reset Show/Hide explanations về mặc định ẨN mỗi khi có bài nộp mới
  const resetExplanationVisibility = () => {
    setShowAllExplanations(false);
    setExpandedExplanations({});
  };

  const stopSpeakerTestAudio = () => {
    setSpeakerTesting(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  };

  const handleTestSpeaker = () => {
    setSpeakerTesting(true);
    setSpeakerTested(true);
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const notes = [523.25, 659.25, 783.99];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.16);
          gain.gain.setValueAtTime(0.001, now + idx * 0.16);
          gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.16 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.25);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.16);
          osc.stop(now + idx * 0.16 + 0.26);
        });
      }
    } catch {
      // ignore WebAudio restrictions
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(
          'Audio check. Your headphones are working clearly.'
        );
        u.lang = 'en-US';
        u.rate = 0.95;
        u.onend = () => setSpeakerTesting(false);
        u.onerror = () => setSpeakerTesting(false);
        window.speechSynthesis.speak(u);
        return;
      } catch {
        // fallback timeout below
      }
    }
    window.setTimeout(() => setSpeakerTesting(false), 900);
  };

  const handleBeginTakingExam = async (useSavedDraft: boolean) => {
    if (!examPayload) return;
    stopSpeakerTestAudio();
    submittedCleanupRef.current = false;
    autoSubmittedAttemptRef.current = null;
    setSubmitError('');

    if (useSavedDraft && pendingDraftState) {
      const attemptId = pendingDraftState.clientAttemptId || generateClientAttemptId();
      clientAttemptIdRef.current = attemptId;
      setClientAttemptId(attemptId);
      setStartedAt(pendingDraftState.startedAt || new Date().toISOString());
      setCurrentIndex(
        Math.min(
          pendingDraftState.currentIndex ?? 0,
          Math.max(0, examPayload.questions.length - 1)
        )
      );
      setElapsedTotal(effectiveExamElapsed(pendingDraftState.elapsedTotal ?? 0,
        pendingDraftState.startedAt, examPayload.assignment.allow_pause));
      setAnswers(pendingDraftState.answers ?? {});
      setTextAnswers(pendingDraftState.textAnswers ?? {});
      setMultiAnswers(pendingDraftState.multiAnswers ?? {});
      setInitialOptions(pendingDraftState.initialOptions ?? {});
      setLuckyGuesses(pendingDraftState.luckyGuesses ?? {});
      setTimeSpentByQ(pendingDraftState.timeSpentByQ ?? {});
      setAnswerChanges(pendingDraftState.answerChanges ?? {});
      setAudioReplays(pendingDraftState.audioReplays ?? {});
      setTabSwitchCount(pendingDraftState.tabSwitchCount ?? 0);
      setTimeLogByPart(pendingDraftState.timeLogByPart ?? {});
      sendPreRead({ type: 'DISABLE' });
      setRestoredBannerOpen(true);
      if (pendingDraftState.status === 'pending_sync') {
        setOfflineSyncState({
          active: true,
          isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
          retrying: false,
          lastError: null,
          pendingAt: new Date().toISOString(),
        });
      } else {
        setOfflineSyncState((prev) => ({ ...prev, active: false, retrying: false, lastError: null }));
      }
      setPhase('taking');
      return;
    }

    if (!useSavedDraft) {
      debouncedSaverRef.current.cancel();
      await examDraftStore.deleteExamDraft(examPayload.student.id, examPayload.assignment.code);
      setPendingDraftState(null);
      setHasSavedDraft(false);
    }

    const freshAttemptId = generateClientAttemptId();
    clientAttemptIdRef.current = freshAttemptId;
    setClientAttemptId(freshAttemptId);
    setRestoredBannerOpen(false);
    setOfflineSyncState({
      active: false,
      isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
      retrying: false,
      lastError: null,
      pendingAt: null,
    });
    setStartedAt(new Date().toISOString());
    setCurrentIndex(0);
    setElapsedTotal(0);
    setAnswers({});
    setTextAnswers({});
    setMultiAnswers({});
    setInitialOptions({});
    setLuckyGuesses({});
    setTimeSpentByQ({});
    setAnswerChanges({});
    setAudioReplays({});
    setTabSwitchCount(0);
    setTimeLogByPart({});
    setTabAlertBanner(false);

    if (
      examPayload.assignment.pre_read_seconds &&
      examPayload.assignment.pre_read_seconds > 0
    ) {
      sendPreRead({
        type: 'START',
        durationSeconds: examPayload.assignment.pre_read_seconds,
      });
    } else {
      sendPreRead({ type: 'DISABLE' });
    }

    setPhase('taking');
  };

  useEffect(() => {
    if (phase !== 'taking' || !preReadRunning) return;
    const id = window.setInterval(() => {
      sendPreRead({ type: 'TICK' });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, preReadRunning, sendPreRead]);
  const [submitResult, setSubmitResult] = useState<StudentSubmissionResult | null>(recentReview?.result ?? null);
  const resultHeadingRef = useRef<HTMLHeadingElement>(null);
  const resultReviewRef = useRef<HTMLElement>(null);
  const visibleSubmissionId = phase === 'submitted' ? submitResult?.submission_id : null;
  useEffect(() => {
    if (visibleSubmissionId) resultHeadingRef.current?.focus();
  }, [visibleSubmissionId]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const examHeader = useRef<HTMLElement>(null);
  const unitStart = useRef<HTMLDivElement>(null);
  const sharedAudio = useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    const header = examHeader.current;
    const room = header?.parentElement;
    if (!header || !room) return;
    const measure = () => room.style.setProperty('--exam-header-height', `${header.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, [phase]);
  const [volatileAttempt, setVolatileAttempt] = useState('');
  const [savedAnswers, setSavedAnswers] = useState<Pick<PersistedExamDraft,
    'clientAttemptId' | 'answers' | 'textAnswers' | 'multiAnswers' | 'luckyGuesses'
  > | null>(null);
  useEffect(() => examDraftStore.subscribe((draft, durable) => {
    if (draft.clientAttemptId !== clientAttemptIdRef.current) return;
    setVolatileAttempt(durable ? '' : draft.clientAttemptId);
    setSavedAnswers((previous) => {
      if (!durable) return null;
      if (previous?.clientAttemptId === draft.clientAttemptId &&
          previous.answers === draft.answers && previous.textAnswers === draft.textAnswers &&
          previous.multiAnswers === draft.multiAnswers && previous.luckyGuesses === draft.luckyGuesses) {
        return previous;
      }
      // The timer can update independently; confirm only the latest persisted answer/flag snapshot.
      return {
        clientAttemptId: draft.clientAttemptId,
        answers: draft.answers,
        textAnswers: draft.textAnswers,
        multiAnswers: draft.multiAnswers,
        luckyGuesses: draft.luckyGuesses,
      };
    });
  }), []);
  const [clientAttemptId, setClientAttemptId] = useState('');
  const clientAttemptIdRef = useRef('');
  const [restoredBannerOpen, setRestoredBannerOpen] = useState(false);
  const [offlineSyncState, setOfflineSyncState] = useState<OfflineSyncBannerState>(() => ({
    active: false,
    isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
    retrying: false,
    lastError: null,
    pendingAt: null,
  }));
  const debouncedSaverRef = useRef(createDebouncedDraftSaver({ debounceMs: 250 }));
  const submittedCleanupRef = useRef(false);
  const submitInFlightRef = useRef(false);
  const autoSubmittedAttemptRef = useRef<string | null>(null);
  const latestDraftRef = useRef<PersistedExamDraft | null>(null);
  const prefetchQueueRef = useRef<AudioPrefetchQueue | null>(null);
  const [reviewFont, setReviewFont] = useState<'sm' | 'md' | 'lg'>(() => {
    try {
      const v = localStorage.getItem('toeic_review_font');
      return v === 'sm' || v === 'lg' ? v : 'md';
    } catch {
      return 'md';
    }
  });
  const reviewFontPx = reviewFont === 'sm' ? '16px' : reviewFont === 'lg' ? '20px' : '18px';
  const changeReviewFont = (k: 'sm' | 'md' | 'lg') => {
    setReviewFont(k);
    try {
      localStorage.setItem('toeic_review_font', k);
    } catch {
      // ignore
    }
  };
  const [part5Layout, setPart5Layout] = useState<'single' | 'list'>('single');
  const [splitLeftPct, setSplitLeftPct] = useState<number>(46);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const isResizingSplitRef = useRef(false);

  // Behavioral Telemetry & Answers
  const [startedAt, setStartedAt] = useState('');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [elapsedTotal, setElapsedTotal] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerOption | (string & {})>>({});
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({});
  const [multiAnswers, setMultiAnswers] = useState<Record<string, string[]>>({});
  const [initialOptions, setInitialOptions] = useState<Record<string, AnswerOption | (string & {})>>({});
  const [luckyGuesses, setLuckyGuesses] = useState<Record<string, boolean>>({});
  const [timeSpentByQ, setTimeSpentByQ] = useState<Record<string, number>>({});
  const [answerChanges, setAnswerChanges] = useState<Record<string, number>>({});
  const [audioReplays, setAudioReplays] = useState<Record<string, number>>({});
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [timeLogByPart, setTimeLogByPart] = useState<TimeLogByPartSeconds>({});
  const [hasSavedDraft, setHasSavedDraft] = useState(false);
  const [tabAlertBanner, setTabAlertBanner] = useState(false);
  const questionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const activeCode = (assignmentCode ?? '').trim().toUpperCase();

  // Sync student session across browser tabs & routes
  useEffect(() => {
    return subscribeStudentSession((nextSess) => {
      setSavedSession(nextSess);
      if (nextSess?.pin) {
        setPin(nextSess.pin);
      }
    });
  }, []);

  // Dọn các bản nháp đề thi quá hạn 14 ngày trong IndexedDB khi khởi tạo cổng thi
  useEffect(() => {
    void examDraftStore.pruneExpiredExamDrafts();
  }, []);

  const applyRestoredDraft = (
    payload: StudentExamStartPayload,
    draft: PersistedExamDraft,
  ) => {
    const limitSec = Math.max(0, payload.assignment.time_limit_minutes * 60);
    const derivedElapsed =
      Number.isFinite(draft.elapsedTotal) && draft.elapsedTotal >= 0
        ? draft.elapsedTotal
        : limitSec > 0
          ? Math.max(0, limitSec - (draft.remainingSeconds ?? limitSec))
          : 0;
    const attemptId = draft.clientAttemptId || generateClientAttemptId();
    clientAttemptIdRef.current = attemptId;
    submittedCleanupRef.current = false;
    autoSubmittedAttemptRef.current = null;

    setClientAttemptId(attemptId);
    setStartedAt(draft.startedAt || new Date().toISOString());
    setCurrentIndex(
      Math.min(
        draft.currentIndex ?? 0,
        Math.max(0, payload.questions.length - 1),
      ),
    );
    setElapsedTotal(effectiveExamElapsed(derivedElapsed, draft.startedAt, payload.assignment.allow_pause));
    setAnswers(draft.answers ?? {});
    setTextAnswers(draft.textAnswers ?? {});
    setMultiAnswers(draft.multiAnswers ?? {});
    setInitialOptions(draft.initialOptions ?? {});
    setLuckyGuesses(draft.luckyGuesses ?? {});
    setTimeSpentByQ(draft.timeSpentByQ ?? {});
    setAnswerChanges(draft.answerChanges ?? {});
    setAudioReplays(draft.audioReplays ?? {});
    setTabSwitchCount(draft.tabSwitchCount ?? 0);
    setTimeLogByPart(draft.timeLogByPart ?? {});
    sendPreRead({ type: 'DISABLE' });
    setSubmitError('');
    setPendingDraftState(draft);
    setHasSavedDraft(true);
    setRestoredBannerOpen(true);

    if (draft.status === 'pending_sync') {
      setOfflineSyncState({
        active: true,
        isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
        retrying: false,
        lastError: draft.lastSyncError ?? null,
        pendingAt: draft.pendingSyncAt ?? new Date().toISOString(),
      });
    } else {
      setOfflineSyncState({
        active: false,
        isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
        retrying: false,
        lastError: null,
        pendingAt: null,
      });
    }
    setPhase('taking');
  };

  // Fetch public info
  useEffect(() => {
    if (recentReview) return;
    if (!activeCode) {
      setPublicInfo(null);
      setLoadingInfo(false);
      setExamPayload(null);
      setSubmitResult(null);
      setAutoStartError('');
      setPhase('pin');
      return;
    }
    let cancelled = false;
    setLoadingInfo(true);
    setInfoError('');
    setStartError('');
    setAutoStartError('');
    setExamPayload(null);
    setSubmitResult(null);
    setPhase('pin');

    dataService
      .getAssignmentPublicInfo(activeCode)
      .then(async (info) => {
        if (cancelled) return;
        setPublicInfo(info);
        if (!info) {
          setInfoError(`Không tìm thấy bài tập có mã "${activeCode}".`);
          return;
        }

        let detectedPin = '';
        let saved: string | null = null;
        try { saved = localStorage.getItem(draftKey(activeCode)); }
        catch { /* IndexedDB may still be available. */ }
        if (saved) {
          try {
            const parsed = JSON.parse(saved) as ExamDraftState;
            if (parsed?.pin) {
              setHasSavedDraft(true);
              detectedPin = parsed.pin.trim();
              setPin(detectedPin);
            }
          } catch {
            setHasSavedDraft(false);
          }
        } else {
          setHasSavedDraft(false);
        }

        // Tự động bỏ qua bước nhập lại mã PIN nếu học sinh đã đăng nhập Cổng Học sinh (/student)
        // Kể cả bài Nháp: server RPC start_student_exam sẽ kiểm tra is_test_student trước khi cho mở đề.
        const hubSession = getSavedStudentSessionSync();
        const sessionPin = hubSession?.pin?.trim() || detectedPin || pinRef.current.trim();
        if (sessionPin) {
          setPin(sessionPin);
          try {
            const payload = await dataService.startStudentExam(activeCode, sessionPin);
            if (cancelled) return;
            setExamPayload(payload);
            const persisted = saveStudentSessionSync({
              studentId: payload.student.id,
              pin: sessionPin,
              name: payload.student.name,
              teacherId: payload.student.teacher_id ?? null,
              ...(payload.session_token
                ? {
                    sessionToken: payload.session_token,
                    sessionExpiresAt: payload.session_expires_at ?? null,
                  }
                : {}),
            });
            if (persisted) setSavedSession(persisted);

            if (payload.attempt_block && payload.previous_result) {
              setSubmitResult(payload.previous_result);
              setPhase('submitted');
              return;
            }
            const idbDraft = await examDraftStore.loadExamDraft({
              studentId: payload.student.id,
              assignmentCode: payload.assignment.code,
              fallbackPin: sessionPin,
            });
            if (cancelled) return;

            if (idbDraft) {
              applyRestoredDraft(payload, idbDraft);
            } else {
              setPendingDraftState(null);
              setHasSavedDraft(false);
              setRestoredBannerOpen(false);
              setSpeakerTested(false);
              setAutoStartError('');
              // KHÓA ĐỒNG HỒ: Dừng ở màn hình Chuẩn bị ('ready'), chưa bắt đầu tính giờ!
              setPhase('ready');
            }
          } catch (startErr) {
            if (!cancelled) {
              const msg =
                startErr instanceof Error
                  ? startErr.message
                  : 'Không thể tự động tải đề bài. Em hãy bấm Thử tải lại nhé.';
              if (isInvalidStudentPinError(msg)) {
                setPin('');
                setStartError(msg);
                setAutoStartError('');
              } else {
                // Giữ nguyên phiên Học sinh khi lỗi mạng / chưa khớp quyền, hiển thị Thử tải lại thay vì đá văng
                setAutoStartError(msg);
              }
            }
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setInfoError(err instanceof Error ? err.message : 'Không thể tải thông tin bài tập.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingInfo(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCode, reloadNonce]);

  const displayUnits = useMemo(
    () => (examPayload ? groupQuestionsForDisplay(examPayload.questions) : []),
    [examPayload]
  );

  const activeUnitIdx = useMemo(() => {
    const found = displayUnits.findIndex((u) => u.indices.includes(currentIndex));
    return found >= 0 ? found : 0;
  }, [displayUnits, currentIndex]);

  const activeUnit: QuestionDisplayUnit<StudentQuestionPayload> | undefined =
    displayUnits[activeUnitIdx];

  const currentQuestion = examPayload?.questions[currentIndex];
  const activeQuestionRef = useRef<StudentQuestionPayload | undefined>(currentQuestion);
  activeQuestionRef.current = currentQuestion;
  const activeUnitRef = useRef<QuestionDisplayUnit<StudentQuestionPayload> | undefined>(activeUnit);
  activeUnitRef.current = activeUnit;
  const groupTickRef = useRef(0);

  // Snapshot bản nháp hiện tại dùng cho Auto-Save 250ms, pagehide flush và Offline Shield
  if (phase === 'taking' && examPayload) {
    const limitSecNow = Math.max(0, examPayload.assignment.time_limit_minutes * 60);
    const activeAttemptId =
      clientAttemptId || clientAttemptIdRef.current || generateClientAttemptId();
    if (!clientAttemptIdRef.current) {
      clientAttemptIdRef.current = activeAttemptId;
    }
    latestDraftRef.current = {
      draftKey: buildExamDraftKey(examPayload.student.id, examPayload.assignment.code),
      studentId: examPayload.student.id,
      studentName: examPayload.student.name,
      assignmentId: examPayload.assignment.id,
      assignmentCode: examPayload.assignment.code,
      assignmentTitle: examPayload.assignment.title,
      clientAttemptId: activeAttemptId,
      status: offlineSyncState.active ? 'pending_sync' : 'in_progress',
      pin: pin || getSavedStudentSessionSync()?.pin || '',
      startedAt: startedAt || new Date().toISOString(),
      updatedAt: Date.now(),
      remainingSeconds: Math.max(0, limitSecNow - elapsedTotal),
      elapsedTotal,
      currentIndex,
      answers,
      textAnswers,
      multiAnswers,
      initialOptions,
      luckyGuesses,
      timeSpentByQ,
      answerChanges,
      audioReplays,
      tabSwitchCount,
      timeLogByPart,
      pendingSyncAt: offlineSyncState.pendingAt,
      lastSyncError: offlineSyncState.lastError,
    };
  } else {
    latestDraftRef.current = null;
  }

  // Per-question timer + global elapsed timer + Part time-log (khóa khi đang nộp / chờ đồng bộ offline)
  const isClockPaused = submitting || offlineSyncState.active;
  const memoryOnly = Boolean(clientAttemptId && clientAttemptId === volatileAttempt);
  useEffect(() => {
    if (!memoryOnly || phase !== 'taking') return;
    recordFailure('draft');
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [phase, memoryOnly]);
  useEffect(() => {
    if (phase !== 'taking' || isClockPaused) return;
    const interval = window.setInterval(() => {
      setElapsedTotal((t) => effectiveExamElapsed(t + 1, startedAt, examPayload?.assignment.allow_pause));
      const unit = activeUnitRef.current;
      const q = activeQuestionRef.current;
      if (unit && unit.kind === 'group' && unit.questions.length > 0) {
        const targetQ = unit.questions[groupTickRef.current % unit.questions.length];
        groupTickRef.current += 1;
        setTimeSpentByQ((prev) => ({
          ...prev,
          [targetQ.id]: (prev[targetQ.id] ?? 0) + 1,
        }));
        const partKey = getPartTimeKey(targetQ);
        setTimeLogByPart((prev) => ({
          ...prev,
          [partKey]: (prev[partKey] ?? 0) + 1,
        }));
      } else if (q) {
        setTimeSpentByQ((prev) => ({
          ...prev,
          [q.id]: (prev[q.id] ?? 0) + 1,
        }));
        const partKey = getPartTimeKey(q);
        setTimeLogByPart((prev) => ({
          ...prev,
          [partKey]: (prev[partKey] ?? 0) + 1,
        }));
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [phase, isClockPaused, examPayload, startedAt]);

  useEffect(() => {
    if (phase === 'taking' && !isClockPaused && elapsedTotal > 0 && elapsedTotal % 2 === 0 &&
        latestDraftRef.current && !submittedCleanupRef.current) {
      void examDraftStore.saveExamDraft(latestDraftRef.current);
    }
  }, [elapsedTotal, phase, isClockPaused]);

  // Tab switch detection + immediate IndexedDB flush when page goes hidden / closes
  useEffect(() => {
    if (phase !== 'taking') return;
    const flushDraftNow = () => {
      if (submittedCleanupRef.current || !latestDraftRef.current) return;
      debouncedSaverRef.current.flushSync(latestDraftRef.current);
    };
    const handleVisibility = () => {
      if (document.hidden) {
        flushDraftNow();
        setTabSwitchCount((c) => c + 1);
        setTabAlertBanner(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushDraftNow);
    window.addEventListener('beforeunload', flushDraftNow);
    return () => {
      flushDraftNow();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushDraftNow);
      window.removeEventListener('beforeunload', flushDraftNow);
    };
  }, [phase]);

  // Auto-save debounced 250ms vào IndexedDB khi có tương tác chọn/đổi đáp án, cờ, audio, chuyển câu
  useEffect(() => {
    if (phase !== 'taking' || !examPayload || submittedCleanupRef.current || !latestDraftRef.current) {
      return;
    }
    debouncedSaverRef.current.schedule(latestDraftRef.current);
  }, [
    phase,
    examPayload,
    pin,
    startedAt,
    currentIndex,
    answers,
    textAnswers,
    multiAnswers,
    initialOptions,
    luckyGuesses,
    answerChanges,
    audioReplays,
    tabSwitchCount,
    offlineSyncState.active,
  ]);

  // Smart Sequential Audio Prefetching (N+1 -> N+2, max concurrency = 1)
  useEffect(() => {
    if (phase !== 'taking') {
      prefetchQueueRef.current?.dispose();
      prefetchQueueRef.current = null;
      return;
    }
    if (!prefetchQueueRef.current) {
      prefetchQueueRef.current = new AudioPrefetchQueue();
    }
    const plan = extractPrefetchPlanForUnit(displayUnits, activeUnitIdx, 2);
    prefetchQueueRef.current.syncActiveUnit({
      unitIndex: activeUnitIdx,
      part: plan.part,
      currentAudioUrl: plan.currentAudioUrl,
      upcomingAudioUrls: plan.upcomingAudioUrls,
    });
  }, [phase, displayUnits, activeUnitIdx]);

  useEffect(() => {
    return () => {
      prefetchQueueRef.current?.dispose();
      prefetchQueueRef.current = null;
    };
  }, []);

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCode || !pin.trim()) return;
    setStarting(true);
    setStartError('');

    try {
      const payload = await dataService.startStudentExam(activeCode, pin.trim());
      setExamPayload(payload);
      const persisted = saveStudentSessionSync({
        studentId: payload.student.id,
        pin: pin.trim(),
        name: payload.student.name,
        teacherId: payload.student.teacher_id ?? null,
        ...(payload.session_token
          ? {
              sessionToken: payload.session_token,
              sessionExpiresAt: payload.session_expires_at ?? null,
            }
          : {}),
      });
      if (persisted) setSavedSession(persisted);

      if (payload.attempt_block && payload.previous_result) {
        setSubmitResult(payload.previous_result);
        setPhase('submitted');
        return;
      }
      const idbDraft = await examDraftStore.loadExamDraft({
        studentId: payload.student.id,
        assignmentCode: payload.assignment.code,
        fallbackPin: pin.trim(),
      });

      if (idbDraft) {
        applyRestoredDraft(payload, idbDraft);
      } else {
        setPendingDraftState(null);
        setHasSavedDraft(false);
        setRestoredBannerOpen(false);
        setSpeakerTested(false);
        // KHÓA ĐỒNG HỒ: Chuyển vào màn hình Chuẩn bị ('ready'), chỉ tính giờ khi bấm nút Bắt đầu làm bài
        setPhase('ready');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể bắt đầu làm bài.';
      if (msg.includes('ASSIGNMENT_NOT_PUBLISHED')) {
        setStartError(
          'Bài tập này đang được giáo viên kiểm tra và chưa mở chính thức. Vui lòng quay lại sau.'
        );
      } else {
        setStartError(msg);
      }
    } finally {
      setStarting(false);
    }
  };

  const timeLimit = (examPayload?.assignment.time_limit_minutes ?? 0) * 60;
  const closesAt = examPayload?.assignment.closes_at;
  // Start the automatic submission just before the server stops accepting attempts.
  const activeLimitSec = closesAt
    ? Math.min(timeLimit || Infinity, Math.max(1, elapsedTotal + Math.floor((Date.parse(closesAt) - Date.now()) / 1000) - 2))
    : timeLimit;
  const timeoutState = resolveExamTimeoutStage({
    limitSec: activeLimitSec,
    elapsedSec: elapsedTotal,
    submitting,
    offlineQueued: offlineSyncState.active,
  });
  const isTimeoutLocked = phase === 'taking' && timeoutState.isLocked;
  const timeoutBannerCopy = getExamTimeoutBannerCopy(timeoutState.stage);

  useEffect(() => {
    if (isTimeoutLocked && confirmSubmitOpen) {
      setConfirmSubmitOpen(false);
    }
  }, [isTimeoutLocked, confirmSubmitOpen]);

  const handleSelectOption = (questionId: string, opt: AnswerOption | (string & {})) => {
    if (isTimeoutLocked) return;
    const prev = answers[questionId];
    if (!prev) {
      setInitialOptions((p) => ({ ...p, [questionId]: opt }));
    } else if (prev !== opt) {
      setAnswerChanges((p) => ({ ...p, [questionId]: (p[questionId] ?? 0) + 1 }));
    }
    setAnswers((p) => ({ ...p, [questionId]: opt }));
  };

  const handleChangeTextAnswer = (questionId: string, val: string) => {
    if (isTimeoutLocked) return;
    setTextAnswers((p) => ({ ...p, [questionId]: val }));
  };

  const handleToggleMultiAnswer = (questionId: string, key: string) => {
    if (isTimeoutLocked) return;
    setMultiAnswers((p) => {
      const cur = p[questionId] ?? [];
      const next = cur.includes(key)
        ? cur.filter((x) => x !== key)
        : [...cur, key].sort();
      return { ...p, [questionId]: next };
    });
  };

  const performExamSubmission = async (
    reason: 'manual' | 'timeout' | 'auto_online' | 'manual_retry' = 'manual',
  ) => {
    if (!examPayload || submitInFlightRef.current) return;
    submitInFlightRef.current = true;
    setConfirmSubmitOpen(false);
    setSubmitting(true);
    setSubmitError('');
    if (reason === 'auto_online' || reason === 'manual_retry') {
      setOfflineSyncState((prev) => ({ ...prev, retrying: true }));
    }

    const attemptId =
      clientAttemptIdRef.current || clientAttemptId || generateClientAttemptId();
    clientAttemptIdRef.current = attemptId;
    if (clientAttemptId !== attemptId) {
      setClientAttemptId(attemptId);
    }

    try {
      const items: StudentAnswerSubmitItem[] = examPayload.questions.map((q) => {
        const txt = textAnswers[q.id]?.trim() || null;
        const multi = multiAnswers[q.id]?.length ? multiAnswers[q.id] : null;
        return {
          question_id: q.id,
          selected_option:
            answers[q.id] ?? txt ?? (multi ? multi.join(',') : null),
          initial_option: initialOptions[q.id] ?? answers[q.id] ?? null,
          text_answer: txt,
          multi_selected_options: multi,
          is_lucky_guess: Boolean(luckyGuesses[q.id]),
          time_spent_seconds: timeSpentByQ[q.id] ?? 0,
          answer_change_count: answerChanges[q.id] ?? 0,
          audio_replay_count: audioReplays[q.id] ?? 0,
        };
      });

      const autoAnalysis = dataService.isLiveSupabase()
        ? examPayload.questions.map((q) => {
            const ans = items.find((i) => i.question_id === q.id);
            const groupMates = examPayload.questions.filter(
              (m) =>
                (Boolean(q.group_id) && m.group_id === q.group_id) ||
                (Boolean(q.audio_url) && m.audio_url === q.audio_url)
            );
            const orderInGroup = groupMates.findIndex((m) => m.id === q.id);
            const tagged = autoTagErrorQuestion({
              part: q.part,
              group_id: q.group_id ?? null,
              audio_script: q.audio_script ?? null,
              audio_url: q.audio_url ?? null,
              question_text: q.question_text,
              passage_text: q.passage_text,
              options: q.options,
              source_label: q.source_label,
              order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
              groupQuestions: groupMates,
              selected_option: ans?.selected_option ?? null,
              text_answer: ans?.text_answer ?? null,
              multi_selected_options: ans?.multi_selected_options ?? null,
              question_format: q.question_format,
              word_limit_rule: q.word_limit_rule ?? null,
              accepted_answers: q.accepted_answers,
              initial_option: ans?.initial_option ?? null,
              is_correct: false,
              is_lucky_guess: Boolean(ans?.is_lucky_guess),
              time_spent_seconds: ans?.time_spent_seconds ?? 0,
              answer_change_count: ans?.answer_change_count ?? 0,
              audio_replay_count: ans?.audio_replay_count ?? 0,
            });
            return {
              question_id: q.id,
              error_tags: tagged.error_tags,
              primary_tag: tagged.primary_tag,
              sub_skill: tagged.sub_skill,
              auto_confidence: tagged.auto_confidence,
              auto_tag_reason: tagged.auto_tag_reason,
              diagnostic_evidence: tagged.diagnostic_evidence ?? null,
            };
          })
        : undefined;

      const isRemediationAssignment =
        examPayload.assignment.type === 'weakness_drill' ||
        examPayload.assignment.code.toUpperCase().startsWith('REDO-R-');

      const questionTagMeta = examPayload.questions.map((q) => {
        const groupMates = examPayload.questions.filter(
          (m) =>
            (Boolean(q.group_id) && m.group_id === q.group_id) ||
            (Boolean(q.audio_url) && m.audio_url === q.audio_url)
        );
        const targetTags = classifyQuestionTargetTags(
          {
            id: q.id,
            part: q.part,
            group_id: q.group_id ?? null,
            question_text: q.question_text,
            passage_text: q.passage_text ?? null,
            audio_script: q.audio_script ?? null,
            audio_url: q.audio_url ?? null,
            options: q.options ?? {},
            correct_option: '',
            explanation: '',
            evidence_sentence: null,
            target_tags: q.target_tags,
          },
          groupMates.map((m, mIdx) => ({
            id: m.id,
            part: m.part,
            audio_script: m.audio_script ?? null,
            passage_text: m.passage_text ?? null,
            audio_url: m.audio_url ?? null,
            question_text: m.question_text,
            order_in_group: mIdx,
          }))
        );
        return { q, targetTags };
      });
      const interleavedMap = computeInterleavedMap(
        questionTagMeta.map(({ q, targetTags }) => ({
          question_id: q.id,
          part: q.part,
          target_tags: targetTags,
        }))
      );
      const tagAttempts: TagAttemptSubmitItem[] = questionTagMeta.map(
        ({ q, targetTags }) => {
          const ans = items.find((i) => i.question_id === q.id);
          const timeSpent = ans?.time_spent_seconds ?? 0;
          const replays = ans?.audio_replay_count ?? 0;
          const isLucky = Boolean(ans?.is_lucky_guess);
          const cbtCheck = evaluateCbtThreshold({
            part: q.part,
            is_correct: true, // Server chấm đúng/sai thực và kết hợp với ngưỡng tốc độ/replay này
            is_lucky_guess: isLucky,
            time_spent_seconds: timeSpent,
            audio_replay_count: replays,
          });
          return {
            question_id: q.id,
            tag_ids: targetTags,
            is_correct: false,
            is_lucky_guess: isLucky,
            time_spent_seconds: timeSpent,
            audio_replay_count: replays,
            is_unseen: !isRemediationAssignment,
            is_interleaved: interleavedMap.get(q.id) ?? false,
            cbt_passed: cbtCheck.passed,
          };
        }
      );

      const SUBMIT_TIMEOUT_MS = 20_000;
      let timeoutHandle: number | null = null;
      const rawRes = await Promise.race([
        dataService.submitStudentExam({
          code: examPayload.assignment.code,
          pin: pin.trim(),
          startedAt,
          totalSeconds: elapsedTotal,
          tabSwitchCount,
          timeLogByPart,
          answers: items,
          autoAnalysis,
          tagAttempts,
          clientAttemptId: attemptId,
        }),
        new Promise<never>((_, reject) => {
          timeoutHandle = window.setTimeout(() => {
            reject(new Error('Network request timeout'));
          }, SUBMIT_TIMEOUT_MS);
        }),
      ]).catch((err: unknown) => {
        // Report only the RPC/timeout failure, not rendering or draft cleanup.
        if (isLiveSupabaseMode()) recordFailure('submission', err);
        throw err;
      }).finally(() => {
        if (timeoutHandle !== null) {
          window.clearTimeout(timeoutHandle);
        }
      });

      // Do not process undisclosed review content, even if an older response still carries it.
      const releasedItems = rawRes.show_result_immediately === true ? (rawRes.review_items ?? []) : [];
      const res: StudentSubmissionResult = {
        ...rawRes,
        review_items: releasedItems.map((item) => {
          if (item.part > 4 || needsManualExamReview(item)) return item;
          if (item.is_correct && !item.is_lucky_guess) return item;
          if (item.diagnostic_evidence && item.diagnostic_evidence.script_mode === 'full') {
            return item;
          }
          const groupMates = releasedItems.filter(
            (m) =>
              (Boolean(item.group_id) && m.group_id === item.group_id) ||
              (Boolean(item.audio_url) && m.audio_url === item.audio_url)
          );
          const orderInGroup = groupMates.findIndex((m) => m.question_id === item.question_id);
          const diag = analyzeListeningError({
            part: item.part,
            group_id: item.group_id,
            audio_script: item.audio_script,
            passage_text: item.passage_text,
            audio_url: item.audio_url,
            question_text: item.question_text,
            options: item.options,
            correct_option: item.correct_option,
            selected_option: item.selected_option,
            explanation: item.explanation,
            evidence_sentence: item.evidence_sentence,
            order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
            groupQuestions: groupMates,
          });
          return {
            ...item,
            primary_tag: item.primary_tag ?? diag.primary_tag,
            auto_tag_reason: diag.auto_tag_reason,
            diagnostic_evidence: diag.diagnostic_evidence,
          };
        }),
      };

      submittedCleanupRef.current = true;
      debouncedSaverRef.current.cancel();
      await examDraftStore.deleteExamDraft(
        examPayload.student.id,
        examPayload.assignment.code,
      );
      setPendingDraftState(null);
      setHasSavedDraft(false);
      setRestoredBannerOpen(false);
      setOfflineSyncState({
        active: false,
        isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
        retrying: false,
        lastError: null,
        pendingAt: null,
      });
      setSubmitError('');
      const effectivePin =
        pin.trim() || getSavedStudentSessionSync()?.pin || '';
      if (effectivePin) {
        saveStudentSessionSync({
          studentId: examPayload.student.id,
          pin: effectivePin,
          name: examPayload.student.name,
        });
      }
      setDueVocabCount(0);
      if (rawRes.show_result_immediately === true && onGoToVocabPortal) {
        void dataService
          .getStudentVocabDeck(effectivePin, examPayload.student.id)
          .then((deck) => {
            const nowMs = Date.now();
            setDueVocabCount(deck.cards.filter(
              (card) => new Date(card.next_review_at).getTime() <= nowMs
            ).length);
          })
          .catch(() => setDueVocabCount(0));
      }
      resetExplanationVisibility();
      setSubmitResult(res);
      setPhase('submitted');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi khi nộp bài.';
      const isOnlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (isTransientNetworkSubmitError(err, isOnlineNow)) {
        const snapshotToLock: PersistedExamDraft = latestDraftRef.current ?? {
          draftKey: buildExamDraftKey(examPayload.student.id, examPayload.assignment.code),
          studentId: examPayload.student.id,
          studentName: examPayload.student.name,
          assignmentId: examPayload.assignment.id,
          assignmentCode: examPayload.assignment.code,
          assignmentTitle: examPayload.assignment.title,
          clientAttemptId: attemptId,
          status: 'pending_sync',
          pin: pin.trim() || getSavedStudentSessionSync()?.pin || '',
          startedAt: startedAt || new Date().toISOString(),
          updatedAt: Date.now(),
          remainingSeconds: Math.max(
            0,
            examPayload.assignment.time_limit_minutes * 60 - elapsedTotal,
          ),
          elapsedTotal,
          currentIndex,
          answers,
          textAnswers,
          multiAnswers,
          initialOptions,
          luckyGuesses,
          timeSpentByQ,
          answerChanges,
          audioReplays,
          tabSwitchCount,
          timeLogByPart,
        };
        debouncedSaverRef.current.cancel();
        const pendingDraft = await examDraftStore.markExamDraftPendingSync({
          draft: snapshotToLock,
          errorMessage: msg,
        });
        latestDraftRef.current = pendingDraft;
        setPendingDraftState(pendingDraft);
        setOfflineSyncState({
          active: true,
          isOnline: isOnlineNow,
          retrying: false,
          lastError: msg,
          pendingAt: pendingDraft.pendingSyncAt ?? new Date().toISOString(),
        });
      } else {
        setSubmitError(msg);
        setOfflineSyncState((prev) => ({
          ...prev,
          retrying: false,
          lastError: prev.active ? msg : prev.lastError,
        }));
      }
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const performSubmissionRef = useRef(performExamSubmission);
  performSubmissionRef.current = performExamSubmission;

  const handleConfirmSubmit = () => {
    void performExamSubmission('manual');
  };

  const handleRestartFromScratch = async () => {
    await handleBeginTakingExam(false);
    onNotify?.('Đã xóa bản nháp cũ và bắt đầu lại từ đầu.', 'info');
  };

  const handleDownloadEmergencyBackup = () => {
    if (!examPayload) return;
    const draftSnapshot: PersistedExamDraft = latestDraftRef.current ?? {
      draftKey: buildExamDraftKey(examPayload.student.id, examPayload.assignment.code),
      studentId: examPayload.student.id,
      studentName: examPayload.student.name,
      assignmentId: examPayload.assignment.id,
      assignmentCode: examPayload.assignment.code,
      assignmentTitle: examPayload.assignment.title,
      clientAttemptId:
        clientAttemptIdRef.current || clientAttemptId || generateClientAttemptId(),
      status: offlineSyncState.active ? 'pending_sync' : 'in_progress',
      pin: pin.trim() || getSavedStudentSessionSync()?.pin || '',
      startedAt: startedAt || new Date().toISOString(),
      updatedAt: Date.now(),
      remainingSeconds: Math.max(
        0,
        examPayload.assignment.time_limit_minutes * 60 - elapsedTotal,
      ),
      elapsedTotal,
      currentIndex,
      answers,
      textAnswers,
      multiAnswers,
      initialOptions,
      luckyGuesses,
      timeSpentByQ,
      answerChanges,
      audioReplays,
      tabSwitchCount,
      timeLogByPart,
      pendingSyncAt: offlineSyncState.pendingAt,
      lastSyncError: offlineSyncState.lastError,
    };
    const jsonContent = buildEmergencySubmissionBackupJson(draftSnapshot);
    const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `toeic-backup-${examPayload.assignment.code}-${Date.now()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify?.('Đã tải file sao lưu bài làm .json về máy.', 'success');
  };

  // Tự động nộp khi hết giờ làm bài
  useEffect(() => {
    if (phase !== 'taking' || !examPayload || submitting || offlineSyncState.active) return;
    const limitSecNow = activeLimitSec;
    const activeAttemptId = clientAttemptIdRef.current || clientAttemptId;
    if (
      limitSecNow > 0 &&
      elapsedTotal >= limitSecNow &&
      autoSubmittedAttemptRef.current !== activeAttemptId
    ) {
      autoSubmittedAttemptRef.current = activeAttemptId || '__timeout__';
      void performSubmissionRef.current('timeout');
    }
  }, [phase, examPayload, elapsedTotal, submitting, offlineSyncState.active, clientAttemptId]);

  // Lắng nghe sự kiện có mạng trở lại để tự động nộp các bản nháp pending_sync
  useEffect(() => {
    if (phase !== 'taking') return;
    const handleOnline = () => {
      setOfflineSyncState((prev) => ({ ...prev, isOnline: true }));
      if (offlineSyncState.active) {
        void performSubmissionRef.current('auto_online');
      }
    };
    const handleOffline = () => {
      setOfflineSyncState((prev) => ({ ...prev, isOnline: false }));
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    if (offlineSyncState.active && typeof navigator !== 'undefined' && navigator.onLine) {
      void performSubmissionRef.current('auto_online');
    }
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [phase, offlineSyncState.active]);

  const isQuestionDone = (q: StudentQuestionPayload) => {
    return (
      Boolean(answers[q.id]) ||
      Boolean(textAnswers[q.id]?.trim()) ||
      Boolean(multiAnswers[q.id]?.length)
    );
  };

  const answeredCount = useMemo(
    () =>
      examPayload
        ? examPayload.questions.filter((q) => isQuestionDone(q)).length
        : 0,
    [examPayload, answers, textAnswers, multiAnswers]
  );

  // --------------------------------------------------------------------------
  // STEP 1: CODE / PIN GATE
  // --------------------------------------------------------------------------
  if (phase === 'pin') {
    return (
      <div className="fc-entry fc-exam student-portal-root flex flex-col justify-between p-4 sm:p-6">
        <div className="max-w-lg w-full mx-auto mt-8 sm:mt-14 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="fc-monogram">
                FC
              </div>
              <div>
                <div className="text-base font-bold text-fc-text">Cổng Làm Bài Học Sinh</div>
                <div className="text-sm text-fc-muted">Fluency Coach · Phòng làm bài trực tuyến</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StudentFontScaleControl compact />
              {onGoToStudentHub ? (
                <button
                  type="button"
                  onClick={onGoToStudentHub}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-fc-hover bg-fc-selected border border-fc-selected-border rounded-lg hover:bg-fc-selected"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Cổng Học sinh</span>
                </button>
              ) : onGoToVocabPortal ? (
                <button
                  type="button"
                  onClick={() => onGoToVocabPortal(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-fc-hover bg-fc-selected border border-fc-selected-border rounded-lg hover:bg-fc-selected"
                >
                  <span>Học Từ Vựng (SRS)</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={onGoToTeacherPortal}
                className="inline-flex items-center gap-1 text-xs font-medium text-fc-muted hover:text-fc-text"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Cổng Giáo viên</span>
              </button>
            </div>
          </div>

          <div className="fc-panel p-4 sm:p-6 space-y-5">
            {!activeCode ? (
              <div className="space-y-4">
                <div>
                  <h1 className="text-lg font-bold text-fc-text">Nhập mã bài tập được giao</h1>
                  <p className="text-xs text-fc-muted mt-1">
                    Không cần đăng ký tài khoản — chỉ cần mã bài tập và mã PIN 4 số từ giáo viên.
                  </p>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (codeInput.trim()) onSelectAssignmentCode(codeInput.trim().toUpperCase());
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    placeholder="VD: HW-460"
                    className="flex-1 px-3.5 py-2.5 text-sm border border-fc-divider rounded-xl uppercase font-semibold tracking-wider focus:outline-none focus:ring-2 focus:ring-fc-primary"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 text-sm font-semibold text-white bg-fc-primary rounded-xl hover:bg-fc-hover"
                  >
                    Mở bài
                  </button>
                </form>

                {!dataService.isLiveSupabase() ? (
                  <div className="pt-2 border-t border-fc-divider">
                    <div className="text-xs font-medium text-fc-muted mb-2">
                      Bài tập mẫu sẵn sàng kiểm thử (PIN: <b>4601</b>):
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {['HW-460', 'DRILL-P5'].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => onSelectAssignmentCode(c)}
                          className="px-3 py-1.5 text-xs font-semibold bg-fc-selected text-fc-hover border border-fc-selected-border rounded-lg hover:bg-fc-selected"
                        >
                          Mở {c}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : loadingInfo ? (
              <div className="py-8 text-center text-sm text-fc-muted">
                Đang tải thông tin bài tập <b className="text-fc-text">{activeCode}</b>...
              </div>
            ) : infoError || !publicInfo ? (
              <div className="space-y-4">
                <FcErrorAlert
                  message={infoError || 'Mã bài tập không tồn tại.'}
                />
                <button
                  type="button"
                  onClick={() => onSelectAssignmentCode('')}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-fc-primary hover:underline"
                >
                  ← Nhập mã bài tập khác
                </button>
              </div>
            ) : publicInfo.status &&
              publicInfo.status !== 'published' &&
              !allowDraftPinEntry ? (
              <div className="py-6 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-fc-pending-bg text-fc-pending flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-bold text-fc-text">{publicInfo.title}</h2>
                  <p className="text-sm text-fc-pending bg-fc-pending-bg border border-fc-pending/30 rounded-xl px-4 py-3">
                    Bài tập này đang được giáo viên kiểm tra và chưa mở chính thức. Vui lòng quay lại sau.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectAssignmentCode('')}
                    className="text-xs font-semibold text-fc-primary hover:underline"
                  >
                    ← Nhập mã bài tập khác
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllowDraftPinEntry(true)}
                    className="text-xs font-semibold text-fc-pending hover:text-fc-pending bg-fc-pending-bg hover:bg-fc-mark border border-fc-pending/30 px-3 py-1.5 rounded-lg"
                  >
                    Đăng nhập bằng Học sinh Test
                  </button>
                  <button
                    type="button"
                    onClick={onGoToTeacherPortal}
                    className="text-xs font-medium text-fc-muted hover:text-fc-text"
                  >
                    Về Cổng Giáo viên
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleStartExam} className="space-y-5">
                {publicInfo.status && publicInfo.status !== 'published' ? (
                  <div className="p-3 rounded-xl bg-fc-pending-bg border border-fc-pending/30 text-xs text-fc-pending font-medium">
                    Đề đang ở trạng thái Nháp — chỉ Tài khoản Học sinh Test (cùng giáo viên) mới được phép mở và làm thử.
                  </div>
                ) : null}
                <div className="space-y-2 pb-4 border-b border-fc-divider">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 text-xs font-semibold bg-fc-selected text-fc-hover border border-fc-selected-border rounded-full">
                      {ASSIGNMENT_TYPE_LABELS[publicInfo.type]}
                    </span>
                    <span className="text-xs font-mono text-fc-muted">Mã: {publicInfo.code}</span>
                  </div>
                  <h1 className="text-lg font-bold text-fc-text">{publicInfo.title}</h1>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-fc-muted pt-1">
                    <span>Số câu: <b>{publicInfo.question_count} câu</b></span>
                    <span>Thời gian: <b>{publicInfo.time_limit_minutes} phút</b></span>
                    {publicInfo.student_name ? (
                      <span>Học sinh: <b>{publicInfo.student_name}</b></span>
                    ) : null}
                  </div>
                </div>

                {hasSavedDraft ? (
                  <div className="p-3 rounded-xl bg-fc-selected border border-fc-selected-border text-xs text-fc-pressed">
                    Tìm thấy bài làm đang dở trên máy này. Nhập mã PIN để khôi phục và làm tiếp.
                  </div>
                ) : null}

                {savedSession?.pin && autoStartError ? (
                  <FcErrorAlert
                    tone="warning"
                    title={`Không thể tự mở đề bằng phiên hiện tại (${savedSession.name || 'Học sinh'})`}
                    message={autoStartError}
                    actionLabel="Thử tải lại đề"
                    onAction={() => setReloadNonce((n) => n + 1)}
                    secondaryActionLabel={onGoToStudentHub ? 'Về Cổng Học sinh' : undefined}
                    onSecondaryAction={onGoToStudentHub}
                    compact
                  />
                ) : null}

                {startError ? (
                  <FcErrorAlert message={startError} compact />
                ) : null}

                <div>
                  <label
                    htmlFor="student-exam-pin"
                    className="block text-xs font-semibold text-fc-text mb-1.5"
                  >
                    Nhập Mã PIN 4 số của em
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-fc-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="student-exam-pin"
                      name="pin"
                      type="password"
                      inputMode="numeric"
                      autoComplete="current-password"
                      enterKeyHint="done"
                      maxLength={8}
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      placeholder="••••"
                      autoFocus
                      required
                      className="fc-field w-full pl-10 pr-4 py-2 text-base tabular-nums tracking-[0.28em]"
                    />
                  </div>
                  {!dataService.isLiveSupabase() ? (
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-xs text-fc-muted">
                        Gợi ý Demo PIN học sinh Minh Khôi: <b>4601</b>
                      </span>
                      <button
                        type="button"
                        onClick={() => setPin('4601')}
                        className="text-xs font-semibold text-fc-primary hover:underline"
                      >
                        Điền PIN mẫu
                      </button>
                    </div>
                  ) : null}
                </div>

                <button
                  type="submit"
                  disabled={starting || !pin.trim()}
                  aria-busy={starting}
                  data-variant="primary"
                  className="fc-button w-full py-2 text-sm"
                >
                  {starting ? 'Đang mở đề thi...' : 'Xác nhận Mã PIN →'}
                </button>
              </form>
            )}
          </div>
        </div>
        <div className="text-center text-xs text-fc-muted py-4">
          Hệ thống tự động lưu nháp bài làm và đo thời gian làm từng câu để giáo viên hỗ trợ sát nhất.
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // STEP 1B: EXAM PREPARATION SCREEN ('ready' — CLOCKS STRICTLY LOCKED)
  // --------------------------------------------------------------------------
  if (phase === 'ready' && examPayload) {
    const totalQuestions = examPayload.questions.length;
    const uniqueParts = Array.from(
      new Set(examPayload.questions.map((q) => q.part))
    ).sort((a, b) => a - b);
    const hasListening = examPayload.questions.some(
      (q) => q.part <= 4 || Boolean(q.audio_url)
    );
    const limitMinutes = examPayload.assignment.time_limit_minutes;
    const { assignment } = examPayload;
    const code = assignment.code.trim();
    const titleWithoutCode = code
      ? assignment.title.replaceAll(code, '').replace(/^[\s:–—·-]+|[\s:–—·-]+$/g, '').trim()
      : assignment.title;
    const title = titleWithoutCode || (code ? 'Bài tập' : assignment.title);
    const sources = Array.from(
      new Set(
        examPayload.questions
          .map((question) => question.source_label?.trim().replace(/\s*[-–·]\s*Q\d+$/i, ''))
          .filter(Boolean)
      )
    );
    const subtitle = [code, sources.length === 1 ? sources[0] : ASSIGNMENT_TYPE_LABELS[assignment.type]]
      .filter(Boolean).join(' · ');
    const partSummary = uniqueParts.length
      ? `Part ${uniqueParts.join(', ')}`
      : 'Tổng hợp';
    const limitSecondsTotal = limitMinutes * 60;
    const draftAnsweredCount = pendingDraftState
      ? Object.keys(pendingDraftState.answers ?? {}).length
      : 0;
    const draftRemainingSec = pendingDraftState
      ? Math.max(0, limitSecondsTotal - effectiveExamElapsed(pendingDraftState.elapsedTotal ?? 0, pendingDraftState.startedAt, examPayload.assignment.allow_pause))
      : limitSecondsTotal;

    return (
      <div className="fc-entry bg-[var(--fc-study-selected)]" data-testid="exam-ready">
        <div className="bg-[var(--fc-ui-surface)]">
          <div className="mx-auto flex max-w-xl items-center px-5 py-1">
            {onGoToStudentHub ? (
              <button
                type="button"
                onClick={() => {
                  stopSpeakerTestAudio();
                  onGoToStudentHub();
                }}
                className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-fc-hover hover:text-fc-pressed"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Về Cổng Học sinh</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  stopSpeakerTestAudio();
                  setPhase('pin');
                }}
                className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-fc-hover hover:text-fc-pressed"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Quay lại</span>
              </button>
            )}
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-5 pb-5 pt-6">
          <p className="text-xs font-bold uppercase leading-4 tracking-[0.09em] text-fc-hover">
            Trước khi làm bài
          </p>
          <section
            aria-labelledby="exam-ready-title"
            className="flex min-w-0 flex-col gap-4 rounded-[18px] border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] p-[18px]"
          >
            <header className="space-y-[5px]">
              <h1 id="exam-ready-title" className="break-words font-semibold text-[34px] leading-[42px] text-[var(--fc-ui-text)] [font-family:var(--fc-font-display)]">
                {title}
              </h1>
              {subtitle ? (
                <p className="break-words text-xs font-medium leading-[18px] text-[var(--fc-ui-muted)]">{subtitle}</p>
              ) : null}
            </header>

            <div aria-hidden="true" className="h-px bg-[var(--fc-ui-divider)]" />

            <div className="space-y-[5px]">
              <p data-testid="exam-ready-summary" className="text-[15px] font-semibold leading-[23px] text-[var(--fc-ui-text)]">
                {partSummary} · {totalQuestions} câu · {limitMinutes} phút
              </p>
              <p className={`text-[13px] font-medium leading-5 ${assignment.show_result_immediately ? 'text-[var(--fc-study-success)]' : 'text-[var(--fc-ui-muted)]'}`}>
                {assignment.show_result_immediately ? 'Xem điểm ngay sau khi nộp' : 'Giáo viên chữa trên lớp'}
              </p>
              {limitMinutes > 0 ? (
                <p className="text-[13px] leading-5 text-[var(--fc-ui-muted)]">
                  Hết giờ hệ thống tự khóa đáp án và nộp bài đã lưu (bản nháp được tự lưu liên tục).
                </p>
              ) : null}
              {hasListening ? (
                <p className="text-[13px] leading-5 text-[var(--fc-ui-muted)]">
                  {assignment.max_audio_replays != null
                    ? `Tối đa ${assignment.max_audio_replays} lần nghe lại mỗi đoạn`
                    : 'Không giới hạn lượt nghe'}
                </p>
              ) : null}
            </div>

            {examFeedbackNotifs.length > 0 ? (
              <div className="space-y-3">
                {examFeedbackNotifs.map((fn) => (
                  <div
                    key={fn.id}
                    data-testid="exam-teacher-feedback-box"
                    className="p-4 sm:p-5 rounded-2xl bg-[var(--fc-study-success-bg)] border-2 border-[var(--fc-study-success)]/35 space-y-2.5 text-left"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--fc-study-success)]">
                        <MessageSquareQuote className="w-4 h-4 shrink-0" />
                        <span>Nhận xét &amp; Lời nhắn của Thầy/Cô</span>
                      </div>
                      {fn.requires_redo ? (
                        <span className="px-2 py-0.5 rounded-full bg-fc-error-bg border border-fc-error/30 text-fc-error text-xs font-extrabold">
                          Cần làm lại theo góp ý
                        </span>
                      ) : null}
                    </div>
                    {fn.summary_preview ? (
                      <p className="text-sm sm:text-base leading-relaxed text-[var(--fc-study-text)] whitespace-pre-wrap font-medium">
                        {fn.summary_preview}
                      </p>
                    ) : null}
                    <FeedbackReadTracker
                      studentId={examPayload.student.id}
                      moduleType="exam"
                      sourceId={fn.source_id}
                      notification={fn}
                      onUpdated={(updated) =>
                        setExamFeedbackNotifs((prev) =>
                          prev.map((item) => (item.id === updated.id ? updated : item))
                        )
                      }
                      onNotify={onNotify}
                    />
                  </div>
                ))}
              </div>
            ) : null}

            {hasListening ? (
              <div className="p-4 rounded-xl bg-fc-selected/70 border border-fc-selected-border flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Headphones className="w-5 h-5 text-fc-primary shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs sm:text-sm font-bold text-fc-pressed">
                      Bài tập có phần Nghe (Listening)
                    </div>
                    <div className="text-xs text-fc-pressed mt-0.5">
                      Hãy bật loa hoặc đeo tai nghe và bấm nghe thử trước khi bắt đầu tính giờ.
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleTestSpeaker}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-fc-selected text-fc-pressed border border-fc-selected-border text-xs font-bold shadow-2xs transition-colors"
                >
                  <Volume2 className="w-4 h-4 text-fc-primary" />
                  <span>
                    {speakerTesting
                      ? 'Đang phát thử...'
                      : speakerTested
                        ? '✓ Nghe thử lại loa / tai nghe'
                        : 'Kiểm tra loa / tai nghe'}
                  </span>
                </button>
              </div>
            ) : null}

            <div id="exam-ready-conditions" className="space-y-1 rounded-[10px] bg-[var(--fc-study-selected)] p-3">
              <p className="text-[13px] font-semibold leading-5 text-[var(--fc-ui-text)]">{pendingDraftState && examPayload.assignment.allow_pause === false
                ? 'Đồng hồ vẫn đang chạy' : 'Chưa bắt đầu tính giờ'}</p>
              <p className="text-xs leading-[18px] text-[var(--fc-ui-text)]">
                {examPayload.assignment.allow_pause === false
                  ? 'Sau khi bắt đầu, thời gian làm bài vẫn tính khi đóng trang. '
                  : 'Đồng hồ chạy sau khi em bấm nút bên dưới. '}
                Hệ thống sẽ ghi nhận khi em chuyển tab trong lúc làm bài.
              </p>
            </div>

            {examPayload.previous_result?.show_result_immediately && (
              <button type="button" className="fc-button min-h-11 w-full" onClick={() => {
                setSubmitResult(examPayload.previous_result ?? null);
                setPhase('submitted');
              }}>
                Xem lại lần nộp gần nhất
              </button>
            )}
            {pendingDraftState ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-fc-pending-bg border border-fc-pending/30 text-xs sm:text-sm text-fc-pending flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Phát hiện phiên làm dở trên trình duyệt:{' '}
                    <b>
                      đã lưu {draftAnsweredCount}/{totalQuestions} câu
                    </b>
                  </span>
                  <span className="font-bold tabular-nums text-fc-pending">
                    Thời gian còn lại: {formatClock(draftRemainingSec)}
                  </span>
                </div>

                <button
                  type="button"
                  aria-describedby="exam-ready-conditions"
                  onClick={() => void handleBeginTakingExam(true)}
                  className="w-full py-3.5 px-5 rounded-xl bg-fc-pending hover:brightness-90 text-fc-on-primary text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
                >
                  <PlayCircle className="w-5 h-5" />
                  <span>
                    Tiếp tục làm bài (đã lưu {draftAnsweredCount}/{totalQuestions} câu)
                  </span>
                </button>

                {examPayload.assignment.allow_pause !== false && <div className="text-center">
                  <button
                    type="button"
                    onClick={() => void handleBeginTakingExam(false)}
                    className="text-xs font-semibold text-fc-muted hover:text-fc-text hover:underline"
                  >
                    Xóa bản nháp này và làm mới từ đầu
                  </button>
                </div>}
              </div>
            ) : (
              <button
                type="button"
                aria-describedby="exam-ready-conditions"
                onClick={() => void handleBeginTakingExam(false)}
                data-variant="primary"
                className="fc-button min-h-12 w-full px-5 text-sm font-semibold"
              >
                Bắt đầu làm bài
              </button>
            )}
          </section>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // STEP 3: SUBMITTED SUMMARY SCREEN
  // --------------------------------------------------------------------------
  if (phase === 'submitted' && submitResult) {
    // This flag is from the completed submission, not potentially stale assignment metadata.
    const resultsReleased = submitResult.show_result_immediately === true;
    const releasedItems = resultsReleased ? submitResult.review_items : [];
    const hasManualAnswers = releasedItems.some(needsManualExamReview);
    const reviewItems = hasManualAnswers
      ? releasedItems.filter((item) => !needsManualExamReview(item))
      : releasedItems;
    const hasReview = reviewItems.length > 0;
    // The response has no final hand-grading status. Do not present provisional totals.
    const counts = resultsReleased && !hasManualAnswers
      ? examReviewCounts(reviewItems, submitResult.score_total) : null;
    const breakdown = resultsReleased
      ? examReviewBreakdown(reviewItems, submitResult.score_total) : null;
    const hasScore = resultsReleased && !hasManualAnswers && Number.isInteger(submitResult.score_total) &&
      Number.isInteger(submitResult.score_correct) && submitResult.score_total > 0 &&
      submitResult.score_correct >= 0 && submitResult.score_correct <= submitResult.score_total;
    const reviewUnits = groupQuestionsForDisplay(reviewItems);
    const orderedReview = reviewUnits.flatMap((unit) => unit.questions);
    const correctionCount = orderedReview.filter(item => !reviewAnswerText(item) || !item.is_correct).length;
    const firstWrong = orderedReview.find((item) => !reviewAnswerText(item) || !item.is_correct);
    const firstUnsure = orderedReview.find((item) => item.is_lucky_guess === true);
    const targetQuestion = firstWrong ?? firstUnsure;
    const pct = hasScore ? Math.round((submitResult.score_correct / submitResult.score_total) * 100) : null;
    const scaledLabel = hasScore ? formatScaledScoreLabel({
      track: examPayload?.assignment.track,
      score_scale_type: submitResult.score_scale_type,
      scaled_score: submitResult.scaled_score,
      score_correct: submitResult.score_correct,
      score_total: submitResult.score_total,
    }) : null;
    const breakdownEntries = hasScore ? Object.entries(submitResult.section_breakdown ?? {}) : [];
    const resultsLocked = submitResult.show_result_immediately === false;
    const returnLabel = onGoToStudentHub ? 'Về Cổng học sinh' : 'Về trang nhận bài';
    const manualNote = 'Bài có câu cần chấm tay; điểm tổng chưa hiển thị.';
    const resultNote = !resultsReleased
      ? resultsLocked ? 'Điểm và đáp án chưa được mở cho bài này.' : 'Thông tin kết quả hiện chưa sẵn sàng.'
      : firstWrong
        ? 'Bắt đầu từ câu sai hoặc bỏ trống đầu tiên, rồi đối chiếu đáp án và đọc lời giải nếu có.'
        : firstUnsure
          ? 'Em đã đánh dấu câu chưa chắc. Xem lại để hiểu vì sao đáp án đúng.'
          : hasManualAnswers
            ? manualNote
            : hasReview
              ? 'Không có câu sai hoặc chưa chắc trong phần được công bố. Em vẫn có thể xem đáp án bên dưới.'
              : hasScore
                ? 'Em có thể xem điểm bên dưới. Chưa có đáp án chi tiết để xem.'
                : 'Hiện chưa có điểm hoặc đáp án để hiển thị.';

    const leaveResults = () => {
      if (onReturnAfterSubmission && examPayload && !recentReview && submitResult !== examPayload.previous_result) {
        const parts = new Set(examPayload.questions.map(question => question.part));
        const part = parts.size === 1 ? Array.from(parts)[0] : undefined;
        const canSeeResult = resultsReleased && !hasManualAnswers && (hasReview || hasScore);
        onReturnAfterSubmission({
          studentId: examPayload.student.id,
          assignmentId: examPayload.assignment.id,
          label: part ? `Part ${part}` : submitResult.assignment_title,
          submittedAt: new Date().toISOString(),
          canSeeResult,
        }, canSeeResult ? {
          payload: { assignment: examPayload.assignment, student: examPayload.student, questions: [] },
          result: submitResult,
        } : null);
        return;
      }
      if (onGoToStudentHub) {
        onGoToStudentHub();
      } else {
        setPhase('pin');
        setSubmitResult(null);
        onSelectAssignmentCode('');
      }
    };
    const openReview = () => {
      const section = resultReviewRef.current;
      if (!section || !targetQuestion) return;
      const card = Array.from(section.querySelectorAll<HTMLElement>('[data-review-question]'))
        .find((item) => item.dataset.reviewQuestion === targetQuestion.question_id);
      const target = card ?? section.querySelector<HTMLElement>('[data-review-heading]');
      target?.focus({ preventScroll: true });
      // An immediate jump keeps keyboard focus and works without motion.
      target?.scrollIntoView({ block: 'start', behavior: 'instant' });
    };

    const hasSplitPassageCluster = reviewUnits.some(
      (u) => (u.part === 6 || u.part === 7) && Boolean(u.sharedPassageText?.trim())
    );

    const renderStandardReviewCard = (
      item: StudentSubmissionResult['review_items'][number],
      idx: number
    ) => {
      const prevItem = idx > 0 ? reviewItems[idx - 1] : null;
      const isSharedWithPrev =
        Boolean(prevItem) &&
        item.part >= 3 &&
        item.part <= 4 &&
        prevItem?.part === item.part &&
        ((Boolean(item.group_id) && prevItem?.group_id === item.group_id) ||
          (Boolean(item.audio_url) && prevItem?.audio_url === item.audio_url));
      const isPassagePart = item.part >= 6;
      const sameAsPrevPassage =
        isPassagePart &&
        Boolean(prevItem) &&
        prevItem?.passage_text === item.passage_text;

      const resolvedScript =
        item.part <= 4
          ? resolveListeningScript(item, reviewItems)
          : { script: '', source: 'none' as const };
      const transcriptText = resolvedScript.script;
      const passageText =
        isPassagePart && !sameAsPrevPassage ? (item.passage_text?.trim() ?? '') : '';

      const answerText = reviewAnswerText(item);
      const unanswered = !answerText;
      const hasExplainContent = Boolean(
        (transcriptText && !isSharedWithPrev) ||
          item.explanation?.trim() ||
          item.evidence_sentence?.trim()
      );
      const isExplainOpen =
        expandedExplanations[item.question_id] ?? showAllExplanations;

      return (
        <div
          key={item.question_id}
          data-review-question={item.question_id}
          tabIndex={-1}
          role="group"
          aria-label={`Câu ${extractQuestionNumber(item, item.order_index || idx + 1)} · Part ${item.part}`}
          className="exercise-question space-y-3 scroll-mt-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[0.85em] font-bold text-[var(--fc-ui-text)]">
                Câu {extractQuestionNumber(item, item.order_index || idx + 1)} · Part {item.part}
              </span>
              <span className="text-[0.75em] text-[var(--fc-ui-muted)]">({item.source_label})</span>
              {unanswered ? (
                <span className="px-2 py-0.5 text-[0.75em] font-bold bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/25 rounded-full">
                  Chưa chọn đáp án
                </span>
              ) : null}
              {item.is_lucky_guess ? (
                <span className="px-2 py-0.5 text-[0.75em] font-bold bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/30 rounded-full">
                  Chưa chắc
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[0.85em] font-bold">
              <span className="text-[var(--fc-ui-muted)]">
                Trả lời: {answerText || '—'} → Đáp án: {item.accepted_answers?.join(' / ') || item.correct_option || '—'}
              </span>
              {item.is_correct ? (
                <span className="text-[var(--fc-study-success-ink)] inline-flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> Đúng
                </span>
              ) : unanswered ? (
                <span className="text-[var(--fc-study-pending)]">Bỏ trống</span>
              ) : (
                <span className="text-[var(--fc-study-error)] inline-flex items-center gap-1">
                  <XCircle className="w-4 h-4" /> Sai
                </span>
              )}
              <FcQuestionFeedbackButton
                compact
                moduleType="exam"
                containerId={examPayload?.assignment.id ?? publicInfo?.id}
                containerTitle={
                  examPayload?.assignment.title ?? publicInfo?.title ?? 'Bài tập trực tuyến'
                }
                itemId={item.question_id}
                itemLabel={`Câu ${extractQuestionNumber(item, item.order_index || idx + 1)} (Part ${item.part})`}
                studentId={examPayload?.student.id ?? null}
                studentName={examPayload?.student.name}
                contextSnapshot={{
                  mode: 'review',
                  part: item.part,
                  questionNumber: extractQuestionNumber(item, item.order_index || idx + 1),
                  questionText: item.question_text,
                  passageExcerpt: (item.passage_text ?? '').slice(0, 400),
                  selectedOption: item.selected_option,
                  correctOption: item.correct_option,
                  sourceLabel: item.source_label,
                }}
              />
            </div>
          </div>

          {item.audio_url && !isSharedWithPrev ? (() => {
            const audioGroup = reviewItems.filter(
              (r) =>
                r.part === item.part &&
                ((Boolean(item.group_id) && r.group_id === item.group_id) ||
                  r.audio_url === item.audio_url)
            );
            const timelinePlan = buildListeningReviewMarkers(
              (audioGroup.length ? audioGroup : [item]).map((r, rIdx) => ({
                questionNumber: extractQuestionNumber(r, r.order_index || rIdx + 1),
                isCorrect: Boolean(r.is_correct),
                evidenceSentence: r.evidence_sentence,
                transcriptText: transcriptText,
              }))
            );
            return (
              <AudioPlayer
                audioUrl={item.audio_url}
                replayCount={0}
                onIncrementReplay={() => {}}
                reviewMode
                markers={timelinePlan.markers}
                reviewCues={parseListeningCues(item.audio_script || audioGroup.find(r => r.audio_script)?.audio_script)}
                evidenceStartRatio={timelinePlan.primaryEvidence?.startRatio ?? null}
                evidenceEndRatio={timelinePlan.primaryEvidence?.endRatio ?? null}
                evidenceLabel={timelinePlan.primaryEvidence?.label ?? null}
              />
            );
          })() : null}

          {passageText ? (
            <div className="text-[1.05em] sm:text-[1.1em] text-[var(--fc-ui-text)] leading-relaxed bg-white p-4 rounded-xl border border-[var(--fc-ui-divider)] whitespace-pre-line">
              {passageText}
            </div>
          ) : null}

          <p className="text-[1.05em] sm:text-[1.1em] leading-relaxed text-[var(--fc-ui-text)] font-medium">
            {item.question_text}
          </p>

          <ExamReviewChoices item={item} />

          {hasExplainContent ? (
            <div className="pt-1 space-y-2.5">
              <button
                type="button"
                onClick={() =>
                  setExpandedExplanations((prev) => ({
                    ...prev,
                    [item.question_id]: !isExplainOpen,
                  }))
                }
                className={`fc-press-btn min-h-11 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs sm:text-sm font-semibold border transition-colors ${
                  isExplainOpen
                    ? 'bg-[var(--fc-study-workspace)] text-[var(--fc-ui-text)] border-[var(--fc-ui-divider)] hover:bg-[var(--fc-ui-divider)]/50'
                    : 'bg-white text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)]'
                }`}
              >
                {isExplainOpen ? (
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

              {isExplainOpen ? (
                <div className="space-y-2.5">
                  {item.part <= 4 && (transcriptText || item.auto_tag_reason) && (!isSharedWithPrev || !item.is_correct || item.is_lucky_guess) ? (
                    <AnnotatedScriptViewer
                      part={item.part}
                      script={transcriptText}
                      primaryTag={!item.is_correct || item.is_lucky_guess ? item.primary_tag : null}
                      autoTagReason={!item.is_correct || item.is_lucky_guess ? item.auto_tag_reason : null}
                      evidence={!item.is_correct || item.is_lucky_guess ? item.diagnostic_evidence : null}
                      showCallout={!item.is_correct || item.is_lucky_guess}
                    />
                  ) : null}

                  {item.explanation ? (
                    <p className="text-[15px] sm:text-base leading-relaxed text-[var(--fc-ui-text)] bg-[var(--fc-study-workspace)] p-3.5 rounded-xl border border-[var(--fc-ui-divider)]">
                      <b>Giải thích:</b> {item.explanation}
                    </p>
                  ) : null}

                  {item.evidence_sentence ? (
                    <p className="fc-evidence-bar text-[15px] sm:text-base leading-relaxed text-[var(--fc-study-success-ink)] italic bg-[var(--fc-study-success-bg)] px-3.5 py-2.5 rounded-r-xl border border-[var(--fc-study-success)]/25">
                      <b>Bằng chứng:</b> &ldquo;{item.evidence_sentence}&rdquo;
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      );
    };

    return (
      <div className="exercise-sheet exercise-review min-h-screen px-4 py-4 sm:py-8">
        <div
          className={`${hasSplitPassageCluster ? 'max-w-[1360px]' : 'max-w-3xl'} mx-auto space-y-5`}
        >
          <section data-testid="exam-result-hero" className="fc-masthead mx-auto max-w-3xl space-y-3 px-4 py-5 sm:px-7">
            <p className="fc-kicker inline-flex items-center gap-2">
              {resultsReleased ? <CheckCircle2 size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
              {resultsLocked ? 'Kết quả chưa công bố' : 'Đã ghi nhận bài làm'}
            </p>
            <h1 ref={resultHeadingRef} tabIndex={-1} className="fc-display">
              {submitResult === examPayload?.previous_result ? 'Xem lại bài đã nộp' : 'Đã nộp bài thành công!'}
            </h1>
            {examPayload?.attempt_block && <p className="text-sm">{examPayload.attempt_block}</p>}
            {(counts || breakdown) && (
              <p data-testid="exam-result-counts" className="text-sm font-semibold">
                {counts
                  ? `${counts.correct} đúng · ${counts.wrong} sai · ${counts.blank} bỏ trống`
                  : breakdown
                    ? `${breakdown.correct} đúng · ${breakdown.needsFix} cần sửa${breakdown.pending > 0 ? ` · ${breakdown.pending} chờ chấm` : ''}`
                    : ''}
              </p>
            )}
            <p className="max-w-[54ch] text-sm leading-relaxed text-[var(--fc-explore-muted)]">
              {resultNote}{hasManualAnswers && targetQuestion ? ' ' + manualNote : ''}
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <button
                type="button"
                data-variant="accent"
                className="fc-button inline-flex items-center justify-center gap-2 px-4 text-sm"
                onClick={targetQuestion ? openReview : leaveResults}
              >
                {firstWrong ? `Chữa ${correctionCount} câu` : firstUnsure ? 'Xem câu chưa chắc' : returnLabel}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
              {targetQuestion ? (
                <button
                  type="button"
                  onClick={leaveResults}
                  className="inline-flex min-h-11 items-center rounded-lg px-1 text-sm text-[var(--fc-explore-muted)] underline underline-offset-4"
                >
                  {returnLabel}
                </button>
              ) : null}
            </div>
          </section>

          {hasScore ? (
            <section aria-label="Điểm bài làm" className="fc-panel mx-auto max-w-3xl space-y-3 p-4 sm:p-5">
              <h2 className="fc-heading">Điểm bài làm</h2>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
                {(breakdown && breakdown.pending > 0
                  ? [
                      { label: 'Đã chấm tự động', value: `${breakdown.correct}/${breakdown.total - breakdown.pending}`, tone: 'default' as const },
                      { label: 'Chờ giáo viên chấm', value: `${breakdown.pending} câu`, tone: 'caution' as const },
                      { label: 'Thời gian', value: formatClock(submitResult.total_seconds), tone: 'default' as const },
                    ]
                  : [
                      { label: 'Số câu đúng', value: `${submitResult.score_correct}/${submitResult.score_total}`, tone: 'default' as const },
                      { label: 'Độ chính xác', value: `${pct}%`, tone: 'default' as const },
                      { label: 'Thời gian', value: formatClock(submitResult.total_seconds), tone: 'default' as const },
                    ]
                ).map(({ label, value, tone }) => (
                  <div
                    key={label}
                    className={`rounded-lg border px-3 py-2 ${
                      tone === 'caution'
                        ? 'border-fc-pending/30 bg-[var(--fc-study-pending-bg)]'
                        : 'border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]'
                    }`}
                  >
                    <dt className={`text-xs ${tone === 'caution' ? 'text-[var(--fc-study-pending)] font-semibold' : 'text-[var(--fc-ui-muted)]'}`}>{label}</dt>
                    <dd className={`font-bold tabular-nums sm:text-lg ${tone === 'caution' ? 'text-[var(--fc-study-pending)]' : 'text-[var(--fc-ui-text)]'}`}>{value}</dd>
                  </div>
                ))}
              </dl>
              {scaledLabel || breakdownEntries.length > 0 ? (
                <div className="max-w-lg mx-auto space-y-2 pt-1">
                  {scaledLabel ? (
                    <div className="p-3.5 rounded-xl bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)]">
                      <div className="text-xs font-bold uppercase tracking-wide text-[var(--fc-ui-muted)]">
                        {submitResult.score_scale_type === 'ielts_band'
                          ? 'Quy đổi IELTS Band 9.0'
                          : 'Quy đổi Thang điểm 10 THPT QG'}
                      </div>
                      <div className="text-2xl font-extrabold text-[var(--fc-ui-text)] mt-0.5">
                        {scaledLabel}
                      </div>
                      {submitResult.is_estimated_band ? (
                        <div className="text-xs text-[var(--fc-ui-muted)] mt-0.5">
                          (Band ước lượng quy đổi theo tỷ lệ từ {submitResult.score_total}/40 câu)
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {breakdownEntries.length > 0 ? (
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {breakdownEntries.map(([fmtKey, stat]) => {
                        const meta =
                          QUESTION_FORMAT_META[
                            fmtKey as keyof typeof QUESTION_FORMAT_META
                          ];
                        return (
                          <span
                            key={fmtKey}
                            className="px-2.5 py-1 rounded-full bg-fc-workspace border border-fc-divider text-xs font-semibold text-fc-text"
                          >
                            {meta?.shortLabel ?? fmtKey}: {stat.correct}/{stat.total}
                          </span>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {targetQuestion ? (
            <ExamDebrief
              key={submitResult.submission_id}
              result={hasManualAnswers ? { ...submitResult, review_items: reviewItems } : submitResult}
              studentId={examPayload?.student.id}
              pin={pin}
            />
          ) : null}
          {hasReview ? (
            <section ref={resultReviewRef} className="exercise-section space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 tabIndex={-1} data-review-heading className="fc-heading scroll-mt-4">
                  Đáp án &amp; Giải thích chi tiết
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showAllExplanations;
                      setShowAllExplanations(next);
                      setExpandedExplanations({});
                    }}
                    className={`inline-flex min-h-11 items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                      showAllExplanations
                        ? 'bg-fc-selected text-fc-pressed border-fc-selected-border hover:bg-fc-selected'
                        : 'bg-white text-fc-text border-fc-divider hover:bg-fc-workspace'
                    }`}
                  >
                    {showAllExplanations ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Ẩn tất cả giải thích</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Hiện tất cả giải thích</span>
                      </>
                    )}
                  </button>

                  <div className="inline-flex items-center gap-1 bg-fc-workspace p-0.5 rounded-lg border border-fc-divider">
                    {([['sm', 'A-'], ['md', 'Mặc định'], ['lg', 'A+']] as const).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => changeReviewFont(k)}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                          reviewFont === k ? 'bg-white text-fc-hover shadow-xs' : 'text-fc-muted'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <HighlightVocabContainer
                enabled
                buttonLabel="+ Lưu từ vào Kho chung"
                onRequestQuickAdd={openQuickVocabModal}
                className="space-y-5"
              >
                {reviewUnits.map((unit, uIdx) => {
                  const isReadingSplit =
                    (unit.part === 6 || unit.part === 7) &&
                    Boolean(unit.sharedPassageText?.trim());

                  if (isReadingSplit) {
                    return (
                      <PassageSplitReviewBlock
                        key={`review-split-${uIdx}-${unit.questions[0]?.question_id}`}
                        unit={unit}
                        reviewFontPx={reviewFontPx}
                        assignmentId={examPayload?.assignment.id ?? publicInfo?.id}
                        assignmentTitle={
                          examPayload?.assignment.title ?? publicInfo?.title ?? 'Bài tập trực tuyến'
                        }
                        studentId={examPayload?.student.id ?? null}
                        studentName={examPayload?.student.name}
                        showAllExplanations={showAllExplanations}
                        expandedExplanations={expandedExplanations}
                        onToggleExplanation={(qId, nextOpen) =>
                          setExpandedExplanations((prev) => ({
                            ...prev,
                            [qId]: nextOpen,
                          }))
                        }
                      />
                    );
                  }

                  return (
                    <div
                      key={`review-std-${uIdx}-${unit.questions[0]?.question_id}`}
                      style={{ fontSize: reviewFontPx }}
                      className="max-w-3xl mx-auto space-y-4"
                    >
                      {unit.questions.map((item, offset) =>
                        renderStandardReviewCard(
                          item,
                          unit.indices[offset] ?? offset
                        )
                      )}
                    </div>
                  );
                })}
              </HighlightVocabContainer>
            </section>
          ) : null}
          {resultsReleased && dueVocabCount > 0 && onGoToVocabPortal && examPayload?.student.id ? (
            <div className="mx-auto max-w-3xl">
              <button
                type="button"
                onClick={() => onGoToVocabPortal(examPayload.student.id)}
                className="fc-link inline-flex items-center gap-2 px-1 text-sm"
              >
                Ôn từ vựng đến hạn ({dueVocabCount})
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>

        <StudentAddSharedVocabModal
          open={Boolean(studentProposeDraft)}
          draft={studentProposeDraft}
          pin={pin || getSavedStudentSessionSync()?.pin || ''}
          studentId={examPayload?.student.id}
          defaultSourceLabel={
            examPayload?.assignment.title || activeCode || 'Bài tập trực tuyến'
          }
          onClose={() => setStudentProposeDraft(null)}
          onSaved={(res) => {
            onNotify?.(
              res.message,
              res.outcome === 'added_shared' ? 'success' : 'info'
            );
          }}
        />
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // STEP 2: ACTIVE CBT EXAM ROOM
  // --------------------------------------------------------------------------
  if (!examPayload || !currentQuestion || !activeUnit) return null;

  const limitSec = activeLimitSec;
  const remainingSec = Math.max(0, limitSec - elapsedTotal);
  const isOverTime = elapsedTotal > limitSec;
  const isGroupUnit = activeUnit.kind === 'group';
  const isAudioGroup = isGroupUnit && (activeUnit.part === 3 || activeUnit.part === 4);
  const isReadingGroup = isGroupUnit && (activeUnit.part === 6 || activeUnit.part === 7);
  const groupQuestions = activeUnit.questions;
  const hasPassage = isGroupUnit
    ? Boolean(activeUnit.sharedPassageText) || isReadingGroup
    : Boolean(currentQuestion.passage_text) || currentQuestion.part >= 6;
  const canShowList = examPayload.questions.every(q => q.part === 5 && !q.passage_text?.trim());
  const { assignment, questions } = examPayload;
  const inList = part5Layout === 'list' && canShowList;
  const showPart = questions.every(q => q.part === currentQuestion.part);
  const examTitle = assignment.title.replaceAll(assignment.code, '').replace(/^[\s:–—·-]+/, '')
    .replace(showPart ? /^Part\s+\d+\s*[:·–-]\s*/i : /^$/, '') || assignment.title;
  const savedLocally = savedAnswers !== null && savedAnswers.clientAttemptId === clientAttemptId &&
    savedAnswers.answers === answers && savedAnswers.textAnswers === textAnswers &&
    savedAnswers.multiAnswers === multiAnswers && savedAnswers.luckyGuesses === luckyGuesses;

  const preReadExpired = preReadState.status === 'expired';

  const prevUnit = activeUnitIdx > 0 ? displayUnits[activeUnitIdx - 1] : undefined;
  const nextUnit =
    activeUnitIdx < displayUnits.length - 1 ? displayUnits[activeUnitIdx + 1] : undefined;

  const jumpToQuestion = (idx: number) => {
    setCurrentIndex(idx);
    if (
      examPayload.assignment.pre_read_seconds &&
      examPayload.assignment.pre_read_seconds > 0
    ) {
      sendPreRead({
        type: 'START',
        durationSeconds: examPayload.assignment.pre_read_seconds,
      });
    }
  };

  const focusQuestion = (idx: number) => {
    setToolsOpen(false);
    if (idx < 0 || isClockPaused) return;
    const id = examPayload.questions[idx].id;
    if (activeUnit.indices.includes(idx) || inList) {
      setCurrentIndex(idx);
    } else {
      jumpToQuestion(idx);
    }
    window.requestAnimationFrame(() => {
      const card = questionRefs.current[id];
      if (!card) return;
      card.focus({ preventScroll: true });
      // Align below the actual sticky bars, including enlarged text and grouped audio.
      const audio = sharedAudio.current;
      const audioHeight = audio && getComputedStyle(audio).position === 'sticky' ? audio.offsetHeight : 0;
      window.scrollBy(0, card.getBoundingClientRect().top - (examHeader.current?.offsetHeight ?? 0) - audioHeight - 12);
    });
  };

  const reviewFirstBlank = () => {
    setConfirmSubmitOpen(false);
    focusQuestion(questions.findIndex(q => !isQuestionDone(q)));
  };

  const changeUnit = (idx: number) => {
    setToolsOpen(false);
    jumpToQuestion(idx);
    window.requestAnimationFrame(() => {
      unitStart.current?.focus({ preventScroll: true });
      unitStart.current?.scrollIntoView({ block: 'start' });
    });
  };

  const renderExamNavigation = () => (
    <nav
      aria-label="Điều hướng bài thi"
      className="fc-exam-nav fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-2 border-t px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:sticky lg:bottom-0 lg:z-20 lg:border-t lg:px-4 lg:py-2.5 lg:bg-[var(--fc-ui-paper)]/96 lg:backdrop-blur-xs"
    >
      <button
        type="button"
        disabled={!prevUnit || isClockPaused}
        onClick={() => { if (prevUnit) changeUnit(prevUnit.indices[0]); }}
        className="fc-button inline-flex shrink-0 items-center justify-center gap-1 px-3 py-2 text-sm"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        {isAudioGroup ? 'Đoạn trước' : 'Câu trước'}
      </button>
      {nextUnit ? (
        <button
          type="button"
          disabled={isClockPaused}
          onClick={() => changeUnit(nextUnit.indices[0])}
          data-variant="primary"
          className="fc-button inline-flex min-w-0 flex-1 items-center justify-center gap-1 px-3 py-2 text-sm sm:flex-none"
        >
          <span>
            {nextUnit.kind === 'group' ? (
              <>Đoạn tiếp theo<span className="hidden sm:inline"> (Câu {nextUnit.startNumber}
                {nextUnit.endNumber !== nextUnit.startNumber && <>–{nextUnit.endNumber}</>})</span></>
            ) : 'Câu tiếp theo'}
          </span>
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      ) : (
        <button
          type="button"
          disabled={isClockPaused}
          onClick={() => setConfirmSubmitOpen(true)}
          data-variant="success"
          className="fc-button inline-flex flex-1 items-center justify-center gap-1.5 px-4 py-2 text-sm sm:flex-none"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          Nộp bài
        </button>
      )}
    </nav>
  );

  const renderGroupInstructionBanner = () => isGroupUnit ? (
    <p className="exercise-hint">
      {isReadingGroup ? 'Đọc văn bản' : 'Nghe đoạn ghi âm'} và trả lời câu {activeUnit.startNumber}
      {activeUnit.startNumber !== activeUnit.endNumber && ` – ${activeUnit.endNumber}`}.
    </p>
  ) : null;

  const renderPreReadTimerBar = () => {
    const showControls =
      examPayload.assignment.pre_read_seconds !== null &&
      examPayload.assignment.pre_read_seconds !== undefined &&
      examPayload.assignment.pre_read_seconds > 0;
    if (!showControls) return null;

    const pct =
      preReadRemaining !== null && preReadDuration > 0
        ? Math.max(0, Math.min(100, Math.round((preReadRemaining / preReadDuration) * 100)))
        : 100;

    return (
      <div className="bg-white border border-fc-selected-border rounded-xl px-4 py-2.5 shadow-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-fc-pressed inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-fc-primary" />
              <span>Luyện đọc nhanh câu hỏi</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {preReadRemaining !== null ? (
              <span
                className={`font-bold tabular-nums px-2 py-0.5 rounded ${
                  preReadExpired
                    ? 'bg-fc-error-bg text-fc-error'
                    : preReadRunning
                      ? 'bg-fc-pending-bg text-fc-pending'
                      : 'bg-fc-workspace text-fc-text'
                }`}
              >
                {preReadExpired
                  ? 'Đã hết thời gian đọc trước!'
                  : `Còn ${String(preReadRemaining).padStart(2, '0')}s để đọc câu hỏi...`}
              </span>
            ) : null}

            {examPayload.assignment.allow_student_toggle_mask !== false &&
            preReadExpired ? (
              <button
                type="button"
                onClick={() => sendPreRead({ type: 'REVEAL' })}
                className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold text-fc-success-ink bg-fc-success-bg border border-fc-success/30 rounded-lg hover:bg-fc-success-bg"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>👁 Hiện chữ câu hỏi</span>
              </button>
            ) : null}
          </div>
        </div>

        {preReadRemaining !== null ? (
          <div className="h-1.5 bg-fc-workspace rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                preReadExpired ? 'bg-[var(--fc-study-error)]' : 'bg-[var(--fc-study-primary)]'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        ) : null}
      </div>
    );
  };

  const renderStickySharedAudio = (extraStickyClass = 'sticky top-[var(--exam-header-height)] z-20') => {
    if (!isAudioGroup) return null;
    const anchorQ = groupQuestions[0];
    const audioRangeLabel =
      activeUnit.startNumber === activeUnit.endNumber
        ? `Audio cho câu ${activeUnit.startNumber}`
        : `Audio cho câu ${activeUnit.startNumber} – ${activeUnit.endNumber}`;

    return (
      <div
        ref={sharedAudio}
        className={`${extraStickyClass} exercise-audio space-y-2`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-fc-pressed">{audioRangeLabel}</span>
          <span className="text-xs text-fc-muted">
            Dùng chung cho {groupQuestions.length} câu bên dưới
          </span>
        </div>
        {activeUnit.sharedAudioUrl ? (
          <AudioPlayer
            key={anchorQ.id}
            audioUrl={activeUnit.sharedAudioUrl}
            replayCount={audioReplays[anchorQ.id] ?? 0}
            maxReplays={examPayload.assignment.max_audio_replays ?? null}
            onAudioReady={(url) =>
              prefetchQueueRef.current?.notifyCurrentAudioReady(
                resolvePlayablePrefetchUrl(url),
              )
            }
            onIncrementReplay={() =>
              setAudioReplays((prev) => {
                const next = { ...prev };
                for (const gq of groupQuestions) {
                  next[gq.id] = (next[gq.id] ?? 0) + 1;
                }
                return next;
              })
            }
          />
        ) : (
          <div className="px-3 py-2 rounded-lg bg-fc-pending-bg border border-fc-pending/30 text-xs text-fc-pending">
            Cụm câu hỏi này chưa gắn file Audio MP3.
          </div>
        )}
      </div>
    );
  };

  const renderQuestionCard = (
    q: StudentQuestionPayload,
    idx: number,
    options?: {
      compact?: boolean;
      hideAudio?: boolean;
      groupTotal?: number;
    }
  ) => {
    const compact = options?.compact ?? false;
    const hideAudio = options?.hideAudio ?? false;
    const picked = answers[q.id];
    const isLucky = Boolean(luckyGuesses[q.id]);
    const visibleChoices = getChoicesForPart(q.part);
    const displayNum = extractQuestionNumber(q, idx + 1);
    const listeningMaskState = resolveListeningMaskDisplay({
      part: q.part,
      maskMode: examPayload?.assignment.listening_mask_mode,
      allowStudentToggle: examPayload?.assignment.allow_student_toggle_mask,
      studentShowTextOverride: listeningRevealMap[q.id] ?? null,
      preReadExpired,
    });

    return (
      <div
        key={q.id}
        tabIndex={-1}
        role="group"
        aria-label={`Câu ${displayNum}`}
        ref={(el) => {
          questionRefs.current[q.id] = el;
        }}
        onClick={(e) => {
          if (compact && !(e.target as Element).closest('button,input')) setCurrentIndex(idx);
        }}
        className="exercise-question"
      >
        <div className="exercise-question-head">
          <div className="flex flex-wrap items-center gap-2">
            <span className="exercise-kicker">Câu {displayNum}</span>
            {!showPart && <span className="exercise-hint">Part {q.part}</span>}
            {(q.source_label && !/^Q\d+$/i.test(q.source_label)) || assignment.code ? (
              <details className="exercise-details-menu" onClick={(e) => e.stopPropagation()}>
                <summary>Chi tiết</summary>
                <div className="exercise-details-popover">
                  {assignment.code ? (
                    <div><span>Mã đề: </span><strong>{assignment.code}</strong></div>
                  ) : null}
                  <div><span>Câu số: </span><strong>{displayNum}</strong></div>
                  {q.source_label && !/^Q\d+$/i.test(q.source_label) ? (
                    <div><span>Nguồn đề: </span><strong>{q.source_label}</strong></div>
                  ) : null}
                </div>
              </details>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {listeningMaskState.isListening && listeningMaskState.canStudentToggle ? (
              <button
                type="button"
                data-testid={`toggle-listening-mask-${q.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  const currentlyMasked = listeningMaskState.maskStem;
                  setListeningRevealMap((prev) => ({
                    ...prev,
                    [q.id]: currentlyMasked,
                  }));
                  if (preReadExpired && currentlyMasked) {
                    sendPreRead({ type: 'REVEAL' });
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                  listeningMaskState.maskStem
                    ? 'bg-fc-selected text-fc-pressed border-fc-selected-border hover:bg-fc-selected'
                    : 'bg-fc-workspace text-fc-text border-fc-divider hover:bg-fc-workspace'
                }`}
              >
                {listeningMaskState.maskStem ? (
                  <>
                    <Eye className="w-3.5 h-3.5 text-fc-primary" />
                    <span>👁 Hiện chữ câu hỏi</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-fc-muted" />
                    <span>🙈 Che chữ câu hỏi (Luyện tai)</span>
                  </>
                )}
              </button>
            ) : null}
            <FcQuestionFeedbackButton
              compact
              moduleType="exam"
              containerId={examPayload?.assignment.id ?? publicInfo?.id}
              containerTitle={
                examPayload?.assignment.title ?? publicInfo?.title ?? 'Bài tập trực tuyến'
              }
              itemId={q.id}
              itemLabel={`Câu ${displayNum} (Part ${q.part})`}
              studentId={examPayload?.student.id ?? null}
              studentName={examPayload?.student.name}
              contextSnapshot={{
                mode: 'taking',
                part: q.part,
                questionNumber: displayNum,
                questionText: q.question_text,
                passageExcerpt: (q.passage_text ?? '').slice(0, 400),
                selectedOption: picked ?? null,
                sourceLabel: q.source_label,
              }}
            />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLuckyGuesses((prev) => ({ ...prev, [q.id]: !prev[q.id] }));
              }}
              className="exercise-flag"
              aria-pressed={isLucky}
              aria-label={isLucky ? 'Đã đánh dấu: Chưa chắc' : 'Chưa chắc'}
              title="Đánh dấu câu chưa chắc để xem lại"
            >
              <Flag size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Audio Player for standalone Listening Parts (1 & 2) */}
        {q.audio_url && !hideAudio ? (
          <AudioPlayer
            key={q.id}
            audioUrl={q.audio_url}
            replayCount={audioReplays[q.id] ?? 0}
            maxReplays={examPayload.assignment.max_audio_replays ?? null}
            onAudioReady={(url) =>
              prefetchQueueRef.current?.notifyCurrentAudioReady(
                resolvePlayablePrefetchUrl(url),
              )
            }
            onIncrementReplay={() =>
              setAudioReplays((prev) => ({ ...prev, [q.id]: (prev[q.id] ?? 0) + 1 }))
            }
          />
        ) : null}

        <div className="relative space-y-3" data-vocab-source={q.source_label}>
          {/* QUY TẮC CỨNG: CHỈ che/làm mờ dòng chữ câu hỏi gốc khi maskStem=true; TUYỆT ĐỐI KHÔNG BAO GIỜ che hay khóa các nút chọn (A), (B), (C), (D) bên dưới */}
          <div className="space-y-1.5">
            {listeningMaskState.maskStem ? (
              <div
                data-testid={`listening-stem-masked-${q.id}`}
                className="rounded-xl border border-fc-selected-border/80 bg-fc-selected/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-fc-pressed">
                  <Headphones className="w-4 h-4 text-fc-primary shrink-0" />
                  <span>
                    {q.part <= 2
                      ? `Listening Part ${q.part} · Đang ẩn Script câu hỏi (chuẩn thi thật) — Nghe băng & bấm (A), (B), (C)${q.part === 1 ? ', (D)' : ''} bên dưới.`
                      : 'Đang che chữ câu hỏi để luyện tai — Nghe băng & chọn phương án (A)–(D) bên dưới.'}
                  </span>
                </span>
                {listeningMaskState.canStudentToggle ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setListeningRevealMap((prev) => ({ ...prev, [q.id]: true }));
                      if (preReadExpired) sendPreRead({ type: 'REVEAL' });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-fc-selected-border text-fc-pressed text-xs font-bold hover:bg-fc-selected shrink-0"
                  >
                    <Eye className="w-3 h-3" />
                    <span>Hiện chữ câu hỏi</span>
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                <ChunkedTextRenderer
                  text={q.question_text}
                  questionId={q.id}
                  targetField="question_text"
                  highlights={chunkHighlightsMap[q.id] ?? []}
                  className="exercise-stem"
                />
              </>
            )}
          </div>

          <div className="space-y-3">
            {q.question_format && q.question_format !== 'mcq_single' ? (
              <ExamQuestionFormatRenderer
                question={q}
                selectedOption={answers[q.id]}
                textAnswer={textAnswers[q.id]}
                multiSelectedOptions={multiAnswers[q.id]}
                compact={Boolean(options?.groupTotal)}
                onSelectSingle={(val) => {
                  setCurrentIndex(idx);
                  handleSelectOption(q.id, val);
                }}
                onChangeText={(val) => {
                  setCurrentIndex(idx);
                  handleChangeTextAnswer(q.id, val);
                }}
                onToggleMulti={(key) => {
                  setCurrentIndex(idx);
                  handleToggleMultiAnswer(q.id, key);
                }}
              />
            ) : (
            <div className="space-y-3">
              {isGuidedReadingRedo && q.part > 4 ? (() => {
                const clueState = clueStepMap[q.id] ?? {
                  signal: '',
                  clueText: '',
                  unlocked: false,
                };
                const wordCount = clueState.clueText
                  .trim()
                  .split(/\s+/)
                  .filter(Boolean).length;
                const canUnlock =
                  wordCount >= 2 ||
                  (Boolean(clueState.signal) && clueState.clueText.trim().length >= 3) ||
                  Boolean(clueState.signal);
                return (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${
                      clueState.unlocked
                        ? 'bg-fc-success-bg/70 border-fc-success/30'
                        : 'bg-fc-selected/80 border-fc-selected-border'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-fc-pressed">
                        {clueState.unlocked
                          ? '✓ Đã hoàn thành Bước 1 (Tìm manh mối) — Đã mở khóa chọn đáp án'
                          : 'Bước 1 (Bắt buộc): Tìm dấu hiệu / từ khóa manh mối trước khi chọn A–D'}
                      </span>
                    </div>

                    {!clueState.unlocked ? (
                      <>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            'Từ loại (N/V/Adj/Adv)',
                            'Thì / Dạng động từ',
                            'Giới từ / Liên từ',
                            'Từ khóa trong đoạn văn',
                            'Nghĩa từ vựng / Collocation',
                          ].map((sig) => {
                            const activeSig = clueState.signal === sig;
                            return (
                              <button
                                key={sig}
                                type="button"
                                onClick={() =>
                                  setClueStepMap((prev) => ({
                                    ...prev,
                                    [q.id]: {
                                      signal: activeSig ? '' : sig,
                                      clueText: clueState.clueText,
                                      unlocked: false,
                                    },
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-full border font-semibold transition-colors ${
                                  activeSig
                                    ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                                    : 'bg-white text-fc-text border-fc-selected-border hover:bg-fc-selected'
                                }`}
                              >
                                {sig}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={clueState.clueText}
                            onChange={(e) =>
                              setClueStepMap((prev) => ({
                                ...prev,
                                [q.id]: {
                                  signal: clueState.signal,
                                  clueText: e.target.value,
                                  unlocked: false,
                                },
                              }))
                            }
                            placeholder="Gõ 2+ từ manh mối thấy trong câu/đoạn (hoặc chọn 1 nhãn ở trên)..."
                            className="flex-1 px-3 py-2 text-xs bg-white border border-fc-selected-border rounded-xl focus:outline-none focus:ring-2 focus:ring-fc-primary/30"
                          />
                          <button
                            type="button"
                            disabled={!canUnlock}
                            onClick={() =>
                              setClueStepMap((prev) => ({
                                ...prev,
                                [q.id]: {
                                  ...clueState,
                                  unlocked: true,
                                },
                              }))
                            }
                            className="fc-press-btn px-3.5 py-2 rounded-[10px] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-45 text-white font-bold shrink-0"
                          >
                            ✓ Xác nhận manh mối &amp; Mở khóa đáp án
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="text-fc-success-ink font-medium">
                        Manh mối đã chốt:{' '}
                        <strong>
                          {[clueState.signal, clueState.clueText.trim()]
                            .filter(Boolean)
                            .join(' · ')}
                        </strong>
                      </div>
                    )}
                  </div>
                );
              })() : null}

            <div
              data-testid={`question-options-grid-${q.id}`}
              data-columns={q.part === 5 || listeningMaskState.maskOptionText ? 2 : 1}
              className={`exercise-options ${
                isGuidedReadingRedo && q.part > 4 && !clueStepMap[q.id]?.unlocked
                  ? 'opacity-45 pointer-events-none select-none'
                  : ''
              }`}
            >
              {visibleChoices.map((opt) => {
                const active = picked === opt;
                const optionDisplayText = listeningMaskState.isListening
                  ? getListeningOptionLabelText(
                      q.part,
                      opt,
                      q.options[opt],
                      listeningMaskState.maskOptionText
                    )
                  : q.options[opt];
                return (
                  <ExerciseChoice
                    key={opt}
                    label={opt}
                    selected={active}
                    disabled={isGuidedReadingRedo && q.part > 4 && !clueStepMap[q.id]?.unlocked}
                    onSelect={() => {
                      setCurrentIndex(idx);
                      handleSelectOption(q.id, opt);
                    }}
                  >
                    {optionDisplayText}
                  </ExerciseChoice>
                );
              })}
            </div>
            </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const examStudentInitials = (() => {
    const parts = (examPayload.student.name ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'HS';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
  })();

  const handleExamRailHome = () => {
    if (onGoToStudentHub) onGoToStudentHub();
    else window.location.assign('/student');
  };

  return (
    <div className="fc-exam fc-exam--with-rail exercise-sheet min-h-screen flex flex-col">
      <aside className="exam-siderail" aria-label="Điều hướng nhanh">
        <button
          type="button"
          className="exam-siderail-brand"
          aria-label="Về trang Hôm nay"
          onClick={handleExamRailHome}
        >
          <img src="/icons/fluency-wordmark.webp?v=20261218" width={40} height={29} alt="" />
        </button>
        <nav className="exam-siderail-nav" aria-label="Các mục học tập">
          <button
            type="button"
            title="Hôm nay"
            aria-label="Hôm nay"
            onClick={handleExamRailHome}
            className="exam-siderail-btn"
          >
            <Home className="size-[19px]" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Đang làm bài"
            aria-label="Đang làm bài"
            aria-current="page"
            className="exam-siderail-btn is-active"
          >
            <FileText className="size-[19px]" aria-hidden="true" />
          </button>
        </nav>
        <div
          className="exam-siderail-avatar"
          title={examPayload.student.name}
          aria-label={examPayload.student.name}
        >
          {examStudentInitials}
        </div>
      </aside>
      {/* Sticky CBT Header */}
      <header ref={examHeader} className="fc-shellbar sticky top-0 z-30 px-3 py-1.5 sm:px-6 lg:py-0">
        <div className="exercise-toolbar">
          <div className="exercise-brand">
            <img src="/icons/fluency-wordmark.webp" alt="Fluency Coach" width="72" height="52" />
            <div className="exercise-topbar-title" data-testid="exam-topbar-identity">
              <h1 title={examTitle}>{examTitle}</h1>
              {currentQuestion.part ? (
                <span className="exercise-topbar-part" data-testid="exam-topbar-part">
                  Part {currentQuestion.part}
                </span>
              ) : null}
            </div>
          </div>
          <button type="button" aria-expanded={toolsOpen} aria-controls="exam-tools"
            className="exercise-tools-toggle" onClick={() => setToolsOpen(open => !open)}>
            Tùy chọn
            {toolsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          <div id="exam-tools" data-open={toolsOpen}>
            <span className="exercise-hint">
              {examPayload.student.name} · {questions.length} câu · {assignment.time_limit_minutes} phút
            </span>
            <StudentFontScaleControl />
            {canShowList ? (
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  setPart5Layout((m) => (m === 'single' ? 'list' : 'single'));
                }}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-fc-text bg-fc-workspace rounded-xl hover:bg-fc-divider"
              >
                {part5Layout === 'single' ? (
                  <>
                    <LayoutList className="w-4 h-4" />
                    <span>Xem dạng danh sách</span>
                  </>
                ) : (
                  <>
                    <SquareCheck className="w-4 h-4" />
                    <span>Xem từng câu</span>
                  </>
                )}
              </button>
            ) : null}

            </div>
            <div
              data-testid="exam-countdown"
              data-tone={isOverTime ? 'danger' : remainingSec <= 120 ? 'caution' : 'neutral'}
              className="exercise-clock"
            >
              <Clock aria-hidden="true" className="w-4 h-4" />
              <span>
                <span className="sr-only">{isOverTime ? 'Quá giờ ' : 'Còn lại '}</span>
                {isOverTime ? `+${formatClock(elapsedTotal - limitSec)}` : formatClock(remainingSec)}
              </span>
            </div>

            <button
              type="button"
              disabled={isClockPaused}
              onClick={() => setConfirmSubmitOpen(true)}
              aria-busy={submitting}
              data-variant="primary"
              className="fc-button exercise-submit"
            >
              Nộp bài <Send size={17} aria-hidden="true" />
            </button>
          <ExamSubmissionStatus
            savedLocally={savedLocally}
            memoryOnly={memoryOnly}
            sending={submitting}
            retrying={offlineSyncState.retrying}
            queued={offlineSyncState.active}
            failed={Boolean(submitError)}
            onRetry={() => void performExamSubmission('manual_retry')}
            onBackup={handleDownloadEmergencyBackup}
          />
        </div>
      </header>

      <HighlightVocabContainer
        enabled
        buttonLabel="+ Lưu từ vào Kho chung"
        onRequestQuickAdd={openQuickVocabModal}
        className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-2.5 lg:py-3 space-y-2.5"
      >
        {timeoutBannerCopy ? (
          <div
            role="status"
            aria-live="polite"
            data-testid="exam-timeout-banner"
            className={`rounded-xl border px-4 py-3 text-xs sm:text-sm ${
              timeoutBannerCopy.tone === 'danger'
                ? 'border-[var(--fc-study-error)]/35 bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]'
                : 'border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
            }`}
          >
            <strong className="font-bold block">{timeoutBannerCopy.title}</strong>
            <span className="text-[var(--fc-ui-text)]">{timeoutBannerCopy.detail}</span>
          </div>
        ) : null}
        {restoredBannerOpen && !offlineSyncState.active ? (
          <div
            role="status"
            data-testid="restored-draft-banner"
            className="bg-fc-success-bg border border-fc-success/30 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-fc-success-ink"
          >
            <span className="inline-flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-fc-success shrink-0" />
              <span>
                Đã khôi phục bài làm gần nhất của bạn ({answeredCount}/
                {examPayload.questions.length} câu đã chọn).
              </span>
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void handleRestartFromScratch()}
                className="inline-flex min-h-11 items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-fc-success-bg text-fc-success-ink border border-fc-success/30 font-bold"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Làm lại từ đầu</span>
              </button>
              <button
                type="button"
                onClick={() => setRestoredBannerOpen(false)}
                className="font-semibold min-h-11 text-fc-success-ink hover:underline"
              >
                Ẩn thông báo
              </button>
            </div>
          </div>
        ) : null}

        {tabAlertBanner ? (
          <div className="bg-fc-pending-bg border border-fc-pending/30 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs text-fc-pending">
            <span className="inline-flex items-center gap-1.5">
              <HelpCircle className="w-4 h-4 text-fc-pending shrink-0" />
              <span>
                Hệ thống ghi nhận em vừa rời màn hình làm bài ({tabSwitchCount} lần). Hãy giữ
                tập trung như thi thật nhé!
              </span>
            </span>
            <button
              type="button"
              onClick={() => setTabAlertBanner(false)}
              className="font-semibold text-fc-pending hover:underline ml-3"
            >
              Đã hiểu
            </button>
          </div>
        ) : null}

        <div inert={isClockPaused} className={isClockPaused ? 'opacity-60' : 'pb-[calc(5rem+env(safe-area-inset-bottom))] sm:pb-0'}>
        <div ref={unitStart} tabIndex={-1} className="exercise-workspace" data-split={hasPassage && !inList}>
          <ExamIndex
            questions={questions}
            answered={answeredCount}
            current={currentIndex}
            flags={luckyGuesses}
            isDone={isQuestionDone}
            onJump={focusQuestion}
            onReview={() => setConfirmSubmitOpen(true)}
            track={assignment.track}
            examTitle={examTitle}
            timeSummary={`${questions.length} câu · ${assignment.time_limit_minutes} phút`}
          />
          <div className="exercise-content">
        {/* Content Area */}
        {inList ? (
          <div>
            {examPayload.questions.map((q, idx) =>
              renderQuestionCard(q, idx, { compact: true })
            )}
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(true)}
                data-variant="success"
                className="fc-button inline-flex items-center gap-1.5 px-4 py-2 text-sm"
              >
                <Send className="w-4 h-4" />
                <span>Nộp bài ngay</span>
              </button>
            </div>
          </div>
        ) : hasPassage ? (
          <div className="space-y-4">
            {renderGroupInstructionBanner()}
            {renderPreReadTimerBar()}
            <div
              ref={splitContainerRef}
              onMouseMove={(e) => {
                if (!isResizingSplitRef.current || !splitContainerRef.current) return;
                const rect = splitContainerRef.current.getBoundingClientRect();
                const pct = ((e.clientX - rect.left) / rect.width) * 100;
                setSplitLeftPct(Math.max(30, Math.min(65, Math.round(pct))));
              }}
              onMouseUp={() => {
                isResizingSplitRef.current = false;
              }}
              onMouseLeave={() => {
                isResizingSplitRef.current = false;
              }}
              className="flex flex-col lg:flex-row gap-3 items-start"
            >
              <div
                style={{ '--split-left': `${splitLeftPct}%` } as React.CSSProperties}
                className="w-full lg:w-[var(--split-left)] shrink-0 space-y-3 lg:sticky lg:top-[var(--exam-header-height)]"
              >
                {renderStickySharedAudio('')}
                <div className="exercise-passage lg:max-h-[calc(100dvh-var(--exam-header-height)-2rem)] lg:overflow-y-auto clean-scroll space-y-3">
                  <div className="flex items-center justify-between pb-2.5 border-b border-fc-divider">
                    <span className="text-xs font-semibold uppercase tracking-wider text-fc-muted">
                      {isAudioGroup
                        ? `Bảng biểu / Hình ảnh Part ${activeUnit.part}`
                        : examPayload.assignment.track === 'ielts'
                        ? 'IELTS Reading Passage'
                        : examPayload.assignment.track === 'thptqg'
                        ? 'Văn bản THPT QG'
                        : `Đoạn văn Part ${activeUnit.part}`}
                    </span>
                    <span className="text-xs text-fc-muted">
                      {isGroupUnit
                        ? `Câu ${activeUnit.startNumber}–${activeUnit.endNumber}`
                        : currentQuestion.source_label}
                    </span>
                  </div>
                  {(() => {
                    const anchorQ = groupQuestions[0] ?? currentQuestion;
                    const rawPassage = isGroupUnit
                      ? activeUnit.sharedPassageText
                      : currentQuestion.passage_text;
                    const isIeltsOrThpt =
                      examPayload.assignment.track === 'ielts' ||
                      examPayload.assignment.track === 'thptqg' ||
                      Boolean(
                        anchorQ.question_format && anchorQ.question_format !== 'mcq_single'
                      );

                    if (isIeltsOrThpt) {
                      return (
                        <SplitReadingAnnotator
                          groupKey={anchorQ.group_id || anchorQ.id}
                          plainText={rawPassage ?? ''}
                          questionLabels={
                            isGroupUnit
                              ? groupQuestions.map(
                                  (_, i) => `Câu ${activeUnit.startNumber + i}`
                                )
                              : [`Câu ${currentIndex + 1}`]
                          }
                        >
                          <ThptRichPassageRenderer
                            text={rawPassage ?? ''}
                            format={anchorQ.question_format}
                          />
                        </SplitReadingAnnotator>
                      );
                    }

                    const passages = splitReadingPassages(rawPassage);
                    if (passages.length > 1) {
                      return (
                        <div className="space-y-3">
                          {passages.map((pText, pIdx) => (
                            <div
                              key={pIdx}
                              className="exercise-paragraph space-y-1.5"
                            >
                              <div className="text-xs font-bold uppercase tracking-wider text-fc-hover">
                                Đoạn văn {pIdx + 1}
                              </div>
                              <div className="exercise-reading-text whitespace-pre-line">
                                {pText}
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    }
                    return (
                      <ChunkedTextRenderer
                        text={rawPassage ?? ''}
                        questionId={anchorQ.id}
                        targetField="passage_text"
                        highlights={chunkHighlightsMap[anchorQ.id] ?? []}
                        className="exercise-reading-text"
                      />
                    );
                  })()}
                </div>
              </div>

              {/* Draggable desktop split divider */}
              <div
                onMouseDown={() => {
                  isResizingSplitRef.current = true;
                }}
                title="Kéo trái/phải để chỉnh độ rộng màn hình chia đôi"
                className="hidden lg:flex w-2 self-stretch min-h-[300px] items-center justify-center cursor-col-resize group select-none"
              >
                <div className="w-1 h-16 rounded-full bg-fc-divider group-hover:bg-fc-primary transition-colors" />
              </div>

              <div className="w-full flex-1 min-w-0 space-y-3">
                {isGroupUnit
                  ? groupQuestions.map((gq, offset) =>
                      renderQuestionCard(gq, activeUnit.indices[offset], {
                        compact: true,
                        hideAudio: true,
                        groupTotal: groupQuestions.length,
                      })
                    )
                  : renderQuestionCard(currentQuestion, currentIndex)}
                {!isClockPaused && renderExamNavigation()}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {renderGroupInstructionBanner()}
            {renderPreReadTimerBar()}
            {renderStickySharedAudio()}
            {isAudioGroup
              ? groupQuestions.map((gq, offset) =>
                  renderQuestionCard(gq, activeUnit.indices[offset], {
                    compact: true,
                    hideAudio: true,
                    groupTotal: groupQuestions.length,
                  })
                )
              : renderQuestionCard(currentQuestion, currentIndex)}
            {!isClockPaused && renderExamNavigation()}
          </div>
        )}
          </div>
        </div>
        </div>
      </HighlightVocabContainer>

      <StudentAddSharedVocabModal
        open={Boolean(studentProposeDraft)}
        draft={studentProposeDraft}
        pin={pin || getSavedStudentSessionSync()?.pin || ''}
        studentId={examPayload?.student.id}
        defaultSourceLabel={
          examPayload?.assignment.title || activeCode || 'Bài tập trực tuyến'
        }
        onClose={() => setStudentProposeDraft(null)}
        onSaved={(res) => {
          onNotify?.(
            res.message,
            res.outcome === 'added_shared' ? 'success' : 'info'
          );
        }}
      />

      {confirmSubmitOpen && !isClockPaused && !isTimeoutLocked && (
        <ExamSubmitDialog
          total={examPayload.questions.length}
          answered={answeredCount}
          localStatus={memoryOnly ? 'memory-only' : savedLocally ? 'saved' : 'saving'}
          onClose={() => setConfirmSubmitOpen(false)}
          onReview={reviewFirstBlank}
          onSubmit={handleConfirmSubmit}
        />
      )}
    </div>
  );
};
