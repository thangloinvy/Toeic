import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  KeyRound,
  Layers,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import {
  getSavedStudentSessionSync,
  saveStudentSessionSync,
  subscribeStudentSession,
} from '../../utils/studentSessionStorage';
import { StudentVocabRequestResult, VocabCardRecord } from '../../types';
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
  saveBooleanPref,
  saveStudyDirection,
  speakEnglishWord,
} from '../../utils/vocabStudy';
import { TypingCheckResult } from '../vocab/ReverseRecallCard';
import { ProgressiveFlashcardCard } from '../vocab/ProgressiveFlashcardCard';
import { StudentAddSharedVocabModal } from '../vocab/StudentAddSharedVocabModal';
import { StudyDirectionSelector } from '../vocab/StudyDirectionSelector';
import { VocabMediaPreloader } from '../vocab/VocabMediaPreloader';
import { StudentFontScaleControl } from './StudentFontScaleControl';
import { LucianQuestionFeedbackButton } from '../ui/lucian';

interface StudentVocabPortalProps {
  studentId?: string | null;
  isPreviewMode?: boolean;
  embedded?: boolean;
  embeddedStudent?: { id: string; name: string } | null;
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
  isPreviewMode = false,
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
    embedded || isPreviewMode ? null : getSavedStudentSessionSync()
  );
  const [pin, setPin] = useState(
    () => embeddedPin || (isPreviewMode ? '' : getSavedStudentSessionSync()?.pin ?? '')
  );
  const [loading, setLoading] = useState(
    () => !embedded && !embeddedStudent && Boolean(isPreviewMode || getSavedStudentSessionSync()?.pin)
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
  const [liveClassGrading, setLiveClassGrading] = useState(false);
  const [addSharedOpen, setAddSharedOpen] = useState(false);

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
  const [reviewedCount, setReviewedCount] = useState(0);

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
    if (embeddedStudent) setStudent(embeddedStudent);
    if (embeddedCards) {
      setAllCards(embeddedCards.filter((c) => (c.status ?? 'approved') === 'approved'));
    }
    if (embeddedPendingCards) {
      setPendingCards(embeddedPendingCards);
    }
    if (embeddedPin) setPin(embeddedPin);
  }, [embedded, embeddedStudent, embeddedCards, embeddedPendingCards, embeddedPin]);

  useEffect(() => {
    if (embedded || isPreviewMode) return;
    return subscribeStudentSession((nextSess) => {
      setSavedSession(nextSess);
      if (nextSess?.pin) {
        setPin(nextSess.pin);
      }
    });
  }, [embedded, isPreviewMode]);

  // Auto-load khi ở chế độ Preview (giáo viên) hoặc đã có session PIN từ bài tập
  useEffect(() => {
    if (embedded) return;
    let cancelled = false;
    if (isPreviewMode) {
      setLoading(true);
      setError('');
      setRestoreError('');
      dataService
        .getTeacherVocabPreview(studentId)
        .then((payload) => {
          if (cancelled) return;
          setStudent(payload.student);
          setAllCards(payload.cards.filter((c) => (c.status ?? 'approved') === 'approved'));
          setPendingCards(payload.pending_cards ?? []);
          setStudyMode('idle');
        })
        .catch((err) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Không thể mở Preview SRS.');
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    const session = getSavedStudentSessionSync();
    if (session?.pin) {
      setSavedSession(session);
      setLoading(true);
      setRestoreError('');
      setPin(session.pin);
      dataService
        .getStudentVocabDeck(session.pin, studentId ?? session.studentId)
        .then((payload) => {
          if (cancelled) return;
          setStudent(payload.student);
          setAllCards(payload.cards.filter((c) => (c.status ?? 'approved') === 'approved'));
          setPendingCards(payload.pending_cards ?? []);
          setStudyMode('idle');
        })
        .catch((err) => {
          if (!cancelled) {
            // Giữ nguyên phiên Học sinh khi lỗi mạng; hiển thị nút Thử tải lại thay vì văng login
            setRestoreError(
              err instanceof Error ? err.message : 'Không thể tải Kho Từ vựng SRS.'
            );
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
  }, [embedded, isPreviewMode, studentId, reloadNonce]);

  const dueCards = useMemo(() => {
    const nowMs = Date.now();
    return allCards.filter((c) => new Date(c.next_review_at).getTime() <= nowMs);
  }, [allCards]);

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
      });
      if (persisted) setSavedSession(persisted);
      setRestoreError('');
      setStudent(payload.student);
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
      if (!card || grading) return;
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

      try {
        let updated: VocabCardRecord;
        if (isPreviewMode && !liveClassGrading) {
          // Preview Mode mặc định: chỉ cập nhật in-memory, không ghi đè tiến độ thật của HS
          updated = {
            ...card,
            mastery_level: nextMastery,
            next_review_at: nextReviewIso,
          };
        } else if (isPreviewMode && liveClassGrading) {
          updated = await dataService.gradeVocabCardAsTeacher(
            card.id,
            nextMastery,
            nextReviewIso
          );
        } else {
          updated = await dataService.gradeStudentVocabCard(
            card.id,
            pin.trim(),
            nextMastery,
            nextReviewIso
          );
        }
        const nextCards = allCards.map((c) => (c.id === updated.id ? updated : c));
        setAllCards(nextCards);
        onCardsChange?.(nextCards);
        setReviewedCount((n) => n + 1);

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
        setGrading(false);
      }
    },
    [
      allCards,
      studyQueue,
      currentIdx,
      grading,
      isPreviewMode,
      liveClassGrading,
      pin,
      resetCardInteractionState,
      onCardsChange,
      onNotify,
    ]
  );

  // Phím tắt tiện lợi: Space mở gợi ý tiếp theo, Enter mở đáp án luôn, 1-4 chấm độ nhớ SRS
  useEffect(() => {
    if (studyMode !== 'studying') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingKeyboardEventTarget(e.target)) return;

      if (e.code === 'Space' && revealStep < 3) {
        e.preventDefault();
        handleAdvanceRevealStep();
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
    revealStep,
    grading,
    handleAdvanceRevealStep,
    handleRevealAnswerNow,
    handleGrade,
  ]);

  if (!student && loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
        Đang mở Kho Từ vựng SRS...
      </div>
    );
  }

  if (!student) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-4 sm:p-6">
        <div className="max-w-md w-full mx-auto mt-10 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">Học Từ Vựng (SRS)</div>
                <div className="text-xs text-slate-500">TOEIC 1-1 Coach</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onGoToStudentHub ?? onGoToExamPortal}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              {onGoToStudentHub ? '← Cổng Học sinh' : '← Cổng Làm Bài'}
            </button>
          </div>

          <form
            onSubmit={(e) => void handleLoadDeck(e)}
            className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4"
          >
            {savedSession?.pin && restoreError ? (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5 text-xs">
                <div className="font-bold text-amber-950">
                  Không thể tải Kho Từ vựng ({savedSession.name || 'Học sinh'})
                </div>
                <p className="text-amber-900 leading-relaxed">{restoreError}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setReloadNonce((n) => n + 1)}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                  >
                    Thử tải lại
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

            <div>
              <h1 className="text-lg font-bold text-slate-900">Mở bộ Flashcard của em</h1>
              <p className="text-xs text-slate-500 mt-1">
                Nhập mã PIN 4 số học sinh do giáo viên cung cấp để ôn từ vựng tại nhà.
              </p>
            </div>

            {error ? (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                {error}
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Mã PIN 4 số
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="••••"
                  autoFocus
                  required
                  className="w-full pl-10 pr-4 py-2.5 text-base tracking-[0.3em] font-bold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              {!dataService.isLiveSupabase() ? (
                <div className="flex items-center justify-between mt-2">
                  <span className="text-[11px] text-slate-400">
                    Demo PIN Minh Khôi: <b>4601</b>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPin('4601')}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline"
                  >
                    Điền PIN mẫu
                  </button>
                </div>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={loading || !pin.trim()}
              className="w-full py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? 'Đang tải bộ thẻ...' : 'Vào học từ vựng'}
            </button>
          </form>
        </div>
        <div className="text-center text-xs text-slate-400 py-4">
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
          : 'student-portal-root min-h-screen bg-slate-50 flex flex-col'
      }
    >
      {isPreviewMode ? (
        <div
          className={
            embedded
              ? 'bg-amber-50 border border-amber-300 text-amber-950 px-4 py-2.5 rounded-2xl'
              : 'bg-amber-500 text-slate-950 px-4 sm:px-6 py-2 border-b border-amber-600/30'
          }
        >
          <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold inline-flex items-center gap-1.5">
              <Eye className="w-4 h-4 shrink-0" />
              <span>
                Chế độ Xem thử SRS (Preview) —{' '}
                {liveClassGrading
                  ? 'Đang BẬT chấm trực tiếp trên lớp (lưu tiến độ thật)'
                  : 'Không ghi đè tiến độ thật của học sinh'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setLiveClassGrading((v) => !v)}
              className={`px-2.5 py-1 rounded-lg font-bold border transition-colors ${
                liveClassGrading
                  ? 'bg-emerald-700 text-white border-emerald-800'
                  : 'bg-white/90 text-slate-900 border-amber-600/30 hover:bg-white'
              }`}
            >
              {liveClassGrading
                ? '✓ Đang chấm trực tiếp trên lớp'
                : 'Chấm trực tiếp trên lớp: TẮT'}
            </button>
          </div>
        </div>
      ) : null}

      {!embedded ? (
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <div className="text-base font-extrabold text-slate-900">
                  Học Từ Vựng SRS • {student.name}
                </div>
                <div className="text-sm text-slate-700">
                  Tổng {allCards.length} thẻ • Space mở gợi ý • Enter xem đáp án • Phím 1–4 đánh giá nhanh
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isPreviewMode ? (
                <button
                  type="button"
                  onClick={() => setAddSharedOpen(true)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200"
                >
                  <Plus className="w-4 h-4" />
                  <span>➕ Thêm từ vào Kho chung</span>
                </button>
              ) : null}
              <StudentFontScaleControl compact />
              <button
                type="button"
                onClick={onGoToExamPortal}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 border border-slate-200"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Cổng Làm Bài</span>
              </button>
            </div>
          </div>
        </header>
      ) : null}

      <main
        className={
          embedded
            ? 'w-full space-y-5'
            : 'flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5'
        }
      >
        {studyMode === 'idle' ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white border-2 border-indigo-200 rounded-2xl p-4">
                <div className="text-sm font-bold text-indigo-800">Cần ôn hôm nay</div>
                <div className="text-2xl font-extrabold text-indigo-950 mt-1 tabular-nums">
                  {dueCards.length} từ
                </div>
              </div>
              <div className="bg-white border-2 border-amber-200 rounded-2xl p-4">
                <div className="text-sm font-bold text-amber-800">Từ mới chưa học</div>
                <div className="text-2xl font-extrabold text-amber-950 mt-1 tabular-nums">
                  {newCards.length} từ
                </div>
              </div>
              <div className="bg-white border-2 border-emerald-200 rounded-2xl p-4">
                <div className="text-sm font-bold text-emerald-800">Tổng bộ từ vựng</div>
                <div className="text-2xl font-extrabold text-emerald-950 mt-1 tabular-nums">
                  {allCards.length} từ
                </div>
              </div>
            </div>

            <div className="bg-white border-2 border-slate-200 rounded-2xl p-6 text-center space-y-5">
              {allCards.length === 0 ? (
                <div className="space-y-3">
                  <p className="text-base text-slate-700">
                    Chưa có thẻ từ vựng nào trong bộ ôn hôm nay. Em có thể tự thêm từ mới vào Kho chung để học ngay!
                  </p>
                  {!isPreviewMode ? (
                    <button
                      type="button"
                      onClick={() => setAddSharedOpen(true)}
                      className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700"
                    >
                      <Plus className="w-4 h-4" />
                      <span>➕ Thêm từ vào Kho chung</span>
                    </button>
                  ) : null}
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <div className="text-sm font-bold uppercase tracking-wide text-slate-700">
                      Chế độ học (Chiều lật thẻ)
                    </div>
                    <div className="flex justify-center">
                      <StudyDirectionSelector
                        value={studyDirection}
                        onChange={handleChangeStudyDirection}
                        size="md"
                        showDescriptions
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-center gap-3">
                    {dueCards.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => startSession(dueCards)}
                        className="min-h-[50px] inline-flex items-center gap-2 px-6 py-3 text-base font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700"
                      >
                        <Sparkles className="w-5 h-5" />
                        <span>Ôn tập ngay ({dueCards.length} từ đến hạn)</span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => startSession(allCards)}
                      className="min-h-[50px] inline-flex items-center gap-2 px-6 py-3 text-base font-bold text-slate-900 bg-slate-100 border-2 border-slate-300 rounded-xl hover:bg-slate-200"
                    >
                      <RotateCcw className="w-5 h-5" />
                      <span>Ôn tập toàn bộ bộ từ ({allCards.length} từ)</span>
                    </button>

                    {!isPreviewMode ? (
                      <button
                        type="button"
                        onClick={() => setAddSharedOpen(true)}
                        className="min-h-[50px] inline-flex items-center gap-2 px-5 py-3 text-base font-bold text-indigo-700 bg-indigo-50 border-2 border-indigo-200 rounded-xl hover:bg-indigo-100"
                      >
                        <Plus className="w-5 h-5" />
                        <span>➕ Thêm từ vào Kho chung</span>
                      </button>
                    ) : null}
                  </div>
                </>
              )}
            </div>

            {pendingCards.length > 0 ? (
              <div className="bg-white border border-amber-200 rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowPendingSection((v) => !v)}
                  className="w-full px-4 py-3.5 bg-amber-50/70 hover:bg-amber-50 flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="text-xs sm:text-sm font-bold text-amber-950">
                      Từ đã đề xuất · Chờ giáo viên duyệt ({pendingCards.length})
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                    <span>{showPendingSection ? 'Thu gọn' : 'Xem danh sách'}</span>
                    {showPendingSection ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {showPendingSection ? (
                  <div className="divide-y divide-slate-100 px-4 py-2">
                    {pendingCards.map((pc) => (
                      <div
                        key={pc.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-slate-900">
                              {pc.word}
                            </span>
                            {pc.source_label ? (
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                {pc.source_label}
                              </span>
                            ) : null}
                          </div>
                          {pc.example_sentence ? (
                            <p className="text-xs text-slate-600 line-clamp-2">
                              &ldquo;{pc.example_sentence}&rdquo;
                            </p>
                          ) : null}
                          {pc.student_note ? (
                            <p className="text-[11px] text-indigo-700">
                              Ghi chú: {pc.student_note}
                            </p>
                          ) : null}
                        </div>
                        <span className="self-start sm:self-center shrink-0 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-semibold">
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
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              Hoàn thành phiên ôn tập hôm nay!
            </h2>
            <p className="text-sm text-slate-600">
              Em vừa hoàn thành <b>{reviewedCount}</b> lượt thẻ. Tiến độ ghi nhớ đã được đồng bộ tự động về giáo viên.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStudyMode('idle')}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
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

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="tabular-nums">
                Thẻ <b>{currentIdx + 1}</b> / {studyQueue.length}
              </span>

              <StudyDirectionSelector
                value={studyDirection}
                onChange={handleChangeStudyDirection}
                size="sm"
              />

              <div className="flex items-center gap-2">
                <LucianQuestionFeedbackButton
                  compact
                  moduleType="vocab_srs"
                  containerId={currentCard.id}
                  containerTitle={`Thẻ từ vựng SRS: ${currentCard.word}`}
                  itemId={currentCard.id}
                  itemLabel={currentCard.word}
                  studentId={student?.id ?? studentId ?? null}
                  studentName={student?.name}
                  isPreviewMode={isPreviewMode}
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
                  className="font-medium text-slate-600 hover:underline"
                >
                  Kết thúc phiên
                </button>
              </div>
            </div>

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

            {revealStep >= 3 ? (
              <div className="space-y-2.5" data-testid="srs-grading-bar">
                <div
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
                    hintsUsed >= 1
                      ? 'bg-amber-50/90 border-amber-200 text-amber-900'
                      : 'bg-blue-50/90 border-blue-200 text-blue-900'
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
                    className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 hover:bg-rose-100 text-xs font-bold text-left sm:text-center transition-all"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white/80 border border-rose-200 rounded">
                        1
                      </kbd>
                      <span>Quên</span>
                    </span>
                    <div className="text-[11px] font-normal text-rose-700 mt-0.5">
                      Ôn lại sau 10 phút
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={grading}
                    onClick={() => void handleGrade('hard')}
                    className={`relative p-3 rounded-xl border text-xs font-bold text-left sm:text-center transition-all ${
                      hintsUsed >= 1
                        ? 'border-amber-400 bg-amber-100/90 text-amber-950 ring-2 ring-amber-400/80 shadow-sm'
                        : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    }`}
                  >
                    {hintsUsed >= 1 ? (
                      <span className="inline-block mb-1 px-2 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-extrabold uppercase tracking-wide">
                        Đề xuất ({hintsUsed} gợi ý)
                      </span>
                    ) : null}
                    <div className="inline-flex items-center gap-1.5">
                      <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white/80 border border-amber-200 rounded">
                        2
                      </kbd>
                      <span>
                        {hintsUsed >= 1 ? 'Nhớ nhờ gợi ý / Hơi khó' : 'Hơi khó'}
                      </span>
                    </div>
                    <div className="text-[11px] font-normal text-amber-800 mt-0.5">
                      1 ngày sau
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={grading}
                    onClick={() => void handleGrade('good')}
                    className={`relative p-3 rounded-xl border text-xs font-bold text-left sm:text-center transition-all ${
                      hintsUsed === 0
                        ? 'border-blue-400 bg-blue-100/90 text-blue-950 ring-2 ring-blue-500/80 shadow-sm'
                        : 'border-blue-200 bg-blue-50 text-blue-900 hover:bg-blue-100'
                    }`}
                  >
                    {hintsUsed === 0 ? (
                      <span className="inline-block mb-1 px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-extrabold uppercase tracking-wide">
                        Đề xuất · Nhớ ngay
                      </span>
                    ) : null}
                    <div className="inline-flex items-center gap-1.5">
                      <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white/80 border border-blue-200 rounded">
                        3
                      </kbd>
                      <span>Nhớ tốt / Nhớ ngay</span>
                    </div>
                    <div className="text-[11px] font-normal text-blue-800 mt-0.5">
                      3 ngày sau
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={grading}
                    onClick={() => void handleGrade('easy')}
                    className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 text-xs font-bold text-left sm:text-center transition-all"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white/80 border border-emerald-200 rounded">
                        4
                      </kbd>
                      <span>Rất dễ</span>
                    </span>
                    <div className="text-[11px] font-normal text-emerald-700 mt-0.5">
                      {currentCard.mastery_level >= 3 ? '14 ngày sau' : '7 ngày sau'}
                    </div>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </main>

      {!isPreviewMode ? (
        <StudentAddSharedVocabModal
          open={addSharedOpen}
          pin={pin || savedSession?.pin || ''}
          studentId={student?.id}
          defaultSourceLabel="Tự thêm từ Flashcard SRS"
          onClose={() => setAddSharedOpen(false)}
          onSaved={handleSharedVocabSaved}
        />
      ) : null}
    </div>
  );
};
