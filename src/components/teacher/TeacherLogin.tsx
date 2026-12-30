import { ScoreSignal } from '../ui/ScoreSignal';
import React, { useEffect, useRef, useState } from 'react';
import { PortalRoleSelection } from './PortalRoleSelection';
import { ArrowRight, Database, Eye, EyeOff, GraduationCap, Lock, Mail, Sparkles, UserCheck } from 'lucide-react';
import { teacherAuthDomain } from '../../services/domains/teacherAuthDomain';
import { isLiveSupabaseMode } from '../../services/supabaseClient';
import { TeacherProfile } from '../../types';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { SplitAuthBackdrop } from '../ui/magic';
import '../ui/authFocus.css';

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
  const isLive = isLiveSupabaseMode();
  const [email, setEmail] = useState(() => (isLive ? '' : DEMO_TEACHER_EMAIL_HINT));
  const [password, setPassword] = useState(() => (isLive ? '' : DEMO_TEACHER_PASSWORD_HINT));
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const loginPending = useRef(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginPending.current) return;
    loginPending.current = true;
    setError('');
    setLoading(true);
    try {
      const profile = await teacherAuthDomain.signInTeacher(email, password);
      onLoginSuccess(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      loginPending.current = false;
      setLoading(false);
    }
  };

  const handleQuickDemoLogin = async () => {
    setError('');
    setLoading(true);
    try {
      const profile = await teacherAuthDomain.signInTeacher(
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
    <div className={`fc-entry flex flex-col justify-between pb-4${isLive ? ' fc-auth-focus fc-auth-focus--teacher' : ''}`}>
      <div className={`fc-entry-grid w-full${isLive ? ' fc-auth-focus__grid' : ''}`}>
        <div className={`fc-entry-brand${isLive ? ' fc-auth-focus__brand' : ''}`}>
          <div className="flex items-center gap-2.5">
            <img src="/icons/fluency-wordmark.webp?v=20261218" width={610} height={440} alt="Fluency Coach" className="h-[3.6rem] w-auto shrink-0 object-contain" />
          </div>

          {!isLive ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border bg-white text-fc-muted border-[var(--fc-ui-divider)]">
              <Database className="w-3.5 h-3.5" />
              <span>Demo Mode</span>
            </span>
          ) : null}
        </div>

        {isLive && <aside className="fc-auth-focus__note fc-auth-focus__note--left" aria-hidden="true"><img src="/auth-design/teacher-imgIconPenTool.svg" alt="" width="44" height="44"/><p>Chào thầy cô.</p></aside>}
        <div className={`fc-panel p-4 sm:p-6 lg:p-7 space-y-5 min-w-0${isLive ? ' fc-auth-focus__card' : ''}`}>
          <div className="space-y-1.5">
            <Badge variant="secondary" className="bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] font-bold uppercase tracking-wider text-[10px]">
              Cổng Giáo viên
            </Badge>
            <h1 className="fc-display" ref={headingRef} tabIndex={-1}>
              Đăng nhập Giáo viên
            </h1>
            {isLive && <button type="button" className="fc-link text-sm font-semibold" disabled={loading}
              onClick={() => changeView(false)}>← Chọn lại vai trò</button>}
            <p className="text-sm text-[var(--fc-ui-muted)] leading-relaxed">
              {isLive
                ? 'Đăng nhập để truy cập không gian giảng dạy, giao bài và theo dõi học viên 1-1 của bạn.'
                : 'Dùng tài khoản Demo có sẵn bên dưới để kiểm thử ngay Dashboard, Báo cáo & Link học sinh.'}
            </p>
          </div>

          {error ? (
            <div role="alert" className="fc-dialog-question !border-[var(--fc-study-error)] !bg-[var(--fc-study-error-bg)] !text-[var(--fc-study-error)] text-sm font-medium">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label
                htmlFor="teacher-email"
                className="text-xs font-semibold text-fc-text"
              >
                Email
              </Label>
              <div className="relative">
                <Mail className="w-4 h-4 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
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
                  className="fc-field fc-auth-focus__input w-full bg-white pl-9 pr-3 text-base"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="teacher-password"
                className="text-xs font-semibold text-fc-text"
              >
                Mật khẩu
              </Label>
              <div className="relative">
                <Lock className="w-4 h-4 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <Input
                  id="teacher-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="fc-field fc-auth-focus__input w-full bg-white pl-9 pr-20 text-base"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="fc-auth-focus__visibility absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center rounded-lg text-[var(--fc-study-primary)] hover:bg-[var(--fc-ui-workspace)] transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}<span>{showPassword ? 'Ẩn' : 'Hiện'}</span>
                </button>
              </div>
            </div>

            <Button
              type="submit"
              data-variant="primary"
              disabled={loading}
              aria-busy={loading}
              className="fc-button w-full h-11 text-sm font-semibold bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white"
            >
              <UserCheck className="w-4 h-4" />
              <span>
                {loading ? 'Đang xác thực...' : 'Đăng nhập Cổng Giáo viên'}
              </span>
            </Button>
          </form>

          {!isLive ? (
            <div className="p-3.5 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
                <span className="font-semibold text-[var(--fc-ui-text)] inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                  Tài khoản Demo Giáo viên
                </span>
                <span className="text-[11px] font-mono text-[var(--fc-ui-muted)] break-all">
                  {DEMO_TEACHER_EMAIL_HINT}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={handleQuickDemoLogin}
                disabled={loading}
                className="w-full h-10 bg-white border-[var(--fc-ui-divider)] hover:bg-[var(--fc-ui-workspace)] text-sm font-semibold"
              >
                Vào ngay Cổng Giáo viên (Demo)
              </Button>
            </div>
          ) : (
            <p className="text-center text-xs text-[var(--fc-ui-muted)]">
              Cổng Giáo viên chỉ dành cho chủ sở hữu hệ thống.
            </p>
          )}
        </div>

        {isLive ? <aside className="fc-auth-focus__note fc-auth-focus__note--right"><img src="/auth-design/teacher-imgIconMessageSquare.svg" alt="" width="44" height="44"/><p>Nếu không vào được lớp, hãy kiểm tra lại địa chỉ email đã đăng ký.</p></aside> : <SplitAuthBackdrop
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
                className="fc-button inline-flex items-center justify-center gap-2 px-4 text-sm"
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
                  className="fc-button px-3.5 text-xs"
                >
                  Trải nghiệm bài mẫu
                </button>
              ) : null}
            </div>
          }
        >
          <div className="fc-signal--entry">
            <ScoreSignal />
          </div>
        </SplitAuthBackdrop>}
      </div>

      <p className={`mt-5 text-center text-xs ${isLive ? 'fc-auth-focus__footer' : 'text-[var(--fc-ui-muted)]'}`}>Fluency Coach · Không gian dạy &amp; học tiếng Anh đa mục tiêu</p>
    </div>
  );
};
