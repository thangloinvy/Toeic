import { ScoreSignal } from '../ui/ScoreSignal';
import React, { useEffect, useRef, useState } from 'react';
import { PortalRoleSelection } from './PortalRoleSelection';
import { ArrowRight, Database, Eye, EyeOff, GraduationCap, Lock, Mail, Sparkles, UserCheck } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { TeacherProfile } from '../../types';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { SplitAuthBackdrop } from '../ui/magic';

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
  const [roleChosen, setRoleChosen] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const movedView = useRef(false);
  useEffect(() => {
    if (!movedView.current) return;
    headingRef.current?.focus({ preventScroll: true });
  }, [roleChosen]);
  const changeView = (next: boolean) => {
    movedView.current = true;
    setRoleChosen(next);
  };
  const isLive = dataService.isLiveSupabase();
  const [email, setEmail] = useState(() => (isLive ? '' : DEMO_TEACHER_EMAIL_HINT));
  const [password, setPassword] = useState(() => (isLive ? '' : DEMO_TEACHER_PASSWORD_HINT));
  const [showPassword, setShowPassword] = useState(false);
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

  if (isLive && !roleChosen) {
    return <PortalRoleSelection onStudent={onOpenStudentHub} onTeacher={() => changeView(true)} headingRef={headingRef} />;
  }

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
          <div className="space-y-1.5">
            <Badge variant="secondary" className="bg-[var(--atelier-action-soft)] text-[var(--atelier-accent)] font-bold uppercase tracking-wider text-[10px]">
              Cổng Giáo viên
            </Badge>
            <h1 className="atelier-display" ref={headingRef} tabIndex={-1}>
              Đăng nhập Giáo viên
            </h1>
            {isLive && <button type="button" className="atelier-link text-sm font-semibold" disabled={loading}
              onClick={() => changeView(false)}>← Chọn lại vai trò</button>}
            <p className="text-sm text-[var(--atelier-muted)] leading-relaxed">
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

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label
                htmlFor="teacher-email"
                className="text-xs font-semibold text-slate-700"
              >
                Email
              </Label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <Input
                  id="teacher-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="giaovien@example.com"
                  className="atelier-field h-11 w-full bg-white pl-9 pr-3 text-base"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="teacher-password"
                className="text-xs font-semibold text-slate-700"
              >
                Mật khẩu
              </Label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <Input
                  id="teacher-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="atelier-field h-11 w-full bg-white pl-9 pr-11 text-base"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-[var(--atelier-inset)] hover:text-slate-900 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="atelier-button w-full h-11 text-sm font-semibold bg-[var(--atelier-action)] hover:bg-[var(--atelier-action-hover)] text-white"
            >
              <UserCheck className="w-4 h-4" />
              <span>
                {loading ? 'Đang xác thực...' : 'Đăng nhập Cổng Giáo viên'}
              </span>
            </Button>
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
              <Button
                type="button"
                variant="outline"
                onClick={handleQuickDemoLogin}
                disabled={loading}
                className="w-full h-10 bg-white border-[var(--atelier-rule)] hover:bg-[var(--atelier-inset)] text-sm font-semibold"
              >
                Vào ngay Cổng Giáo viên (Demo)
              </Button>
            </div>
          ) : (
            <p className="text-center text-xs text-[var(--atelier-muted)]">
              Cổng Giáo viên chỉ dành cho chủ sở hữu hệ thống.
            </p>
          )}
        </div>

        <SplitAuthBackdrop
          kicker="Fluency Coach"
          headline="Học có lộ trình."
          description="Mở bài được giao, ôn từ đến hạn và xem phản hồi của giáo viên trong một nơi."
          highlights={['Hộp thư 1-chạm', 'Phân tích ETS 10–990', 'Cảnh báo nhịp học']}
          footer={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenStudentHub}
                data-variant="accent"
                className="atelier-button inline-flex items-center justify-center gap-2 px-4 text-sm"
              >
                <GraduationCap aria-hidden="true" className="size-4" />
                Vào Cổng Học sinh
                <ArrowRight aria-hidden="true" className="size-4" />
              </button>
              {!isLive ? (
                <button
                  type="button"
                  onClick={() => onOpenStudentDemo('DRILL-P5')}
                  data-variant="inverse"
                  className="atelier-button px-3.5 text-xs"
                >
                  Trải nghiệm bài mẫu
                </button>
              ) : null}
            </div>
          }
        >
          <div className="atelier-signal--entry">
            <ScoreSignal />
          </div>
        </SplitAuthBackdrop>
      </div>

      <p className="mt-5 text-center text-xs text-[var(--atelier-muted)]">Fluency Coach · Không gian dạy &amp; học tiếng Anh đa mục tiêu</p>
    </div>
  );
};
