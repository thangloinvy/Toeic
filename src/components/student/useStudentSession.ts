import React, { useCallback, useEffect } from 'react';
import { clearStudentSession, dataService } from '../../services/dataService';
import { type StudyBudget } from '../../utils/coaching';
import { getSavedStudentSessionSync, hasActiveStudentSession, saveStudentSessionSync, subscribeStudentSession } from '../../utils/studentSessionStorage';
import { clearVideoWorksheetDrafts } from '../../utils/studentVideoWorksheetDraft';
import { StudentHubPayload } from '../../types';
import { type StudentFeedbackDetailContext } from './StudentFeedbackDetailModal';
import { OFFLINE_LOGIN, StudentLoadTimeout, withTimeout, type StudentHubTabId } from './studentHubHelpers';
import type { StoredStudentSession } from '../../utils/studentSessionStorage';

interface Options {
  resetStudentData: () => void;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setRecoveryKind: React.Dispatch<React.SetStateAction<"offline" | "timeout" | null>>;
  setLoginError: React.Dispatch<React.SetStateAction<string>>;
  setRefreshFailed: React.Dispatch<React.SetStateAction<boolean>>;
  setHubData: React.Dispatch<React.SetStateAction<StudentHubPayload | null>>;
  setActivePin: React.Dispatch<React.SetStateAction<string>>;
  setRestoreError: React.Dispatch<React.SetStateAction<string>>;
  setSavedSession: React.Dispatch<React.SetStateAction<StoredStudentSession | null>>;
  prefetchedBooksForStudentRef: React.RefObject<string | null>;
  loadReadingBooks: (pinToUse: string, stuId?: string | null | undefined) => Promise<void>;
  loadWeaknessProfile: (pinToUse: string, stuId?: string | null | undefined) => Promise<void>;
  loadUnifiedExtras: (pinToUse: string, stuId?: string | null | undefined) => Promise<void>;
  activeTabRef: React.RefObject<StudentHubTabId>;
  activeStudentRef: React.RefObject<string | undefined>;
  loadMilestoneProgress: (pinToUse: string, stuId?: string | null, reusePending?: boolean) => Promise<void>;
  setOpenVideoWorksheet: React.Dispatch<React.SetStateAction<{ studentId: string; id: string; } | null>>;
  setPinInput: React.Dispatch<React.SetStateAction<string>>;
  hubData: StudentHubPayload | null;
  activeTab: StudentHubTabId;
  activePin: string;
  initialPin: string | undefined;
  loading: boolean;
  pinInput: string;
  setBudget: React.Dispatch<React.SetStateAction<StudyBudget>>;
  setReadingFocusBookId: React.Dispatch<React.SetStateAction<string | null>>;
  setReadingFocusSectionId: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveTab: React.Dispatch<React.SetStateAction<StudentHubTabId>>;
  setActiveFeedbackDetail: React.Dispatch<React.SetStateAction<StudentFeedbackDetailContext | null>>;
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
  canLoadStudentData: (pin: string, studentId?: string | null | undefined) => boolean;
}

export function useStudentSession({ resetStudentData, setLoading, setRecoveryKind, setLoginError, setRefreshFailed, setHubData, setActivePin,
  setRestoreError, setSavedSession, prefetchedBooksForStudentRef, loadReadingBooks,
  loadWeaknessProfile, loadUnifiedExtras, activeTabRef, activeStudentRef, loadMilestoneProgress,
  setOpenVideoWorksheet, setPinInput, hubData, activeTab,
  activePin, initialPin, loading, pinInput, setBudget,
  setReadingFocusBookId, setReadingFocusSectionId, setActiveTab,
  setActiveFeedbackDetail, onNotify, canLoadStudentData }: Options) {
  const loginWithPin = useCallback(
    async (rawPin: string, silent = false) => {
      const clean = rawPin.trim();
      const hasTokenSession = Boolean(getSavedStudentSessionSync()?.sessionToken);
      if (!clean && !hasTokenSession) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setRecoveryKind(null);
      if (!silent) setLoginError('');
      try {
        if (dataService.isLiveSupabase() && navigator.onLine === false) throw new Error(OFFLINE_LOGIN);
        const data = await withTimeout(
          dataService.loginStudentHub(clean),
          10_000,
          'Kết nối đăng nhập quá thời gian (10 giây). Vui lòng kiểm tra mạng và thử lại.'
        );
        setRefreshFailed(false);
        setHubData({
          ...data,
          assignments: Array.isArray(data.assignments) ? data.assignments : [],
          vocab_cards: Array.isArray(data.vocab_cards) ? data.vocab_cards : [],
          pending_vocab_cards: Array.isArray(data.pending_vocab_cards)
            ? data.pending_vocab_cards
            : [],
          recent_game_sessions: Array.isArray(data.recent_game_sessions)
            ? data.recent_game_sessions
            : [],
          classes: Array.isArray(data.classes) ? data.classes : [],
        });
        const persistedPin = data.session_token ? '' : clean;
        setActivePin(persistedPin);
        setRestoreError('');
        setLoginError('');
        const savedMeta = saveStudentSessionSync({
          studentId: data.student.id,
          pin: persistedPin,
          name: data.student.name,
          teacherId: data.student.teacher_id ?? null,
          ...(data.session_token
            ? {
                sessionToken: data.session_token,
                sessionExpiresAt: data.session_expires_at ?? null,
              }
            : {}),
        });
        setSavedSession(savedMeta);
        if (data.pedagogy_settings?.mastery_streak_threshold === undefined) {
          void dataService
            .fetchStudentPedagogySettings(persistedPin, data.student.id)
            .catch(() => undefined);
        }
        const alreadyPrefetchedBooks = prefetchedBooksForStudentRef.current === data.student.id;
        prefetchedBooksForStudentRef.current = null;
        if (!alreadyPrefetchedBooks) {
          void loadReadingBooks(persistedPin, data.student.id);
        }
        void loadWeaknessProfile(persistedPin, data.student.id);
        void loadUnifiedExtras(persistedPin, data.student.id);
        if (activeTabRef.current !== 'assignments' || activeStudentRef.current === data.student.id) {
          void loadMilestoneProgress(persistedPin, data.student.id);
        }
      } catch (err) {
        prefetchedBooksForStudentRef.current = null;
        const offline = dataService.isLiveSupabase() && navigator.onLine === false;
        setRecoveryKind(offline ? 'offline' : err instanceof StudentLoadTimeout ? 'timeout' : null);
        const msg = offline ? OFFLINE_LOGIN : err instanceof Error ? err.message : 'Mã PIN không chính xác.';
        // TUYỆT ĐỐI KHÔNG gọi clearStudentSession() khi lỗi mạng / timeout!
        // Phiên Học sinh chỉ được xóa duy nhất khi người dùng bấm nút Đăng xuất.
        if (silent || hasActiveStudentSession(getSavedStudentSessionSync())) {
          setRestoreError(msg);
          setRefreshFailed(true);
        } else {
          setLoginError(msg);
        }
      } finally {
        setLoading(false);
      }
    },
    [loadReadingBooks, loadWeaknessProfile, loadUnifiedExtras, loadMilestoneProgress]
  );

  useEffect(() => {
    return subscribeStudentSession((nextSess) => {
      setSavedSession(nextSess);
      if (!nextSess || (activeStudentRef.current && activeStudentRef.current !== nextSess.studentId)) {
        resetStudentData();
        setActiveFeedbackDetail(null);
        prefetchedBooksForStudentRef.current = null;
        setOpenVideoWorksheet(null);
      }
      if (!nextSess) {
        clearVideoWorksheetDrafts();
        setHubData(null);
        setActivePin('');
        setPinInput('');
        setRestoreError('');
        setRecoveryKind(null);
        return;
      }
      if (activeStudentRef.current && activeStudentRef.current !== nextSess.studentId) {
        clearVideoWorksheetDrafts(activeStudentRef.current);
      }
      setActivePin(nextSess.pin);
      setPinInput(nextSess.pin);
    });
  }, []);

  useEffect(() => {
    if (!hubData || activeTab !== 'assignments') return;
    void loadMilestoneProgress(activePin, hubData.student.id, true);
  }, [activeTab, hubData?.student.id, activePin, loadMilestoneProgress]);

  useEffect(() => {
    const saved = getSavedStudentSessionSync();
    if (hasActiveStudentSession(saved)) {
      setSavedSession(saved);
      setPinInput(saved!.pin);
      setActivePin(saved!.pin);
      if (saved!.sessionToken && saved!.studentId && prefetchedBooksForStudentRef.current !== saved!.studentId) {
        prefetchedBooksForStudentRef.current = saved!.studentId;
        void loadReadingBooks(saved!.pin, saved!.studentId);
      }
      void loginWithPin(saved!.pin, true);
    } else if (initialPin) {
      void loginWithPin(initialPin);
    } else {
      setLoading(false);
    }
  }, [loginWithPin, loadReadingBooks, initialPin]);

  // Chốt bảo hiểm timeout 10 giây: tự nhả vòng xoay loading nếu bất kỳ tác vụ nào treo bất thường
  useEffect(() => {
    if (!loading || hubData) return;
    const timer = window.setTimeout(() => {
      setLoading(false);
      const offline = dataService.isLiveSupabase() && navigator.onLine === false;
      setRecoveryKind(offline ? 'offline' : 'timeout');
      const msg = offline ? OFFLINE_LOGIN :
        'Kết nối tải Cổng Học sinh mất quá nhiều thời gian (>10 giây). Em hãy bấm Thử tải lại để tiếp tục nhé.';
      if (hasActiveStudentSession(getSavedStudentSessionSync())) {
        setRestoreError((prev) => prev || msg);
      } else {
        setLoginError((prev) => prev || msg);
      }
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [loading, hubData]);

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loginWithPin(pinInput, false);
  };

  const handleLogout = () => {
    resetStudentData();
    prefetchedBooksForStudentRef.current = null;
    setBudget(15);
    setReadingFocusBookId(null);
    setReadingFocusSectionId(null);
    setActiveTab('assignments');
    setActiveFeedbackDetail(null);
    setOpenVideoWorksheet(null);
    clearVideoWorksheetDrafts();
    clearStudentSession();
    setSavedSession(null);
    setHubData(null);
    setActivePin('');
    setPinInput('');
    setLoginError('');
    setRestoreError('');
    onNotify?.('Đã đăng xuất khỏi Cổng Học sinh.', 'info');
  };

  const handleRefreshHub = () => {
    if (canLoadStudentData(activePin, hubData?.student.id)) {
      void loginWithPin(activePin, false);
    }
  };

  return { handleLoginSubmit, handleLogout, loginWithPin, handleRefreshHub };
}
