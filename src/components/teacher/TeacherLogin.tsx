import { ScoreSignal } from '../ui/ScoreSignal';
import React, { useState } from 'react';
import { ArrowRight, Database, GraduationCap, Lock, Mail, Sparkles, UserCheck } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { TeacherProfile } from '../../types';

const DEMO_TEACHER_EMAIL_HINT = 'teacher@toeiccoach.vn';
const DEMO_TEACHER_PASSWORD_HINT = 'Toeic2026!';

interface TeacherLoginProps {
  onLoginSuccess: (profile: TeacherProfile) => void;
  onOpenStudentHub: () => void;
  onOpenStudentDemo: (code: string) => void;
  onNotify: (msg: string) => void;
}

export const TeacherLogin: React.FC<TeacherLoginProps> = ({
  onLoginSuccess,
  onOpenStudentHub,
  onOpenStudentDemo,
  onNotify: _onNotify,
}) => {
  const isLive = dataService.isLiveSupabase();
  const [email, setEmail] = useState(() => (isLive ? '' : DEMO_TEACHER_EMAIL_HINT));
  const [password, setPassword] = useState(() => (isLive ? '' : DEMO_TEACHER_PASSWORD_HINT));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const profile = await dataService.signInTeacher(email, password);
      onLoginSuccess(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemoLogin = async () => {
    setError('');
    setLoading(true);
    try {
      const profile = await dataService.signInTeacher(
        DEMO_TEACHER_EMAIL_HINT,
        DEMO_TEACHER_PASSWORD_HINT
      );
      onLoginSuccess(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể vào tài khoản Demo.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="atelier-entry flex flex-col justify-between pb-4">
      <div className="atelier-entry-grid w-full">
        <div className="atelier-entry-brand">
          <div className="flex items-center gap-2.5">
            <div className="atelier-monogram">
              FC
            </div>
            <div>
              <div className="text-base font-bold text-[var(--atelier-ink)]">Fluency Coach</div>
              <div className="atelier-kicker">Không gian học và dạy</div>
            </div>
          </div>

          {!isLive ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border bg-white text-slate-600 border-slate-200">
              <Database className="w-3.5 h-3.5" />
              <span>Demo Mode</span>
            </span>
          ) : null}
        </div>

        <div className="atelier-panel p-4 sm:p-6 lg:p-7 space-y-5 min-w-0">
          <div>
            <p className="atelier-kicker mb-2">Cổng Giáo viên</p>
            <h1 className="atelier-display">
              Đăng nhập Giáo viên
            </h1>
            <p className="mt-2 text-sm text-[var(--atelier-muted)]">
              {isLive
                ? 'Đăng nhập để truy cập không gian giảng dạy, giao bài và theo dõi học viên 1-1 của bạn.'
                : 'Dùng tài khoản Demo có sẵn bên dưới để kiểm thử ngay Dashboard, Báo cáo & Link học sinh.'}
            </p>
          </div>

          {error ? (
            <div role="alert" className="atelier-dialog-question !border-[var(--atelier-danger)] !bg-[var(--atelier-danger-soft)] !text-[var(--atelier-danger)] text-sm font-medium">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="teacher-email"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="teacher-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="giaovien@example.com"
                  className="atelier-field w-full pl-9 pr-3 py-2 text-base"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="teacher-password"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Mật khẩu
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="teacher-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="atelier-field w-full pl-9 pr-3 py-2 text-base"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              data-variant="primary"
              className="atelier-button w-full py-2.5 text-sm inline-flex items-center justify-center gap-1.5"
            >
              <UserCheck className="w-4 h-4" />
              <span>
                {loading ? 'Đang xác thực...' : 'Đăng nhập Cổng Giáo viên'}
              </span>
            </button>
          </form>

          {!isLive ? (
            <div className="p-3.5 rounded-xl bg-[var(--atelier-sky-soft)] border border-[var(--atelier-rule)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
                <span className="font-semibold text-[var(--atelier-ink)] inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  Tài khoản Demo Giáo viên
                </span>
                <span className="text-[11px] font-mono text-[var(--atelier-muted)] break-all">
                  {DEMO_TEACHER_EMAIL_HINT}
                </span>
              </div>
              <button
                type="button"
                onClick={handleQuickDemoLogin}
                disabled={loading}
                className="atelier-button w-full py-2 text-sm"
              >
                Vào ngay Cổng Giáo viên (Demo)
              </button>
            </div>
          ) : (
            <p className="text-center text-xs text-[var(--atelier-muted)]">
              Cổng Giáo viên chỉ dành cho chủ sở hữu hệ thống.
            </p>
          )}
        </div>

        <aside className="atelier-masthead flex flex-col justify-center gap-4 sm:p-6 lg:p-8" aria-label="Cổng Học sinh">
          <div>
            <p className="atelier-kicker">Fluency Coach</p>
            <h2 className="atelier-display mt-2">Học có lộ trình.</h2>
            <p className="mt-3 max-w-sm text-sm leading-relaxed">Mở bài được giao, ôn từ đến hạn và xem phản hồi của giáo viên trong một nơi.</p>
          </div>
          <div className="atelier-signal--entry"><ScoreSignal /></div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onOpenStudentHub} data-variant="accent"
              className="atelier-button inline-flex items-center justify-center gap-2 px-4 text-sm">
              <GraduationCap aria-hidden="true" className="size-4" />
              Vào Cổng Học sinh
              <ArrowRight aria-hidden="true" className="size-4" />
            </button>
            {!isLive ? (
              <button type="button" onClick={() => onOpenStudentDemo('DRILL-P5')} data-variant="inverse"
                className="atelier-button px-3.5 text-xs">Trải nghiệm bài mẫu</button>
            ) : null}
          </div>
        </aside>
      </div>

      <p className="mt-5 text-center text-xs text-[var(--atelier-muted)]">Fluency Coach · Không gian dạy &amp; học tiếng Anh đa mục tiêu</p>
    </div>
  );
};
