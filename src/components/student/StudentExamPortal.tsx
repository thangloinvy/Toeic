import { recordFailure } from '../../utils/diagnostics';
import { isLiveSupabaseMode } from '../../services/supabaseClient';
import { ExamDebrief } from './StudyCoach';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  Eye,
  EyeOff,
  Flag,
  Headphones,
  HelpCircle,
  KeyRound,
  LayoutList,
  Lock,
  MessageSquareQuote,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Send,
  SquareCheck,
  Volume2,
  WifiOff,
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
import { reviewAnswerText, reviewChoices, needsManualExamReview } from './examResultReview';
import { ChunkedTextRenderer } from '../vocab/ChunkedTextRenderer';
import { HighlightVocabContainer } from '../vocab/HighlightVocabContainer';
import { QuickAddVocabDraft } from '../vocab/QuickAddVocabModal';
import { StudentAddSharedVocabModal } from '../vocab/StudentAddSharedVocabModal';
import { AudioPlayer } from './AudioPlayer';
import { PassageSplitReviewBlock } from './PassageSplitReviewBlock';
import { ExamQuestionFormatRenderer } from '../exam/question-types/ExamQuestionFormatRenderer';
import { SplitReadingAnnotator } from '../exam/question-types/SplitReadingAnnotator';
import { ThptRichPassageRenderer } from '../exam/question-types/ThptRichPassageRenderer';
import { StudentFontScaleControl } from './StudentFontScaleControl';
import { FeedbackReadTracker } from './FeedbackReadTracker';
import { feedbackReceiptService } from '../../services/modules/feedbackReceiptService';
import { LucianQuestionFeedbackButton } from '../ui/lucian';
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

  const [phase, setPhase] = useState<'pin' | 'ready' | 'taking' | 'submitted'>('pin');
  const [examPayload, setExamPayload] = useState<StudentExamStartPayload | null>(null);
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
      setElapsedTotal(pendingDraftState.elapsedTotal ?? 0);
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
  const [submitResult, setSubmitResult] = useState<StudentSubmissionResult | null>(null);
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
  useEffect(() => examDraftStore.subscribe((draft, durable) => {
    if (draft.clientAttemptId === clientAttemptIdRef.current) {
      setVolatileAttempt(durable ? '' : draft.clientAttemptId);
    }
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
  const [highlightedQId, setHighlightedQId] = useState<string | null>(null);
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
    setElapsedTotal(derivedElapsed);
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
      setElapsedTotal((t) => t + 1);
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
  }, [phase, isClockPaused, examPayload]);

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

  const handleSelectOption = (questionId: string, opt: AnswerOption | (string & {})) => {
    const prev = answers[questionId];
    if (!prev) {
      setInitialOptions((p) => ({ ...p, [questionId]: opt }));
    } else if (prev !== opt) {
      setAnswerChanges((p) => ({ ...p, [questionId]: (p[questionId] ?? 0) + 1 }));
    }
    setAnswers((p) => ({ ...p, [questionId]: opt }));
  };

  const handleChangeTextAnswer = (questionId: string, val: string) => {
    setTextAnswers((p) => ({ ...p, [questionId]: val }));
  };

  const handleToggleMultiAnswer = (questionId: string, key: string) => {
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
    const limitSecNow = examPayload.assignment.time_limit_minutes * 60;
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
      <div className="atelier-entry atelier-exam student-portal-root flex flex-col justify-between p-4 sm:p-6">
        <div className="max-w-lg w-full mx-auto mt-8 sm:mt-14 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="atelier-monogram">
                T1
              </div>
              <div>
                <div className="text-base font-bold text-slate-900">Cổng Làm Bài Học Sinh</div>
                <div className="text-sm text-slate-600">TOEIC / IELTS Coach CBT</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StudentFontScaleControl compact />
              {onGoToStudentHub ? (
                <button
                  type="button"
                  onClick={onGoToStudentHub}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Cổng Học sinh</span>
                </button>
              ) : onGoToVocabPortal ? (
                <button
                  type="button"
                  onClick={() => onGoToVocabPortal(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
                >
                  <span>Học Từ Vựng (SRS)</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={onGoToTeacherPortal}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Cổng Giáo viên</span>
              </button>
            </div>
          </div>

          <div className="atelier-panel p-4 sm:p-6 space-y-5">
            {!activeCode ? (
              <div className="space-y-4">
                <div>
                  <h1 className="text-lg font-bold text-slate-900">Nhập mã bài tập được giao</h1>
                  <p className="text-xs text-slate-500 mt-1">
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
                    className="flex-1 px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl uppercase font-semibold tracking-wider focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700"
                  >
                    Mở bài
                  </button>
                </form>

                {!dataService.isLiveSupabase() ? (
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-[11px] font-medium text-slate-500 mb-2">
                      Bài tập mẫu sẵn sàng kiểm thử (PIN: <b>4601</b>):
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {['HW-460', 'DRILL-P5'].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => onSelectAssignmentCode(c)}
                          className="px-3 py-1.5 text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100"
                        >
                          Mở {c}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : loadingInfo ? (
              <div className="py-8 text-center text-sm text-slate-500">
                Đang tải thông tin bài tập <b className="text-slate-800">{activeCode}</b>...
              </div>
            ) : infoError || !publicInfo ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{infoError || 'Mã bài tập không tồn tại.'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectAssignmentCode('')}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  ← Nhập mã bài tập khác
                </button>
              </div>
            ) : publicInfo.status &&
              publicInfo.status !== 'published' &&
              !allowDraftPinEntry ? (
              <div className="py-6 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-bold text-slate-900">{publicInfo.title}</h2>
                  <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                    Bài tập này đang được giáo viên kiểm tra và chưa mở chính thức. Vui lòng quay lại sau.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectAssignmentCode('')}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    ← Nhập mã bài tập khác
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllowDraftPinEntry(true)}
                    className="text-xs font-semibold text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-3 py-1.5 rounded-lg"
                  >
                    Đăng nhập bằng Học sinh Test
                  </button>
                  <button
                    type="button"
                    onClick={onGoToTeacherPortal}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800"
                  >
                    Về Cổng Giáo viên
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleStartExam} className="space-y-5">
                {publicInfo.status && publicInfo.status !== 'published' ? (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
                    Đề đang ở trạng thái Nháp — chỉ Tài khoản Học sinh Test (cùng giáo viên) mới được phép mở và làm thử.
                  </div>
                ) : null}
                <div className="space-y-2 pb-4 border-b border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded-full">
                      {ASSIGNMENT_TYPE_LABELS[publicInfo.type]}
                    </span>
                    <span className="text-xs font-mono text-slate-400">Mã: {publicInfo.code}</span>
                  </div>
                  <h1 className="text-lg font-bold text-slate-900">{publicInfo.title}</h1>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 pt-1">
                    <span>Số câu: <b>{publicInfo.question_count} câu</b></span>
                    <span>Thời gian: <b>{publicInfo.time_limit_minutes} phút</b></span>
                    {publicInfo.student_name ? (
                      <span>Học sinh: <b>{publicInfo.student_name}</b></span>
                    ) : null}
                  </div>
                </div>

                {hasSavedDraft ? (
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
                    Tìm thấy bài làm đang dở trên máy này. Nhập mã PIN để khôi phục và làm tiếp.
                  </div>
                ) : null}

                {savedSession?.pin && autoStartError ? (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5 text-xs">
                    <div className="font-bold text-amber-950">
                      Không thể tự mở đề bằng phiên hiện tại ({savedSession.name || 'Học sinh'})
                    </div>
                    <p className="text-amber-900 leading-relaxed">{autoStartError}</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setReloadNonce((n) => n + 1)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold"
                      >
                        Thử tải lại đề
                      </button>
                      {onGoToStudentHub ? (
                        <button
                          type="button"
                          onClick={onGoToStudentHub}
                          className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-950 font-semibold"
                        >
                          Về Cổng Học sinh
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {startError ? (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                    {startError}
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor="student-exam-pin"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Nhập Mã PIN 4 số của em
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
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
                      className="atelier-field w-full pl-10 pr-4 py-2 text-base tabular-nums tracking-[0.28em]"
                    />
                  </div>
                  {!dataService.isLiveSupabase() ? (
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-[11px] text-slate-400">
                        Gợi ý Demo PIN học sinh Minh Khôi: <b>4601</b>
                      </span>
                      <button
                        type="button"
                        onClick={() => setPin('4601')}
                        className="text-[11px] font-semibold text-blue-600 hover:underline"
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
                  className="atelier-button w-full py-2 text-sm"
                >
                  {starting ? 'Đang mở đề thi...' : 'Xác nhận Mã PIN →'}
                </button>
              </form>
            )}
          </div>
        </div>
        <div className="text-center text-xs text-slate-400 py-4">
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
    const limitSecondsTotal = limitMinutes * 60;
    const draftAnsweredCount = pendingDraftState
      ? Object.keys(pendingDraftState.answers ?? {}).length
      : 0;
    const draftRemainingSec = pendingDraftState
      ? Math.max(0, limitSecondsTotal - (pendingDraftState.elapsedTotal ?? 0))
      : limitSecondsTotal;

    return (
      <div className="atelier-entry atelier-exam flex flex-col justify-between p-4 sm:p-6">
        <div className="max-w-xl w-full mx-auto mt-6 sm:mt-12 space-y-5">
          <div className="flex items-center justify-between gap-2">
            {onGoToStudentHub ? (
              <button
                type="button"
                onClick={() => {
                  stopSpeakerTestAudio();
                  onGoToStudentHub();
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900"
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
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Quay lại</span>
              </button>
            )}

            <span className="text-xs text-slate-500">
              Học sinh: <b className="text-slate-800">{examPayload.student.name}</b>
            </span>
          </div>

          <div className="atelier-panel p-4 sm:p-7 space-y-6">
            <div className="space-y-2 text-center pb-4 border-b border-slate-100">
              <div className="inline-flex items-center gap-2">
                <span className="px-3 py-0.5 text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-full">
                  {ASSIGNMENT_TYPE_LABELS[examPayload.assignment.type]}
                </span>
                <span className="text-xs font-mono text-slate-400">
                  Mã: {examPayload.assignment.code}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug">
                {examPayload.assignment.title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Kiểm tra thông tin bài tập bên dưới. Đồng hồ chỉ bắt đầu chạy khi em bấm nút{' '}
                <b>Bắt đầu làm bài</b>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">Tổng số câu hỏi</div>
                <div className="text-base font-extrabold text-slate-900 mt-0.5">
                  {totalQuestions} câu
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">Các phần trong đề</div>
                <div className="text-base font-extrabold text-slate-900 mt-0.5">
                  {uniqueParts.length > 0
                    ? uniqueParts.map((p) => `Part ${p}`).join(', ')
                    : 'Tổng hợp'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">Thời gian làm bài</div>
                <div className="text-base font-extrabold text-blue-700 mt-0.5">
                  {limitMinutes} phút
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">
                  {hasListening ? 'Giới hạn nghe lại Audio' : 'Chế độ hiển thị đáp án'}
                </div>
                <div className="text-base font-extrabold text-slate-900 mt-0.5">
                  {hasListening
                    ? examPayload.assignment.max_audio_replays != null
                      ? `Tối đa ${examPayload.assignment.max_audio_replays} lần / đoạn`
                      : 'Không giới hạn lượt nghe'
                    : examPayload.assignment.show_result_immediately
                      ? 'Xem điểm ngay sau khi nộp'
                      : 'Giáo viên chữa trên lớp'}
                </div>
              </div>
            </div>

            {examFeedbackNotifs.length > 0 ? (
              <div className="space-y-3">
                {examFeedbackNotifs.map((fn) => (
                  <div
                    key={fn.id}
                    data-testid="exam-teacher-feedback-box"
                    className="p-4 sm:p-5 rounded-2xl bg-[#F4FBF8] border-2 border-[#119C72]/35 space-y-2.5 text-left"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0E7F5D]">
                        <MessageSquareQuote className="w-4 h-4 shrink-0" />
                        <span>Nhận xét &amp; Lời nhắn của Thầy/Cô</span>
                      </div>
                      {fn.requires_redo ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 border border-rose-300 text-rose-800 text-[10px] font-extrabold">
                          Cần làm lại theo góp ý
                        </span>
                      ) : null}
                    </div>
                    {fn.summary_preview ? (
                      <p className="text-sm sm:text-base leading-relaxed text-[#16151B] whitespace-pre-wrap font-medium">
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
              <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Headphones className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs sm:text-sm font-bold text-indigo-950">
                      Bài tập có phần Nghe (Listening)
                    </div>
                    <div className="text-xs text-indigo-800 mt-0.5">
                      Hãy bật loa hoặc đeo tai nghe và bấm nghe thử trước khi bắt đầu tính giờ.
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleTestSpeaker}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-indigo-100 text-indigo-800 border border-indigo-300 text-xs font-bold shadow-2xs transition-colors"
                >
                  <Volume2 className="w-4 h-4 text-indigo-600" />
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

            {pendingDraftState ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs sm:text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Phát hiện phiên làm dở trên trình duyệt:{' '}
                    <b>
                      đã lưu {draftAnsweredCount}/{totalQuestions} câu
                    </b>
                  </span>
                  <span className="font-bold tabular-nums text-amber-900">
                    Thời gian còn lại: {formatClock(draftRemainingSec)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void handleBeginTakingExam(true)}
                  className="w-full py-3.5 px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
                >
                  <PlayCircle className="w-5 h-5" />
                  <span>
                    Tiếp tục làm bài (đã lưu {draftAnsweredCount}/{totalQuestions} câu)
                  </span>
                </button>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => void handleBeginTakingExam(false)}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 hover:underline"
                  >
                    Xóa bản nháp này và làm mới từ đầu
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleBeginTakingExam(false)}
                data-variant="primary"
                className="atelier-button w-full py-3 px-5 text-sm sm:text-base inline-flex items-center justify-center gap-2"
              >
                <PlayCircle className="w-5 h-5" />
                <span>Bắt đầu làm bài</span>
              </button>
            )}
          </div>
        </div>

        <div className="text-center text-xs text-slate-400 py-4">
          Đồng hồ đếm ngược và theo dõi chuyển tab hiện đang khóa — chỉ kích hoạt sau khi bấm Bắt đầu làm bài.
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
    const hasScore = resultsReleased && !hasManualAnswers && Number.isInteger(submitResult.score_total) &&
      Number.isInteger(submitResult.score_correct) && submitResult.score_total > 0 &&
      submitResult.score_correct >= 0 && submitResult.score_correct <= submitResult.score_total;
    const reviewUnits = groupQuestionsForDisplay(reviewItems);
    const orderedReview = reviewUnits.flatMap((unit) => unit.questions);
    const firstWrong = orderedReview.find((item) => item.is_correct === false);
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
      const options = reviewChoices(item);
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
          className={`scroll-mt-4 p-4 sm:p-5 rounded-xl border space-y-3 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--atelier-focus)] ${
            item.is_correct && !item.is_lucky_guess
              ? 'bg-emerald-50/40 border-emerald-200'
              : item.is_lucky_guess
                ? 'bg-amber-50/50 border-amber-200'
                : 'bg-rose-50/40 border-rose-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[0.85em] font-bold text-slate-800">
                Câu {extractQuestionNumber(item, item.order_index || idx + 1)} · Part {item.part}
              </span>
              <span className="text-[0.75em] text-slate-500">({item.source_label})</span>
              {unanswered ? (
                <span className="px-2 py-0.5 text-[0.75em] font-bold bg-orange-100 text-orange-800 border border-orange-300 rounded-full">
                  Chưa chọn đáp án
                </span>
              ) : null}
              {item.is_lucky_guess ? (
                <span className="px-2 py-0.5 text-[0.75em] font-bold bg-amber-100 text-amber-900 border border-amber-400 rounded-full">
                  Không chắc / Khoanh đại
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[0.85em] font-bold">
              <span className="text-slate-500">
                Trả lời: {answerText || '—'} → Đáp án: {item.accepted_answers?.join(' / ') || item.correct_option || '—'}
              </span>
              {item.is_correct ? (
                <span className="text-emerald-700 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> Đúng
                </span>
              ) : unanswered ? (
                <span className="text-orange-700">Bỏ trống</span>
              ) : (
                <span className="text-rose-700 inline-flex items-center gap-1">
                  <XCircle className="w-4 h-4" /> Sai
                </span>
              )}
              <LucianQuestionFeedbackButton
                compact
                moduleType="exam"
                containerId={examPayload?.assignment.id ?? publicInfo?.id}
                containerTitle={
                  examPayload?.assignment.title ?? publicInfo?.title ?? `Bài tập TOEIC`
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

          {item.audio_url && !isSharedWithPrev ? (
            <AudioPlayer
              audioUrl={item.audio_url}
              replayCount={0}
              onIncrementReplay={() => {}}
              reviewMode
            />
          ) : null}

          {passageText ? (
            <div className="text-[1.05em] sm:text-[1.1em] text-slate-900 leading-relaxed bg-white p-4 rounded-lg border border-slate-200 whitespace-pre-line">
              {passageText}
            </div>
          ) : null}

          <p className="text-[1.05em] sm:text-[1.1em] leading-relaxed text-slate-900 font-medium">
            {item.question_text}
          </p>

          <div className="space-y-2">
            {options.map(({ key, isSel, isCorr }) => {
              let cls = 'bg-white border border-slate-200 text-slate-700';
              let badge: string | null = null;
              let icon: React.ReactNode = null;
              if (isSel && isCorr) {
                cls =
                  'bg-emerald-50 border-2 border-emerald-500 font-semibold text-emerald-950';
                badge = 'Em chọn · Đáp án đúng';
                icon = <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />;
              } else if (isSel) {
                cls =
                  'bg-rose-50 border-2 border-rose-500 font-medium text-rose-950';
                badge = 'Em đã chọn (Sai)';
                icon = <XCircle className="w-5 h-5 text-rose-600 shrink-0" />;
              } else if (isCorr) {
                cls =
                  'bg-emerald-50 border-2 border-emerald-500 font-semibold text-emerald-950';
                badge = 'Đáp án đúng';
                icon = <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />;
              }
              return (
                <div
                  key={key}
                  className={`px-4 py-3 rounded-xl flex items-start justify-between gap-3 text-base leading-relaxed ${cls}`}
                >
                  <div className="flex items-start gap-2.5">
                    {icon}
                    <span>
                      <b className="mr-1.5">({key})</b>
                      {item.options?.[key] ?? ''}
                    </span>
                  </div>
                  {badge ? (
                    <span className="shrink-0 px-2 py-0.5 rounded-full bg-white/80 border border-current text-xs font-bold">
                      {badge}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>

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
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                  isExplainOpen
                    ? 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                    : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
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
                    <p className="text-[15px] sm:text-base leading-relaxed text-slate-800 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                      <b>Giải thích:</b> {item.explanation}
                    </p>
                  ) : null}

                  {item.evidence_sentence ? (
                    <p className="text-[15px] sm:text-base leading-relaxed text-slate-700 italic bg-yellow-50/60 px-3.5 py-2.5 rounded border border-yellow-200/70">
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
      <div className="min-h-screen bg-[var(--atelier-paper)] px-4 py-4 sm:py-8">
        <div
          className={`${hasSplitPassageCluster ? 'max-w-[1360px]' : 'max-w-3xl'} mx-auto space-y-5`}
        >
          <section data-testid="exam-result-hero" className="atelier-masthead mx-auto max-w-3xl space-y-3 px-4 py-5 sm:px-7">
            <p className="atelier-kicker inline-flex items-center gap-2">
              {resultsReleased ? <CheckCircle2 size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
              {resultsLocked ? 'Kết quả chưa công bố' : 'Đã ghi nhận bài làm'}
            </p>
            <h1 ref={resultHeadingRef} tabIndex={-1} className="atelier-display">
              Đã nộp bài thành công!
            </h1>
            <p className="max-w-[54ch] text-sm leading-relaxed text-[var(--atelier-on-dark-muted)]">
              {resultNote}{hasManualAnswers && targetQuestion ? ' ' + manualNote : ''}
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <button
                type="button"
                data-variant="accent"
                className="atelier-button inline-flex items-center justify-center gap-2 px-4 text-sm"
                onClick={targetQuestion ? openReview : leaveResults}
              >
                {firstWrong ? 'Xem câu sai hoặc bỏ trống' : firstUnsure ? 'Xem câu chưa chắc' : returnLabel}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
              {targetQuestion ? (
                <button
                  type="button"
                  onClick={leaveResults}
                  className="inline-flex min-h-11 items-center rounded-lg px-1 text-sm text-[var(--atelier-on-dark-muted)] underline underline-offset-4"
                >
                  {returnLabel}
                </button>
              ) : null}
            </div>
          </section>

          {hasScore ? (
            <section aria-label="Điểm bài làm" className="atelier-panel mx-auto max-w-3xl space-y-3 p-4 sm:p-5">
              <h2 className="atelier-heading">Điểm bài làm</h2>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
                {[
                  ['Số câu đúng', `${submitResult.score_correct}/${submitResult.score_total}`],
                  ['Độ chính xác', `${pct}%`],
                  ['Thời gian', formatClock(submitResult.total_seconds)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-[var(--atelier-rule)] bg-[var(--atelier-sky-soft)] px-3 py-2">
                    <dt className="text-xs text-[var(--atelier-muted)]">{label}</dt>
                    <dd className="font-bold tabular-nums text-[var(--atelier-ink)] sm:text-lg">{value}</dd>
                  </div>
                ))}
              </dl>
              {scaledLabel || breakdownEntries.length > 0 ? (
                <div className="max-w-lg mx-auto space-y-2 pt-1">
                  {scaledLabel ? (
                    <div className="p-3.5 rounded-xl bg-[var(--atelier-inset)] border border-[var(--atelier-rule)]">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--atelier-muted)]">
                        {submitResult.score_scale_type === 'ielts_band'
                          ? 'Quy đổi IELTS Band 9.0'
                          : 'Quy đổi Thang điểm 10 THPT QG'}
                      </div>
                      <div className="text-2xl font-extrabold text-[var(--atelier-ink)] mt-0.5">
                        {scaledLabel}
                      </div>
                      {submitResult.is_estimated_band ? (
                        <div className="text-[11px] text-[var(--atelier-muted)] mt-0.5">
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
                            className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700"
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
            <section ref={resultReviewRef} className="atelier-panel p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 tabIndex={-1} data-review-heading className="atelier-heading scroll-mt-4">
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
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                      showAllExplanations
                        ? 'bg-indigo-50 text-indigo-800 border-indigo-300 hover:bg-indigo-100'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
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

                  <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    {([['sm', 'A-'], ['md', 'Mặc định'], ['lg', 'A+']] as const).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => changeReviewFont(k)}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                          reviewFont === k ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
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
                          examPayload?.assignment.title ?? publicInfo?.title ?? 'Bài tập TOEIC'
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
                className="atelier-link inline-flex items-center gap-2 px-1 text-sm"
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
            examPayload?.assignment.title || activeCode || 'Bài tập TOEIC'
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

  const limitSec = examPayload.assignment.time_limit_minutes * 60;
  const remainingSec = Math.max(0, limitSec - elapsedTotal);
  const isOverTime = elapsedTotal > limitSec;
  const isGroupUnit = activeUnit.kind === 'group';
  const isAudioGroup = isGroupUnit && (activeUnit.part === 3 || activeUnit.part === 4);
  const isReadingGroup = isGroupUnit && (activeUnit.part === 6 || activeUnit.part === 7);
  const groupQuestions = activeUnit.questions;
  const hasPassage = isGroupUnit
    ? Boolean(activeUnit.sharedPassageText) || isReadingGroup
    : Boolean(currentQuestion.passage_text) || currentQuestion.part >= 6;
  const isAllPart5 = examPayload.questions.every((q) => q.part === 5);

  const preReadExpired = preReadState.status === 'expired';

  const prevUnit = activeUnitIdx > 0 ? displayUnits[activeUnitIdx - 1] : undefined;
  const nextUnit =
    activeUnitIdx < displayUnits.length - 1 ? displayUnits[activeUnitIdx + 1] : undefined;

  const jumpToQuestion = (idx: number, qId?: string) => {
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
    if (qId) {
      setHighlightedQId(qId);
      window.requestAnimationFrame(() => {
        questionRefs.current[qId]?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      });
    } else {
      setHighlightedQId(null);
    }
  };

  const reviewFirstBlank = () => {
    setConfirmSubmitOpen(false);
    setToolsOpen(false);
    const idx = examPayload.questions.findIndex((q) => !isQuestionDone(q));
    if (idx < 0 || isClockPaused) return;
    const id = examPayload.questions[idx].id;
    if (activeUnit.indices.includes(idx) || (part5Layout === 'list' && isAllPart5)) {
      setCurrentIndex(idx);
      setHighlightedQId(id);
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
      className="atelier-exam-nav fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-2 border-t px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:static sm:border-0 sm:px-0 sm:pt-1 sm:pb-0"
    >
      <button
        type="button"
        disabled={!prevUnit || isClockPaused}
        onClick={() => { if (prevUnit) changeUnit(prevUnit.indices[0]); }}
        className="atelier-button inline-flex shrink-0 items-center justify-center gap-1 px-3 py-2 text-sm"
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
          className="atelier-button inline-flex min-w-0 flex-1 items-center justify-center gap-1 px-3 py-2 text-sm sm:flex-none"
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
          className="atelier-button inline-flex flex-1 items-center justify-center gap-1.5 px-4 py-2 text-sm sm:flex-none"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          Nộp bài
        </button>
      )}
    </nav>
  );

  const renderGroupInstructionBanner = () => {
    if (!isGroupUnit) return null;
    const rangeLabel =
      activeUnit.startNumber === activeUnit.endNumber
        ? `Câu ${activeUnit.startNumber}`
        : `Câu ${activeUnit.startNumber} – ${activeUnit.endNumber}`;
    const qRangePhrase =
      activeUnit.startNumber === activeUnit.endNumber
        ? `câu ${activeUnit.startNumber}`
        : `câu ${activeUnit.startNumber} đến câu ${activeUnit.endNumber}`;

    return (
      <div className="atelier-priority px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="atelier-badge uppercase tracking-wide">
            PART {activeUnit.part} · {rangeLabel}
          </span>
          <span className="text-[11px] font-medium text-[var(--atelier-muted)]">
            {isReadingGroup
              ? `Hiển thị cùng lúc ${groupQuestions.length} câu theo đoạn văn`
              : `Hiển thị cùng lúc ${groupQuestions.length} câu trong đoạn nghe`}
          </span>
        </div>
        <p className="text-xs sm:text-sm mt-1.5 font-medium">
          {isReadingGroup
            ? `Đọc văn bản bên trái và trả lời ${groupQuestions.length} câu hỏi từ ${qRangePhrase}.`
            : activeUnit.part === 3
              ? `Nghe đoạn hội thoại dưới đây và trả lời ${groupQuestions.length} câu hỏi từ ${qRangePhrase}.`
              : `Nghe bài nói ngắn dưới đây và trả lời ${groupQuestions.length} câu hỏi từ ${qRangePhrase}.`}
        </p>
      </div>
    );
  };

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
      <div className="bg-white border border-indigo-200 rounded-xl px-4 py-2.5 shadow-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-indigo-900 inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-indigo-600" />
              <span>Luyện đọc nhanh câu hỏi</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {preReadRemaining !== null ? (
              <span
                className={`font-bold tabular-nums px-2 py-0.5 rounded ${
                  preReadExpired
                    ? 'bg-rose-100 text-rose-800'
                    : preReadRunning
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-slate-100 text-slate-700'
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
                className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold text-emerald-900 bg-emerald-100 border border-emerald-300 rounded-lg hover:bg-emerald-200"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>👁 Hiện chữ câu hỏi</span>
              </button>
            ) : null}
          </div>
        </div>

        {preReadRemaining !== null ? (
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                preReadExpired ? 'bg-rose-500' : 'bg-indigo-600'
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
        className={`${extraStickyClass} bg-white/95 backdrop-blur-xs border border-blue-200 rounded-xl p-3.5 shadow-sm space-y-2`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-blue-900">{audioRangeLabel}</span>
          <span className="text-[11px] text-slate-500">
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
          <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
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
      groupPos?: number;
      groupTotal?: number;
    }
  ) => {
    const compact = options?.compact ?? false;
    const hideAudio = options?.hideAudio ?? false;
    const picked = answers[q.id];
    const isLucky = Boolean(luckyGuesses[q.id]);
    const isFocusedInGroup = highlightedQId === q.id && isAudioGroup;
    const visibleChoices = getChoicesForPart(q.part);
    const displayNum = extractQuestionNumber(q, idx + 1);
    const listeningMaskState = resolveListeningMaskDisplay({
      part: q.part,
      maskMode: examPayload?.assignment.listening_mask_mode,
      allowStudentToggle: examPayload?.assignment.allow_student_toggle_mask,
      studentShowTextOverride: listeningRevealMap[q.id] ?? null,
      preReadExpired,
    });

    const cardBorderClass = isFocusedInGroup
      ? 'border-blue-500 ring-2 ring-blue-400/50 bg-blue-50/10'
      : isLucky
        ? 'border-amber-400 bg-amber-50/20'
        : picked
          ? 'border-emerald-300 bg-emerald-50/15'
          : compact && idx === currentIndex
            ? 'border-blue-400'
            : 'border-slate-200';

    return (
      <div
        key={q.id}
        tabIndex={-1}
        role="group"
        aria-label={`Câu ${displayNum}`}
        ref={(el) => {
          questionRefs.current[q.id] = el;
        }}
        onClick={() => {
          if (compact) setCurrentIndex(idx);
          if (isFocusedInGroup) setHighlightedQId(null);
        }}
        className={`bg-white border rounded-xl ${
          options?.groupTotal ? 'p-4 space-y-3' : 'p-5 space-y-4'
        } transition-all ${cardBorderClass}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 text-xs font-bold bg-slate-900 text-white rounded-md">
              Câu {displayNum}
            </span>
            {options?.groupTotal ? (
              <span className="text-xs font-medium text-slate-500">
                (Câu {Number(options.groupPos ?? 0) + 1}/{options.groupTotal} trong đoạn nghe)
              </span>
            ) : (
              <span className="px-2 py-0.5 text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded">
                Part {q.part}
              </span>
            )}
            {q.source_label ? (
              <span className="text-[11px] text-[var(--atelier-muted)]">{q.source_label}</span>
            ) : null}
            {picked ? (
              <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 rounded-full">
                Đã chọn {picked}
              </span>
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
                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {listeningMaskState.maskStem ? (
                  <>
                    <Eye className="w-3.5 h-3.5 text-indigo-600" />
                    <span>👁 Hiện chữ câu hỏi</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                    <span>🙈 Che chữ câu hỏi (Luyện tai)</span>
                  </>
                )}
              </button>
            ) : null}
            <LucianQuestionFeedbackButton
              compact
              moduleType="exam"
              containerId={examPayload?.assignment.id ?? publicInfo?.id}
              containerTitle={
                examPayload?.assignment.title ?? publicInfo?.title ?? 'Bài tập TOEIC'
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
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                isLucky
                  ? 'bg-amber-100 text-amber-900 border-amber-400'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-amber-50 hover:text-amber-800'
              }`}
              title="Bấm nếu em không chắc chắn và đang đoán mò"
            >
              <Flag className="w-3 h-3" />
              <span>{isLucky ? 'Đã đánh dấu: Không chắc / Khoanh đại' : 'Không chắc / Khoanh đại'}</span>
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
                className="rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-950">
                  <Headphones className="w-4 h-4 text-indigo-600 shrink-0" />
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
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-indigo-300 text-indigo-800 text-[11px] font-bold hover:bg-indigo-100 shrink-0"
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
                  className={`${
                    options?.groupTotal ? 'text-sm sm:text-[15px]' : 'text-base'
                  } font-medium text-slate-900 leading-relaxed`}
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
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : 'bg-indigo-50/80 border-indigo-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-indigo-950">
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
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-100'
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
                            className="flex-1 px-3 py-2 text-xs bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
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
                            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white font-bold shrink-0"
                          >
                            ✓ Xác nhận manh mối &amp; Mở khóa đáp án
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="text-emerald-800 font-medium">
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
              className={`grid grid-cols-1 ${options?.groupTotal ? 'sm:grid-cols-2' : ''} gap-2.5 transition-opacity ${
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
                  <button
                    key={opt}
                    type="button"
                    disabled={
                      isGuidedReadingRedo && q.part > 4 && !clueStepMap[q.id]?.unlocked
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      setCurrentIndex(idx);
                      handleSelectOption(q.id, opt);
                    }}
                    className={`w-full text-left min-h-[48px] px-4 ${
                      options?.groupTotal ? 'py-3' : 'py-3.5'
                    } rounded-xl border-2 text-base flex items-center justify-between gap-2.5 ${
                      active
                        ? 'bg-blue-50 border-blue-500 text-blue-950 font-medium'
                        : 'bg-white border-slate-200 text-slate-900 hover:border-blue-300 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-lg border flex items-center justify-center text-xs font-bold shrink-0 ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {opt}
                      </span>
                      <span className="text-xs sm:text-sm">{optionDisplayText}</span>
                    </span>
                  </button>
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

  return (
    <div className="atelier-exam min-h-screen flex flex-col">
      {/* Sticky CBT Header */}
      <header ref={examHeader} className="atelier-shellbar sticky top-0 z-30 px-3 py-1.5 sm:px-6 sm:py-3">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-x-1 sm:gap-3">
          <div className="contents sm:block sm:min-w-0">
            <div className="flex w-full min-w-0 items-center gap-2">
              <span className="atelier-badge">
                CBT
              </span>
              <h1 className="text-sm font-bold text-slate-900 truncate">
                {examPayload.assignment.title}
              </h1>
              <span
                className="hidden sm:inline px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-slate-100 text-slate-500 border border-slate-200 rounded shrink-0"
                title={`Phiên bản ${__APP_VERSION__} (Build ${__BUILD_DATE__})`}
              >
                v{__APP_VERSION__}
              </span>
              <button type="button" aria-expanded={toolsOpen} aria-controls="exam-tools"
                className="atelier-button ml-auto inline-flex shrink-0 items-center gap-1 px-2 text-xs sm:hidden"
                onClick={() => setToolsOpen((open) => !open)}>
                Tùy chọn
                {toolsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
            </div>
            <div className="text-xs font-semibold text-slate-700 sm:mt-0.5 sm:text-sm sm:font-normal">
              <span className={toolsOpen ? 'block sm:inline' : 'hidden sm:inline'}>Học sinh: <b>{examPayload.student.name}</b><span className="hidden sm:inline"> • </span></span>
              Đã làm {answeredCount}/{examPayload.questions.length}<span className="hidden sm:inline"> câu</span>
            </div>
          </div>

          <div className="contents sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
            <div id="exam-tools" className={`${toolsOpen ? 'flex' : 'hidden'} order-last w-full flex-wrap items-center justify-between gap-2 py-2 sm:contents`}>
            <StudentFontScaleControl compact />
            {isAllPart5 ? (
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  setPart5Layout((m) => (m === 'single' ? 'list' : 'single'));
                }}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-slate-800 bg-slate-100 rounded-xl hover:bg-slate-200"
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
              data-tone={isOverTime ? 'danger' : remainingSec <= 120 ? 'caution' : 'neutral'}
              className="atelier-badge gap-1 rounded-lg px-2 py-2 text-xs tabular-nums sm:min-h-[42px] sm:gap-1.5 sm:px-3.5 sm:text-sm"
            >
              <Clock aria-hidden="true" className="w-4 h-4" />
              <span>
                <span className="sr-only sm:not-sr-only">{isOverTime ? 'Quá giờ ' : 'Còn lại '}</span>
                {isOverTime ? `+${formatClock(elapsedTotal - limitSec)}` : formatClock(remainingSec)}
              </span>
            </div>

            <button
              type="button"
              disabled={isClockPaused}
              onClick={() => setConfirmSubmitOpen(true)}
              aria-busy={submitting}
              data-variant="success"
              className="atelier-button inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-sm sm:text-base"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Đang nộp...' : 'Nộp bài'}</span>
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div aria-hidden="true" className="atelier-progress-track max-w-[1360px] mx-auto mt-1 sm:mt-2.5 h-1">
          <div
            className="atelier-progress-fill h-full"
            style={{ transform: `scaleX(${answeredCount / Math.max(1, examPayload.questions.length)})` }}
          />
        </div>
      </header>

      <HighlightVocabContainer
        enabled
        buttonLabel="+ Lưu từ vào Kho chung"
        onRequestQuickAdd={openQuickVocabModal}
        className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-5 space-y-4"
      >
        {memoryOnly && (
          <div role="alert" className="rounded-2xl bg-rose-50 border border-rose-300 p-4 text-sm text-rose-950">
            <b>Chưa thể lưu bài trên thiết bị.</b> Bài chỉ còn trong tab này. Đừng đóng hoặc tải lại trang trước khi nộp thành công.
            <button type="button" onClick={handleDownloadEmergencyBackup}
              className="block mt-3 rounded-xl bg-rose-700 px-4 py-3 font-bold text-white">
              Tải bản sao bài làm ngay (.json)
            </button>
          </div>
        )}
        {offlineSyncState.active ? (
          <div
            role="status"
            data-testid="offline-submission-shield"
            className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center shrink-0">
                  <WifiOff className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-extrabold text-amber-950">
                    {memoryOnly ? 'Chưa nộp được bài. Hãy giữ tab này mở và tải bản sao.' : 'Bài đang chờ gửi lại khi có mạng.'}
                  </div>
                  <p className="text-xs text-amber-900">
                    Mã phiên nộp chống trùng:{' '}
                    <span className="font-mono font-semibold">
                      {(clientAttemptId || clientAttemptIdRef.current).slice(0, 8)}
                    </span>
                    {' · '}
                    {offlineSyncState.retrying
                      ? 'Đang tự động gửi lại bài lên máy chủ...'
                      : offlineSyncState.isOnline
                        ? 'Đã phát hiện có mạng trở lại — sẵn sàng nộp lại.'
                        : 'Đang chờ Wi-Fi / 4G kết nối lại (đừng tắt trình duyệt nếu có thể).'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={submitting || offlineSyncState.retrying}
                  onClick={() => void performExamSubmission('manual_retry')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-2xs disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${offlineSyncState.retrying ? 'animate-spin' : ''}`} />
                  <span>{offlineSyncState.retrying ? 'Đang nộp lại...' : 'Thử nộp lại ngay'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadEmergencyBackup}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-amber-100 text-amber-950 border border-amber-300 text-xs font-bold shadow-2xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải file sao lưu bài làm .json</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {restoredBannerOpen && !offlineSyncState.active ? (
          <div
            role="status"
            data-testid="restored-draft-banner"
            className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950"
          >
            <span className="inline-flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Đã khôi phục bài làm gần nhất của bạn ({answeredCount}/
                {examPayload.questions.length} câu đã chọn).
              </span>
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void handleRestartFromScratch()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Làm lại từ đầu</span>
              </button>
              <button
                type="button"
                onClick={() => setRestoredBannerOpen(false)}
                className="font-semibold text-emerald-800 hover:underline"
              >
                Ẩn thông báo
              </button>
            </div>
          </div>
        ) : null}

        {submitError ? (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900"
          >
            <span className="inline-flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Không thể nộp bài: {submitError}</span>
            </span>
            <button
              type="button"
              onClick={() => setSubmitError('')}
              className="font-semibold text-rose-800 hover:underline"
            >
              Đóng
            </button>
          </div>
        ) : null}

        {tabAlertBanner ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs text-amber-900">
            <span className="inline-flex items-center gap-1.5">
              <HelpCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Hệ thống ghi nhận em vừa rời màn hình làm bài ({tabSwitchCount} lần). Hãy giữ
                tập trung như thi thật nhé!
              </span>
            </span>
            <button
              type="button"
              onClick={() => setTabAlertBanner(false)}
              className="font-semibold text-amber-800 hover:underline ml-3"
            >
              Đã hiểu
            </button>
          </div>
        ) : null}

        <div inert={isClockPaused} className={isClockPaused ? 'opacity-60' : 'pb-[calc(5rem+env(safe-area-inset-bottom))] sm:pb-0'}>
        {/* Grouped Question Navigator */}
        {part5Layout === 'single' ? (
          <div className="flex flex-wrap items-center gap-2 pb-1">
            {displayUnits.map((unit, uIdx) => {
              const isUnitActive = uIdx === activeUnitIdx;
              if (unit.kind === 'group' && unit.questions.length > 1) {
                return (
                  <div
                    key={`nav-grp-${unit.indices[0]}`}
                    className={`inline-flex items-center gap-1 p-1 rounded-xl border transition-colors ${
                      isUnitActive
                        ? 'bg-blue-50/70 border-blue-300'
                        : 'bg-white border-slate-200'
                    }`}
                    title={`Part ${unit.part} (Câu ${unit.startNumber}–${unit.endNumber})`}
                  >
                    <span className="px-1.5 text-[10px] font-bold text-slate-400">
                      P{unit.part}
                    </span>
                    {unit.questions.map((gq, offset) => {
                      const qIdx = unit.indices[offset];
                      const qNum = extractQuestionNumber(gq, qIdx + 1);
                      const isDone = isQuestionDone(gq);
                      const isFlag = Boolean(luckyGuesses[gq.id]);
                      const isFocused = isUnitActive && qIdx === currentIndex;
                      return (
                        <button
                          key={gq.id}
                          type="button"
                          onClick={() => jumpToQuestion(qIdx, gq.id)}
                          className={`min-w-[34px] h-7 px-2 rounded-lg text-xs font-semibold border tabular-nums flex items-center justify-center gap-1 ${
                            isFocused
                              ? 'bg-blue-600 text-white border-blue-600'
                              : isDone
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                : isUnitActive
                                  ? 'bg-white text-blue-800 border-blue-200 hover:bg-blue-100/50'
                                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <span>{qNum}</span>
                          {isFlag ? (
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isFocused ? 'bg-amber-300' : 'bg-amber-500'
                              }`}
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                );
              }

              const singleQ = unit.questions[0];
              const qIdx = unit.indices[0];
              const qNum = extractQuestionNumber(singleQ, qIdx + 1);
              const isCurr = qIdx === currentIndex;
              const isDone = isQuestionDone(singleQ);
              const isFlag = Boolean(luckyGuesses[singleQ.id]);
              return (
                <button
                  key={singleQ.id}
                  type="button"
                  onClick={() => jumpToQuestion(qIdx)}
                  className={`min-w-[38px] h-9 px-2.5 rounded-xl text-xs font-semibold border tabular-nums flex items-center justify-center gap-1 ${
                    isCurr
                      ? 'bg-blue-600 text-white border-blue-600'
                      : isDone
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>{qNum}</span>
                  {isFlag ? (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isCurr ? 'bg-amber-300' : 'bg-amber-500'
                      }`}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Anchor above any shared passage/audio when moving between units. */}
        <div ref={unitStart} tabIndex={-1} className="scroll-mt-[calc(var(--exam-header-height)+0.75rem)] outline-none" />
        {/* Content Area */}
        {part5Layout === 'list' && isAllPart5 ? (
          <div className="max-w-3xl mx-auto space-y-4">
            {examPayload.questions.map((q, idx) =>
              renderQuestionCard(q, idx, { compact: true })
            )}
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(true)}
                data-variant="success"
                className="atelier-button inline-flex items-center gap-1.5 px-4 py-2 text-sm"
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
                <div className="bg-white border border-slate-200 rounded-xl p-5 lg:max-h-[calc(100vh-260px)] lg:overflow-y-auto clean-scroll space-y-3">
                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      {isAudioGroup
                        ? `Bảng biểu / Hình ảnh Part ${activeUnit.part}`
                        : examPayload.assignment.track === 'ielts'
                        ? 'IELTS Reading Passage'
                        : examPayload.assignment.track === 'thptqg'
                        ? 'Văn bản THPT QG'
                        : `Đoạn văn Part ${activeUnit.part}`}
                    </span>
                    <span className="text-xs text-slate-400">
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
                              className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200 space-y-1.5"
                            >
                              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                                Đoạn văn {pIdx + 1}
                              </div>
                              <div className="text-[14px] leading-relaxed text-slate-800 whitespace-pre-line">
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
                        className="text-[15px] leading-7 text-slate-800"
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
                <div className="w-1 h-16 rounded-full bg-slate-200 group-hover:bg-indigo-400 transition-colors" />
              </div>

              <div className="w-full flex-1 min-w-0 space-y-3">
                {isGroupUnit
                  ? groupQuestions.map((gq, offset) =>
                      renderQuestionCard(gq, activeUnit.indices[offset], {
                        compact: true,
                        hideAudio: true,
                        groupPos: offset,
                        groupTotal: groupQuestions.length,
                      })
                    )
                  : renderQuestionCard(currentQuestion, currentIndex)}
                {!isClockPaused && renderExamNavigation()}
              </div>
            </div>
          </div>
        ) : (
          <div className={`${isAudioGroup ? 'max-w-4xl' : 'max-w-3xl'} mx-auto space-y-3`}>
            {renderGroupInstructionBanner()}
            {renderPreReadTimerBar()}
            {renderStickySharedAudio()}
            {isAudioGroup
              ? groupQuestions.map((gq, offset) =>
                  renderQuestionCard(gq, activeUnit.indices[offset], {
                    compact: true,
                    hideAudio: true,
                    groupPos: offset,
                    groupTotal: groupQuestions.length,
                  })
                )
              : renderQuestionCard(currentQuestion, currentIndex)}
            {!isClockPaused && renderExamNavigation()}
          </div>
        )}
        </div>
      </HighlightVocabContainer>

      <StudentAddSharedVocabModal
        open={Boolean(studentProposeDraft)}
        draft={studentProposeDraft}
        pin={pin || getSavedStudentSessionSync()?.pin || ''}
        studentId={examPayload?.student.id}
        defaultSourceLabel={
          examPayload?.assignment.title || activeCode || 'Bài tập TOEIC'
        }
        onClose={() => setStudentProposeDraft(null)}
        onSaved={(res) => {
          onNotify?.(
            res.message,
            res.outcome === 'added_shared' ? 'success' : 'info'
          );
        }}
      />

      {confirmSubmitOpen && !isClockPaused && (
        <ExamSubmitDialog
          total={examPayload.questions.length}
          answered={answeredCount}
          onClose={() => setConfirmSubmitOpen(false)}
          onReview={reviewFirstBlank}
          onSubmit={handleConfirmSubmit}
        />
      )}
    </div>
  );
};
