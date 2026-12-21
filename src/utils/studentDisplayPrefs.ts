export type StudentExploreSurface = 'night' | 'light';
export type StudentFontScale = 'sm' | 'md' | 'lg' | 'xl';

export interface StudentDisplayPrefs {
  reduceMotion: boolean;
  exploreSurface: StudentExploreSurface;
  hideIllustrations: boolean;
  splitRatioPct: number;
}

const REDUCE_MOTION_STORAGE_KEY = 'fc_student_reduce_motion_v1';
const EXPLORE_SURFACE_STORAGE_KEY = 'fc_student_explore_surface_v1';
const HIDE_IMAGES_STORAGE_KEY = 'fc_reading_hide_images_v1';
const SPLIT_RATIO_STORAGE_KEY = 'fc_reading_split_ratio_v1';
const FONT_SCALE_STORAGE_KEY = 'student_portal_font_scale';
const FONT_SCALE_EVENT = 'student-font-scale-changed';
const CHANGE_EVENT = 'fc-student-display-prefs-changed';

export const DEFAULT_STUDENT_DISPLAY_PREFS: StudentDisplayPrefs = {
  reduceMotion: false,
  exploreSurface: 'night',
  hideIllustrations: false,
  splitRatioPct: 54,
};

export function clampReadingSplitRatio(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_STUDENT_DISPLAY_PREFS.splitRatioPct;
  return Math.max(36, Math.min(68, Math.round(raw)));
}

export function loadStudentDisplayPrefs(): StudentDisplayPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_STUDENT_DISPLAY_PREFS };
  try {
    const rawReduce = window.localStorage.getItem(REDUCE_MOTION_STORAGE_KEY);
    const rawSurface = window.localStorage.getItem(EXPLORE_SURFACE_STORAGE_KEY);
    const rawHide = window.localStorage.getItem(HIDE_IMAGES_STORAGE_KEY);
    const rawRatio = window.localStorage.getItem(SPLIT_RATIO_STORAGE_KEY);
    const parsedRatio = rawRatio !== null ? Number(rawRatio) : NaN;
    return {
      reduceMotion: rawReduce === '1' || rawReduce === 'true',
      exploreSurface: rawSurface === 'light' ? 'light' : 'night',
      hideIllustrations: rawHide === '1' || rawHide === 'true',
      splitRatioPct: clampReadingSplitRatio(parsedRatio),
    };
  } catch {
    return { ...DEFAULT_STUDENT_DISPLAY_PREFS };
  }
}

export function applyStudentDisplayPrefsToDocument(prefs: Pick<StudentDisplayPrefs, 'reduceMotion' | 'exploreSurface'>): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('fc-reduce-motion', Boolean(prefs.reduceMotion));
  root.classList.toggle('fc-explore-light', prefs.exploreSurface === 'light');
}

export function saveStudentDisplayPrefs(
  patch: Partial<StudentDisplayPrefs>
): StudentDisplayPrefs {
  const prev = loadStudentDisplayPrefs();
  const next: StudentDisplayPrefs = {
    ...prev,
    ...patch,
    splitRatioPct:
      patch.splitRatioPct !== undefined
        ? clampReadingSplitRatio(patch.splitRatioPct)
        : prev.splitRatioPct,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, next.reduceMotion ? '1' : '0');
      window.localStorage.setItem(EXPLORE_SURFACE_STORAGE_KEY, next.exploreSurface);
      window.localStorage.setItem(HIDE_IMAGES_STORAGE_KEY, next.hideIllustrations ? '1' : '0');
      window.localStorage.setItem(SPLIT_RATIO_STORAGE_KEY, String(next.splitRatioPct));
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

export function resetStudentDisplayAndReadingPrefs(): StudentDisplayPrefs {
  const reset = saveStudentDisplayPrefs({ ...DEFAULT_STUDENT_DISPLAY_PREFS });
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FONT_SCALE_STORAGE_KEY, 'md');
    } catch {
      // ignore
    }
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      for (const s of ['sm', 'md', 'lg', 'xl'] as const) {
        root.classList.remove(`student-scale-${s}`);
      }
      root.classList.add('student-scale-md');
    }
    window.dispatchEvent(new CustomEvent<StudentFontScale>(FONT_SCALE_EVENT, { detail: 'md' }));
  }
  return reset;
}

export function getActiveStudentFontScale(): StudentFontScale {
  if (typeof window === 'undefined') return 'md';
  try {
    const saved = window.localStorage.getItem(FONT_SCALE_STORAGE_KEY);
    if (saved === 'sm' || saved === 'md' || saved === 'lg' || saved === 'xl') {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'md';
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

export interface StudentSettingsSnapshot {
  prefs: StudentDisplayPrefs;
  fontScale: StudentFontScale;
}

export type StudentSettingsPersistResult =
  | { ok: true; snapshot: StudentSettingsSnapshot }
  | { ok: false; error: string };

export const DEFAULT_STUDENT_SETTINGS_SNAPSHOT: StudentSettingsSnapshot = {
  prefs: DEFAULT_STUDENT_DISPLAY_PREFS,
  fontScale: 'md',
};

export function loadStudentSettingsSnapshot(): StudentSettingsSnapshot {
  return {
    prefs: loadStudentDisplayPrefs(),
    fontScale: getActiveStudentFontScale(),
  };
}

export function countStudentSettingsChanges(
  draft: StudentSettingsSnapshot,
  saved: StudentSettingsSnapshot
): number {
  let count = 0;
  if (draft.prefs.reduceMotion !== saved.prefs.reduceMotion) count += 1;
  if (draft.prefs.exploreSurface !== saved.prefs.exploreSurface) count += 1;
  if (draft.prefs.hideIllustrations !== saved.prefs.hideIllustrations) count += 1;
  if (
    clampReadingSplitRatio(draft.prefs.splitRatioPct) !==
    clampReadingSplitRatio(saved.prefs.splitRatioPct)
  ) {
    count += 1;
  }
  if (draft.fontScale !== saved.fontScale) count += 1;
  return count;
}

export function areStudentSettingsEqual(
  a: StudentSettingsSnapshot,
  b: StudentSettingsSnapshot
): boolean {
  return countStudentSettingsChanges(a, b) === 0;
}

export function applyStudentFontScaleClass(fontScale: StudentFontScale): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const s of ['sm', 'md', 'lg', 'xl'] as const) {
    root.classList.remove(`student-scale-${s}`);
  }
  root.classList.add(`student-scale-${fontScale}`);
}

export function persistStudentSettingsSnapshot(
  snapshot: StudentSettingsSnapshot
): StudentSettingsPersistResult {
  const normalized: StudentSettingsSnapshot = {
    prefs: {
      reduceMotion: Boolean(snapshot.prefs.reduceMotion),
      exploreSurface: snapshot.prefs.exploreSurface === 'light' ? 'light' : 'night',
      hideIllustrations: Boolean(snapshot.prefs.hideIllustrations),
      splitRatioPct: clampReadingSplitRatio(snapshot.prefs.splitRatioPct),
    },
    fontScale: snapshot.fontScale,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        REDUCE_MOTION_STORAGE_KEY,
        normalized.prefs.reduceMotion ? '1' : '0'
      );
      window.localStorage.setItem(
        EXPLORE_SURFACE_STORAGE_KEY,
        normalized.prefs.exploreSurface
      );
      window.localStorage.setItem(
        HIDE_IMAGES_STORAGE_KEY,
        normalized.prefs.hideIllustrations ? '1' : '0'
      );
      window.localStorage.setItem(
        SPLIT_RATIO_STORAGE_KEY,
        String(normalized.prefs.splitRatioPct)
      );
      window.localStorage.setItem(FONT_SCALE_STORAGE_KEY, normalized.fontScale);
    } catch {
      return {
        ok: false,
        error:
          'Chưa lưu được thay đổi cài đặt. Các lựa chọn trên màn hình vẫn được giữ nguyên.',
      };
    }
    applyStudentDisplayPrefsToDocument(normalized.prefs);
    applyStudentFontScaleClass(normalized.fontScale);
    window.dispatchEvent(
      new CustomEvent<StudentDisplayPrefs>(CHANGE_EVENT, { detail: normalized.prefs })
    );
    window.dispatchEvent(
      new CustomEvent<StudentFontScale>(FONT_SCALE_EVENT, {
        detail: normalized.fontScale,
      })
    );
  } else {
    applyStudentDisplayPrefsToDocument(normalized.prefs);
    applyStudentFontScaleClass(normalized.fontScale);
  }

  return { ok: true, snapshot: normalized };
}

export function persistResetStudentSettings(): StudentSettingsPersistResult {
  return persistStudentSettingsSnapshot({
    prefs: { ...DEFAULT_STUDENT_DISPLAY_PREFS },
    fontScale: 'md',
  });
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
