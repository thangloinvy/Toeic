import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  Eye,
  FileSpreadsheet,
  KeyRound,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  StudentRecord,
  VocabBulkImportItem,
  VocabBulkImportMode,
  VocabBulkImportResult,
  VocabCardRecord,
  VocabGameSessionRecord,
  VocabMediaType,
} from '../../types';
import { normalizeMediaUrl } from '../../utils/vocabMedia';
import {
  AUTO_SPEAK_FLIP_STORAGE_KEY,
  TYPING_CHECK_STORAGE_KEY,
  ResolvedCardDirection,
  VocabStudyDirection,
  buildMixedDirectionsForQueue,
  checkTypedVocabAnswer,
  isTypingKeyboardEventTarget,
  loadBooleanPref,
  loadSavedStudyDirection,
  saveBooleanPref,
  saveStudyDirection,
  speakEnglishWord,
} from '../../utils/vocabStudy';
import { buildStudentHubLink } from '../../utils/routing';
import {
  ReverseRecallCardBack,
  ReverseRecallCardFront,
  TypingCheckResult,
} from '../vocab/ReverseRecallCard';
import { StudyDirectionSelector } from '../vocab/StudyDirectionSelector';
import { VocabMediaPreloader } from '../vocab/VocabMediaPreloader';
import { VocabMediaPreview } from '../vocab/VocabMediaPreview';
import {
  SrsGrade,
  buildOralQuizDeck,
  formatDateVi,
  getTodayDateString,
  gradeVocabCard,
  isRecentVocab,
} from '../../utils/srs';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';
import { BulkImportVocabModal } from './BulkImportVocabModal';
import { StudentSelfStudyReport } from './StudentSelfStudyReport';

interface TeacherVocabTabProps {
  vocabCards: VocabCardRecord[];
  vocabGameSessions?: VocabGameSessionRecord[];
  students: StudentRecord[];
  onUpsertCard: (
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onBulkImportCards?: (
    studentId: string,
    cards: VocabBulkImportItem[],
    mode: VocabBulkImportMode
  ) => Promise<VocabBulkImportResult>;
  onDeleteCard: (id: string) => Promise<void>;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const TeacherVocabTab: React.FC<TeacherVocabTabProps> = ({
  vocabCards,
  vocabGameSessions = [],
  students,
  onUpsertCard,
  onBulkImportCards,
  onDeleteCard,
  onNotify,
}) => {
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [cohortFilter, setCohortFilter] = useState<'all' | 'recent' | 'older'>('all');

  // Oral 5-min SRS Quiz State
  const [quizActive, setQuizActive] = useState(false);
  const [quizDeck, setQuizDeck] = useState<VocabCardRecord[]>([]);
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizFlipped, setQuizFlipped] = useState(false);
  const [quizGrading, setQuizGrading] = useState(false);
  const [quizSec, setQuizSec] = useState(300);
  const [quizRunning, setQuizRunning] = useState(false);
  const [quizFinished, setQuizFinished] = useState(false);
  const [quizResults, setQuizResults] = useState<
    Array<{ card: VocabCardRecord; grade: SrsGrade }>
  >([]);

  // Bidirectional Study Mode & Active Recall States
  const [studyDirection, setStudyDirection] = useState<VocabStudyDirection>(() =>
    loadSavedStudyDirection()
  );
  const [quizMixedDirections, setQuizMixedDirections] = useState<ResolvedCardDirection[]>([]);
  const [showLetterHint, setShowLetterHint] = useState(false);
  const [showContextHint, setShowContextHint] = useState(false);
  const [typingCheckEnabled, setTypingCheckEnabled] = useState<boolean>(() =>
    loadBooleanPref(TYPING_CHECK_STORAGE_KEY, false)
  );
  const [typedAnswer, setTypedAnswer] = useState('');
  const [typingResult, setTypingResult] = useState<TypingCheckResult | null>(null);
  const [autoSpeakOnFlip, setAutoSpeakOnFlip] = useState<boolean>(() =>
    loadBooleanPref(AUTO_SPEAK_FLIP_STORAGE_KEY, false)
  );
  const prevQuizFlippedRef = useRef(false);

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VocabCardRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VocabCardRecord | null>(null);

  const [word, setWord] = useState('');
  const [pos, setPos] = useState('v.');
  const [trapMeaning, setTrapMeaning] = useState('');
  const [toeicMeaning, setToeicMeaning] = useState('');
  const [example, setExample] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<VocabMediaType>('image');
  const [source, setSource] = useState('ETS 2022');
  const [cohort, setCohort] = useState<'recent' | 'older'>('recent');

  const resetQuizCardInteraction = useCallback(() => {
    setShowLetterHint(false);
    setShowContextHint(false);
    setTypedAnswer('');
    setTypingResult(null);
    prevQuizFlippedRef.current = false;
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
    if (quizActive && !quizFinished) {
      if (nextDir === 'mixed' && quizMixedDirections.length !== quizDeck.length) {
        setQuizMixedDirections(buildMixedDirectionsForQueue(quizDeck));
      }
      setQuizFlipped(false);
      resetQuizCardInteraction();
    }
  };

  const handleToggleTypingCheck = () => {
    setTypingCheckEnabled((prev) => {
      const next = !prev;
      saveBooleanPref(TYPING_CHECK_STORAGE_KEY, next);
      return next;
    });
  };

  const handleToggleAutoSpeakOnFlip = () => {
    setAutoSpeakOnFlip((prev) => {
      const next = !prev;
      saveBooleanPref(AUTO_SPEAK_FLIP_STORAGE_KEY, next);
      return next;
    });
  };

  useEffect(() => {
    if (!quizActive || quizFinished || !quizRunning) return;
    const id = window.setInterval(() => {
      setQuizSec((p) => (p > 0 ? p - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [quizActive, quizFinished, quizRunning]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vocabCards.filter((c) => {
      if (cohortFilter === 'recent' && !isRecentVocab(c)) return false;
      if (cohortFilter === 'older' && isRecentVocab(c)) return false;
      if (q) {
        const hay = `${c.word} ${c.common_trap_meaning} ${c.toeic_meaning} ${c.example_sentence}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vocabCards, search, cohortFilter]);

  const startQuiz = () => {
    const deck = buildOralQuizDeck(vocabCards, 8);
    if (deck.length === 0) return;
    setQuizDeck(deck);
    setQuizMixedDirections(buildMixedDirectionsForQueue(deck));
    setQuizIdx(0);
    setQuizFlipped(false);
    setQuizGrading(false);
    setQuizSec(300);
    setQuizRunning(true);
    setQuizFinished(false);
    setQuizResults([]);
    resetQuizCardInteraction();
    setQuizActive(true);
  };

  const currentQuizCard = quizDeck[quizIdx];
  const resolvedQuizDirection: ResolvedCardDirection = useMemo(() => {
    if (studyDirection === 'en_to_vi') return 'en_to_vi';
    if (studyDirection === 'vi_media_to_en') return 'vi_media_to_en';
    return quizMixedDirections[quizIdx] ?? 'en_to_vi';
  }, [studyDirection, quizMixedDirections, quizIdx]);

  // Tự động đọc khi lật mặt sau ở chiều Việt + Ảnh -> Anh (nếu bật)
  useEffect(() => {
    if (
      quizActive &&
      !quizFinished &&
      currentQuizCard &&
      resolvedQuizDirection === 'vi_media_to_en' &&
      !prevQuizFlippedRef.current &&
      quizFlipped &&
      autoSpeakOnFlip
    ) {
      speakEnglishWord(currentQuizCard.word, 0.95);
    }
    prevQuizFlippedRef.current = quizFlipped;
  }, [
    quizActive,
    quizFinished,
    currentQuizCard,
    resolvedQuizDirection,
    quizFlipped,
    autoSpeakOnFlip,
  ]);

  const handleSubmitTypedAnswer = () => {
    if (!currentQuizCard || !typedAnswer.trim()) return;
    const isCorrect = checkTypedVocabAnswer(typedAnswer, currentQuizCard.word);
    setTypingResult({
      status: isCorrect ? 'correct' : 'incorrect',
      typed: typedAnswer.trim(),
    });
    setQuizFlipped(true);
  };

  const handleGrade = useCallback(
    async (grade: SrsGrade) => {
      const cur = quizDeck[quizIdx];
      if (!cur || quizGrading) return;
      setQuizGrading(true);
      try {
        const updated = gradeVocabCard(cur, grade);
        await onUpsertCard(updated);
        setQuizResults((p) => [...p, { card: updated, grade }]);
        if (quizIdx + 1 < quizDeck.length) {
          setQuizIdx((i) => i + 1);
          setQuizFlipped(false);
          resetQuizCardInteraction();
        } else {
          setQuizFinished(true);
          setQuizRunning(false);
          resetQuizCardInteraction();
        }
      } finally {
        setQuizGrading(false);
      }
    },
    [quizDeck, quizIdx, quizGrading, onUpsertCard, resetQuizCardInteraction]
  );

  // Phím tắt cho In-Class Quiz: Space lật thẻ, 1/2/3 chấm nhanh sau khi lật
  useEffect(() => {
    if (!quizActive || quizFinished) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingKeyboardEventTarget(e.target)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setQuizFlipped((f) => !f);
        return;
      }

      if (quizFlipped && !quizGrading) {
        if (e.key === '1') {
          e.preventDefault();
          void handleGrade('forgot');
        } else if (e.key === '2') {
          e.preventDefault();
          void handleGrade('vague');
        } else if (e.key === '3') {
          e.preventDefault();
          void handleGrade('solid');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quizActive, quizFinished, quizFlipped, quizGrading, handleGrade]);

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpsertCard({
      id: editing?.id,
      student_id: editing?.student_id ?? students[0]?.id ?? 'stu-01',
      word: word.trim(),
      part_of_speech: pos.trim() || undefined,
      common_trap_meaning: trapMeaning.trim(),
      toeic_meaning: toeicMeaning.trim(),
      example_sentence: example.trim(),
      media_url: mediaUrl.trim() ? normalizeMediaUrl(mediaUrl).url : null,
      media_type: mediaUrl.trim() ? mediaType : null,
      source_label: source.trim() || 'ETS',
      cohort,
      next_review_at: editing?.next_review_at ?? getTodayDateString(),
      mastery_level: editing?.mastery_level ?? (cohort === 'recent' ? 1 : 2),
    });
    setModalOpen(false);
  };

  if (quizActive) {
    const cur = currentQuizCard;
    const recentInDeck = quizDeck.filter((c) => isRecentVocab(c)).length;

    return (
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Preload thông minh cho thẻ hiện tại + 3 thẻ kế tiếp */}
        <VocabMediaPreloader
          active={quizActive && !quizFinished}
          cards={quizDeck.slice(quizIdx, quizIdx + 4)}
        />

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-slate-900">
              Kiểm tra miệng 5 phút đầu giờ (In-Class SRS 50/50)
            </div>
            <div className="text-xs text-slate-500">
              Trộn {recentInDeck} từ mới buổi trước + {quizDeck.length - recentInDeck} từ cũ 1–2 tuần trước • Space lật thẻ • Phím 1–3 chấm nhanh
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <StudyDirectionSelector
              value={studyDirection}
              onChange={handleChangeStudyDirection}
              size="sm"
            />
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-bold tabular-nums">
              <Clock className="w-3.5 h-3.5 text-blue-600" />
              <span>{formatClock(quizSec)}</span>
              <button
                type="button"
                onClick={() => setQuizRunning((r) => !r)}
                className="ml-1 text-slate-500 hover:text-slate-900"
              >
                {quizRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                resetQuizCardInteraction();
                setQuizActive(false);
              }}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              Thoát
            </button>
          </div>
        </div>

        {quizFinished ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-900">
                Hoàn thành kiểm tra đầu giờ — Đã lưu lịch SRS
              </h2>
              <span className="text-lg font-bold text-emerald-600 tabular-nums">
                {quizResults.filter((r) => r.grade === 'solid').length}/{quizResults.length} thuộc chắc
              </span>
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {quizResults.map(({ card, grade }) => (
                <div key={card.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <div>
                    <b className="text-slate-900">{card.word}</b>
                    <span className="text-xs text-slate-500 ml-2">{card.toeic_meaning}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold">
                      {grade === 'solid' ? 'Thuộc chắc' : grade === 'vague' ? 'Nhớ mơ hồ' : 'Quên'}
                    </span>
                    <span className="text-slate-400">• Ôn lại {formatDateVi(card.next_review_at)}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={startQuiz}
                className="inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Chạy lượt mới
              </button>
              <button
                type="button"
                onClick={() => setQuizActive(false)}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg"
              >
                Xong
              </button>
            </div>
          </div>
        ) : cur ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                Thẻ {quizIdx + 1} / {quizDeck.length}
              </span>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                  isRecentVocab(cur)
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                }`}
              >
                {isRecentVocab(cur) ? 'Từ mới buổi trước' : 'Từ cũ 1–2 tuần trước'}
              </span>
            </div>

            {resolvedQuizDirection === 'vi_media_to_en' ? (
              <div
                onClick={() => setQuizFlipped((f) => !f)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && e.key === 'Enter') {
                    setQuizFlipped((f) => !f);
                  }
                }}
                className="p-6 rounded-2xl bg-slate-50/70 border border-slate-200 cursor-pointer space-y-4"
              >
                <ReverseRecallCardFront
                  card={cur}
                  flipped={quizFlipped}
                  showLetterHint={showLetterHint}
                  onToggleLetterHint={() => setShowLetterHint((v) => !v)}
                  showContextHint={showContextHint}
                  onToggleContextHint={() => setShowContextHint((v) => !v)}
                  typingCheckEnabled={typingCheckEnabled}
                  onToggleTypingCheck={handleToggleTypingCheck}
                  typedAnswer={typedAnswer}
                  onTypedAnswerChange={setTypedAnswer}
                  onSubmitTypedAnswer={handleSubmitTypedAnswer}
                />

                {!quizFlipped ? (
                  <div className="text-center pt-2">
                    <span className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg">
                      <Eye className="w-3.5 h-3.5" /> Nhấp vào thẻ hoặc nhấn Space để hiện từ tiếng Anh
                    </span>
                  </div>
                ) : (
                  <ReverseRecallCardBack
                    card={cur}
                    typingResult={typingResult}
                    autoSpeakOnFlip={autoSpeakOnFlip}
                    onToggleAutoSpeakOnFlip={handleToggleAutoSpeakOnFlip}
                  />
                )}
              </div>
            ) : (
              <>
                <div
                  onClick={() => setQuizFlipped((f) => !f)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && e.key === 'Enter') {
                      setQuizFlipped((f) => !f);
                    }
                  }}
                  className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-4 cursor-pointer"
                >
                  <div className="text-3xl font-bold text-slate-900">
                    {cur.word}{' '}
                    {cur.part_of_speech ? (
                      <span className="text-base font-medium text-slate-500">({cur.part_of_speech})</span>
                    ) : null}
                  </div>
                  <div className="max-w-xl mx-auto p-3.5 bg-white border border-slate-200 rounded-xl text-left text-sm text-slate-800">
                    <div className="text-[11px] font-semibold text-slate-400 uppercase mb-1">
                      Câu ví dụ ({cur.source_label})
                    </div>
                    "{cur.example_sentence}"
                  </div>
                  {!quizFlipped ? (
                    <span className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">
                      <Eye className="w-3.5 h-3.5" /> Nhấp vào thẻ để hiện 2 cột nghĩa
                    </span>
                  ) : null}
                </div>

                {quizFlipped ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-4 rounded-xl bg-rose-50 border border-rose-200">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-700 mb-1">
                          <AlertTriangle className="w-3.5 h-3.5" /> Nghĩa cũ hay nhầm
                        </div>
                        <p className="text-sm font-medium text-rose-900">{cur.common_trap_meaning}</p>
                      </div>
                      <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 mb-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Nghĩa công sở TOEIC
                        </div>
                        <p className="text-sm font-semibold text-emerald-950">{cur.toeic_meaning}</p>
                      </div>
                    </div>

                    {cur.media_url ? (
                      <div className="flex justify-center">
                        <VocabMediaPreview
                          cardId={cur.id}
                          variant="full"
                          mediaUrl={cur.media_url}
                          mediaType={cur.media_type}
                          alt={cur.word}
                          className="h-44 w-full max-w-sm rounded-xl border border-slate-200 object-contain bg-slate-50"
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}

            {quizFlipped ? (
              <div className="grid grid-cols-3 gap-3">
                <button
                  type="button"
                  disabled={quizGrading}
                  onClick={() => void handleGrade('forgot')}
                  className="py-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-900 disabled:opacity-50"
                >
                  <div className="text-sm font-bold">1. Quên</div>
                  <div className="text-[11px] text-rose-700">Ôn lại sau 1 ngày</div>
                </button>
                <button
                  type="button"
                  disabled={quizGrading}
                  onClick={() => void handleGrade('vague')}
                  className="py-3 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 disabled:opacity-50"
                >
                  <div className="text-sm font-bold">2. Nhớ mơ hồ</div>
                  <div className="text-[11px] text-amber-700">Ôn lại sau 3 ngày</div>
                </button>
                <button
                  type="button"
                  disabled={quizGrading}
                  onClick={() => void handleGrade('solid')}
                  className="py-3 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 disabled:opacity-50"
                >
                  <div className="text-sm font-bold">3. Thuộc chắc</div>
                  <div className="text-[11px] text-emerald-700">Ôn lại sau 7–14 ngày</div>
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Từ đa nghĩa &amp; Collocations (In-Class SRS)
            </h1>
            {students[0] ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
                <KeyRound className="w-3 h-3" />
                <span>
                  {students[0].name} • PIN: <b>{students[0].pin_code}</b>
                </span>
              </span>
            ) : null}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Đối chiếu 2 cột Nghĩa cũ hay nhầm vs Nghĩa công sở TOEIC &amp; Kiểm tra miệng 5 phút đầu giờ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StudyDirectionSelector
            value={studyDirection}
            onChange={handleChangeStudyDirection}
            size="sm"
          />

          <button
            type="button"
            disabled={vocabCards.length === 0}
            onClick={startQuiz}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-40"
          >
            <Sparkles className="w-4 h-4" />
            <span>Kiểm tra miệng 5 phút (50/50)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setWord('');
              setPos('v.');
              setTrapMeaning('');
              setToeicMeaning('');
              setExample('');
              setMediaUrl('');
              setMediaType('image');
              setSource('ETS 2022');
              setCohort('recent');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm từ mới</span>
          </button>

          {onBulkImportCards ? (
            <button
              type="button"
              onClick={() => setBulkModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Nhập hàng loạt từ Text</span>
            </button>
          ) : null}

          {students[0] ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const stu = students[0];
                  const hubPreviewLink = buildStudentHubLink({
                    preview: true,
                    studentId: stu.id,
                  });
                  window.open(hubPreviewLink, '_blank', 'noopener');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100"
                title="Mở Cổng Học sinh (/student) ở chế độ Xem thử — không lưu dữ liệu thử vào Database"
              >
                <Eye className="w-4 h-4" />
                <span>Xem thử Cổng Học sinh (Preview)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const stu = students[0];
                  const hubLink = buildStudentHubLink();
                  const msg = `Chào ${stu.name}, đây là Cổng tự học TOEIC 1-1 của em (xem toàn bộ bài tập, ôn Flashcard SRS & chơi 3 game từ vựng):\n• Link Cổng Học sinh: ${hubLink}\n• Mã PIN đăng nhập của em: ${stu.pin_code}`;
                  navigator.clipboard
                    ?.writeText(msg)
                    .then(() =>
                      onNotify?.('Đã copy Link Cổng Học sinh + Mã PIN để gửi qua Zalo!')
                    )
                    .catch(() => onNotify?.(`Link Cổng Học sinh: ${hubLink}`, 'info'));
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
                title="Copy link /student kèm tin nhắn mẫu và mã PIN gửi 1 lần qua Zalo"
              >
                <Copy className="w-4 h-4" />
                <span>Copy Link Cổng Học sinh</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* Khối đồng bộ báo cáo hoạt động tự học & trò chơi của Học sinh */}
      <StudentSelfStudyReport
        sessions={vocabGameSessions}
        vocabCards={vocabCards}
      />

      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm từ vựng, nghĩa hay câu ví dụ..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg"
          />
        </div>

        <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
          {([
            ['all', `Tất cả (${vocabCards.length})`],
            ['recent', 'Từ mới'],
            ['older', 'Từ cũ 1–2 tuần'],
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setCohortFilter(k)}
              className={`px-3 py-1 rounded-md text-xs font-medium ${
                cohortFilter === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.map((card) => (
          <div
            key={card.id}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-lg font-bold text-slate-900">{card.word}</span>
                  {card.part_of_speech ? (
                    <span className="text-xs px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded">
                      {card.part_of_speech}
                    </span>
                  ) : null}
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                      isRecentVocab(card)
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    }`}
                  >
                    {isRecentVocab(card) ? 'Mới' : '1–2 tuần trước'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                  {card.source_label} • Mức {card.mastery_level}/5 • Ôn tiếp:{' '}
                  {formatDateVi(card.next_review_at)}
                </div>
              </div>

              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(card);
                    setWord(card.word);
                    setPos(card.part_of_speech ?? '');
                    setTrapMeaning(card.common_trap_meaning);
                    setToeicMeaning(card.toeic_meaning);
                    setExample(card.example_sentence);
                    setMediaUrl(card.media_url ?? '');
                    setMediaType(
                      card.media_type ??
                        (card.media_url ? normalizeMediaUrl(card.media_url).type : 'image')
                    );
                    setSource(card.source_label);
                    setCohort(card.cohort);
                    setModalOpen(true);
                  }}
                  className="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(card)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200">
                <div className="text-[11px] font-semibold text-rose-700 mb-0.5">
                  Nghĩa cũ hay nhầm
                </div>
                <div className="text-xs font-medium text-rose-900">
                  {card.common_trap_meaning}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                <div className="text-[11px] font-semibold text-emerald-700 mb-0.5">
                  Nghĩa công sở TOEIC
                </div>
                <div className="text-xs font-semibold text-emerald-950">{card.toeic_meaning}</div>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-700 flex items-start gap-2">
              <BookOpen className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>"{card.example_sentence}"</span>
            </div>

            {card.media_url ? (
              <VocabMediaPreview
                cardId={card.id}
                variant="thumbnail"
                lazyPlay
                mediaUrl={card.media_url}
                mediaType={card.media_type}
                alt={card.word}
                enableZoom
                className="h-24 w-36 rounded-lg border border-slate-200 object-cover bg-slate-50"
              />
            ) : null}
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Chỉnh sửa thẻ từ' : 'Thêm từ đa nghĩa / Collocation'}
      >
        <form onSubmit={handleSaveCard} className="space-y-3.5">
          <div className="grid grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={word}
              onChange={(e) => setWord(e.target.value)}
              placeholder="Từ vựng *"
              className="col-span-2 px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={pos}
              onChange={(e) => setPos(e.target.value)}
              placeholder="Loại từ (v./n.)"
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={trapMeaning}
              onChange={(e) => setTrapMeaning(e.target.value)}
              placeholder="Nghĩa cũ hay nhầm *"
              className="px-3 py-2 text-sm bg-rose-50/40 border border-rose-200 rounded-lg"
            />
            <input
              type="text"
              required
              value={toeicMeaning}
              onChange={(e) => setToeicMeaning(e.target.value)}
              placeholder="Nghĩa công sở TOEIC *"
              className="px-3 py-2 text-sm bg-emerald-50/40 border border-emerald-200 rounded-lg"
            />
          </div>
          <textarea
            rows={2}
            required
            value={example}
            onChange={(e) => setExample(e.target.value)}
            placeholder="Câu ví dụ gốc ETS *"
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Link Ảnh / GIF / Video minh họa (tùy chọn)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={mediaUrl}
                onChange={(e) => {
                  const v = e.target.value;
                  const norm = normalizeMediaUrl(v);
                  setMediaUrl(norm.url || v);
                  if (v.trim()) setMediaType(norm.type);
                }}
                placeholder="Dán link Ảnh / GIF / Video hoặc mã nhúng <img/iframe>..."
                className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <select
                value={mediaType}
                onChange={(e) => setMediaType(e.target.value as VocabMediaType)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="image">Ảnh</option>
                <option value="gif">GIF</option>
                <option value="video">Video MP4</option>
              </select>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Mẹo: Có thể dán link từ Tenor, GIPHY, GitHub Release, hoặc chuột phải vào ảnh trên Google → chọn &ldquo;Sao chép địa chỉ hình ảnh&rdquo;.
            </p>
            {mediaUrl.trim() ? (
              <VocabMediaPreview
                mediaUrl={mediaUrl}
                mediaType={mediaType}
                alt={word}
                onResolvedUrl={(resolved, mt) => {
                  setMediaUrl(resolved);
                  setMediaType(mt);
                }}
                className="max-h-32 w-auto rounded-lg border border-slate-200 object-contain"
              />
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="Nguồn đề"
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={cohort}
              onChange={(e) => setCohort(e.target.value as 'recent' | 'older')}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="recent">Từ mới buổi trước</option>
              <option value="older">Từ cũ 1–2 tuần trước</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg"
            >
              Lưu thẻ từ
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa thẻ từ?"
        message={deleteTarget ? `Xóa từ "${deleteTarget.word}" khỏi kho SRS?` : ''}
        confirmLabel="Xóa"
        onConfirm={() => {
          if (deleteTarget) void onDeleteCard(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      {onBulkImportCards ? (
        <BulkImportVocabModal
          open={bulkModalOpen}
          onClose={() => setBulkModalOpen(false)}
          students={students}
          existingVocabCards={vocabCards}
          onBulkImport={onBulkImportCards}
        />
      ) : null}
    </div>
  );
};
