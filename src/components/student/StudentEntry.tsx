import { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, KeyRound } from 'lucide-react';
import { isLiveSupabaseMode, clearForceDemoPreference, isForceDemoEnabled, isSupabaseConfigured } from '../../services/supabaseConfig';
import {
  getSavedStudentSessionSync,
  hasActiveStudentSession,
  type StoredStudentSession,
} from '../../utils/studentSessionStorage';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { hasStudentDeepLinkTarget, parseStudentDeepLink } from '../../utils/studentAssignmentLinks';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { FcErrorAlert } from '../ui/FcErrorAlert';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import type { StudentHubProps } from './StudentHub';
import { MascotMotion } from '../mascots/MascotMotion';
import { RecoveryFirefly, type FireflyRecoveryKind } from '../mascots/RecoveryFirefly';
import studentWelcomeMascots from './student-welcome-mascots.webp';
import '../ui/authFocus.css';

const Workspace = lazyWithRetry(() => import('./StudentHub').then(m => ({ default: m.StudentHub })), 'StudentHub');

export function StudentEntry(props: StudentHubProps & { quickToken?: string | null }) {
  const [initialPin, setInitialPin] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [quickAuthReady, setQuickAuthReady] = useState(false);
  const [quickAuthError, setQuickAuthError] = useState('');
  const [redeemingQuickLink, setRedeemingQuickLink] = useState(Boolean(props.quickToken));

  useEffect(() => {
    const token = props.quickToken?.trim();
    if (!token) {
      setRedeemingQuickLink(false);
      return;
    }
    let cancelled = false;
    // Immediately strip quick_token from the URL bar so it never leaks via Referer/history
    try {
      const cleaned = new URL(window.location.href);
      cleaned.searchParams.delete('quick_token');
      window.history.replaceState({}, '', `${cleaned.pathname}${cleaned.search}`);
    } catch {
      // ignore
    }
    setRedeemingQuickLink(true);
    setQuickAuthError('');
    void import('../../services/dataService')
      .then(({ dataService }) => dataService.redeemStudentLoginLink(token))
      .then((res) => {
        if (cancelled) return;
        if (res.pin) setInitialPin(res.pin);
        setQuickAuthReady(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setQuickAuthError(
          err instanceof Error ? err.message : 'Liên kết đăng nhập 1-chạm đã hết hạn.'
        );
      })
      .finally(() => {
        if (!cancelled) setRedeemingQuickLink(false);
      });
    return () => {
      cancelled = true;
    };
  }, [props.quickToken]);

  if (quickAuthReady || initialPin || hasActiveStudentSession(getSavedStudentSessionSync())) {
    return <Workspace {...props} initialPin={initialPin} />;
  }
  return (
    <StudentSignIn
      pinInput={pinInput}
      setPinInput={setPinInput}
      onGoToTeacherPortal={props.onGoToTeacherPortal}
      loginError={quickAuthError}
      loading={redeemingQuickLink}
      handleLoginSubmit={(event) => {
        event.preventDefault();
        setInitialPin(pinInput.trim());
      }}
    />
  );
}

interface SignInProps {
  onGoToTeacherPortal: () => void;
  handleLoginSubmit: React.FormEventHandler;
  pinInput: string;
  setPinInput: (pin: string) => void;
  savedSession?: StoredStudentSession | null;
  loginError?: string;
  restoreError?: string;
  recoveryKind?: Exclude<FireflyRecoveryKind, 'not-found'> | null;
  loading?: boolean;
  handleLogout?: () => void;
  loginWithPin?: (pin: string, silent: boolean) => Promise<void>;
}

export function StudentSignIn({ onGoToTeacherPortal, handleLoginSubmit, pinInput, setPinInput,
  savedSession, loginError, restoreError, recoveryKind, loading, handleLogout, loginWithPin }: SignInProps) {
    const [showPin, setShowPin] = useState(false);
    const hasDeepLink = hasStudentDeepLinkTarget(parseStudentDeepLink());
    const typedLength = pinInput.trim().length;
    const slotCount = Math.max(4, Math.min(6, typedLength || 4));

    return (
      <div className="fc-entry fc-auth-focus fc-auth-focus--student flex flex-col justify-between pb-5">
        <div className="fc-entry-grid fc-student-entry-grid fc-auth-focus__grid w-full">
          <div className="fc-entry-brand fc-auth-focus__brand">
            <div className="flex items-center gap-2.5">
              <img src="/icons/fluency-wordmark.webp?v=20261218" width={610} height={440} alt="Fluency Coach" className="h-[3.6rem] w-auto shrink-0 object-contain" />
              <div>
                <div className="fc-auth-focus__brand-label text-base font-bold">
                  Cổng Tự Học Học Sinh
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onGoToTeacherPortal}
              className="fc-link inline-flex items-center text-xs font-semibold"
            >
              Cổng Giáo viên →
            </button>
          </div>

          <aside className="fc-auth-focus__note fc-auth-focus__note--left" aria-hidden="true">
            <img src="/auth-design/pin-imgIconBookmark.svg" alt="" width="44" height="44" />
            <p>Chào em trở lại.</p>
          </aside>
          <form
            onSubmit={(event) => { if (loading || !pinInput.trim()) event.preventDefault(); else handleLoginSubmit(event); }}
            className="fc-panel fc-auth-focus__card fc-student-pin-frame p-4 sm:p-6 lg:p-7 space-y-4 min-w-0"
            data-pin-started={typedLength > 0 ? 'true' : undefined}
          >
            <div
              aria-hidden="true"
              className="fc-student-mascot-stage"
              data-testid="student-welcome-mascots"
              style={{ backgroundImage: `url(${studentWelcomeMascots})` }}
            >
              <span className="fc-student-actor fc-student-actor--firefly">
                <MascotMotion articulated url={studentWelcomeMascots} width={864} height={500} cells={3} cell={0}
                  gesture="guide" signal={typedLength > 0 ? 'pin-started' : undefined} />
              </span>
              <span className="fc-student-actor fc-student-actor--sprout">
                <MascotMotion articulated url={studentWelcomeMascots} width={864} height={500} cells={3} cell={1}
                  gesture="welcome" signal={typedLength > 0 ? 'pin-started' : undefined} />
              </span>
              <span className="fc-student-actor fc-student-actor--sunshine">
                <MascotMotion articulated url={studentWelcomeMascots} width={864} height={500} cells={3} cell={2}
                  gesture="relax" signal={typedLength > 0 ? 'pin-started' : undefined} />
              </span>
            </div>
            {hasActiveStudentSession(savedSession) && restoreError ? (
              <div className="p-4 rounded-xl bg-fc-pending-bg border border-fc-pending/30 space-y-3">
                <div className="text-xs font-bold text-fc-pending">
                  Phiên đăng nhập của em ({savedSession?.name || 'Học sinh'}) vẫn được giữ an toàn
                </div>
                <div role="alert" className="flex items-center gap-3">
                  {recoveryKind && <RecoveryFirefly kind={recoveryKind} />}
                  <p className="min-w-0 text-xs text-[var(--fc-study-pending)] leading-relaxed">{restoreError}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void loginWithPin?.(savedSession?.pin ?? '', true)}
                    className="fc-press-btn bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold"
                  >
                    {recoveryKind === 'offline' ? 'Thử kết nối lại' : 'Thử tải lại dữ liệu'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleLogout}
                    className="border-[var(--fc-study-pending)]/30 bg-white text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)] text-xs font-semibold"
                  >
                    Đăng xuất tài khoản khác
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Badge variant="secondary" className="bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] font-bold uppercase tracking-wider text-xs">
                    Cổng Học sinh
                  </Badge>
                  <h1 className="fc-display">
                    Đăng nhập bằng Mã PIN
                  </h1>
                  <p className="text-sm text-[var(--fc-ui-muted)] leading-relaxed">
                    Chào em! Nhập mã PIN do giáo viên cấp. Đăng xuất sau khi học nếu em dùng máy chung.
                  </p>
                </div>

                {hasDeepLink ? (
                  <div
                    data-testid="student-deeplink-hint"
                    className="rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-3.5 py-2.5 text-xs font-medium text-[var(--fc-ui-text)]"
                  >
                    Sau khi nhập mã PIN, hệ thống sẽ mở thẳng bài tập thầy/cô vừa gửi.
                  </div>
                ) : null}

                {loginError ? (
                  recoveryKind ? (
                    <div role="alert" className="flex items-center gap-3 rounded-xl border border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)] p-3 text-sm text-[var(--fc-study-pending)]">
                      <RecoveryFirefly kind={recoveryKind} />
                      <p className="min-w-0">{loginError}</p>
                    </div>
                  ) : (
                    <FcErrorAlert message={loginError} compact />
                  )
                ) : null}

                <div className="space-y-2">
                  <Label
                    htmlFor="student-hub-pin"
                    className="text-xs font-bold text-[var(--fc-ui-text)]"
                  >
                    Mã PIN học sinh
                  </Label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[var(--fc-ui-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <Input
                      id="student-hub-pin"
                      name="pin"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete="current-password"
                      enterKeyHint="done"
                      maxLength={8}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder="Nhập mã PIN"
                      aria-invalid={Boolean(loginError && !recoveryKind)}
                      autoFocus
                      required
                      className="fc-field fc-auth-focus__input w-full bg-white pl-10 pr-20 text-base tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((v) => !v)}
                      aria-label={showPin ? 'Ẩn mã PIN' : 'Hiện mã PIN'}
                      className="fc-auth-focus__visibility absolute right-0.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center rounded-lg text-[var(--fc-study-primary)] hover:bg-[var(--fc-ui-workspace)] transition-colors"
                    >
                      {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}<span>{showPin ? 'Ẩn' : 'Hiện'}</span>
                    </button>
                  </div>

                  {/* 21st.dev Split Field progress visual */}
                  <div className="grid grid-flow-col auto-cols-fr gap-1.5 pt-0.5" aria-hidden="true">
                    {Array.from({ length: slotCount }, (_, idx) => {
                      const filled = idx < typedLength;
                      const isCurrent = idx === typedLength;
                      return (
                        <div
                          key={idx}
                          className={`h-1.5 rounded-full transition-all duration-200 motion-reduce:transition-none ${
                            filled
                              ? 'bg-[var(--fc-study-primary)]'
                              : isCurrent
                                ? 'bg-[var(--fc-study-selected-border)]'
                                : 'bg-[var(--fc-ui-workspace)]'
                          }`}
                        />
                      );
                    })}
                  </div>

                  {!isLiveSupabaseMode() ? (
                    <div className="mt-2 space-y-2 pt-1">
                      {isForceDemoEnabled() && isSupabaseConfigured() ? (
                        <div className="p-2.5 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--fc-study-pending)]">
                            Trình duyệt đang giữ Chế độ Demo cũ nên chưa đăng nhập tài khoản thật.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              clearForceDemoPreference();
                              window.location.reload();
                            }}
                            className="shrink-0 min-h-11 px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending)] hover:opacity-90 text-white text-xs font-bold"
                          >
                            Chuyển về chế độ trực tuyến
                          </button>
                        </div>
                      ) : null}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--fc-ui-divider)] pt-2.5">
                        <span className="text-xs text-[var(--fc-ui-muted)]">
                          PIN Demo nhanh:
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPinInput('4601')}
                            className="bg-white border-[var(--fc-ui-divider)] text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)] font-bold"
                          >
                            4601 · Minh Khôi
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPinInput('5678')}
                            className="bg-white border-[var(--fc-ui-divider)] text-[var(--fc-study-success-ink)] hover:bg-[var(--fc-study-success-bg)] font-bold"
                          >
                            5678 · Test Arcade
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>

                <Button
                  type="submit"
                  data-variant="primary"
                  disabled={loading || !pinInput.trim()}
                  aria-busy={loading}
                  className="fc-button fc-press-btn w-full min-h-[48px] rounded-[10px] text-sm font-semibold bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white"
                >
                  <span>{loading ? 'Đang đăng nhập...' : recoveryKind === 'offline' ? 'Thử kết nối lại' : recoveryKind === 'timeout' ? 'Thử lại' : 'Vào Cổng Học sinh'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </>
            )}
          </form>
          <aside className="fc-auth-focus__note fc-auth-focus__note--right">
            <img src="/auth-design/pin-imgIconMessageSquare.svg" alt="" width="44" height="44" />
            <p>Em có thể bấm Hiện để kiểm tra lại mã trước khi vào học. Nếu quên mã, hãy liên hệ giáo viên.</p>
          </aside>
        </div>

        <div className="fc-auth-focus__footer text-center text-xs pt-5">
          Fluency Coach • Không gian tự học tiếng Anh cá nhân hóa
        </div>
      </div>
    );
}
