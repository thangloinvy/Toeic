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
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-md w-full mx-auto mt-10 sm:mt-16 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-sm">
              T1
            </div>
            <div>
              <div className="text-base font-bold text-slate-900">TOEIC 1-1 CBT Coach</div>
              <div className="text-xs text-slate-500">Cổng Giáo viên & Quản lý Luyện thi</div>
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

        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {mode === 'login' ? 'Đăng nhập Giáo viên' : 'Tạo tài khoản Giáo viên'}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {isLive
                ? 'Xác thực qua Supabase Auth để truy cập dữ liệu lớp 1-1 của bạn.'
                : 'Dùng tài khoản Demo có sẵn bên dưới để kiểm thử ngay Dashboard, Báo cáo & Link học sinh.'}
            </p>
          </div>

          {error ? (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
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
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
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
            <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-blue-900 inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  Tài khoản Demo Giáo viên
                </span>
                <span className="text-[11px] font-mono text-blue-700">
                  {DEMO_TEACHER_ACCOUNT.email}
                </span>
              </div>
              <button
                type="button"
                onClick={handleQuickDemoLogin}
                disabled={loading}
                className="w-full py-2 text-xs font-semibold text-blue-700 bg-white border border-blue-300 rounded-lg hover:bg-blue-100 transition-colors"
              >
                Vào ngay Cổng Giáo viên (Demo)
              </button>
            </div>
          ) : (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setMode((m) => (m === 'login' ? 'signup' : 'login'))}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                {mode === 'login' ? 'Chưa có tài khoản? Đăng ký mới' : 'Đã có tài khoản? Đăng nhập'}
              </button>
            </div>
          )}
        </div>

        {/* Prominent Student Hub Entry Card */}
        <div className="bg-indigo-600 text-white rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="text-sm font-extrabold">Dành cho Học sinh tự học</div>
                <div className="text-xs text-indigo-100 mt-0.5 leading-relaxed">
                  Nhập mã PIN 4 số để xem toàn bộ bài tập, ôn Flashcard SRS &amp; chơi 3 game từ vựng.
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenStudentHub}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-indigo-950 bg-white hover:bg-indigo-50 rounded-xl transition-colors"
            >
              <span>Vào Cổng Học sinh</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {!isLive ? (
              <button
                type="button"
                onClick={() => onOpenStudentDemo('DRILL-P5')}
                className="px-3 py-2.5 text-xs font-semibold text-indigo-100 bg-white/10 hover:bg-white/20 rounded-xl transition-colors"
              >
                Thi thử nhanh (DRILL-P5)
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="text-center text-xs text-slate-400 py-4">
        Hỗ trợ đồng bộ Supabase PostgreSQL + Realtime & Sandbox cục bộ.
      </div>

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
