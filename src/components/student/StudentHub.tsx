import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  Gamepad2,
  GraduationCap,
  KeyRound,
  Layers,
  LogOut,
  PlayCircle,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  clearStudentSession,
  dataService,
  getExamDraftStorageKey,
  loadStudentSession,
  saveStudentSession,
} from '../../services/dataService';
import {
  ASSIGNMENT_TYPE_LABELS,
  ErrorBankRecord,
  StudentHubAssignmentItem,
  StudentHubPayload,
  StudentWeaknessProfilePayload,
  VocabCardRecord,
  VocabGameSessionRecord,
} from '../../types';
import {
  computePartHealthScores,
  rankStudentWeaknesses,
} from '../../utils/recommendationEngine';
import { SelfPracticeDrill } from '../SelfPracticeDrill';
import { StudentReadingTab } from '../reading/StudentReadingTab';
import { StudentVocabPortal } from './StudentVocabPortal';
import { VocabArcadeTab } from '../vocab/arcade/VocabArcadeTab';

export type StudentHubTabId = 'assignments' | 'insights' | 'srs' | 'arcade' | 'reading';
type AssignmentFilter = 'todo' | 'completed' | 'all';

interface StudentHubProps {
  studentId?: string | null;
  bookId?: string | null;
  isPreviewMode?: boolean;
  onOpenExam: (code: string, options?: { preview?: boolean }) => void;
  onGoToTeacherPortal: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function hasBrowserDraftForCode(code: string): boolean {
  if (typeof window === 'undefined' || !code.trim()) return false;
  try {
    return window.localStorage.getItem(getExamDraftStorageKey(code)) !== null;
  } catch {
    return false;
  }
}

export const StudentHub: React.FC<StudentHubProps> = ({
  studentId,
  bookId = null,
  isPreviewMode = false,
  onOpenExam,
  onGoToTeacherPortal,
  onNotify,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [activePin, setActivePin] = useState('');
  const [loading, setLoading] = useState(true);
  const [loginError, setLoginError] = useState('');
  const [hubData, setHubData] = useState<StudentHubPayload | null>(null);

  const [activeTab, setActiveTab] = useState<StudentHubTabId>(
    bookId ? 'reading' : 'assignments'
  );
  const [assignFilter, setAssignFilter] = useState<AssignmentFilter>('todo');
  const [srsFocusWords, setSrsFocusWords] = useState<string[] | null>(null);
  const [weaknessProfile, setWeaknessProfile] =
    useState<StudentWeaknessProfilePayload | null>(null);
  const [loadingWeakness, setLoadingWeakness] = useState(false);
  const [activeSelfPractice, setActiveSelfPractice] = useState<{
    title: string;
    subtitle?: string;
    items: ErrorBankRecord[];
  } | null>(null);

  const loadWeaknessProfile = useCallback(
    async (pinToUse: string, stuId?: string | null) => {
      if (!isPreviewMode && !pinToUse.trim()) return;
      setLoadingWeakness(true);
      try {
        const profile = await dataService.getStudentWeaknessProfile(pinToUse, {
          isPreview: isPreviewMode,
          studentId: stuId,
        });
        setWeaknessProfile(profile);
      } catch {
        // Không làm lỗi toàn trang Hub nếu RPC chưa kịp cập nhật
      } finally {
        setLoadingWeakness(false);
      }
    },
    [isPreviewMode]
  );

  const fetchPreviewHub = useCallback(async () => {
    setLoading(true);
    setLoginError('');
    try {
      const data = await dataService.getTeacherStudentHubPreview(studentId);
      setHubData(data);
      void loadWeaknessProfile('', data.student.id);
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Không thể mở Xem thử Cổng Học sinh.'
      );
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  const loginWithPin = useCallback(async (rawPin: string, silent = false) => {
    const clean = rawPin.trim();
    if (!clean) {
      setLoading(false);
      return;
    }
    setLoading(true);
    if (!silent) setLoginError('');
    try {
      const data = await dataService.loginStudentHub(clean);
      setHubData(data);
      setActivePin(clean);
      saveStudentSession(data.student.id, clean);
      void loadWeaknessProfile(clean, data.student.id);
    } catch (err) {
      if (silent) {
        clearStudentSession();
      } else {
        setLoginError(
          err instanceof Error ? err.message : 'Mã PIN không chính xác.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isPreviewMode) {
      void fetchPreviewHub();
      return;
    }
    const saved = loadStudentSession();
    if (saved?.pin) {
      setPinInput(saved.pin);
      void loginWithPin(saved.pin, true);
    } else {
      setLoading(false);
    }
  }, [isPreviewMode, fetchPreviewHub, loginWithPin]);

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loginWithPin(pinInput, false);
  };

  const handleLogout = () => {
    clearStudentSession();
    setHubData(null);
    setActivePin('');
    setPinInput('');
    setLoginError('');
    onNotify?.('Đã đăng xuất khỏi Cổng Học sinh.', 'info');
  };

  const handleRefreshHub = () => {
    if (isPreviewMode) {
      void fetchPreviewHub();
    } else if (activePin) {
      void loginWithPin(activePin, false);
    }
  };

  const dueVocabCount = useMemo(() => {
    if (!hubData) return 0;
    const nowMs = Date.now();
    return hubData.vocab_cards.filter(
      (c) => new Date(c.next_review_at).getTime() <= nowMs
    ).length;
  }, [hubData]);

  const publishedAssignments = useMemo(() => {
    if (!hubData) return [];
    return hubData.assignments.filter((a) => (a.status ?? 'published') === 'published');
  }, [hubData]);

  const todoAssignmentsCount = useMemo(
    () => publishedAssignments.filter((a) => !a.latest_submission).length,
    [publishedAssignments]
  );

  const filteredAssignments = useMemo(() => {
    if (assignFilter === 'todo') {
      return publishedAssignments.filter((a) => !a.latest_submission);
    }
    if (assignFilter === 'completed') {
      return publishedAssignments.filter((a) => Boolean(a.latest_submission));
    }
    return publishedAssignments;
  }, [publishedAssignments, assignFilter]);

  const handleCardsUpdated = useCallback((nextCards: VocabCardRecord[]) => {
    setHubData((prev) => (prev ? { ...prev, vocab_cards: nextCards } : prev));
  }, []);

  const handleSessionSaved = useCallback((session: VocabGameSessionRecord) => {
    setHubData((prev) =>
      prev
        ? {
            ...prev,
            recent_game_sessions: [session, ...prev.recent_game_sessions].slice(0, 15),
          }
        : prev
    );
  }, []);

  const partHealthScores = useMemo(() => {
    if (!weaknessProfile) return [];
    return computePartHealthScores(
      weaknessProfile.part_stats,
      weaknessProfile.error_items
    );
  }, [weaknessProfile]);

  const rankedWeaknesses = useMemo(() => {
    if (!weaknessProfile) return [];
    return rankStudentWeaknesses(weaknessProfile.error_items, 3);
  }, [weaknessProfile]);

  const topWeakness = rankedWeaknesses[0] ?? null;

  const handleReviewMissedInFlashcard = useCallback((words: string[]) => {
    setSrsFocusWords(words);
    setActiveTab('srs');
  }, []);

  // Loading state on initial restore
  if (loading && !hubData) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-500">
        Đang mở Cổng tự học Học sinh...
      </div>
    );
  }

  // PIN Login Screen (when not logged in)
  if (!hubData) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-4 sm:p-6">
        <div className="max-w-md w-full mx-auto mt-10 sm:mt-16 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <div className="text-base font-extrabold text-slate-900">
                  Cổng Tự Học Học Sinh
                </div>
                <div className="text-xs text-slate-500">
                  Làm bài tập • Flashcard SRS • Trò chơi Từ vựng
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onGoToTeacherPortal}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900"
            >
              Cổng Giáo viên →
            </button>
          </div>

          <form
            onSubmit={handleLoginSubmit}
            className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4"
          >
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Đăng nhập bằng Mã PIN
              </h1>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Chỉ cần nhập mã PIN 4 số do giáo viên cấp 1 lần — trình duyệt sẽ tự lưu để lần sau vào thẳng không cần gõ lại.
              </p>
            </div>

            {loginError ? (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                {loginError}
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Mã PIN học sinh
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="••••"
                  autoFocus
                  required
                  className="w-full pl-10 pr-4 py-3 text-lg tracking-[0.35em] font-extrabold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {!dataService.isLiveSupabase() ? (
                <div className="flex items-center justify-between mt-2">
                  <span className="text-[11px] text-slate-500">
                    Mã PIN Demo (Minh Khôi): <b>4601</b>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPinInput('4601')}
                    className="text-[11px] font-bold text-indigo-600 hover:underline"
                  >
                    Điền nhanh 4601
                  </button>
                </div>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={loading || !pinInput.trim()}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-sm font-bold text-white inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>{loading ? 'Đang đăng nhập...' : 'Vào Cổng Học sinh'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>

        <div className="text-center text-xs text-slate-400 py-4">
          TOEIC 1-1 CBT Coach • Không gian tự học cá nhân hóa
        </div>
      </div>
    );
  }

  const currentTotalScore =
    hubData.student.current_listening + hubData.student.current_reading;
  const targetScore = Math.max(100, hubData.student.target_score);
  const progressPercent = Math.min(
    100,
    Math.max(8, Math.round((currentTotalScore / targetScore) * 100))
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Teacher Preview Banner */}
      {isPreviewMode ? (
        <div className="bg-amber-500 text-slate-950 px-4 sm:px-6 py-2 border-b border-amber-600/30">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold inline-flex items-center gap-1.5">
              <Eye className="w-4 h-4 shrink-0" />
              <span>
                Đang ở chế độ Xem thử Cổng Học sinh (Preview) — Điểm chơi game và bài làm thử không lưu vào CSDL
              </span>
            </span>
            <button
              type="button"
              onClick={onGoToTeacherPortal}
              className="px-2.5 py-1 rounded-lg bg-white/90 hover:bg-white text-slate-900 font-bold border border-amber-700/20"
            >
              Về Cổng Giáo viên
            </button>
          </div>
        </div>
      ) : null}

      {/* Compact Student Hub Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-3.5 pb-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-extrabold text-sm shrink-0">
                {hubData.student.name.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base font-extrabold text-slate-900">
                    {hubData.student.name}
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 tabular-nums">
                    <Target className="w-3 h-3 text-emerald-600" />
                    <span>
                      {currentTotalScore} / {hubData.student.target_score} điểm ({progressPercent}%)
                    </span>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 mt-0.5">
                  <span>
                    Listening <b>{hubData.student.current_listening}</b> + Reading{' '}
                    <b>{hubData.student.current_reading}</b>
                  </span>
                  <span>•</span>
                  <span className="text-indigo-700 font-semibold">
                    Cần ôn hôm nay: {dueVocabCount} từ
                  </span>
                  <span>•</span>
                  <span className="text-amber-700 font-semibold">
                    Bài tập chưa làm: {todoAssignmentsCount} bài
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRefreshHub}
                disabled={loading}
                className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                title="Làm mới dữ liệu"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>

              {!isPreviewMode ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 border border-slate-200"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Đăng xuất</span>
                </button>
              ) : null}
            </div>
          </div>

          {/* 3 Main Hub Tabs */}
          <nav className="flex items-center gap-1 overflow-x-auto -mb-px">
            <button
              type="button"
              onClick={() => setActiveTab('assignments')}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'assignments'
                  ? 'border-indigo-600 text-indigo-700 bg-indigo-50/40'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <BookOpenCheck className="w-4 h-4" />
              <span>Bài tập được giao</span>
              {todoAssignmentsCount > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 tabular-nums">
                  {todoAssignmentsCount}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveSelfPractice(null);
                setActiveTab('insights');
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'insights'
                  ? 'border-indigo-600 text-indigo-700 bg-indigo-50/40'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>Phân tích &amp; Gợi ý</span>
              {rankedWeaknesses.length > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 tabular-nums">
                  {rankedWeaknesses.length}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('srs')}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'srs'
                  ? 'border-indigo-600 text-indigo-700 bg-indigo-50/40'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>Học Từ vựng (Flashcard SRS)</span>
              {dueVocabCount > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-800 tabular-nums">
                  {dueVocabCount}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('arcade')}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'arcade'
                  ? 'border-indigo-600 text-indigo-700 bg-indigo-50/40'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
              <span>Trò chơi Từ vựng (Vocab Arcade)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('reading')}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'reading'
                  ? 'border-indigo-600 text-indigo-700 bg-indigo-50/40'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>Đọc mở rộng (Reading)</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 w-full mx-auto px-4 sm:px-6 py-6 space-y-5 ${
          activeSelfPractice ? 'max-w-[1360px]' : 'max-w-5xl'
        }`}
      >
        {/* Quick Priority Weakness Banner */}
        {!activeSelfPractice && topWeakness && activeTab !== 'insights' ? (
          <div className="bg-gradient-to-r from-indigo-50 via-white to-amber-50 border border-indigo-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
                  Kỹ năng cần ưu tiên nhất tuần này
                </div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {topWeakness.prescription.weaknessTitle}{' '}
                  <span className="text-xs font-semibold text-rose-700">
                    (Còn {topWeakness.activeErrorCount} câu yếu)
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('insights')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0"
            >
              <span>Xem gợi ý &amp; Tự luyện ngay</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}

        {activeTab === 'insights' ? (
          activeSelfPractice ? (
            <SelfPracticeDrill
              title={activeSelfPractice.title}
              subtitle={activeSelfPractice.subtitle}
              items={activeSelfPractice.items}
              pin={activePin}
              isPreviewMode={isPreviewMode}
              onBackToRecommendations={() => {
                setActiveSelfPractice(null);
                void loadWeaknessProfile(activePin, hubData.student.id);
              }}
              onVocabProposed={(savedCard) =>
                setHubData((prev) => {
                  if (!prev) return prev;
                  const list = prev.pending_vocab_cards ?? [];
                  const exists = list.some((c) => c.id === savedCard.id);
                  return {
                    ...prev,
                    pending_vocab_cards: exists
                      ? list.map((c) => (c.id === savedCard.id ? savedCard : c))
                      : [savedCard, ...list],
                  };
                })
              }
              onNotify={onNotify}
            />
          ) : loadingWeakness && !weaknessProfile ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              Đang phân tích dữ liệu điểm yếu &amp; đề xuất lộ trình riêng cho em...
            </div>
          ) : (
            <div className="space-y-5">
              {/* Khối 1: Bản đồ kỹ năng của Em */}
              {(() => {
                const testedParts = partHealthScores.filter((p) => p.level !== 'no_data');
                const strongParts = testedParts.filter((p) => p.effectiveAccuracy >= 75);
                const weakParts = testedParts.filter(
                  (p) => p.effectiveAccuracy < 70 || p.luckyGuessCount >= 2
                );

                if (
                  testedParts.length === 0 &&
                  (weaknessProfile?.error_items.length ?? 0) === 0
                ) {
                  return (
                    <div className="bg-white border border-indigo-200 rounded-2xl p-8 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                        <Sparkles className="w-6 h-6" />
                      </div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Chưa có dữ liệu chẩn đoán điểm yếu
                      </h2>
                      <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                        Hãy hoàn thành bài chẩn đoán đầu tiên để hệ thống phân tích điểm yếu và gợi ý lộ trình luyện tập riêng cho em.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('assignments')}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold"
                      >
                        <span>Xem Bài tập được giao</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  );
                }

                return (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-white border border-emerald-200 rounded-2xl p-5 space-y-3">
                        <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-900">
                          <TrendingUp className="w-4 h-4 text-emerald-600" />
                          <span>Điểm mạnh đang giữ phong độ</span>
                        </div>
                        {strongParts.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            Cố gắng lên! Khi em đạt từ 75% trở lên ở một Part, Part đó sẽ sáng xanh ở đây.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {strongParts.map((p) => (
                              <span
                                key={p.part}
                                className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900 tabular-nums"
                              >
                                Part {p.part} · {p.effectiveAccuracy}% chính xác
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="bg-white border border-amber-200 rounded-2xl p-5 space-y-3">
                        <div className="flex items-center gap-2 text-sm font-extrabold text-amber-950">
                          <Flame className="w-4 h-4 text-rose-600" />
                          <span>Phần cần ưu tiên cải thiện</span>
                        </div>
                        {weakParts.length === 0 ? (
                          <p className="text-xs text-emerald-700 font-semibold">
                            Tuyệt vời! Hiện không có Part nào dưới ngưỡng 70%.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {weakParts.map((p) => (
                              <span
                                key={p.part}
                                className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-900 tabular-nums"
                              >
                                Part {p.part} · {p.effectiveAccuracy}% ({p.activeErrorCount} câu yếu)
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Khối 2: Top 3 Dạng bài Em nên luyện thêm ngay */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900">
                          Top 3 Dạng bài Em nên luyện thêm ngay
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Hệ thống tự tổng hợp từ các câu em làm sai hoặc đánh dấu khoanh đại gần đây.
                        </p>
                      </div>

                      {rankedWeaknesses.length === 0 ? (
                        <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
                          <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                          <div className="text-sm font-extrabold text-emerald-950">
                            Chúc mừng! Em đã chinh phục hết các câu yếu hiện có!
                          </div>
                          <p className="text-xs text-emerald-800">
                            Hãy tiếp tục ôn Flashcard SRS ({dueVocabCount} từ đến hạn) hoặc chơi game từ vựng để tăng tốc độ phản xạ nhé.
                          </p>
                          <div className="flex flex-wrap justify-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setActiveTab('srs')}
                              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                            >
                              Ôn Flashcard SRS ({dueVocabCount} từ)
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveTab('arcade')}
                              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                            >
                              Chơi Game Từ vựng
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3.5">
                          {rankedWeaknesses.map((w, idx) => {
                            const isVocabWeakness =
                              w.tag === 'rc_vocab_polysemy' ||
                              w.tag === 'rc_vocab_context';
                            const matchingPendingAsg =
                              weaknessProfile?.pending_assignments.find((a) =>
                                a.parts.includes(w.part)
                              ) ?? null;
                            const groupErrorItems = (
                              weaknessProfile?.error_items ?? []
                            ).filter((it) => w.errorBankIds.includes(it.id));

                            return (
                              <div
                                key={w.key}
                                className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-300 text-xs font-extrabold">
                                      Ưu tiên #{idx + 1} · Part {w.part}
                                    </span>
                                    <span className="text-sm sm:text-base font-extrabold text-slate-900">
                                      {w.prescription.weaknessTitle}
                                    </span>
                                  </div>
                                  <span className="px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-xs font-bold text-slate-700 tabular-nums">
                                    Còn {w.activeErrorCount} câu cần chinh phục
                                  </span>
                                </div>

                                <div className="space-y-1.5 text-xs sm:text-sm bg-white p-3.5 rounded-xl border border-slate-200/80">
                                  <p className="text-emerald-900">
                                    <b>Mẹo làm nhanh:</b> {w.prescription.studentQuickTip}
                                  </p>
                                  <p className="text-slate-700">
                                    <b>Dạng bài khuyên làm thêm:</b>{' '}
                                    {w.prescription.recommendedDrillType}
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  {groupErrorItems.length > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveSelfPractice({
                                          title: w.prescription.weaknessTitle,
                                          subtitle: w.prescription.studentQuickTip,
                                          items: groupErrorItems,
                                        })
                                      }
                                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold shadow-2xs"
                                    >
                                      <PlayCircle className="w-4 h-4" />
                                      <span>
                                        Tự luyện lại {groupErrorItems.length} câu yếu này
                                      </span>
                                    </button>
                                  ) : null}

                                  {isVocabWeakness ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => setActiveTab('srs')}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                                      >
                                        <Layers className="w-3.5 h-3.5" />
                                        <span>Ôn Flashcard SRS ({dueVocabCount} từ)</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setActiveTab('arcade')}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                                      >
                                        <Gamepad2 className="w-3.5 h-3.5" />
                                        <span>Chơi Thiên thạch / Ghép thẻ</span>
                                      </button>
                                    </>
                                  ) : null}

                                  {matchingPendingAsg ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenExam(matchingPendingAsg.code, {
                                          preview: isPreviewMode,
                                        })
                                      }
                                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-bold"
                                    >
                                      <span>
                                        Làm bài tập GV đã giao ({matchingPendingAsg.code}) →
                                      </span>
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          )
        ) : activeTab === 'assignments' ? (
          <div className="space-y-4">
            {/* Quick Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
                {(
                  [
                    ['todo', `Cần làm (${todoAssignmentsCount})`],
                    [
                      'completed',
                      `Đã hoàn thành (${publishedAssignments.length - todoAssignmentsCount})`,
                    ],
                    ['all', `Tất cả (${publishedAssignments.length})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAssignFilter(id)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      assignFilter === id
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredAssignments.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <div className="text-sm font-bold text-slate-900">
                  {assignFilter === 'todo'
                    ? 'Tuyệt vời! Bạn đã hoàn thành hết các bài tập hiện có.'
                    : 'Chưa có bài tập nào trong mục này.'}
                </div>
                <p className="text-xs text-slate-500">
                  Trong lúc chờ bài tập mới, bạn có thể sang tab Flashcard SRS hoặc Trò chơi Từ vựng để luyện phản xạ nhé!
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredAssignments.map((item: StudentHubAssignmentItem) => {
                  const hasDraft = !isPreviewMode && hasBrowserDraftForCode(item.code);
                  const sub = item.latest_submission;

                  return (
                    <div
                      key={item.id}
                      className="bg-white border border-slate-200 hover:border-indigo-300 rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-xs transition-all"
                    >
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-[11px] font-bold text-slate-700">
                            {ASSIGNMENT_TYPE_LABELS[item.type] ?? item.type}
                          </span>

                          {hasDraft ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900">
                              <span>Đang làm dở</span>
                            </span>
                          ) : sub ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-[11px] font-bold text-emerald-900 tabular-nums">
                              <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                              <span>
                                Đã nộp · {sub.score_correct}/{sub.score_total} câu
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-700">
                              <span>Chưa làm</span>
                            </span>
                          )}
                        </div>

                        <div>
                          <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                            {item.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1.5 tabular-nums">
                            <span className="font-mono font-semibold text-slate-600">
                              Mã: {item.code}
                            </span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {item.time_limit_minutes} phút
                            </span>
                            <span>•</span>
                            <span>{item.question_count} câu hỏi</span>
                          </div>
                        </div>

                        {sub ? (
                          <div className="text-[11px] text-slate-500 pt-1">
                            Nộp gần nhất:{' '}
                            {new Date(sub.submitted_at).toLocaleString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onOpenExam(item.code, { preview: isPreviewMode })
                        }
                        className={`w-full py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                          hasDraft
                            ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                            : sub
                              ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200'
                              : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                        }`}
                      >
                        <PlayCircle className="w-4 h-4" />
                        <span>
                          {hasDraft
                            ? 'Tiếp tục làm bài'
                            : sub
                              ? 'Làm lại bài tập'
                              : 'Làm bài ngay'}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === 'srs' ? (
          <div className="max-w-3xl mx-auto">
            <StudentVocabPortal
              embedded
              studentId={hubData.student.id}
              isPreviewMode={isPreviewMode}
              embeddedStudent={{
                id: hubData.student.id,
                name: hubData.student.name,
              }}
               embeddedCards={hubData.vocab_cards}
              embeddedPendingCards={hubData.pending_vocab_cards ?? []}
              embeddedPin={activePin}
              focusWords={srsFocusWords}
              onClearFocusWords={() => setSrsFocusWords(null)}
              onCardsChange={handleCardsUpdated}
              onGoToExamPortal={() => setActiveTab('assignments')}
              onGoToTeacherPortal={onGoToTeacherPortal}
              onNotify={onNotify}
            />
          </div>
        ) : activeTab === 'arcade' ? (
          <VocabArcadeTab
            cards={hubData.vocab_cards}
            pin={activePin}
            isPreviewMode={isPreviewMode}
            gameSessions={hubData.recent_game_sessions}
            onSessionSaved={handleSessionSaved}
            onReviewMissedInFlashcard={handleReviewMissedInFlashcard}
            onNotify={onNotify}
          />
        ) : (
          <StudentReadingTab
            student={{
              id: hubData.student.id,
              name: hubData.student.name,
            }}
            pin={activePin}
            isPreviewMode={isPreviewMode}
            initialBookId={bookId}
            vocabCards={hubData.vocab_cards}
            onVocabCardSaved={(savedCard) =>
              setHubData((prev) => {
                if (!prev) return prev;
                if (savedCard.status === 'pending') {
                  const list = prev.pending_vocab_cards ?? [];
                  const existsPending = list.some((c) => c.id === savedCard.id);
                  return {
                    ...prev,
                    pending_vocab_cards: existsPending
                      ? list.map((c) => (c.id === savedCard.id ? savedCard : c))
                      : [savedCard, ...list],
                  };
                }
                const exists = prev.vocab_cards.some((c) => c.id === savedCard.id);
                return {
                  ...prev,
                  vocab_cards: exists
                    ? prev.vocab_cards.map((c) => (c.id === savedCard.id ? savedCard : c))
                    : [savedCard, ...prev.vocab_cards],
                };
              })
            }
            onNotify={onNotify}
          />
        )}
      </main>
    </div>
  );
};
