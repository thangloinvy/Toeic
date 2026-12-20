export type StudentExploreSurface = 'night' | 'light';

export interface StudentDisplayPrefs {
  reduceMotion: boolean;
  exploreSurface: StudentExploreSurface;
}

const REDUCE_MOTION_STORAGE_KEY = 'fc_student_reduce_motion_v1';
const EXPLORE_SURFACE_STORAGE_KEY = 'fc_student_explore_surface_v1';
const CHANGE_EVENT = 'fc-student-display-prefs-changed';

export const DEFAULT_STUDENT_DISPLAY_PREFS: StudentDisplayPrefs = {
  reduceMotion: false,
  exploreSurface: 'night',
};

export function loadStudentDisplayPrefs(): StudentDisplayPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_STUDENT_DISPLAY_PREFS };
  try {
    const rawReduce = window.localStorage.getItem(REDUCE_MOTION_STORAGE_KEY);
    const rawSurface = window.localStorage.getItem(EXPLORE_SURFACE_STORAGE_KEY);
    return {
      reduceMotion: rawReduce === '1' || rawReduce === 'true',
      exploreSurface: rawSurface === 'light' ? 'light' : 'night',
    };
  } catch {
    return { ...DEFAULT_STUDENT_DISPLAY_PREFS };
  }
}

export function applyStudentDisplayPrefsToDocument(prefs: StudentDisplayPrefs): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('fc-reduce-motion', Boolean(prefs.reduceMotion));
  root.classList.toggle('fc-explore-light', prefs.exploreSurface === 'light');
}

export function saveStudentDisplayPrefs(
  patch: Partial<StudentDisplayPrefs>
): StudentDisplayPrefs {
  const next: StudentDisplayPrefs = {
    ...loadStudentDisplayPrefs(),
    ...patch,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, next.reduceMotion ? '1' : '0');
      window.localStorage.setItem(EXPLORE_SURFACE_STORAGE_KEY, next.exploreSurface);
    } catch {
      // ignore storage quota / privacy mode errors
    }
    applyStudentDisplayPrefsToDocument(next);
    window.dispatchEvent(
      new CustomEvent<StudentDisplayPrefs>(CHANGE_EVENT, { detail: next })
    );
  }
  return next;
}

export function subscribeStudentDisplayPrefs(
  listener: (prefs: StudentDisplayPrefs) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<StudentDisplayPrefs>).detail;
    listener(detail ?? loadStudentDisplayPrefs());
  };
  window.addEventListener(CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener(CHANGE_EVENT, handler);
  };
}

export function shouldReduceMotion(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('fc-reduce-motion')) {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}
