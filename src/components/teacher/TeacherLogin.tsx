import { ScoreSignal } from '../ui/ScoreSignal';
import React, { useState } from 'react';
import { ArrowRight, Database, GraduationCap, Lock, Mail, Sparkles, UserCheck } from 'lucide-react';
import { DEMO_TEACHER_ACCOUNT } from '../../data/demoSeed';
import { dataService } from '../../services/dataService';
import { TeacherProfile } from '../../types';
import { SupabaseSettingsModal } from './SupabaseSettingsModal';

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
  onNotify,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState(DEMO_TEACHER_ACCOUNT.email);
  const [password, setPassword] = useState(DEMO_TEACHER_ACCOUNT.password);
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [supabaseModalOpen, setSupabaseModalOpen] = useState(false);

  const isLive = dataService.isLiveSupabase();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const profile =
        mode === 'login'
          ? await dataService.signInTeacher(email, password)
          : await dataService.signUpTeacher(email, password, fullName);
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
        DEMO_TEACHER_ACCOUNT.email,
        DEMO_TEACHER_ACCOUNT.password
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
              T1
            </div>
            <div>
              <div className="text-base font-bold text-[var(--atelier-ink)]">TOEIC Coach</div>
              <div className="atelier-kicker">Không gian học và dạy</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSupabaseModalOpen(true)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
              isLive
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>{isLive ? 'Supabase Live' : 'Demo Mode'}</span>
          </button>
        </div>

        <div className="atelier-panel p-4 sm:p-6 lg:p-7 space-y-5 min-w-0">
          <div>
            <p className="atelier-kicker mb-2">Cổng Giáo viên</p>
            <h1 className="atelier-display">
              {mode === 'login' ? 'Đăng nhập Giáo viên' : 'Tạo tài khoản Giáo viên'}
            </h1>
            <p className="mt-2 text-sm text-[var(--atelier-muted)]">
              {isLive
                ? 'Xác thực qua Supabase Auth để truy cập dữ liệu lớp 1-1 của bạn.'
                : 'Dùng tài khoản Demo có sẵn bên dưới để kiểm thử ngay Dashboard, Báo cáo & Link học sinh.'}
            </p>
          </div>

          {error ? (
            <div role="alert" className="atelier-dialog-question !border-[var(--atelier-danger)] !bg-[var(--atelier-danger-soft)] !text-[var(--atelier-danger)] text-sm font-medium">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' ? (
              <div>
                <label
                  htmlFor="teacher-full-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Họ và tên
                </label>
                <input
                  id="teacher-full-name"
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Cô Lan Anh"
                  className="atelier-field w-full px-3 py-2 text-base"
                />
              </div>
            ) : null}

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
                  autoComplete={mode === 'login' ? 'username' : 'email'}
                  spellCheck={false}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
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
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
                {loading
                  ? 'Đang xác thực...'
                  : mode === 'login'
                    ? 'Đăng nhập Cổng Giáo viên'
                    : 'Đăng ký tài khoản'}
              </span>
            </button>
          </form>

          {!isLive ? (
            <div className="p-3 rounded-xl bg-[var(--atelier-action-soft)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
                <span className="font-semibold text-[var(--atelier-action)] inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  Tài khoản Demo Giáo viên
                </span>
                <span className="text-[11px] font-mono text-[var(--atelier-action)] break-all">
                  {DEMO_TEACHER_ACCOUNT.email}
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
            <div className="text-center">
              <button
                type="button"
                onClick={() => setMode((m) => (m === 'login' ? 'signup' : 'login'))}
                className="atelier-link inline-flex items-center text-sm font-medium"
              >
                {mode === 'login' ? 'Chưa có tài khoản? Đăng ký mới' : 'Đã có tài khoản? Đăng nhập'}
              </button>
            </div>
          )}
        </div>

        <aside className="atelier-masthead flex flex-col justify-center gap-4 sm:p-6 lg:p-8" aria-label="Cổng Học sinh">
          <div>
            <p className="atelier-kicker">TOEIC Signal</p>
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
                className="atelier-button px-3 text-xs">Thi thử nhanh (DRILL-P5)</button>
            ) : null}
          </div>
        </aside>
      </div>

      <p className="mt-5 text-center text-xs text-[var(--atelier-muted)]">TOEIC Coach · Không gian luyện thi 1-1</p>

      <SupabaseSettingsModal
        open={supabaseModalOpen}
        onClose={() => setSupabaseModalOpen(false)}
        onConfigChanged={(msg) => {
          onNotify(msg);
          setError('');
        }}
      />
    </div>
  );
};
