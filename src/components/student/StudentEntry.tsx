import { ScoreSignal } from '../ui/ScoreSignal';
import { useEffect, useState } from 'react';
import { ArrowRight, GraduationCap, KeyRound } from 'lucide-react';
import { isLiveSupabaseMode, clearForceDemoMode, isForceDemoEnabled, isSupabaseConfigured } from '../../services/supabaseClient';
import {
  getSavedStudentSessionSync,
  hasActiveStudentSession,
  type StoredStudentSession,
} from '../../utils/studentSessionStorage';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import type { StudentHubProps } from './StudentHub';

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
  loading?: boolean;
  handleLogout?: () => void;
  loginWithPin?: (pin: string, silent: boolean) => Promise<void>;
}

export function StudentSignIn({ onGoToTeacherPortal, handleLoginSubmit, pinInput, setPinInput,
  savedSession, loginError, restoreError, loading, handleLogout, loginWithPin }: SignInProps) {
    return (
      <div className="atelier-entry flex flex-col justify-between pb-5">
        <div className="atelier-entry-grid w-full">
          <div className="atelier-entry-brand">
            <div className="flex items-center gap-2.5">
              <div className="atelier-monogram">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <div className="text-base font-bold text-[var(--atelier-ink)]">
                  Cổng Tự Học Học Sinh
                </div>
                <div className="atelier-kicker">
                  Fluency Coach
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onGoToTeacherPortal}
              className="atelier-link inline-flex items-center text-xs font-semibold"
            >
              Cổng Giáo viên →
            </button>
          </div>

          <form
            onSubmit={handleLoginSubmit}
            className="atelier-panel p-4 sm:p-6 lg:p-7 space-y-4 min-w-0"
          >
            {hasActiveStudentSession(savedSession) && restoreError ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
                <div className="text-xs font-bold text-amber-950">
                  Phiên đăng nhập của em ({savedSession?.name || 'Học sinh'}) vẫn được giữ an toàn
                </div>
                <p className="text-xs text-amber-900 leading-relaxed">{restoreError}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void loginWithPin?.(savedSession?.pin ?? '', true)}
                    className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                  >
                    Thử tải lại dữ liệu
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="px-3 py-2 rounded-lg bg-white border border-amber-300 text-amber-950 text-xs font-semibold"
                  >
                    Đăng xuất tài khoản khác
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <p className="atelier-kicker mb-2">Cổng Học sinh</p>
                  <h1 className="atelier-display">
                    Đăng nhập bằng Mã PIN
                  </h1>
                  <p className="text-sm text-[var(--atelier-muted)] mt-2 leading-relaxed">
                    Nhập mã PIN do giáo viên cấp. Đăng xuất sau khi học nếu em dùng máy chung.
                  </p>
                </div>

                {loginError ? (
                  <div role="alert" className="atelier-dialog-question !border-[var(--atelier-danger)] !bg-[var(--atelier-danger-soft)] !text-[var(--atelier-danger)] text-sm">
                    <div>{loginError}</div>
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor="student-hub-pin"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Mã PIN học sinh
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="student-hub-pin"
                      name="pin"
                      type="password"
                      inputMode="numeric"
                      autoComplete="current-password"
                      enterKeyHint="done"
                      maxLength={8}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder="••••"
                      aria-invalid={Boolean(loginError)}
                      autoFocus
                      required
                      className="atelier-field w-full pl-10 pr-4 py-2 text-lg tabular-nums tracking-[0.28em]"
                    />
                  </div>

                  {!isLiveSupabaseMode() ? (
                    <div className="mt-2 space-y-2">
                      {isForceDemoEnabled() && isSupabaseConfigured() ? (
                        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-amber-900">
                            Trình duyệt đang giữ Chế độ Demo cũ nên chưa đăng nhập tài khoản thật.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              clearForceDemoMode();

                              window.location.reload();
                            }}
                            className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
                          >
                            Chuyển về chế độ trực tuyến
                          </button>
                        </div>
                      ) : null}
                      <div className="flex items-center justify-between">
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
                    </div>
                  ) : null}
                </div>

                <button
                  type="submit"
                  disabled={loading || !pinInput.trim()}
                  aria-busy={loading}
                  data-variant="primary"
                  className="atelier-button w-full py-2 text-sm inline-flex items-center justify-center gap-2"
                >
                  <span>{loading ? 'Đang đăng nhập...' : 'Vào Cổng Học sinh'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </>
            )}
          </form>
          <aside className="atelier-masthead hidden md:flex flex-col justify-center gap-4 sm:p-6 lg:p-8">
            <div>
              <span className="atelier-entry-index">Fluency Coach</span>
              <h2 className="atelier-display mt-2">Từng bài, từng bước.</h2>
              <p className="mt-3 max-w-xs text-sm leading-relaxed">Khi vào lớp, mục Hôm nay sẽ chỉ cho em việc nên làm trước.</p>
            </div>
            <div className="atelier-signal--entry"><ScoreSignal /></div>
          </aside>
        </div>

        <div className="text-center text-xs text-[var(--atelier-muted)] pt-5">
          Fluency Coach • Không gian tự học tiếng Anh cá nhân hóa
        </div>
      </div>
    );
}
