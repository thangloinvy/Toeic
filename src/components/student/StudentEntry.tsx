import { useState } from 'react';
import { ArrowRight, GraduationCap, KeyRound } from 'lucide-react';
import { isLiveSupabaseMode, clearForceDemoMode, isForceDemoEnabled, isSupabaseConfigured } from '../../services/supabaseClient';
import { getSavedStudentSessionSync, type StoredStudentSession } from '../../utils/studentSessionStorage';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import type { StudentHubProps } from './StudentHub';

const Workspace = lazyWithRetry(() => import('./StudentHub').then(m => ({ default: m.StudentHub })), 'StudentHub');

export function StudentEntry(props: StudentHubProps) {
  const [initialPin, setInitialPin] = useState('');
  const [pinInput, setPinInput] = useState('');
  if (initialPin || getSavedStudentSessionSync()?.pin) return <Workspace {...props} initialPin={initialPin} />;
  return <StudentSignIn pinInput={pinInput} setPinInput={setPinInput} onGoToTeacherPortal={props.onGoToTeacherPortal}
    handleLoginSubmit={event => { event.preventDefault(); setInitialPin(pinInput.trim()); }} />;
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
      <div className="min-h-screen bg-[var(--ux-page)] flex flex-col justify-between p-4 sm:p-6">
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
            {savedSession?.pin && restoreError ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
                <div className="text-xs font-bold text-amber-950">
                  Phiên đăng nhập của em ({savedSession.name || 'Học sinh'}) vẫn được giữ an toàn
                </div>
                <p className="text-xs text-amber-900 leading-relaxed">{restoreError}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void loginWithPin?.(savedSession.pin, true)}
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
                  <h1 className="text-lg font-bold text-slate-900">
                    Đăng nhập bằng Mã PIN
                  </h1>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Nhập mã PIN do giáo viên cấp. Đăng xuất sau khi học nếu em dùng máy chung.
                  </p>
                </div>

                {loginError ? (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 space-y-1.5">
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
                      autoFocus
                      required
                      className="w-full pl-10 pr-4 py-3 text-lg tracking-[0.35em] font-extrabold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                            Chuyển về Supabase Live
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
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-sm font-bold text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>{loading ? 'Đang đăng nhập...' : 'Vào Cổng Học sinh'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </>
            )}
          </form>
        </div>

        <div className="text-center text-xs text-slate-400 py-4">
          TOEIC 1-1 CBT Coach • Không gian tự học cá nhân hóa
        </div>
      </div>
    );
}
