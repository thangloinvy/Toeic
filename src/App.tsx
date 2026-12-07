import { Suspense, lazy, useEffect, useState } from 'react';
import { StudentErrorBoundary } from './components/student/StudentErrorBoundary';
import { TeacherLogin } from './components/teacher/TeacherLogin';
import { ToastContainer, ToastItem } from './components/ui/Toast';
import { dataService } from './services/dataService';
import { getSupabaseClient } from './services/supabaseClient';
import { makeId } from './services/demoStore';
import { TeacherProfile } from './types';
import { navigateToPath, parseCurrentRoute } from './utils/routing';
import {
  getSavedStudentSessionSync,
  subscribeStudentSession,
} from './utils/studentSessionStorage';

const TeacherShell = lazy(() =>
  import('./components/teacher/TeacherShell').then((m) => ({
    default: m.TeacherShell,
  }))
);
const StudentHub = lazy(() =>
  import('./components/student/StudentHub').then((m) => ({
    default: m.StudentHub,
  }))
);
const StudentExamPortal = lazy(() =>
  import('./components/student/StudentExamPortal').then((m) => ({
    default: m.StudentExamPortal,
  }))
);
const StudentVocabPortal = lazy(() =>
  import('./components/student/StudentVocabPortal').then((m) => ({
    default: m.StudentVocabPortal,
  }))
);

const PortalLoadingFallback = () => (
  <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-sm text-slate-600">
    <div className="w-8 h-8 rounded-full border-3 border-indigo-200 border-t-indigo-600 animate-spin" />
    <span>Đang tải giao diện học tập...</span>
  </div>
);

export function App() {
  const [route, setRoute] = useState(() => parseCurrentRoute());
  const [teacher, setTeacher] = useState<TeacherProfile | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  // Đồng bộ tức thì phiên Học sinh ngay từ Frame 0 để chuyển trang / F5 không bị văng về Login
  const [studentSession, setStudentSession] = useState(() =>
    getSavedStudentSessionSync()
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = (message: string, type: ToastItem['type'] = 'success') => {
    const id = makeId('toast');
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  useEffect(() => {
    const onRouteChange = () => {
      setRoute(parseCurrentRoute());
    };
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);
    const unsubStudent = subscribeStudentSession(setStudentSession);
    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
      unsubStudent();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    dataService
      .getCurrentTeacher()
      .then((profile) => {
        if (!cancelled) setTeacher(profile);
      })
      .finally(() => {
        if (!cancelled) setCheckingAuth(false);
      });

    // Chặn tuyệt đối Supabase onAuthStateChange (INITIAL_SESSION/SIGNED_OUT/TOKEN_REFRESHED)
    // chỉ được chạm state teacherUser, TUYỆT ĐỐI KHÔNG xóa phiên Học sinh dùng PIN!
    const sb = dataService.isLiveSupabase() ? getSupabaseClient() : null;
    const authSub = sb?.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        setTeacher(null);
        return;
      }
      const user = session.user;
      setTeacher({
        id: user.id,
        email: user.email ?? 'teacher@supabase',
        name:
          (user.user_metadata?.full_name as string | undefined) ||
          user.email ||
          'Giáo viên TOEIC',
        mode: 'supabase',
      });
    });

    return () => {
      cancelled = true;
      authSub?.data?.subscription?.unsubscribe();
    };
  }, []);

  const handleOpenStudentPortal = (
    code: string,
    options?: { preview?: boolean; studentId?: string | null }
  ) => {
    const isPreview = options?.preview ?? route.isPreview;
    const sid = options?.studentId ?? route.studentId ?? null;
    const qp: string[] = [];
    if (isPreview) qp.push('mode=preview');
    if (isPreview && sid) qp.push(`studentId=${encodeURIComponent(sid)}`);
    const suffix = qp.length > 0 ? `?${qp.join('&')}` : '';
    if (!code) {
      navigateToPath(`/exam${suffix}`);
      return;
    }
    navigateToPath(`/exam/${encodeURIComponent(code)}${suffix}`);
  };

  const handleOpenStudentVocab = (
    studentId?: string | null,
    options?: { preview?: boolean }
  ) => {
    const isPreview = options?.preview ?? route.isPreview;
    const targetStuId = studentId ?? route.studentId ?? studentSession?.studentId ?? null;
    const base = targetStuId ? `/vocab/${encodeURIComponent(targetStuId)}` : '/vocab';
    navigateToPath(isPreview ? `${base}?mode=preview` : base);
  };

  const handleOpenStudentHub = (options?: {
    preview?: boolean;
    studentId?: string | null;
  }) => {
    const isPreview = options?.preview ?? route.isPreview;
    const sid = options?.studentId ?? route.studentId ?? null;
    const qp: string[] = [];
    if (isPreview) qp.push('mode=preview');
    if (isPreview && sid) qp.push(`studentId=${encodeURIComponent(sid)}`);
    const suffix = qp.length > 0 ? `?${qp.join('&')}` : '';
    navigateToPath(`/student${suffix}`);
  };

  const handleGoTeacherPortal = () => {
    navigateToPath('/');
    void dataService.getCurrentTeacher().then(setTeacher);
  };

  return (
    <>
      <Suspense fallback={<PortalLoadingFallback />}>
        {route.portal === 'student_hub' ? (
          <StudentErrorBoundary
            scope="Cổng Tự Học Học Sinh"
            onGoHome={() => handleOpenStudentHub()}
          >
            <StudentHub
              studentId={route.studentId}
              bookId={route.bookId}
              isPreviewMode={route.isPreview}
              onOpenExam={handleOpenStudentPortal}
              onGoToTeacherPortal={handleGoTeacherPortal}
              onNotify={notify}
            />
          </StudentErrorBoundary>
        ) : route.portal === 'student_vocab' ? (
          <StudentErrorBoundary
            scope="Kho Từ Vựng SRS"
            onGoHome={() => handleOpenStudentHub()}
          >
            <StudentVocabPortal
              studentId={route.studentId ?? studentSession?.studentId ?? null}
              isPreviewMode={route.isPreview}
              onGoToExamPortal={() => handleOpenStudentPortal('')}
              onGoToStudentHub={() => handleOpenStudentHub()}
              onGoToTeacherPortal={handleGoTeacherPortal}
              onNotify={notify}
            />
          </StudentErrorBoundary>
        ) : route.portal === 'student' ? (
          <StudentErrorBoundary
            scope="Cổng Làm Bài Thi"
            onGoHome={() => handleOpenStudentHub()}
          >
            <StudentExamPortal
              assignmentCode={route.assignmentCode}
              isPreviewMode={route.isPreview}
              onGoToTeacherPortal={handleGoTeacherPortal}
              onGoToStudentHub={() => handleOpenStudentHub()}
              onGoToVocabPortal={handleOpenStudentVocab}
              onSelectAssignmentCode={(code) => handleOpenStudentPortal(code)}
              onNotify={notify}
            />
          </StudentErrorBoundary>
        ) : checkingAuth ? (
          <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
            Đang khởi tạo hệ thống TOEIC 1-1 Coach...
          </div>
        ) : teacher ? (
          <TeacherShell
            teacher={teacher}
            onSignOut={() => {
              void dataService.signOutTeacher().then(() => {
                setTeacher(null);
                notify('Đã đăng xuất khỏi Cổng Giáo viên.', 'info');
              });
            }}
            onOpenStudentLink={handleOpenStudentPortal}
            onNotify={notify}
          />
        ) : (
          <TeacherLogin
            onLoginSuccess={(profile) => {
              setTeacher(profile);
              notify(`Xin chào ${profile.name}!`);
            }}
            onOpenStudentHub={() => handleOpenStudentHub()}
            onOpenStudentDemo={handleOpenStudentPortal}
            onNotify={(m) => notify(m, 'info')}
          />
        )}
      </Suspense>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}

export default App;
