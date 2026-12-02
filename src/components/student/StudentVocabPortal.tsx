import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Eye,
  KeyRound,
  Layers,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { dataService, loadStudentSession } from '../../services/dataService';
import { VocabCardRecord } from '../../types';
import { normalizeMediaUrl } from '../../utils/vocabMedia';
import { VocabMediaPreview } from '../vocab/VocabMediaPreview';

interface StudentVocabPortalProps {
  studentId?: string | null;
  isPreviewMode?: boolean;
  onGoToExamPortal: () => void;
  onGoToTeacherPortal: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function speakWord(word: string, rate: number) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(word);
    utter.lang = 'en-US';
    utter.rate = rate;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}

function renderBoldKeywordSentence(sentence: string, keyword: string) {
  const cleanKey = keyword.trim();
  if (!cleanKey) return sentence;
  const escaped = cleanKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = sentence.split(regex);
  return parts.map((part, idx) =>
    part.toLowerCase() === cleanKey.toLowerCase() ? (
      <strong key={idx} className="font-bold text-slate-950 bg-yellow-100 px-1 rounded">
        {part}
      </strong>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export const StudentVocabPortal: React.FC<StudentVocabPortalProps> = ({
  studentId,
  isPreviewMode = false,
  onGoToExamPortal,
  onGoToTeacherPortal,
  onNotify,
}) => {
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [student, setStudent] = useState<{ id: string; name: string } | null>(null);
  const [allCards, setAllCards] = useState<VocabCardRecord[]>([]);
  const [liveClassGrading, setLiveClassGrading] = useState(false);

  // Active SRS Study Queue
  const [studyQueue, setStudyQueue] = useState<VocabCardRecord[]>([]);
  const [studyMode, setStudyMode] = useState<'idle' | 'studying' | 'done'>('idle');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [grading, setGrading] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);

  // Auto-load khi ở chế độ Preview (giáo viên) hoặc đã có session PIN từ bài tập
  useEffect(() => {
    let cancelled = false;
    if (isPreviewMode) {
      setLoading(true);
      setError('');
      dataService
        .getTeacherVocabPreview(studentId)
        .then((payload) => {
          if (cancelled) return;
          setStudent(payload.student);
          setAllCards(payload.cards);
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

    const session = loadStudentSession();
    if (session && (!studentId || session.studentId === studentId)) {
      setLoading(true);
      setPin(session.pin);
      dataService
        .getStudentVocabDeck(session.pin, studentId ?? session.studentId)
        .then((payload) => {
          if (cancelled) return;
          setStudent(payload.student);
          setAllCards(payload.cards);
          setStudyMode('idle');
        })
        .catch(() => {
          // Session hết hạn hoặc PIN đổi -> hiện form nhập PIN bình thường
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [isPreviewMode, studentId]);

  const dueCards = useMemo(() => {
    const nowMs = Date.now();
    return allCards.filter((c) => new Date(c.next_review_at).getTime() <= nowMs);
  }, [allCards]);

  const newCards = useMemo(
    () => allCards.filter((c) => c.mastery_level <= 1),
    [allCards]
  );

  // Spacebar flips card during study session
  useEffect(() => {
    if (studyMode !== 'studying') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [studyMode]);

  // Preload thông minh (Zero-Wait Flip): tải ngầm media của thẻ hiện tại + 2 thẻ kế tiếp
  const preloadVideoUrls = useMemo(() => {
    if (studyMode !== 'studying') return [];
    const targets = [
      studyQueue[currentIdx],
      studyQueue[currentIdx + 1],
      studyQueue[currentIdx + 2],
    ].filter((c): c is VocabCardRecord => Boolean(c?.media_url));

    const videos: string[] = [];
    for (const card of targets) {
      const norm = normalizeMediaUrl(card.media_url ?? '', 'full');
      if (!norm.url) continue;
      if (norm.type === 'video') {
        videos.push(norm.url);
      }
    }
    return videos;
  }, [studyMode, studyQueue, currentIdx]);

  useEffect(() => {
    if (studyMode !== 'studying') return;
    const targets = [
      studyQueue[currentIdx],
      studyQueue[currentIdx + 1],
      studyQueue[currentIdx + 2],
    ].filter((c): c is VocabCardRecord => Boolean(c?.media_url));

    for (const card of targets) {
      const norm = normalizeMediaUrl(card.media_url ?? '', 'full');
      if (!norm.url || norm.type === 'video') continue;
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = norm.url;
    }
  }, [studyMode, studyQueue, currentIdx]);

  const handleLoadDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;
    setLoading(true);
    setError('');
    try {
      const payload = await dataService.getStudentVocabDeck(pin.trim(), studentId);
      setStudent(payload.student);
      setAllCards(payload.cards);
      setStudyMode('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải bộ từ vựng.');
    } finally {
      setLoading(false);
    }
  };

  const startSession = (cardsToStudy: VocabCardRecord[]) => {
    if (cardsToStudy.length === 0) return;
    setStudyQueue(cardsToStudy);
    setCurrentIdx(0);
    setFlipped(false);
    setReviewedCount(0);
    setStudyMode('studying');
  };

  const handleGrade = async (choice: 'forgot' | 'hard' | 'good' | 'easy') => {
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
      setAllCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setReviewedCount((n) => n + 1);

      let nextQueue = [...studyQueue];
      if (choice === 'forgot') {
        // Đưa lại vào cuối hàng đợi phiên học hiện tại
        nextQueue.push(updated);
        setStudyQueue(nextQueue);
      }

      if (currentIdx + 1 < nextQueue.length) {
        setCurrentIdx((i) => i + 1);
        setFlipped(false);
      } else {
        setStudyMode('done');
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
  };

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
              onClick={onGoToExamPortal}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              ← Cổng Làm Bài
            </button>
          </div>

          <form
            onSubmit={(e) => void handleLoadDeck(e)}
            className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4"
          >
            <div>
              <h1 className="text-lg font-bold text-slate-900">Mở bộ Flashcard của bạn</h1>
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

  const currentCard = studyQueue[currentIdx];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {isPreviewMode ? (
        <div className="bg-amber-500 text-slate-950 px-4 sm:px-6 py-2 border-b border-amber-600/30">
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

      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">
                Học Từ Vựng SRS • {student.name}
              </div>
              <div className="text-[11px] text-slate-500">
                Tổng {allCards.length} thẻ • Bấm Space hoặc chạm thẻ để lật
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onGoToExamPortal}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Cổng Làm Bài</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {studyMode === 'idle' ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white border border-indigo-200 rounded-2xl p-4">
                <div className="text-xs font-semibold text-indigo-700">Cần ôn hôm nay</div>
                <div className="text-2xl font-bold text-indigo-950 mt-1 tabular-nums">
                  {dueCards.length} từ
                </div>
              </div>
              <div className="bg-white border border-amber-200 rounded-2xl p-4">
                <div className="text-xs font-semibold text-amber-700">Từ mới chưa học</div>
                <div className="text-2xl font-bold text-amber-950 mt-1 tabular-nums">
                  {newCards.length} từ
                </div>
              </div>
              <div className="bg-white border border-emerald-200 rounded-2xl p-4">
                <div className="text-xs font-semibold text-emerald-700">Tổng bộ từ vựng</div>
                <div className="text-2xl font-bold text-emerald-950 mt-1 tabular-nums">
                  {allCards.length} từ
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
              {allCards.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Giáo viên chưa thêm thẻ từ vựng nào cho bạn.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap justify-center gap-3">
                    {dueCards.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => startSession(dueCards)}
                        className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>Ôn tập ngay ({dueCards.length} từ đến hạn)</span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => startSession(allCards)}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-xl hover:bg-slate-200"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Ôn tập toàn bộ bộ từ ({allCards.length} từ)</span>
                    </button>
                  </div>
                </>
              )}
            </div>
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
              Bạn vừa hoàn thành <b>{reviewedCount}</b> lượt thẻ. Tiến độ ghi nhớ đã được đồng bộ tự động về giáo viên.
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
            {/* Hidden video preloader cho currentCard + 2 thẻ kế tiếp */}
            {preloadVideoUrls.map((vUrl) => (
              <video
                key={`preload-${vUrl}`}
                src={vUrl}
                preload="auto"
                muted
                playsInline
                className="hidden"
              />
            ))}
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                Thẻ <b>{currentIdx + 1}</b> / {studyQueue.length}
              </span>
              <button
                type="button"
                onClick={() => setStudyMode('idle')}
                className="font-medium text-slate-600 hover:underline"
              >
                Kết thúc phiên
              </button>
            </div>

            <div
              onClick={() => setFlipped((f) => !f)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setFlipped((f) => !f);
              }}
              className="bg-white border-2 border-slate-200 hover:border-indigo-300 rounded-2xl p-6 sm:p-8 min-h-[290px] flex flex-col justify-between cursor-pointer shadow-xs transition-all"
            >
              {/* Front */}
              <div className="text-center space-y-3">
                <div className="inline-flex items-center gap-2">
                  <span className="text-3xl font-extrabold text-slate-900 tracking-tight">
                    {currentCard.word}
                  </span>
                  {currentCard.part_of_speech ? (
                    <span className="px-2 py-0.5 text-xs font-semibold bg-slate-100 text-slate-600 rounded-md">
                      {currentCard.part_of_speech}
                    </span>
                  ) : null}
                </div>

                <div
                  className="flex items-center justify-center gap-2 pt-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => speakWord(currentCard.word, 0.95)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-full hover:bg-indigo-100"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Phát âm chuẩn</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => speakWord(currentCard.word, 0.75)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-full hover:bg-slate-200"
                  >
                    <span>Nghe chậm 0.75x</span>
                  </button>
                </div>
              </div>

              {!flipped ? (
                <div className="text-center text-xs text-slate-400 pt-8">
                  Chạm vào thẻ hoặc nhấn phím <b>Space</b> để xem nghĩa &amp; ví dụ ETS
                </div>
              ) : (
                <div
                  className="mt-6 pt-5 border-t border-slate-100 space-y-3.5 text-left"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                      <div className="text-[11px] font-bold text-rose-700 uppercase">
                        Nghĩa phổ thông hay nhầm
                      </div>
                      <div className="text-sm font-medium text-rose-950 mt-1">
                        {currentCard.common_trap_meaning || '—'}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                      <div className="text-[11px] font-bold text-emerald-700 uppercase">
                        Nghĩa công sở TOEIC chuẩn
                      </div>
                      <div className="text-sm font-bold text-emerald-950 mt-1">
                        {currentCard.toeic_meaning}
                      </div>
                    </div>
                  </div>

                  {currentCard.media_url ? (
                    <div className="flex justify-center">
                      <VocabMediaPreview
                        cardId={currentCard.id}
                        variant="full"
                        mediaUrl={currentCard.media_url}
                        mediaType={currentCard.media_type}
                        alt={currentCard.word}
                        className="h-44 w-full max-w-sm rounded-xl border border-slate-200 object-contain bg-slate-50"
                      />
                    </div>
                  ) : null}

                  {currentCard.example_sentence ? (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 flex items-start gap-2">
                      <BookOpen className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <p className="leading-relaxed">
                        {renderBoldKeywordSentence(
                          currentCard.example_sentence,
                          currentCard.word
                        )}
                      </p>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {flipped ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  disabled={grading}
                  onClick={() => void handleGrade('forgot')}
                  className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 hover:bg-rose-100 text-xs font-bold"
                >
                  Quên
                  <div className="text-[11px] font-normal text-rose-700 mt-0.5">
                    Ôn lại sau 10 phút
                  </div>
                </button>
                <button
                  type="button"
                  disabled={grading}
                  onClick={() => void handleGrade('hard')}
                  className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 text-xs font-bold"
                >
                  Khó
                  <div className="text-[11px] font-normal text-amber-700 mt-0.5">
                    1 ngày sau
                  </div>
                </button>
                <button
                  type="button"
                  disabled={grading}
                  onClick={() => void handleGrade('good')}
                  className="p-3 rounded-xl border border-blue-200 bg-blue-50 text-blue-900 hover:bg-blue-100 text-xs font-bold"
                >
                  Nhớ được
                  <div className="text-[11px] font-normal text-blue-700 mt-0.5">
                    3 ngày sau
                  </div>
                </button>
                <button
                  type="button"
                  disabled={grading}
                  onClick={() => void handleGrade('easy')}
                  className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 text-xs font-bold"
                >
                  Rất dễ
                  <div className="text-[11px] font-normal text-emerald-700 mt-0.5">
                    {currentCard.mastery_level >= 3 ? '14 ngày sau' : '7 ngày sau'}
                  </div>
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </main>
    </div>
  );
};
