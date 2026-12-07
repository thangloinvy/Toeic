export const STUDENT_SESSION_STORAGE_KEY = 'toeic_student_session';

export const LEGACY_STUDENT_SESSION_KEYS = [
  'student_session',
  'active_student',
  'current_student',
  'pin_student',
  'toeic_active_student',
] as const;

export const STUDENT_SESSION_EVENT = 'toeic:student-session-changed';

export interface StoredStudentSession {
  studentId: string;
  pin: string;
  name?: string | null;
  teacherId?: string | null;
  updatedAt: string;
}

export interface SaveStudentSessionInput {
  studentId: string;
  pin: string;
  name?: string | null;
  teacherId?: string | null;
}

function parseRawStudentSession(raw: string | null): StoredStudentSession | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    const rawId =
      typeof parsed.studentId === 'string'
        ? parsed.studentId
        : typeof parsed.student_id === 'string'
          ? parsed.student_id
          : typeof parsed.id === 'string'
            ? parsed.id
            : '';

    const rawPin =
      typeof parsed.pin === 'string'
        ? parsed.pin
        : typeof parsed.pin_code === 'string'
          ? parsed.pin_code
          : typeof parsed.pinCode === 'string'
            ? parsed.pinCode
            : '';

    const studentId = rawId.trim();
    const pin = rawPin.trim();
    if (!studentId || !pin) return null;

    const name =
      typeof parsed.name === 'string' && parsed.name.trim()
        ? parsed.name.trim()
        : null;
    const rawTeacher =
      typeof parsed.teacherId === 'string'
        ? parsed.teacherId
        : typeof parsed.teacher_id === 'string'
          ? parsed.teacher_id
          : null;
    const teacherId =
      rawTeacher && rawTeacher.trim() ? rawTeacher.trim() : null;
    const updatedAt =
      typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
        ? parsed.updatedAt
        : new Date().toISOString();

    return {
      studentId,
      pin,
      name,
      teacherId,
      updatedAt,
    };
  } catch {
    return null;
  }
}

function writeCanonicalSessionRaw(payload: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(STUDENT_SESSION_STORAGE_KEY, payload);
  } catch {
    // ignore storage quota errors
  }
  try {
    window.sessionStorage?.setItem(STUDENT_SESSION_STORAGE_KEY, payload);
  } catch {
    // ignore storage quota errors
  }
}

function dispatchSessionChanged(session: StoredStudentSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent<StoredStudentSession | null>(STUDENT_SESSION_EVENT, {
        detail: session,
      })
    );
  } catch {
    // ignore if CustomEvent is unavailable
  }
}

/**
 * Synchronously reads the active Student PIN session on Frame 0 so protected
 * portals NEVER flash a login gate or lose session across module switches / F5.
 * Never deletes valid sessions on transient read errors.
 */
export function getSavedStudentSessionSync(): StoredStudentSession | null {
  if (typeof window === 'undefined') return null;

  // 1) Canonical key in localStorage or sessionStorage
  try {
    const rawCanonical =
      window.localStorage?.getItem(STUDENT_SESSION_STORAGE_KEY) ??
      window.sessionStorage?.getItem(STUDENT_SESSION_STORAGE_KEY) ??
      null;
    const parsed = parseRawStudentSession(rawCanonical);
    if (parsed) {
      return parsed;
    }
  } catch {
    // ignore storage access errors
  }

  // 2) Backward-compatible legacy keys (localStorage first, then sessionStorage)
  const stores: Array<Storage | undefined> = [
    window.localStorage,
    window.sessionStorage,
  ];
  for (const store of stores) {
    if (!store) continue;
    for (const legacyKey of LEGACY_STUDENT_SESSION_KEYS) {
      try {
        const parsed = parseRawStudentSession(store.getItem(legacyKey));
        if (parsed) {
          // Promote valid legacy session into canonical localStorage transparently
          writeCanonicalSessionRaw(JSON.stringify(parsed));
          return parsed;
        }
      } catch {
        // ignore individual storage read issues
      }
    }
  }

  return null;
}

export function saveStudentSessionSync(
  input: SaveStudentSessionInput
): StoredStudentSession | null {
  const studentId = String(input.studentId ?? '').trim();
  const pin = String(input.pin ?? '').trim();
  if (!studentId || !pin) return null;

  const existing = getSavedStudentSessionSync();
  const record: StoredStudentSession = {
    studentId,
    pin,
    name: input.name !== undefined ? input.name : existing?.name ?? null,
    teacherId:
      input.teacherId !== undefined ? input.teacherId : existing?.teacherId ?? null,
    updatedAt: new Date().toISOString(),
  };

  writeCanonicalSessionRaw(JSON.stringify(record));
  dispatchSessionChanged(record);
  return record;
}

/**
 * Explicitly clears Student session across all canonical + legacy storage keys.
 * ONLY call on explicit student Logout button action.
 */
export function clearStudentSessionSync(): void {
  if (typeof window === 'undefined') return;
  const allKeys = [STUDENT_SESSION_STORAGE_KEY, ...LEGACY_STUDENT_SESSION_KEYS];
  for (const k of allKeys) {
    try {
      window.localStorage?.removeItem(k);
    } catch {
      // ignore
    }
    try {
      window.sessionStorage?.removeItem(k);
    } catch {
      // ignore
    }
  }
  dispatchSessionChanged(null);
}

/**
 * Listens for both cross-tab `storage` events and same-tab session changes
 * so opening new tabs or switching exercises stays synchronized cleanly.
 */
export function subscribeStudentSession(
  listener: (session: StoredStudentSession | null) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const watchedKeys = new Set<string>([
    STUDENT_SESSION_STORAGE_KEY,
    ...LEGACY_STUDENT_SESSION_KEYS,
  ]);

  const onStorage = (e: StorageEvent) => {
    if (e.key === null || watchedKeys.has(e.key)) {
      listener(getSavedStudentSessionSync());
    }
  };

  const onCustom = (e: Event) => {
    const customEv = e as CustomEvent<StoredStudentSession | null>;
    listener(
      customEv.detail !== undefined ? customEv.detail : getSavedStudentSessionSync()
    );
  };

  window.addEventListener('storage', onStorage);
  window.addEventListener(STUDENT_SESSION_EVENT, onCustom);

  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(STUDENT_SESSION_EVENT, onCustom);
  };
}
