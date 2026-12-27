import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  LogOut,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  UserRound,
} from 'lucide-react';
import { FcErrorAlert } from '../ui/FcErrorAlert';
import {
  loadStudentFontScale,
  StudentFontScaleControl,
  type StudentFontScale,
} from './StudentFontScaleControl';
import {
  DEFAULT_STUDENT_DISPLAY_PREFS,
  clampReadingSplitRatio,
  countStudentSettingsChanges,
  persistStudentSettingsSnapshot,
  type StudentDisplayPrefs,
  type StudentSettingsPersistResult,
  type StudentSettingsSnapshot,
} from '../../utils/studentDisplayPrefs';
import { TRACK_META, type StudentTrackId } from '../../types';

export interface StudentSettingsGoalBadge {
  track: StudentTrackId;
  label: string;
  currentLabel?: string | null;
  targetLabel: string;
  shortBadge: string;
}

type SettingsGroupId = 'display' | 'accessibility' | 'goals';

interface StudentSettingsModalProps {
  open: boolean;
  onClose: () => void;
  studentName: string;
  classNames: string[];
  activeTracks: StudentTrackId[];
  trackGoals: StudentSettingsGoalBadge[];
  isTestStudent?: boolean;
  displayPrefs: StudentDisplayPrefs;
  onUpdatePrefs: (patch: Partial<StudentDisplayPrefs>) => void;
  onLogout: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onPersistSettings?: (snapshot: StudentSettingsSnapshot) => StudentSettingsPersistResult;
}

const SPLIT_PRESETS: Array<{ label: string; value: number; hint: string }> = [
  { label: '50 / 50', value: 50, hint: 'Cân bằng hai cột' },
  { label: '54 / 46', value: 54, hint: 'Mặc định đọc dễ' },
  { label: '65 / 35', value: 65, hint: 'Ưu tiên cột đọc' },
];

const GROUP_TABS: Array<{
  id: SettingsGroupId;
  label: string;
  subtitle: string;
  testId: string;
  icon: React.FC<{ className?: string; 'aria-hidden'?: boolean }>;
}> = [
  {
    id: 'display',
    label: 'Hiển thị',
    subtitle: 'Cỡ chữ, nền, chia cột',
    testId: 'settings-tab-display',
    icon: SlidersHorizontal,
  },
  {
    id: 'accessibility',
    label: 'Trợ năng',
    subtitle: 'Giảm chuyển động, tương phản',
    testId: 'settings-tab-accessibility',
    icon: Accessibility,
  },
  {
    id: 'goals',
    label: 'Mục tiêu',
    subtitle: 'Hồ sơ & lộ trình học',
    testId: 'settings-tab-goals',
    icon: Target,
  },
];

const FONT_SCALE_LABELS: Record<StudentFontScale, string> = {
  sm: 'A- (95%)',
  md: 'Chuẩn (100%)',
  lg: 'A+ (112%)',
  xl: 'A++ (125%)',
};

const PREVIEW_FONT_SIZE_MAP: Record<StudentFontScale, string> = {
  sm: '1.05rem',
  md: '1.18rem',
  lg: '1.3rem',
  xl: '1.44rem',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'HS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const StudentSettingsModal: React.FC<StudentSettingsModalProps> = ({
  open,
  onClose,
  studentName,
  classNames,
  activeTracks,
  trackGoals,
  isTestStudent = false,
  displayPrefs,
  onUpdatePrefs,
  onLogout,
  onNotify,
  onPersistSettings = persistStudentSettingsSnapshot,
}) => {
  const titleId = useId();
  const resetTitleId = useId();
  const unsavedTitleId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const savedNoticeTimerRef = useRef<number | null>(null);
  const wasOpenRef = useRef(false);

  const [activeGroup, setActiveGroup] = useState<SettingsGroupId>('display');
  const [committedSnapshot, setCommittedSnapshot] = useState<StudentSettingsSnapshot>(() => ({
    prefs: { ...displayPrefs },
    fontScale: loadStudentFontScale(),
  }));
  const [draftSnapshot, setDraftSnapshot] = useState<StudentSettingsSnapshot>(() => ({
    prefs: { ...displayPrefs },
    fontScale: loadStudentFontScale(),
  }));
  const [saveError, setSaveError] = useState<string | null>(null);
  const [failedAction, setFailedAction] = useState<'save' | 'reset' | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [unsavedConfirmOpen, setUnsavedConfirmOpen] = useState(false);
  const [osReducedMotion, setOsReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Initialize snapshot whenever the settings space transitions from closed -> open
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const initial: StudentSettingsSnapshot = {
        prefs: {
          ...displayPrefs,
          splitRatioPct: clampReadingSplitRatio(displayPrefs.splitRatioPct),
        },
        fontScale: loadStudentFontScale(),
      };
      setCommittedSnapshot(initial);
      setDraftSnapshot(initial);
      setActiveGroup('display');
      setSaveError(null);
      setFailedAction(null);
      setJustSaved(false);
      setResetConfirmOpen(false);
      setUnsavedConfirmOpen(false);
    }
    wasOpenRef.current = open;
  }, [open, displayPrefs]);

  // Track OS prefers-reduced-motion preference
  useEffect(() => {
    if (!open || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setOsReducedMotion(mql.matches);
    sync();
    mql.addEventListener?.('change', sync);
    return () => {
      mql.removeEventListener?.('change', sync);
    };
  }, [open]);

  // Lock body scroll & restore focus cleanly
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    const previousActive =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';

    const frameId = window.requestAnimationFrame(() => {
      if (rootRef.current && !rootRef.current.contains(document.activeElement)) {
        rootRef.current.focus();
      }
    });

    return () => {
      window.cancelAnimationFrame(frameId);
      document.body.style.overflow = prevOverflow;
      if (previousActive && document.contains(previousActive)) {
        previousActive.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (savedNoticeTimerRef.current !== null) {
        window.clearTimeout(savedNoticeTimerRef.current);
      }
    };
  }, []);

  const dirtyCount = useMemo(
    () => countStudentSettingsChanges(draftSnapshot, committedSnapshot),
    [draftSnapshot, committedSnapshot]
  );
  const isDirty = dirtyCount > 0;
  const effectiveDraftReduceMotion = draftSnapshot.prefs.reduceMotion || osReducedMotion;
  const initials = useMemo(() => getInitials(studentName), [studentName]);

  const clearSavedNoticeLater = useCallback(() => {
    if (savedNoticeTimerRef.current !== null) {
      window.clearTimeout(savedNoticeTimerRef.current);
    }
    setJustSaved(true);
    savedNoticeTimerRef.current = window.setTimeout(() => {
      setJustSaved(false);
      savedNoticeTimerRef.current = null;
    }, 2400);
  }, []);

  const updateDraftPrefs = useCallback((patch: Partial<StudentDisplayPrefs>) => {
    setDraftSnapshot((prev) => ({
      ...prev,
      prefs: {
        ...prev.prefs,
        ...patch,
        splitRatioPct:
          patch.splitRatioPct !== undefined
            ? clampReadingSplitRatio(patch.splitRatioPct)
            : prev.prefs.splitRatioPct,
      },
    }));
    setJustSaved(false);
  }, []);

  const updateDraftFontScale = useCallback((nextScale: StudentFontScale) => {
    setDraftSnapshot((prev) => ({
      ...prev,
      fontScale: nextScale,
    }));
    setJustSaved(false);
  }, []);

  const commitSave = useCallback(
    (snapshotToSave: StudentSettingsSnapshot, options?: { closeAfter?: boolean }): boolean => {
      const result = onPersistSettings(snapshotToSave);
      if (!result.ok) {
        setSaveError(result.error);
        setFailedAction('save');
        setJustSaved(false);
        onNotify?.(result.error, 'error');
        return false;
      }

      setCommittedSnapshot(result.snapshot);
      setDraftSnapshot(result.snapshot);
      setSaveError(null);
      setFailedAction(null);
      onUpdatePrefs(result.snapshot.prefs);
      clearSavedNoticeLater();
      onNotify?.('Đã lưu cài đặt học tập trên thiết bị này.', 'success');
      if (options?.closeAfter) {
        setUnsavedConfirmOpen(false);
        onClose();
      }
      return true;
    },
    [clearSavedNoticeLater, onClose, onNotify, onPersistSettings, onUpdatePrefs]
  );

  const commitReset = useCallback(() => {
    const defaults: StudentSettingsSnapshot = {
      prefs: { ...DEFAULT_STUDENT_DISPLAY_PREFS },
      fontScale: 'md',
    };
    const result = onPersistSettings(defaults);
    setResetConfirmOpen(false);

    if (!result.ok) {
      setSaveError(
        'Chưa khôi phục được cài đặt mặc định. Các lựa chọn trên màn hình vẫn được giữ nguyên.'
      );
      setFailedAction('reset');
      setJustSaved(false);
      onNotify?.('Chưa khôi phục được cài đặt mặc định.', 'error');
      return false;
    }

    setCommittedSnapshot(result.snapshot);
    setDraftSnapshot(result.snapshot);
    setSaveError(null);
    setFailedAction(null);
    onUpdatePrefs(result.snapshot.prefs);
    clearSavedNoticeLater();
    onNotify?.('Đã khôi phục cỡ chữ và tùy chỉnh hiển thị về mặc định.', 'info');
    return true;
  }, [clearSavedNoticeLater, onNotify, onPersistSettings, onUpdatePrefs]);

  const handleRetryFailedAction = useCallback(() => {
    if (failedAction === 'reset') {
      commitReset();
    } else {
      commitSave(draftSnapshot);
    }
  }, [commitReset, commitSave, draftSnapshot, failedAction]);

  const handleDiscardChanges = useCallback(() => {
    setDraftSnapshot(committedSnapshot);
    setSaveError(null);
    setFailedAction(null);
    setUnsavedConfirmOpen(false);
  }, [committedSnapshot]);

  const handleRequestClose = useCallback(() => {
    if (isDirty) {
      setUnsavedConfirmOpen(true);
      return;
    }
    onClose();
  }, [isDirty, onClose]);

  const handleLogoutClick = useCallback(() => {
    setResetConfirmOpen(false);
    setUnsavedConfirmOpen(false);
    onClose();
    onLogout();
  }, [onClose, onLogout]);

  useEffect(() => {
    if (!open || !(resetConfirmOpen || unsavedConfirmOpen)) return;
    const previous = document.activeElement;
    rootRef.current?.querySelector<HTMLButtonElement>('[role=alertdialog] button')?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open, resetConfirmOpen, unsavedConfirmOpen]);

  // Topmost Escape handling
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab' && rootRef.current) {
        const scope = rootRef.current.querySelector<HTMLElement>('[role=alertdialog]') ?? rootRef.current;
        const targets = Array.from(scope.querySelectorAll<HTMLElement>(
          'button:enabled, input:enabled, select:enabled, a[href], [tabindex="0"]'
        )).filter(el => el.tabIndex >= 0 && el.getClientRects().length > 0);
        const first = targets[0], last = targets[targets.length - 1];
        if (!scope.contains(document.activeElement) || document.activeElement === scope ||
            document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
        return;
      }
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (resetConfirmOpen) {
        setResetConfirmOpen(false);
        return;
      }
      if (unsavedConfirmOpen) {
        setUnsavedConfirmOpen(false);
        return;
      }
      handleRequestClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleRequestClose, open, resetConfirmOpen, unsavedConfirmOpen]);

  if (!open) return null;

  const accountCardContent = (logoutTestId: string) => (
    <div className="space-y-3">
      <div className="flex items-center gap-3 min-w-0">
        <span
          aria-hidden="true"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--fc-study-rail)] text-xs font-bold text-white"
        >
          {initials}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-[var(--fc-ui-text)] truncate">{studentName}</p>
          <p className="text-xs text-[var(--fc-ui-muted)] truncate">
            {classNames.length > 0 ? classNames.join(' · ') : 'Cổng tự học 1-1'}
          </p>
        </div>
      </div>
      {isTestStudent ? (
        <span className="inline-flex items-center rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 px-2.5 py-0.5 text-xs font-bold text-[var(--fc-study-pending)]">
          Tài khoản Học sinh Test
        </span>
      ) : null}
      <button
        type="button"
        data-testid={logoutTestId}
        onClick={handleLogoutClick}
        className="fc-press-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--fc-study-error)]/30 bg-[var(--fc-study-error-bg)] px-3.5 py-2 text-sm font-semibold text-[var(--fc-study-error)] hover:opacity-90 transition-opacity"
      >
        <LogOut className="size-4 shrink-0" aria-hidden="true" />
        <span>Đăng xuất mã PIN</span>
      </button>
    </div>
  );

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      data-testid="student-settings-workspace"
      className="fixed inset-0 z-50 flex flex-col bg-[var(--fc-study-paper)] text-[var(--fc-ui-text)] focus:outline-none"
    >
      {/* 01 · Sticky Header */}
      <header className="shrink-0 min-h-[var(--fc-bar-header)] border-b border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)]">
        <div className="mx-auto flex w-full max-w-[1366px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
          <div className="min-w-0">
            <h2
              id={titleId}
              style={{ fontFamily: 'var(--fc-font-display)' }}
              className="text-lg sm:text-xl font-semibold leading-snug text-[var(--fc-ui-text)] truncate"
            >
              Cài đặt học tập · {studentName}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)] truncate">
              Chọn nhóm và lưu thay đổi.
            </p>
          </div>
          <button
            type="button"
            data-testid="settings-back-btn"
            onClick={handleRequestClose}
            className="fc-press-btn inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-3.5 py-2 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-white transition-colors"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span>Quay lại học</span>
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
        <div className="mx-auto flex w-full max-w-[1366px] flex-col gap-4 px-4 py-4 sm:px-6 lg:h-full lg:px-8 lg:py-6">
          {/* Save Error Recovery Banner */}
          {saveError ? (
            <FcErrorAlert
              testId="settings-save-error-banner"
              message={saveError}
              detail="Hãy thử lưu lại khi bộ nhớ trình duyệt sẵn sàng."
              actionLabel="Thử lưu lại"
              actionTestId="settings-retry-save-btn"
              onAction={handleRetryFailedAction}
              className="shrink-0"
            />
          ) : null}

          {/* Mobile / Tablet Group Switcher (< lg) */}
          <div
            role="tablist"
            aria-label="Nhóm cài đặt"
            className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] p-1 lg:hidden shrink-0"
          >
            {GROUP_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeGroup === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveGroup(tab.id)}
                  className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs sm:text-sm font-bold transition-colors ${
                    active
                      ? 'bg-[var(--fc-study-surface)] text-[var(--fc-study-primary)] border border-[var(--fc-study-primary)]/25 shadow-2xs'
                      : 'text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
                  }`}
                >
                  <Icon className="size-4 shrink-0" aria-hidden={true} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* 3-Column Desktop Layout: Left Nav + Account | Center Options | Right Live Preview */}
          <div className="grid grid-cols-1 gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[240px_minmax(0,1fr)_360px] xl:grid-cols-[248px_minmax(0,1fr)_380px] xl:gap-6">
            {/* 01b · Desktop Group Navigation + Separated Account Area */}
            <aside className="hidden lg:flex lg:flex-col lg:justify-between lg:gap-6 lg:min-h-0">
              <nav role="tablist" aria-label="Nhóm cài đặt" className="space-y-1.5">
                {GROUP_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeGroup === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      data-testid={tab.testId}
                      aria-selected={active}
                      onClick={() => setActiveGroup(tab.id)}
                      className={`flex min-h-11 w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                        active
                          ? 'border-[var(--fc-study-primary)]/30 bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                          : 'border-transparent bg-transparent text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)]'
                      }`}
                    >
                      <Icon className="size-4 shrink-0 mt-0.5" aria-hidden={true} />
                      <span className="min-w-0">
                        <span className="block text-sm font-bold leading-snug">{tab.label}</span>
                        <span
                          className={`block text-xs leading-snug mt-0.5 ${
                            active ? 'text-[var(--fc-study-primary)]/85' : 'text-[var(--fc-ui-muted)]'
                          }`}
                        >
                          {tab.subtitle}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </nav>

              <section
                data-testid="settings-account-section"
                aria-label="Tài khoản học sinh"
                className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] p-4 space-y-3"
              >
                <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--fc-ui-muted)]">
                  Tài khoản
                </p>
                {accountCardContent('settings-account-logout-btn')}
              </section>
            </aside>

            {/* 02 · Scrollable Active Group Options */}
            <main
              role="tabpanel"
              className="space-y-4 lg:min-h-0 lg:overflow-y-auto lg:pr-1 clean-scroll"
            >
              {activeGroup === 'display' ? (
                <>
                  {/* Card 1: Font Scale */}
                  <section className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] p-4 sm:p-5 space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-[var(--fc-ui-text)]">
                          Cỡ chữ cổng học sinh
                        </h3>
                        <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)] mt-0.5">
                          Áp dụng cho bài đọc, câu hỏi và từ vựng trên thiết bị này.
                        </p>
                      </div>
                      <span className="inline-flex items-center rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 px-2.5 py-0.5 text-xs font-semibold text-[var(--fc-study-pending)] shrink-0">
                        Cần bấm Lưu
                      </span>
                    </div>
                    <StudentFontScaleControl
                      value={draftSnapshot.fontScale}
                      onChange={updateDraftFontScale}
                    />
                  </section>

                  {/* Card 2: Explore Surface */}
                  <section className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-[var(--fc-ui-text)]">
                          Không gian khám phá sáng
                        </h3>
                        <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)] mt-0.5">
                          Dùng nền sáng thay cho nền Midnight Navy ở trang Hôm nay và kệ sách nổi bật.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        data-testid="settings-toggle-explore-light"
                        aria-checked={draftSnapshot.prefs.exploreSurface === 'light'}
                        aria-label="Không gian khám phá sáng"
                        onClick={() =>
                          updateDraftPrefs({
                            exploreSurface:
                              draftSnapshot.prefs.exploreSurface === 'light' ? 'night' : 'light',
                          })
                        }
                        className="fc-switch shrink-0"
                      >
                        <span className="fc-switch-thumb" aria-hidden="true" />
                      </button>
                    </div>
                  </section>

                  {/* Card 3: Reading Defaults */}
                  <section className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] p-4 sm:p-5 space-y-4">
                    <div>
                      <h3 className="text-base font-bold text-[var(--fc-ui-text)]">
                        Mặc định khi đọc sách
                      </h3>
                      <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)] mt-0.5">
                        Thiết lập khung đọc song song khi mở chương mới.
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 border-t border-[var(--fc-ui-divider)] pt-4">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--fc-ui-text)]">
                          Ẩn hình minh họa mặc định
                        </p>
                        <p className="text-xs text-[var(--fc-ui-muted)] mt-0.5">
                          Chỉ hiển thị chữ khi mở chương mới (vẫn bật lại được bằng nút “Hiện hình”).
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        data-testid="settings-toggle-hide-images"
                        aria-checked={draftSnapshot.prefs.hideIllustrations}
                        aria-label="Ẩn hình minh họa mặc định"
                        onClick={() =>
                          updateDraftPrefs({
                            hideIllustrations: !draftSnapshot.prefs.hideIllustrations,
                          })
                        }
                        className="fc-switch shrink-0"
                      >
                        <span className="fc-switch-thumb" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--fc-ui-divider)] pt-4">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--fc-ui-text)]">
                          Tỷ lệ cột bài đọc / câu hỏi (Desktop)
                        </p>
                        <p className="text-xs text-[var(--fc-ui-muted)] mt-0.5">
                          Chọn bố cục mặc định, vẫn kéo thanh chia trực tiếp khi đang đọc.
                        </p>
                      </div>
                      <div
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] p-1"
                        role="group"
                        aria-label="Chọn tỷ lệ hai cột"
                      >
                        {SPLIT_PRESETS.map((preset) => {
                          const active = Math.abs(draftSnapshot.prefs.splitRatioPct - preset.value) <= 2;
                          return (
                            <button
                              key={preset.value}
                              type="button"
                              title={preset.hint}
                              aria-pressed={active}
                              onClick={() => updateDraftPrefs({ splitRatioPct: preset.value })}
                              className={`min-h-11 min-w-11 rounded-lg px-3 text-xs sm:text-sm font-bold tabular-nums transition-colors ${
                                active
                                  ? 'bg-[var(--fc-study-primary)] text-white shadow-2xs'
                                  : 'text-[var(--fc-ui-muted)] hover:bg-white hover:text-[var(--fc-ui-text)]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>
                </>
              ) : null}

              {activeGroup === 'accessibility' ? (
                <>
                  <section className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] p-4 sm:p-5 space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-base font-bold text-[var(--fc-ui-text)]">
                          Giảm chuyển động
                        </h3>
                        <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)]">
                          Ưu tiên kết hợp với thiết lập thiết bị (OS). Giảm hiệu ứng nền và hoạt cảnh trang trí, vẫn giữ rõ tín hiệu nhịp khi chơi Audition.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        data-testid="settings-toggle-reduce-motion"
                        aria-checked={draftSnapshot.prefs.reduceMotion}
                        aria-label="Giảm chuyển động"
                        onClick={() =>
                          updateDraftPrefs({
                            reduceMotion: !draftSnapshot.prefs.reduceMotion,
                          })
                        }
                        className="fc-switch shrink-0"
                      >
                        <span className="fc-switch-thumb" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--fc-ui-divider)] pt-3.5 text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
                          osReducedMotion
                            ? 'border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
                            : 'border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] text-[var(--fc-ui-muted)]'
                        }`}
                      >
                        {osReducedMotion
                          ? 'Thiết bị đang bật Giảm chuyển động'
                          : 'Theo thiết lập tại đây'}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--fc-ui-divider)] bg-white px-2.5 py-1 font-semibold text-[var(--fc-ui-text)]">
                        {effectiveDraftReduceMotion ? 'Trạng thái dự kiến: Tắt (Tức thì)' : 'Trạng thái dự kiến: Mượt'}
                      </span>
                    </div>

                    <ul className="space-y-1.5 text-xs sm:text-sm text-[var(--fc-ui-muted)] list-disc pl-5">
                      <li>Tắt hiệu ứng nâng bìa sách và ánh sáng động trên trang Hôm nay (Explore).</li>
                      <li>Tắt hiệu ứng chuyển cảnh mượt khi đổi cỡ chữ hoặc mở thẻ.</li>
                      <li>Giữ nhân vật tĩnh và giảm hiệu ứng nền ở Vocab Audition 3D, bảo toàn thanh nhịp.</li>
                    </ul>
                  </section>

                  <section className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="size-4 text-[var(--fc-study-success)]" aria-hidden="true" />
                      <h3 className="text-base font-bold text-[var(--fc-ui-text)]">
                        Chuẩn đọc &amp; điều hướng đang áp dụng
                      </h3>
                    </div>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs sm:text-sm text-[var(--fc-ui-text)]">
                      <li className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-3 py-2.5">
                        Vùng chạm tối thiểu <strong className="tabular-nums">44×44px</strong>
                      </li>
                      <li className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-3 py-2.5">
                        Viền focus bàn phím rõ <strong>2px</strong>
                      </li>
                      <li className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-3 py-2.5">
                        Độ tương phản chữ <strong className="tabular-nums">≥ 4.5:1</strong>
                      </li>
                      <li className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-3 py-2.5">
                        Trạng thái đúng/sai/chờ chấm luôn kèm chữ &amp; icon
                      </li>
                    </ul>
                  </section>
                </>
              ) : null}

              {activeGroup === 'goals' ? (
                <>
                  <section className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <UserRound className="size-4 text-[var(--fc-study-primary)]" aria-hidden="true" />
                      <h3 className="text-base font-bold text-[var(--fc-ui-text)]">
                        Hồ sơ học sinh
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <span
                        aria-hidden="true"
                        className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-[var(--fc-study-rail)] text-sm font-bold text-white"
                      >
                        {initials}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-lg font-bold text-[var(--fc-ui-text)]">{studentName}</p>
                          {isTestStudent ? (
                            <span className="inline-flex items-center rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 px-2.5 py-0.5 text-xs font-bold text-[var(--fc-study-pending)]">
                              Tài khoản Học sinh Test
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)]">
                          {classNames.length > 0 ? classNames.join(' · ') : 'Cổng tự học 1-1'}
                        </p>
                      </div>
                    </div>
                  </section>

                  <section className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Target className="size-4 text-[var(--fc-study-primary)]" aria-hidden="true" />
                      <h3 className="text-base font-bold text-[var(--fc-ui-text)]">
                        Lộ trình &amp; Mục tiêu điểm
                      </h3>
                    </div>
                    {activeTracks.length > 0 || trackGoals.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {activeTracks.map((tr) => {
                          const meta = TRACK_META[tr];
                          return (
                            <span
                              key={tr}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs sm:text-sm font-semibold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          );
                        })}
                        {trackGoals.map((goal) => {
                          const meta = TRACK_META[goal.track];
                          return (
                            <span
                              key={`goal-${goal.track}`}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs sm:text-sm font-bold tabular-nums ${meta.badgeClass}`}
                            >
                              <Target className="size-3.5 shrink-0" aria-hidden="true" />
                              {goal.currentLabel
                                ? `${goal.label} ${goal.currentLabel} → ${goal.targetLabel}`
                                : goal.shortBadge}
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-3.5 py-3 text-sm text-[var(--fc-ui-muted)]">
                        Chưa có mục tiêu điểm riêng. Giáo viên sẽ cập nhật lộ trình học cho em trong buổi tư vấn tiếp theo.
                      </p>
                    )}
                    <p className="text-xs text-[var(--fc-ui-muted)]">
                      Mục tiêu điểm và lớp học được quản lý đồng bộ cùng giáo viên.
                    </p>
                  </section>

                  {/* Mobile Account Area (separated from settings footer bar) */}
                  <section
                    aria-label="Tài khoản học sinh"
                    className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] p-4 space-y-3 lg:hidden"
                  >
                    <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--fc-ui-muted)]">
                      Tài khoản
                    </p>
                    {accountCardContent('settings-account-logout-btn-mobile')}
                  </section>
                </>
              ) : null}
            </main>

            {/* 03 · Sticky Live Preview Panel */}
            <aside
              data-testid="settings-live-preview"
              aria-label="Mẫu xem trực tiếp"
              className="h-fit rounded-2xl border border-[var(--fc-study-primary)]/30 bg-[var(--fc-study-surface)] p-4 sm:p-5 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--fc-study-selected)] px-2.5 py-1 text-xs font-bold text-[var(--fc-study-primary)]">
                  <Eye className="size-3.5" aria-hidden="true" />
                  <span>Mẫu xem trực tiếp</span>
                </span>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    isDirty
                      ? 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
                      : 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
                  }`}
                >
                  {isDirty ? 'Chưa lưu' : 'Đang áp dụng'}
                </span>
              </div>

              <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-paper)] px-4 py-3.5 space-y-2">
                <p className="text-xs font-medium text-[var(--fc-ui-muted)]">
                  Áp dụng ngay trên mẫu xem — bấm Lưu thay đổi để lưu.
                </p>
                <p
                  style={{
                    fontFamily: 'var(--fc-font-display)',
                    fontSize: PREVIEW_FONT_SIZE_MAP[draftSnapshot.fontScale],
                    transition: effectiveDraftReduceMotion ? 'none' : 'font-size 160ms ease',
                  }}
                  className="leading-[1.68] text-[var(--fc-ui-text)]"
                >
                  “Rosalia opened the last box in her new apartment and found a little red sketchbook.”
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs font-semibold text-[var(--fc-ui-text)]">
                <span className="rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-2.5 py-1 tabular-nums">
                  Cỡ chữ: {FONT_SCALE_LABELS[draftSnapshot.fontScale]}
                </span>
                <span className="rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-2.5 py-1">
                  Khám phá: {draftSnapshot.prefs.exploreSurface === 'light' ? 'Sáng' : 'Đêm'}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-2.5 py-1">
                  <span
                    aria-hidden="true"
                    className={`size-2 rounded-full ${
                      effectiveDraftReduceMotion
                        ? 'bg-[var(--fc-study-pending)]'
                        : 'bg-[var(--fc-study-success)] animate-pulse'
                    }`}
                  />
                  <span>
                    Chuyển động: {effectiveDraftReduceMotion ? 'Tắt (Tức thì)' : 'Mượt'}
                  </span>
                </span>
                <span className="rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-2.5 py-1 tabular-nums">
                  Chia cột: {draftSnapshot.prefs.splitRatioPct}/{100 - draftSnapshot.prefs.splitRatioPct}
                </span>
                <span className="rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-2.5 py-1">
                  Minh họa: {draftSnapshot.prefs.hideIllustrations ? 'Ẩn mặc định' : 'Hiển thị'}
                </span>
              </div>
            </aside>
          </div>
        </div>
      </div>

      {/* 04 · Sticky Bottom Settings Action Bar (NO logout here) */}
      <footer
        data-testid="settings-footer-bar"
        className="shrink-0 min-h-[var(--fc-bar-footer)] border-t border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] flex items-center"
      >
        <div className="mx-auto flex w-full max-w-[1366px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <button
            type="button"
            data-testid="settings-reset-btn"
            onClick={() => setResetConfirmOpen(true)}
            className="fc-press-btn inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 py-2 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)] transition-colors"
          >
            <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
            <span>Đặt lại mặc định</span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 ${
                saveError
                  ? 'text-[var(--fc-study-error)]'
                  : isDirty
                    ? 'text-[var(--fc-study-pending)]'
                    : justSaved
                      ? 'text-[var(--fc-study-success-ink)]'
                      : 'text-[var(--fc-ui-muted)]'
              }`}
            >
              {saveError ? (
                <>
                  <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                  <span>Chưa lưu được</span>
                </>
              ) : isDirty ? (
                <span className="tabular-nums">Có {dirtyCount} thay đổi chưa lưu</span>
              ) : justSaved ? (
                <>
                  <Check className="size-4 shrink-0" aria-hidden="true" />
                  <span>Đã lưu thay đổi</span>
                </>
              ) : (
                <span>Đã đồng bộ</span>
              )}
            </span>

            {isDirty ? (
              <button
                type="button"
                data-testid="settings-discard-btn"
                onClick={handleDiscardChanges}
                className="fc-press-btn inline-flex min-h-11 items-center rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 py-2 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)] transition-colors"
              >
                Hủy thay đổi
              </button>
            ) : null}

            <button
              type="button"
              data-testid="settings-save-btn"
              disabled={!isDirty && !saveError}
              onClick={() => commitSave(draftSnapshot)}
              className="fc-press-btn inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--fc-study-primary)] px-4 py-2 text-sm font-bold text-white hover:bg-[var(--fc-study-hover)] disabled:bg-[var(--fc-study-disabled)] disabled:text-[var(--fc-ui-muted)] disabled:cursor-not-allowed transition-colors"
            >
              <Save className="size-4 shrink-0" aria-hidden="true" />
              <span>Lưu thay đổi</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Reset to Default Confirmation Dialog */}
      {resetConfirmOpen ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setResetConfirmOpen(false);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={resetTitleId}
            data-testid="settings-reset-confirm-dialog"
            className="w-full max-w-md rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] p-5 shadow-2xl space-y-4"
          >
            <div className="space-y-1.5">
              <h3 id={resetTitleId} className="text-lg font-bold text-[var(--fc-ui-text)]">
                Khôi phục cài đặt mặc định?
              </h3>
              <p className="text-sm leading-relaxed text-[var(--fc-ui-muted)]">
                Đưa cỡ chữ về Chuẩn (md), nền khám phá về Đêm, tắt Giảm chuyển động (nếu thiết bị không bật sẵn), bật lại hình minh họa và tỷ lệ cột 54 / 46.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                data-testid="settings-reset-cancel-btn"
                onClick={() => setResetConfirmOpen(false)}
                className="fc-press-btn inline-flex min-h-11 items-center rounded-xl border border-[var(--fc-ui-divider)] bg-white px-4 py-2 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)]"
              >
                Giữ lại
              </button>
              <button
                type="button"
                data-testid="settings-reset-confirm-btn"
                onClick={commitReset}
                className="fc-press-btn inline-flex min-h-11 items-center rounded-xl bg-[var(--fc-explore-ribbon)] px-4 py-2 text-sm font-bold text-white hover:opacity-95"
              >
                Khôi phục
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Unsaved Changes Confirmation Dialog */}
      {unsavedConfirmOpen ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setUnsavedConfirmOpen(false);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={unsavedTitleId}
            data-testid="settings-unsaved-confirm-dialog"
            className="w-full max-w-md rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-surface)] p-5 shadow-2xl space-y-4"
          >
            <div className="space-y-1.5">
              <h3 id={unsavedTitleId} className="text-lg font-bold text-[var(--fc-ui-text)]">
                Bạn có {dirtyCount} thay đổi chưa lưu
              </h3>
              <p className="text-sm leading-relaxed text-[var(--fc-ui-muted)]">
                Nếu rời khỏi lúc này, các tùy chỉnh mới chọn sẽ chưa được áp dụng.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnsavedConfirmOpen(false)}
                className="fc-press-btn inline-flex min-h-11 items-center rounded-xl border border-[var(--fc-ui-divider)] bg-white px-4 py-2 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)]"
              >
                Ở lại
              </button>
              <button
                type="button"
                data-testid="settings-unsaved-discard-btn"
                onClick={() => {
                  handleDiscardChanges();
                  onClose();
                }}
                className="fc-press-btn inline-flex min-h-11 items-center rounded-xl border border-[var(--fc-study-error)]/30 bg-[var(--fc-study-error-bg)] px-4 py-2 text-sm font-semibold text-[var(--fc-study-error)] hover:opacity-90"
              >
                Bỏ thay đổi
              </button>
              <button
                type="button"
                data-testid="settings-unsaved-save-btn"
                onClick={() => commitSave(draftSnapshot, { closeAfter: true })}
                className="fc-press-btn inline-flex min-h-11 items-center rounded-xl bg-[var(--fc-study-primary)] px-4 py-2 text-sm font-bold text-white hover:bg-[var(--fc-study-hover)]"
              >
                Lưu &amp; đóng
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
