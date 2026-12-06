import { Suspense, lazy, useEffect, useState } from 'react';
import { StudentErrorBoundary } from './components/student/StudentErrorBoundary';
import { TeacherLogin } from './components/teacher/TeacherLogin';
import { ToastContainer, ToastItem } from './components/ui/Toast';
import { dataService } from './services/dataService';
import { makeId } from './services/demoStore';
import { TeacherProfile } from './types';
import { navigateToPath, parseCurrentRoute } from './utils/routing';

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
    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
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
    return () => {
      cancelled = true;
    };
  }, []);

  const handleOpenStudentPortal = (code: string, options?: { preview?: boolean }) => {
    if (!code) {
      navigateToPath('/exam');
      return;
    }
    navigateToPath(`/exam/${code}${options?.preview ? '?mode=preview' : ''}`);
  };

  const handleOpenStudentVocab = (studentId?: string | null) => {
    navigateToPath(studentId ? `/vocab/${studentId}` : '/vocab');
  };

  const handleOpenStudentHub = () => {
    navigateToPath('/student');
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
            onGoHome={handleGoTeacherPortal}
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
            onGoHome={handleGoTeacherPortal}
          >
            <StudentVocabPortal
              studentId={route.studentId}
              isPreviewMode={route.isPreview}
              onGoToExamPortal={() => handleOpenStudentPortal('')}
              onGoToTeacherPortal={handleGoTeacherPortal}
              onNotify={notify}
            />
          </StudentErrorBoundary>
        ) : route.portal === 'student' ? (
          <StudentErrorBoundary
            scope="Cổng Làm Bài Thi"
            onGoHome={handleGoTeacherPortal}
          >
            <StudentExamPortal
              assignmentCode={route.assignmentCode}
              isPreviewMode={route.isPreview}
              onGoToTeacherPortal={handleGoTeacherPortal}
              onGoToStudentHub={handleOpenStudentHub}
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
            onOpenStudentHub={handleOpenStudentHub}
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
