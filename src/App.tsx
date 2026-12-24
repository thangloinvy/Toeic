import { Suspense, useCallback, useEffect, useState } from 'react';
import { StudentErrorBoundary } from './components/student/StudentErrorBoundary';
import { PortalShellSkeleton } from './components/ui/Skeleton';
import { ToastContainer, ToastItem } from './components/ui/Toast';
import type { RecentExamReceipt, RecentExamReview } from './components/student/examResultReview';
import type { TeacherProfile } from './types';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { navigateToPath, parseCurrentRoute } from './utils/routing';
import {
  getSavedStudentSessionSync,
  hasActiveStudentSession,
  subscribeStudentSession,
} from './utils/studentSessionStorage';

const NotFoundPage = lazyWithRetry(
  () => import('./components/mascots/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
  'NotFoundPage',
);
const TeacherLogin = lazyWithRetry(
  () => import('./components/teacher/TeacherLogin').then((m) => ({ default: m.TeacherLogin })),
  'TeacherLogin',
);
const TeacherShell = lazyWithRetry(
  () => import('./components/teacher/TeacherShell').then((m) => ({ default: m.TeacherShell })),
  'TeacherShell',
);
const StudentHub = lazyWithRetry(
  () => import('./components/student/StudentEntry').then((m) => ({ default: m.StudentEntry })),
  'StudentHub',
);
const StudentHubWorkspace = lazyWithRetry(
  () => import('./components/student/StudentHub').then((m) => ({ default: m.StudentHub })),
  'StudentHubWorkspace',
);
const StudentExamPortal = lazyWithRetry(
  () =>
    import('./components/student/StudentExamPortal').then((m) => ({
      default: m.StudentExamPortal,
    })),
  'StudentExamPortal',
);
const StudentVocabPortal = lazyWithRetry(
  () =>
    import('./components/student/StudentVocabPortal').then((m) => ({
      default: m.StudentVocabPortal,
    })),
  'StudentVocabPortal',
);

export function App() {
  const [route, setRoute] = useState(() => parseCurrentRoute());
  const [teacher, setTeacher] = useState<TeacherProfile | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(() => parseCurrentRoute().portal === 'teacher');
  // Đồng bộ tức thì phiên Học sinh ngay từ Frame 0 để chuyển trang / F5 không bị văng về Login
  const [studentSession, setStudentSession] = useState(() =>
    getSavedStudentSessionSync()
  );
  const [recentExam, setRecentExam] = useState<{ receipt: RecentExamReceipt; review: RecentExamReview | null } | null>(null);
  const [reviewingRecent, setReviewingRecent] = useState(false);
  const scopedExam = hasActiveStudentSession(studentSession) &&
    recentExam?.receipt.studentId === studentSession?.studentId ? recentExam : null;
  const scopedReview = reviewingRecent && route.portal === 'student' &&
    scopedExam?.review?.payload.assignment.code === route.assignmentCode ? scopedExam.review : null;
  useEffect(() => {
    if (recentExam && !scopedExam) {
      setRecentExam(null);
      setReviewingRecent(false);
    }
  }, [recentExam, scopedExam]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((message: string, type: ToastItem['type'] = 'success') => {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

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

  const isTeacherPortal = route.portal === 'teacher';

  useEffect(() => {
    if (!isTeacherPortal) {
      setCheckingAuth(false);
      return;
    }

    let cancelled = false;
    let unsubscribeAuth: (() => void) | undefined;
    setCheckingAuth(true);

    void Promise.all([
      import('./services/dataService'),
      import('./services/supabaseClient'),
    ]).then(([{ dataService }, { getSupabaseClient }]) => {
      if (cancelled) return;

      void dataService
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
          email: user.email ?? 'teacher@fluencycoach.local',
          name:
            (user.user_metadata?.full_name as string | undefined) ||
            user.email ||
            'Giáo viên TOEIC',
          mode: 'supabase',
        });
      });
      unsubscribeAuth = () => authSub?.data?.subscription?.unsubscribe();
    });

    return () => {
      cancelled = true;
      unsubscribeAuth?.();
    };
  }, [isTeacherPortal]);

  const handleOpenStudentPortal = (code: string) => {
    setReviewingRecent(false);
    if (!code) {
      navigateToPath('/exam');
      return;
    }
    navigateToPath(`/exam/${encodeURIComponent(code)}`);
  };

  const handleOpenStudentVocab = (studentId?: string | null) => {
    const targetStuId = studentId ?? route.studentId ?? studentSession?.studentId ?? null;
    const base = targetStuId ? `/vocab/${encodeURIComponent(targetStuId)}` : '/vocab';
    navigateToPath(base);
  };

  const handleOpenStudentHub = () => {
    setReviewingRecent(false);
    navigateToPath('/student');
  };

  const handleGoTeacherPortal = () => {
    navigateToPath('/');
    void import('./services/dataService')
      .then(({ dataService }) => dataService.getCurrentTeacher())
      .then(setTeacher);
  };

  const hasSavedStudentForHub =
    route.portal === 'student_hub' &&
    hasActiveStudentSession(studentSession) &&
    !route.quickToken;
  // Latch direct Workspace mount per entry into student_hub so signing in from
  // StudentEntry does not unmount/remount StudentHub and double-fire login RPCs.
  const [prevPortal, setPrevPortal] = useState(route.portal);
  const [directStudentHub, setDirectStudentHub] = useState(() => hasSavedStudentForHub);
  if (prevPortal !== route.portal) {
    setPrevPortal(route.portal);
    setDirectStudentHub(hasSavedStudentForHub);
  } else if (directStudentHub && !hasSavedStudentForHub) {
    setDirectStudentHub(false);
  }

  return (
    <>
      <Suspense
        fallback={
          directStudentHub ? (
            <div className="min-h-screen bg-[var(--fc-explore-canvas)]" />
          ) : (
            <PortalShellSkeleton />
          )
        }
      >
        {route.portal === 'not_found' ? (
          <NotFoundPage />
        ) : route.portal === 'student_hub' ? (
          <StudentErrorBoundary
            scope="Cổng Tự Học Học Sinh"
            onGoHome={() => handleOpenStudentHub()}
          >
            {directStudentHub ? (
              <StudentHubWorkspace
                studentId={route.studentId}
                bookId={route.bookId}
                recentExamReceipt={scopedExam?.receipt}
                onReviewRecentExam={scopedExam?.review ? () => {
                  if (!scopedExam.review) return;
                  setReviewingRecent(true);
                  navigateToPath('/exam/' + encodeURIComponent(scopedExam.review.payload.assignment.code));
                } : undefined}
                onOpenExam={handleOpenStudentPortal}
                onGoToTeacherPortal={handleGoTeacherPortal}
                onNotify={notify}
              />
            ) : (
              <StudentHub
                studentId={route.studentId}
                bookId={route.bookId}
                quickToken={route.quickToken}
                recentExamReceipt={scopedExam?.receipt}
                onReviewRecentExam={scopedExam?.review ? () => {
                  if (!scopedExam.review) return;
                  setReviewingRecent(true);
                  navigateToPath('/exam/' + encodeURIComponent(scopedExam.review.payload.assignment.code));
                } : undefined}
                onOpenExam={handleOpenStudentPortal}
                onGoToTeacherPortal={handleGoTeacherPortal}
                onNotify={notify}
              />
            )}
          </StudentErrorBoundary>
        ) : route.portal === 'student_vocab' ? (
          <StudentErrorBoundary
            scope="Kho Từ Vựng SRS"
            onGoHome={() => handleOpenStudentHub()}
          >
            <StudentVocabPortal
              studentId={route.studentId ?? studentSession?.studentId ?? null}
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
              key={scopedReview ? scopedReview.result.submission_id : "exam"}
              recentReview={scopedReview}
              onReturnAfterSubmission={(receipt, review) => {
                setRecentExam({ receipt, review });
                handleOpenStudentHub();
              }}
              onGoToTeacherPortal={handleGoTeacherPortal}
              onGoToStudentHub={() => handleOpenStudentHub()}
              onGoToVocabPortal={handleOpenStudentVocab}
              onSelectAssignmentCode={(code) => handleOpenStudentPortal(code)}
              onNotify={notify}
            />
          </StudentErrorBoundary>
        ) : checkingAuth ? (
          <PortalShellSkeleton label="Đang khởi tạo Fluency Coach..." />
        ) : teacher ? (
          <TeacherShell
            key={teacher.id}
            teacher={teacher}
            onSignOut={() => {
              void import('./services/dataService')
                .then(({ dataService }) => dataService.signOutTeacher())
                .then(() => {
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
