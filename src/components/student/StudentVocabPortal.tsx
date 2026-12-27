import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Clock,
  KeyRound,
  Layers,
  Plus,
  Sparkles,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import { VocabStarsDailyBar } from '../vocab/VocabStarsDailyBar';
import {
  createEmptyVocabStarWalletState,
  type StudentAuditionShopState,
} from '../../utils/auditionShopCatalog';
import {
  getSavedStudentSessionSync,
  hasActiveStudentSession,
  isInvalidStudentPinError,
  saveStudentSessionSync,
  subscribeStudentSession,
} from '../../utils/studentSessionStorage';
import {
  StudentBulkAddVocabResult,
  StudentVocabRequestResult,
  VocabCardRecord,
} from '../../types';
import {
  FlashcardRevealStep,
  cleanTargetVocabWord,
  getNextRevealStep,
  splitExampleAndTranslation,
} from '../../utils/flashcardClozeMasker';
import {
  AUTO_SPEAK_FLIP_STORAGE_KEY,
  ResolvedCardDirection,
  VocabStudyDirection,
  buildMixedDirectionsForQueue,
  checkTypedVocabAnswer,
  isTypingKeyboardEventTarget,
  loadBooleanPref,
  loadSavedStudyDirection,
  pickMixedCardDirection,
  resolveVocabReviewTelemetry,
  saveBooleanPref,
  saveStudyDirection,
  speakEnglishWord,
} from '../../utils/vocabStudy';
import { TypingCheckResult } from '../vocab/ReverseRecallCard';
import { ProgressiveFlashcardCard } from '../vocab/ProgressiveFlashcardCard';
import '../vocab/contextReview.css';
import { StudentAddSharedVocabModal } from '../vocab/StudentAddSharedVocabModal';
import { StudentBulkImportVocabModal } from '../vocab/StudentBulkImportVocabModal';
import { StudyDirectionSelector } from '../vocab/StudyDirectionSelector';
import { VocabMediaPreloader } from '../vocab/VocabMediaPreloader';
import { StudentFontScaleControl } from './StudentFontScaleControl';
import { FcQuestionFeedbackButton } from '../ui/patterns';
import { ContextMascot } from '../mascots/ContextMascot';
import { formatExamReviewTime } from './examResultReview';

interface StudentVocabPortalProps {
  studentId?: string | null;
  embedded?: boolean;
  embeddedStudent?: {
    id: string;
    name: string;
    vocab_study_direction?: VocabStudyDirection;
  } | null;
  embeddedCards?: VocabCardRecord[];
  embeddedPendingCards?: VocabCardRecord[];
  embeddedPin?: string;
  focusWords?: string[] | null;
  onClearFocusWords?: () => void;
  onCardsChange?: (cards: VocabCardRecord[]) => void;
  onGoToExamPortal: () => void;
  onGoToStudentHub?: () => void;
  onGoToTeacherPortal: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const StudentVocabPortal: React.FC<StudentVocabPortalProps> = ({
  studentId,
  embedded = false,
  embeddedStudent = null,
  embeddedCards,
  embeddedPendingCards,
  embeddedPin = '',
  focusWords = null,
  onClearFocusWords,
  onCardsChange,
  onGoToExamPortal,
  onGoToStudentHub,
  onGoToTeacherPortal,
  onNotify,
}) => {
  const [savedSession, setSavedSession] = useState(() =>
    embedded ? null : getSavedStudentSessionSync()
  );
  const [pin, setPin] = useState(
    () => embeddedPin || (getSavedStudentSessionSync()?.pin ?? '')
  );
  const [loading, setLoading] = useState(
    () => !embedded && !embeddedStudent && hasActiveStudentSession(getSavedStudentSessionSync())
  );
  const [error, setError] = useState('');
  const [restoreError, setRestoreError] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [student, setStudent] = useState<{ id: string; name: string } | null>(embeddedStudent);
  const [allCards, setAllCards] = useState<VocabCardRecord[]>(
    () => (embeddedCards ?? []).filter((c) => (c.status ?? 'approved') === 'approved')
  );
  const [pendingCards, setPendingCards] = useState<VocabCardRecord[]>(
    () => embeddedPendingCards ?? []
  );
  const [showPendingSection, setShowPendingSection] = useState(false);
  const [addSharedOpen, setAddSharedOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);

  // Active SRS Study Queue
  const [studyQueue, setStudyQueue] = useState<VocabCardRecord[]>([]);
  const [studyMode, setStudyMode] = useState<'idle' | 'studying' | 'done'>('idle');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [revealStep, setRevealStep] = useState<FlashcardRevealStep>(0);
  const [openedHints, setOpenedHints] = useState<{ step1: boolean; step2: boolean }>({
    step1: false,
    step2: false,
  });
  const hintsUsed = (openedHints.step1 ? 1 : 0) + (openedHints.step2 ? 1 : 0);
  const [grading, setGrading] = useState(false);
  const gradingBusy = useRef(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [starsState, setStarsState] = useState<StudentAuditionShopState>(() =>
    createEmptyVocabStarWalletState()
  );
  const [sessionStarsEarned, setSessionStarsEarned] = useState(0);

  // Bidirectional Study Mode & Active Recall States
  const [studyDirection, setStudyDirection] = useState<VocabStudyDirection>(() =>
    loadSavedStudyDirection()
  );
  const [mixedDirections, setMixedDirections] = useState<ResolvedCardDirection[]>([]);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [typingResult, setTypingResult] = useState<TypingCheckResult | null>(null);
  const [autoSpeakOnFlip, setAutoSpeakOnFlip] = useState<boolean>(() =>
    loadBooleanPref(AUTO_SPEAK_FLIP_STORAGE_KEY, true)
  );
  const prevStepRef = useRef<FlashcardRevealStep>(0);

  const resetCardInteractionState = useCallback(() => {
    setRevealStep(0);
    setOpenedHints({ step1: false, step2: false });
    setTypedAnswer('');
    setTypingResult(null);
    prevStepRef.current = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  const handleChangeStudyDirection = (nextDir: VocabStudyDirection) => {
    setStudyDirection(nextDir);
    saveStudyDirection(nextDir);
    void dataService.saveStudentVocabStudyDirection(nextDir, pin || savedSession?.pin || '');
    if (studyMode === 'studying') {
      if (nextDir === 'mixed' && mixedDirections.length !== studyQueue.length) {
        setMixedDirections(buildMixedDirectionsForQueue(studyQueue));
      }
      resetCardInteractionState();
    }
  };

  const handleToggleAutoSpeakOnFlip = () => {
    setAutoSpeakOnFlip((prev) => {
      const next = !prev;
      saveBooleanPref(AUTO_SPEAK_FLIP_STORAGE_KEY, next);
      return next;
    });
  };

  // Đồng bộ dữ liệu khi nhúng trực tiếp trong StudentHub (/student)
  useEffect(() => {
    if (!embedded) return;
    if (embeddedStudent) {
      setStudent(embeddedStudent);
      if (embeddedStudent.vocab_study_direction) {
        setStudyDirection(embeddedStudent.vocab_study_direction);
        saveStudyDirection(embeddedStudent.vocab_study_direction);
      }
    }
    if (embeddedCards) {
      setAllCards(embeddedCards.filter((c) => (c.status ?? 'approved') === 'approved'));
    }
    if (embeddedPendingCards) {
      setPendingCards(embeddedPendingCards);
    }
    if (embeddedPin) setPin(embeddedPin);
  }, [embedded, embeddedStudent, embeddedCards, embeddedPendingCards, embeddedPin]);

  useEffect(() => {
    if (embedded) return;
    return subscribeStudentSession((nextSess) => {
      setSavedSession(nextSess);
      if (nextSess?.pin) {
        setPin(nextSess.pin);
      }
    });
  }, [embedded]);

  // Auto-load khi đã có session PIN từ bài tập
  useEffect(() => {
    if (embedded) return;
    let cancelled = false;
    const session = getSavedStudentSessionSync();
    if (session && hasActiveStudentSession(session) && (!studentId || studentId === session.studentId)) {
      setSavedSession(session);
      setLoading(true);
      setRestoreError('');
      setPin(session.pin);
      const deck = session.sessionToken
        ? dataService.loginStudentHub('').then(hub => {
            if (hub.student.id !== session.studentId) throw new Error('Vui lòng đăng nhập lại.');
            return { student: hub.student, cards: hub.vocab_cards, pending_cards: hub.pending_vocab_cards };
          })
        : dataService.getStudentVocabDeck(session.pin, session.studentId);
      deck
        .then((payload) => {
          if (cancelled) return;
          setStudent(payload.student);
          if (payload.student.vocab_study_direction) {
            setStudyDirection(payload.student.vocab_study_direction);
          }
          setAllCards(payload.cards.filter((c) => (c.status ?? 'approved') === 'approved'));
          setPendingCards(payload.pending_cards ?? []);
          setStudyMode('idle');
          void dataService
            .getStudentAuditionShopState(session.pin)
            .then((w) => {
              if (!cancelled) setStarsState(w);
            })
            .catch(() => undefined);
        })
        .catch((err) => {
          if (!cancelled) {
            const msg =
              err instanceof Error ? err.message : 'Không thể tải Kho Từ vựng SRS.';
            if (isInvalidStudentPinError(msg)) {
              setPin('');
              setError(msg);
              setRestoreError('');
            } else {
              // Giữ nguyên phiên Học sinh khi lỗi mạng; hiển thị nút Thử tải lại thay vì văng login
              setRestoreError(msg);
            }
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      setLoading(false);
    }
    return () => {
      cancelled = true;
    };
  }, [embedded, studentId, reloadNonce]);

  const [reviewClock, setReviewClock] = useState(Date.now);
  useEffect(() => {
    if (studyMode !== 'idle') return;
    setReviewClock(Date.now());
    const timer = window.setInterval(() => setReviewClock(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [studyMode]);

  const dueCards = useMemo(() => allCards.filter(card =>
    Date.parse(card.next_review_at) <= reviewClock
  ), [allCards, reviewClock]);
  const nextReviewAt = useMemo(() => {
    const upcoming = allCards.map(card => Date.parse(card.next_review_at))
      .filter(date => Number.isFinite(date) && date > reviewClock);
    return upcoming.length ? new Date(Math.min(...upcoming)).toISOString() : null;
  }, [allCards, reviewClock]);

  const newCards = useMemo(
    () => allCards.filter((c) => c.mastery_level <= 1),
    [allCards]
  );

  const currentCard = studyQueue[currentIdx];
  const currentCardHasImage = Boolean(currentCard?.media_url?.trim());

  const handleSharedVocabSaved = useCallback(
    (res: StudentVocabRequestResult) => {
      const saved = res.card;
      const exists = allCards.some((c) => c.id === saved.id);
      const nextCards = exists
        ? allCards.map((c) => (c.id === saved.id ? saved : c))
        : [saved, ...allCards];
      setAllCards(nextCards);
      onCardsChange?.(nextCards);
      onNotify?.(
        res.message,
        res.outcome === 'added_shared' ? 'success' : 'info'
      );
    },
    [allCards, onCardsChange, onNotify]
  );

  const handleBulkVocabSaved = useCallback(
    (res: StudentBulkAddVocabResult) => {
      const mergedMap = new Map<string, VocabCardRecord>();
      for (const c of res.cards) {
        mergedMap.set(c.id, c);
      }
      const nextCards: VocabCardRecord[] = [];
      const seenIds = new Set<string>();
      for (const existing of allCards) {
        const updated = mergedMap.get(existing.id) ?? existing;
        nextCards.push(updated);
        seenIds.add(updated.id);
      }
      const newlyAdded = res.cards.filter((c) => !seenIds.has(c.id));
      const finalCards = [...newlyAdded, ...nextCards];

      setAllCards(finalCards);
      onCardsChange?.(finalCards);

      const parts: string[] = [];
      if (res.added > 0) parts.push(`Đã thêm ${res.added} từ mới vào Kho chung & SRS`);
      if (res.alreadyShared > 0) {
        parts.push(`${res.alreadyShared} từ đã có sẵn được đưa vào lượt ôn hôm nay`);
      }
      if (res.skipped > 0) parts.push(`Bỏ qua ${res.skipped} từ trùng`);
      if (res.failed > 0) {
        parts.push(
          `Chưa lưu được ${res.failed} từ (${res.failedWords.slice(0, 3).join(', ')}${
            res.failedWords.length > 3 ? '...' : ''
          })`
        );
      }
      onNotify?.(
        parts.join(' · ') || 'Đã xử lý danh sách từ vựng.',
        res.failed > 0 && res.added === 0 && res.alreadyShared === 0 ? 'error' : 'success'
      );
    },
    [allCards, onCardsChange, onNotify]
  );
  const currentCardHasExample = Boolean(
    splitExampleAndTranslation(currentCard?.example_sentence ?? '').englishSentence
  );
  const resolvedDirection: ResolvedCardDirection = useMemo(() => {
    if (studyDirection === 'en_to_vi') return 'en_to_vi';
    if (studyDirection === 'vi_media_to_en') return 'vi_media_to_en';
    return mixedDirections[currentIdx] ?? 'en_to_vi';
  }, [studyDirection, mixedDirections, currentIdx]);

  // Tự động đọc đáp án tiếng Anh khi mở tới Bước 3 ở chiều Việt -> Anh
  useEffect(() => {
    if (
      studyMode === 'studying' &&
      currentCard &&
      resolvedDirection === 'vi_media_to_en' &&
      prevStepRef.current < 3 &&
      revealStep === 3 &&
      autoSpeakOnFlip
    ) {
      speakEnglishWord(cleanTargetVocabWord(currentCard.word) || currentCard.word, 0.95);
    }
    prevStepRef.current = revealStep;
  }, [studyMode, currentCard, resolvedDirection, revealStep, autoSpeakOnFlip]);

  const handleLoadDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;
    setLoading(true);
    setError('');
    try {
      const payload = await dataService.getStudentVocabDeck(pin.trim(), studentId);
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
      setRestoreError('');
      setStudent(payload.student);
      if (payload.student.vocab_study_direction) {
        setStudyDirection(payload.student.vocab_study_direction);
      }
      setAllCards(payload.cards.filter((c) => (c.status ?? 'approved') === 'approved'));
      setPendingCards(payload.pending_cards ?? []);
      setStudyMode('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải bộ từ vựng.');
    } finally {
      setLoading(false);
    }
  };

  const startSession = useCallback(
    (cardsToStudy: VocabCardRecord[]) => {
      if (cardsToStudy.length === 0) return;
      setStudyQueue(cardsToStudy);
      setMixedDirections(buildMixedDirectionsForQueue(cardsToStudy));
      setCurrentIdx(0);
      resetCardInteractionState();
      setReviewedCount(0);
      setStudyMode('studying');
    },
    [resetCardInteractionState]
  );

  // Tự động mở ngay bộ thẻ lọc theo các từ vừa sai trong game (Vocab Arcade)
  useEffect(() => {
    if (!focusWords || focusWords.length === 0 || allCards.length === 0) return;
    const lowerSet = new Set(focusWords.map((w) => w.trim().toLowerCase()));
    const matched = allCards.filter((c) => lowerSet.has(c.word.trim().toLowerCase()));
    if (matched.length > 0) {
      startSession(matched);
    }
    onClearFocusWords?.();
  }, [focusWords, allCards, startSession, onClearFocusWords]);

  const handleAdvanceRevealStep = useCallback(() => {
    if (revealStep >= 3) return;
    const next = getNextRevealStep(revealStep, currentCardHasImage, currentCardHasExample);
    setRevealStep(next);
    if (next === 1) {
      setOpenedHints((prev) => (prev.step1 ? prev : { ...prev, step1: true }));
    } else if (next === 2) {
      setOpenedHints((prev) => (prev.step2 ? prev : { ...prev, step2: true }));
    }
  }, [revealStep, currentCardHasImage, currentCardHasExample]);

  const handleRevealAnswerNow = useCallback(() => {
    setRevealStep(3);
  }, []);

  const handleSubmitTypedAnswer = () => {
    if (!currentCard || !typedAnswer.trim()) return;
    const targetClean = cleanTargetVocabWord(currentCard.word) || currentCard.word;
    const isCorrect = checkTypedVocabAnswer(typedAnswer, targetClean);
    setTypingResult({
      status: isCorrect ? 'correct' : 'incorrect',
      typed: typedAnswer.trim(),
    });
    setRevealStep(3);
  };

  const handleGrade = useCallback(
    async (choice: 'forgot' | 'hard' | 'good' | 'easy') => {
      const card = studyQueue[currentIdx];
      if (!card || grading || gradingBusy.current || revealStep < 3) return;
      gradingBusy.current = true;
      setGrading(true);

      const now = Date.now();
      let nextMastery = card.mastery_level;
      let nextReviewMs = now;

      if (choice === 'forgot') {
        nextMastery = 0;
        nextReviewMs = now + 10 * 60 * 1000; // 10 phút
      } else if (choice === 'hard') {
        nextMastery = 1;
        nextReviewMs = now + 24 * 60 * 60 * 1000; // 1 ngày
      } else if (choice === 'good') {
        nextMastery = 2;
        nextReviewMs = now + 3 * 24 * 60 * 60 * 1000; // 3 ngày
      } else {
        nextMastery = Math.min(5, card.mastery_level + 1);
        const days = card.mastery_level >= 3 ? 14 : 7;
        nextReviewMs = now + days * 24 * 60 * 60 * 1000; // 7 hoặc 14 ngày
      }

      const nextReviewIso = new Date(nextReviewMs).toISOString();
      const telemetry = resolveVocabReviewTelemetry(
        choice,
        resolvedDirection,
        typingResult?.status ?? null
      );

      try {
        const updated = await dataService.gradeStudentVocabCard(
          card.id,
          pin.trim(),
          nextMastery,
          nextReviewIso,
          {
            direction: telemetry.direction,
            isCorrect: telemetry.isCorrect,
            gradeChoice: choice,
          }
        );
        const nextCards = allCards.map((c) => (c.id === updated.id ? updated : c));
        setAllCards(nextCards);
        onCardsChange?.(nextCards);
        setReviewedCount((n) => n + 1);

        // Non-blocking Sao Từ Vựng (★) award for genuine SRS review (deduped per card/day, 60 ★/day cap)
        const typedCorrect = typingResult?.status === 'correct';
        void dataService
          .awardVocabSrsStars(
            {
              cardId: card.id,
              gradeChoice: choice,
              typedCorrect,
            },
            pin.trim()
          )
          .then((res) => {
            setStarsState((prev) => ({
              ...prev,
              coinsBalance: res.coinsBalance,
              lifetimeCoinsEarned: res.lifetimeCoinsEarned,
              dailySrsEarned: res.dailySrsEarned,
              dailySrsCap: res.dailySrsCap,
              dailyGameEarned: res.dailyGameEarned,
              dailyGameCap: res.dailyGameCap,
              studyStreakDays: res.studyStreakDays,
            }));
            const totalGain = res.awarded + res.streakBonus;
            if (totalGain > 0) {
              setSessionStarsEarned((s) => s + totalGain);
            }
          })
          .catch(() => undefined);

        let nextQueue = [...studyQueue];
        if (choice === 'forgot') {
          // Đưa lại vào cuối hàng đợi phiên học hiện tại
          nextQueue.push(updated);
          setStudyQueue(nextQueue);
          setMixedDirections((prev) => [...prev, pickMixedCardDirection(updated)]);
        }

        if (currentIdx + 1 < nextQueue.length) {
          setCurrentIdx((i) => i + 1);
          resetCardInteractionState();
        } else {
          setStudyMode('done');
          resetCardInteractionState();
          onNotify?.('Hoàn thành phiên ôn tập từ vựng SRS!');
        }
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Không thể lưu tiến độ từ vựng.',
          'error'
        );
      } finally {
        gradingBusy.current = false;
        setGrading(false);
      }
    },
    [
      allCards,
      studyQueue,
      currentIdx,
      grading,
      revealStep,
      pin,
      resolvedDirection,
      typingResult,
      resetCardInteractionState,
      onCardsChange,
      onNotify,
    ]
  );

  // Phím tắt tiện lợi: Space lật thẻ (Mặt trước <-> Mặt sau), A nghe phát âm, Enter mở đáp án luôn, 1-4 chọn lịch ôn SRS
  useEffect(() => {
    if (studyMode !== 'studying') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.defaultPrevented || isTypingKeyboardEventTarget(e.target)) return;
      if (e.target instanceof Element &&
        e.target.closest('button, a[href], summary, [role="button"], [role="tab"], [role="link"]')) return;

      if (e.key === 'a' || e.key === 'A') {
        if (revealStep < 3 && resolvedDirection !== 'en_to_vi') return;
        const card = studyQueue[currentIdx];
        if (card) {
          e.preventDefault();
          const targetWord = cleanTargetVocabWord(card.word) || card.word;
          speakEnglishWord(targetWord, 0.95);
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (revealStep >= 3) {
          setRevealStep(0);
        } else if (resolvedDirection === 'en_to_vi' && !currentCardHasImage) {
          handleRevealAnswerNow();
        } else {
          handleAdvanceRevealStep();
        }
        return;
      }

      if (e.key === 'Enter' && revealStep < 3) {
        e.preventDefault();
        handleRevealAnswerNow();
        return;
      }

      if (revealStep >= 3 && !grading) {
        if (e.key === '1') {
          e.preventDefault();
          void handleGrade('forgot');
        } else if (e.key === '2') {
          e.preventDefault();
          void handleGrade('hard');
        } else if (e.key === '3') {
          e.preventDefault();
          void handleGrade('good');
        } else if (e.key === '4') {
          e.preventDefault();
          void handleGrade('easy');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    studyMode,
    studyQueue,
    currentIdx,
    revealStep,
    resolvedDirection,
    currentCardHasImage,
    grading,
    handleAdvanceRevealStep,
    handleRevealAnswerNow,
    handleGrade,
  ]);

  const Content = embedded ? 'div' : 'main';
  if (!student && loading) {
    return (
      <div className="min-h-screen bg-[var(--fc-study-workspace)] flex items-center justify-center p-6 text-sm text-fc-muted">
        Đang mở Kho Từ vựng SRS...
      </div>
    );
  }

  if (!student) {
    return (
      <div className="min-h-screen bg-[var(--fc-study-workspace)] flex flex-col justify-between p-4 sm:p-6">
        <div className="max-w-md w-full mx-auto mt-10 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[var(--fc-study-primary)] text-white flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-[var(--fc-ui-text)]">Học Từ Vựng (SRS)</div>
                <div className="text-xs text-fc-muted">Fluency Coach</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onGoToStudentHub ?? onGoToExamPortal}
              className="text-xs font-medium text-fc-primary hover:underline"
            >
              {onGoToStudentHub ? '← Cổng Học sinh' : '← Cổng Làm Bài'}
            </button>
          </div>

          <form
            onSubmit={(e) => void handleLoadDeck(e)}
            className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-6 shadow-xs space-y-4"
          >
            {savedSession && restoreError ? (
              <div className="p-3.5 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 space-y-2.5 text-xs">
                <div className="font-bold text-[var(--fc-study-pending)]">
                  Không thể tải Kho Từ vựng ({savedSession.name || 'Học sinh'})
                </div>
                <p className="text-[var(--fc-study-pending)] leading-relaxed">{restoreError}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setReloadNonce((n) => n + 1)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white font-bold"
                  >
                    Thử tải lại
                  </button>
                  {onGoToStudentHub ? (
                    <button
                      type="button"
                      onClick={onGoToStudentHub}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)] font-semibold"
                    >
                      Về Cổng Học sinh
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div>
              <h1 className="text-lg font-bold text-[var(--fc-ui-text)]">Mở bộ Flashcard của em</h1>
              <p className="text-xs text-fc-muted mt-1">
                Nhập mã PIN học sinh do giáo viên cung cấp để ôn từ vựng tại nhà.
              </p>
            </div>

            {error ? (
              <div className="p-3 rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-xs font-medium text-[var(--fc-study-error)]">
                {error}
              </div>
            ) : null}

            <div>
              <label
                htmlFor="student-vocab-pin"
                className="block text-xs font-semibold text-fc-text mb-1.5"
              >
                Mã PIN học sinh
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-fc-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="student-vocab-pin"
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
                  className="w-full pl-10 pr-4 py-2.5 text-base tracking-[0.3em] font-bold border border-[var(--fc-ui-divider)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                />
              </div>
              {!dataService.isLiveSupabase() ? (
                <div className="flex items-center justify-between mt-2">
                  <span className="text-xs text-fc-muted">
                    Demo PIN Minh Khôi: <b>4601</b>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPin('4601')}
                    className="text-xs font-semibold text-[var(--fc-study-primary)] hover:underline"
                  >
                    Điền PIN mẫu
                  </button>
                </div>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={loading || !pin.trim()}
              className="w-full py-2.5 text-sm font-semibold text-white bg-[var(--fc-study-primary)] rounded-xl hover:bg-[var(--fc-study-hover)] disabled:opacity-50"
            >
              {loading ? 'Đang tải bộ thẻ...' : 'Vào học từ vựng'}
            </button>
          </form>
        </div>
        <div className="text-center text-xs text-fc-muted py-4">
          <button type="button" onClick={onGoToTeacherPortal} className="hover:underline">
            Cổng Giáo viên
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        embedded
          ? 'student-portal-root space-y-5'
          : 'student-portal-root min-h-screen bg-[var(--fc-study-workspace)] flex flex-col'
      }
    >
      {!embedded ? (
        <header className="bg-white border-b border-[var(--fc-ui-divider)] px-4 sm:px-6 py-3">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[var(--fc-study-primary)] text-white flex items-center justify-center">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <div className="text-base font-extrabold text-[var(--fc-ui-text)]">
                  Học Từ Vựng SRS • {student.name}
                </div>
                <div className="text-sm text-fc-text">
                  Tổng {allCards.length} thẻ • Space mở gợi ý • Enter xem đáp án • Phím 1–4 đánh giá nhanh
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StudentFontScaleControl compact />
              <button
                type="button"
                onClick={onGoToExamPortal}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-fc-text hover:text-[var(--fc-ui-text)] hover:bg-fc-workspace border border-[var(--fc-ui-divider)]"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Cổng Làm Bài</span>
              </button>
            </div>
          </div>
        </header>
      ) : null}

      <Content
        className={
          embedded
            ? 'w-full space-y-5'
            : 'flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5'
        }
      >
        {studyMode === 'idle' ? (
          <div className="space-y-5">
            <section aria-labelledby="vocab-due-title" data-testid="vocab-due-hero"
              className="relative rounded-2xl border border-[var(--fc-ui-divider)] bg-white p-4 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--fc-ui-muted)]">Kho từ vựng</p>
                  <h2 id="vocab-due-title" className="mt-1 text-2xl font-extrabold text-[var(--fc-ui-text)]">
                    {dueCards.length > 0 ? `${dueCards.length} từ đến hạn` : allCards.length ? 'Chưa có từ đến hạn' : 'Kho từ vựng chưa có thẻ'}
                  </h2>
                  {dueCards.length === 0 && nextReviewAt && (
                    <p className="mt-2 text-sm text-[var(--fc-ui-muted)]">
                      Lần ôn tiếp theo: {formatExamReviewTime(nextReviewAt)}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {dueCards.length > 0 ? (
                      <button type="button" onClick={() => startSession(dueCards)}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--fc-study-primary)] px-4 text-sm font-bold text-white hover:bg-[var(--fc-study-hover)]">
                        <Sparkles className="size-4" aria-hidden="true" /> Ôn {dueCards.length} từ
                      </button>
                    ) : allCards.length > 0 ? (
                      <button type="button" onClick={() => startSession(allCards)}
                        className="min-h-11 rounded-xl border border-[var(--fc-study-control)] px-4 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)]">
                        Ôn tự do
                      </button>
                    ) : null}
                    {dueCards.length > 0 && dueCards.length < allCards.length && (
                      <button type="button" onClick={() => startSession(allCards)}
                        className="min-h-11 text-sm font-semibold text-[var(--fc-study-primary)] underline underline-offset-4">
                        Ôn cả kho ({allCards.length} từ)
                      </button>
                    )}
                  </div>
                </div>
                <ContextMascot kind="study" className="size-16 shrink-0 sm:size-24" />
              </div>
              {allCards.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <span className="text-sm font-semibold text-[var(--fc-ui-muted)]">Chiều học</span>
                  <StudyDirectionSelector value={studyDirection} onChange={handleChangeStudyDirection} size="sm" />
                </div>
              )}
              {allCards.length > 0 && (allCards.length !== dueCards.length || newCards.length !== dueCards.length) && (
                <p className="mt-2 text-xs text-[var(--fc-ui-muted)]">
                  {newCards.length} từ chưa học · {allCards.length} từ trong kho
                </p>
              )}
              <div className="mt-4">
                <VocabStarsDailyBar state={starsState} theme="light" compact />
              </div>
            </section>

            <details className="rounded-xl border border-[var(--fc-ui-divider)] bg-white px-4">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-[var(--fc-ui-text)]">Quản lý kho từ vựng</summary>
              <div className="flex flex-wrap items-center gap-2 pb-3">
                <button type="button" onClick={() => setAddSharedOpen(true)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--fc-ui-divider)] px-3 text-sm font-semibold text-fc-text">
                  <Plus className="size-4" aria-hidden="true" /> Thêm từ vào Kho chung
                </button>
                <button type="button" data-testid="student-bulk-vocab-btn" onClick={() => setBulkImportOpen(true)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--fc-ui-divider)] px-3 text-sm font-semibold text-fc-text">
                  <ClipboardPaste className="size-4" aria-hidden="true" /> Nhập hàng loạt
                </button>
              </div>
            </details>

            {pendingCards.length > 0 ? (
              <div className="bg-white border border-[var(--fc-study-pending)]/25 rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowPendingSection((v) => !v)}
                  className="w-full px-4 py-3.5 bg-[var(--fc-study-pending-bg)]/70 hover:bg-[var(--fc-study-pending-bg)] flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0" />
                    <span className="text-xs sm:text-sm font-bold text-[var(--fc-study-pending)]">
                      Từ đã đề xuất · Chờ giáo viên duyệt ({pendingCards.length})
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fc-study-pending)]">
                    <span>{showPendingSection ? 'Thu gọn' : 'Xem danh sách'}</span>
                    {showPendingSection ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {showPendingSection ? (
                  <div className="divide-y divide-fc-divider px-4 py-2">
                    {pendingCards.map((pc) => (
                      <div
                        key={pc.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-[var(--fc-ui-text)]">
                              {pc.word}
                            </span>
                            {pc.source_label ? (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-fc-workspace text-fc-muted">
                                {pc.source_label}
                              </span>
                            ) : null}
                          </div>
                          {pc.example_sentence ? (
                            <p className="text-xs text-fc-muted line-clamp-2">
                              &ldquo;{pc.example_sentence}&rdquo;
                            </p>
                          ) : null}
                          {pc.student_note ? (
                            <p className="text-xs text-[var(--fc-study-primary)]">
                              Ghi chú: {pc.student_note}
                            </p>
                          ) : null}
                        </div>
                        <span className="self-start sm:self-center shrink-0 px-2.5 py-1 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/25 text-xs font-semibold">
                          Chờ giáo viên duyệt
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : studyMode === 'done' ? (
          <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success)] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-[var(--fc-ui-text)]">
              Hoàn thành phiên ôn tập hôm nay!
            </h2>
            <p className="text-sm text-fc-muted">
              Em vừa hoàn thành <b>{reviewedCount}</b> lượt thẻ
              {sessionStarsEarned > 0 ? (
                <>
                  {' '}và nhận <b className="text-[var(--fc-study-pending)]">+{sessionStarsEarned} ★ Sao Từ Vựng</b>
                </>
              ) : null}
              . Tiến độ ghi nhớ đã được đồng bộ tự động về giáo viên.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStudyMode('idle')}
                className="px-4 py-2 text-xs font-semibold text-white bg-[var(--fc-study-primary)] rounded-lg hover:bg-[var(--fc-study-hover)]"
              >
                Quay lại tổng quan
              </button>
            </div>
          </div>
        ) : currentCard ? (
          <div className="space-y-4">
            {/* Preload thông minh: currentCard + 3 thẻ kế tiếp (+1, +2, +3) */}
            <VocabMediaPreloader
              active={studyMode === 'studying'}
              cards={studyQueue.slice(currentIdx, currentIdx + 4)}
            />

            <div className="rounded-2xl border border-[var(--fc-ui-divider)] bg-white px-4 py-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-sm font-bold text-[var(--fc-ui-text)] tabular-nums">
                    Buổi ôn hôm nay · Thẻ {currentIdx + 1} / {studyQueue.length}
                  </div>
                  <div className="text-xs text-[var(--fc-ui-muted)] tabular-nums">
                    Đã xong {Math.min(currentIdx, studyQueue.length)}/{studyQueue.length} · còn {Math.max(0, studyQueue.length - currentIdx)} thẻ
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <FcQuestionFeedbackButton
                    compact
                    moduleType="vocab_srs"
                    containerId={currentCard.id}
                    containerTitle={`Thẻ từ vựng SRS: ${currentCard.word}`}
                    itemId={currentCard.id}
                    itemLabel={currentCard.word}
                    studentId={student?.id ?? studentId ?? null}
                    studentName={student?.name}
                    contextSnapshot={{
                      mode: 'flashcard',
                      word: currentCard.word,
                      partOfSpeech: currentCard.part_of_speech,
                      toeicMeaning: currentCard.toeic_meaning,
                      commonTrapMeaning: currentCard.common_trap_meaning,
                      exampleSentence: currentCard.example_sentence,
                      studyDirection,
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setStudyMode('idle')}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Quay lại từ vựng</span>
                  </button>
                </div>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--fc-ui-workspace)] overflow-hidden" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-[var(--fc-study-primary)] transition-all"
                  style={{
                    width: `${studyQueue.length > 0 ? Math.min(100, Math.round((currentIdx / studyQueue.length) * 100)) : 0}%`,
                  }}
                />
              </div>
              <div className="hidden md:flex flex-wrap items-center gap-2 text-xs text-[var(--fc-ui-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="fc-kbd" data-active={revealStep < 3 ? 'true' : undefined}>Space</kbd>
                  <span>{revealStep < 3 ? 'Lật thẻ mở nghĩa' : 'Lật lại mặt trước'}</span>
                </span>
                <span className="text-[var(--fc-ui-divider)]">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="fc-kbd" data-active={revealStep >= 3 ? 'true' : undefined}>A</kbd>
                  <span>Nghe phát âm</span>
                </span>
                <span className="text-[var(--fc-ui-divider)]">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="fc-kbd" data-active={revealStep >= 3 ? 'true' : undefined}>1–4</kbd>
                  <span>{revealStep >= 3 ? 'Chọn lịch ôn' : 'Lịch ôn (mở sau khi lật)'}</span>
                </span>
              </div>
            </div>

            <div className="fc-context-review" data-testid="context-vocab-review">
              <aside className="fc-context-review__story" aria-label="Tiến độ ôn thẻ">
                <span className="fc-context-review__kicker">TỪ VỰNG · THẺ {currentIdx + 1}/{studyQueue.length}</span>
                <div className="fc-context-review__orbit" aria-hidden="true">
                  {([[202.19,255.619,90.69,'imgQuDo'],[161.33,337.333,49.83,'imgQuDo1'],[101.62,456.762,-9.88,'imgQuDo2'],[24.1,611.81,-87.4,'imgQuDo3'],[70.19,6.286,127.36,'imgQuDo4'],[124.14,9.429,58.74,'imgQuDo5'],[422.19,12.571,73.93,'imgQuDo6'],[454.67,6.286,215.36,'imgQuDo4'],[173.38,9.429,287.12,'imgQuDo5'],[524.86,12.571,319.07,'imgQuDo6'],[363,7.333,379.31,'imgQuDo7'],[41.38,5.238,273.5,'imgQuDo8'],[572.52,7.333,99.6,'imgQuDo7']] as const).map(([left,size,top,asset],i)=><img key={i} alt="" src={`/study-design/${asset}.svg`} style={{left:`${left/660*100}%`,top:`${top/437*100}%`,width:`${size/660*100}%`}}/>)}
                  <span className="fc-context-review__orb fc-context-review__orb--headphones"><img src="/study-design/imgIconHeadphones.svg" width="26" height="26" alt=""/></span>
                  <span className="fc-context-review__orb fc-context-review__orb--bookmark"><img src="/study-design/imgIconBookmark1.svg" width="26" height="26" alt=""/></span>
                  <div className="fc-context-review__prompt"><strong>{resolvedDirection === 'en_to_vi' ? 'What does it mean?' : 'Which phrase?'}</strong><span>{revealStep >= 3 ? 'ĐÃ MỞ ĐÁP ÁN' : 'TỰ NHỚ TRƯỚC KHI KIỂM TRA'}</span></div>
                </div>
                <h3>{currentCard.source_label || 'Ôn tập từ vựng'}</h3>
                <progress max={studyQueue.length} value={currentIdx} aria-label="Số thẻ đã xử lý" />
                <p>Chỉ ghi nhận lượt ôn khi em đã kiểm tra và chọn lịch ôn. Khi không có phương án được soạn sẵn, tiếp tục dùng thẻ tự nhớ.</p>
              </aside>
              <div className="fc-context-review__card">
            <ProgressiveFlashcardCard
              card={currentCard}
              direction={resolvedDirection}
              revealStep={revealStep}
              hintsUsed={hintsUsed}
              onAdvanceStep={handleAdvanceRevealStep}
              onRevealAnswerNow={handleRevealAnswerNow}
              typedAnswer={typedAnswer}
              onTypedAnswerChange={setTypedAnswer}
              typingResult={typingResult}
              onSubmitTypedAnswer={handleSubmitTypedAnswer}
              autoSpeakOnReveal={autoSpeakOnFlip}
              onToggleAutoSpeakOnReveal={handleToggleAutoSpeakOnFlip}
            />
              </div>
            </div>

            {revealStep >= 3 ? (
              <div className="space-y-2.5" data-testid="srs-grading-bar">
                <div
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
                    hintsUsed >= 1
                      ? 'bg-[var(--fc-study-pending-bg)]/90 border-[var(--fc-study-pending)]/25 text-[var(--fc-study-pending)]'
                      : 'bg-fc-selected/90 border-fc-selected-border text-fc-pressed'
                  }`}
                >
                  {hintsUsed >= 1 ? (
                    <span>
                      💡 Em đã dùng <b>{hintsUsed}</b> gợi ý — đề xuất chọn{' '}
                      <b>&ldquo;Nhớ nhờ gợi ý / Hơi khó&rdquo;</b> để SRS ôn kỹ hơn.
                    </span>
                  ) : (
                    <span>
                      ⚡ Em nhớ ngay không cần gợi ý — đề xuất chọn{' '}
                      <b>&ldquo;Nhớ tốt / Nhớ ngay&rdquo;</b>!
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    disabled={grading}
                    onClick={() => void handleGrade('forgot')}
                    className="p-3 rounded-xl border border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)] text-fc-error hover:bg-fc-error-bg text-xs font-bold text-left sm:text-center transition-all"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <kbd className="px-1.5 py-0.5 text-xs font-mono bg-white/80 border border-[var(--fc-study-error)]/25 rounded">
                        1
                      </kbd>
                      <span>Quên</span>
                    </span>
                    <div className="text-xs font-normal text-[var(--fc-study-error)] mt-0.5">
                      Ôn lại sau 10 phút
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={grading}
                    onClick={() => void handleGrade('hard')}
                    className={`relative p-3 rounded-xl border text-xs font-bold text-left sm:text-center transition-all ${
                      hintsUsed >= 1
                        ? 'border-fc-pending bg-[var(--fc-study-pending-bg)]/90 text-[var(--fc-study-pending)] ring-2 ring-fc-pending/80 shadow-sm'
                        : 'border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]'
                    }`}
                  >
                    {hintsUsed >= 1 ? (
                      <span className="inline-block mb-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-pending)] text-white text-xs font-extrabold uppercase tracking-wide">
                        Đề xuất ({hintsUsed} gợi ý)
                      </span>
                    ) : null}
                    <div className="inline-flex items-center gap-1.5">
                      <kbd className="px-1.5 py-0.5 text-xs font-mono bg-white/80 border border-[var(--fc-study-pending)]/25 rounded">
                        2
                      </kbd>
                      <span>
                        {hintsUsed >= 1 ? 'Nhớ nhờ gợi ý / Hơi khó' : 'Hơi khó'}
                      </span>
                    </div>
                    <div className="text-xs font-normal text-[var(--fc-study-pending)] mt-0.5">
                      1 ngày sau
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={grading}
                    onClick={() => void handleGrade('good')}
                    className={`relative p-3 rounded-xl border text-xs font-bold text-left sm:text-center transition-all ${
                      hintsUsed === 0
                        ? 'border-fc-primary bg-fc-selected/90 text-fc-pressed ring-2 ring-fc-primary/80 shadow-sm'
                        : 'border-fc-selected-border bg-fc-selected text-fc-pressed hover:bg-fc-selected'
                    }`}
                  >
                    {hintsUsed === 0 ? (
                      <span className="inline-block mb-1 px-2 py-0.5 rounded-full bg-fc-primary text-white text-xs font-extrabold uppercase tracking-wide">
                        Đề xuất · Nhớ ngay
                      </span>
                    ) : null}
                    <div className="inline-flex items-center gap-1.5">
                      <kbd className="px-1.5 py-0.5 text-xs font-mono bg-white/80 border border-fc-selected-border rounded">
                        3
                      </kbd>
                      <span>Nhớ tốt / Nhớ ngay</span>
                    </div>
                    <div className="text-xs font-normal text-fc-pressed mt-0.5">
                      3 ngày sau
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={grading}
                    onClick={() => void handleGrade('easy')}
                    className="p-3 rounded-xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)] text-fc-success-ink hover:bg-[var(--fc-study-success-bg)] text-xs font-bold text-left sm:text-center transition-all"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <kbd className="px-1.5 py-0.5 text-xs font-mono bg-white/80 border border-[var(--fc-study-success)]/25 rounded">
                        4
                      </kbd>
                      <span>Rất dễ</span>
                    </span>
                    <div className="text-xs font-normal text-[var(--fc-study-success-ink)] mt-0.5">
                      {currentCard.mastery_level >= 3 ? '14 ngày sau' : '7 ngày sau'}
                    </div>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Content>

      <StudentAddSharedVocabModal
        open={addSharedOpen}
        pin={pin || savedSession?.pin || ''}
        studentId={student?.id}
        defaultSourceLabel="Tự thêm từ Flashcard SRS"
        onClose={() => setAddSharedOpen(false)}
        onSaved={handleSharedVocabSaved}
        onSwitchToBulk={() => {
          setAddSharedOpen(false);
          setBulkImportOpen(true);
        }}
      />

      <StudentBulkImportVocabModal
        open={bulkImportOpen}
        pin={pin || savedSession?.pin || ''}
        studentId={student?.id}
        existingCards={allCards}
        defaultSourceLabel="Tự nhập hàng loạt"
        onClose={() => setBulkImportOpen(false)}
        onSaved={handleBulkVocabSaved}
        onSwitchToSingle={() => {
          setBulkImportOpen(false);
          setAddSharedOpen(true);
        }}
      />
    </div>
  );
};
