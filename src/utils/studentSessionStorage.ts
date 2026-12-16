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
  sessionToken?: string | null;
  sessionExpiresAt?: string | null;
  updatedAt: string;
}

export interface SaveStudentSessionInput {
  studentId: string;
  pin: string;
  name?: string | null;
  teacherId?: string | null;
  sessionToken?: string | null;
  sessionExpiresAt?: string | null;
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
    const rawSessionToken =
      typeof parsed.sessionToken === 'string'
        ? parsed.sessionToken
        : typeof parsed.session_token === 'string'
          ? parsed.session_token
          : null;
    const sessionToken =
      rawSessionToken && rawSessionToken.trim() ? rawSessionToken.trim() : null;
    if (!studentId || (!pin && !sessionToken)) return null;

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
    const rawSessionExpiresAt =
      typeof parsed.sessionExpiresAt === 'string'
        ? parsed.sessionExpiresAt
        : typeof parsed.session_expires_at === 'string'
          ? parsed.session_expires_at
          : null;
    const sessionExpiresAt =
      rawSessionExpiresAt && rawSessionExpiresAt.trim()
        ? rawSessionExpiresAt.trim()
        : null;
    const updatedAt =
      typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
        ? parsed.updatedAt
        : new Date().toISOString();

    return {
      studentId,
      pin,
      name,
      teacherId,
      sessionToken,
      sessionExpiresAt,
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

export function hasActiveStudentSession(
  session: StoredStudentSession | null | undefined = getSavedStudentSessionSync()
): boolean {
  return Boolean(session?.studentId && (session.sessionToken || session.pin));
}

export function saveStudentSessionSync(
  input: SaveStudentSessionInput
): StoredStudentSession | null {
  const studentId = String(input.studentId ?? '').trim();
  const pin = String(input.pin ?? '').trim();
  const explicitToken =
    input.sessionToken !== undefined
      ? input.sessionToken
        ? String(input.sessionToken).trim() || null
        : null
      : undefined;
  if (!studentId || (!pin && !explicitToken)) return null;

  const existing = getSavedStudentSessionSync();
  const isSameStudent = Boolean(existing) && existing!.studentId === studentId;
  const isSameStudentAndPin =
    isSameStudent &&
    (pin === '' || existing!.pin.trim().toUpperCase() === pin.trim().toUpperCase());

  const resolvedToken =
    explicitToken !== undefined
      ? explicitToken
      : isSameStudentAndPin
        ? existing?.sessionToken ?? null
        : null;

  const resolvedExpiresAt =
    input.sessionExpiresAt !== undefined
      ? input.sessionExpiresAt
        ? String(input.sessionExpiresAt).trim() || null
        : null
      : input.sessionToken !== undefined
        ? null
        : isSameStudentAndPin
          ? existing?.sessionExpiresAt ?? null
          : null;

  const record: StoredStudentSession = {
    studentId,
    pin,
    name: input.name !== undefined ? input.name : isSameStudentAndPin ? existing?.name ?? null : null,
    teacherId:
      input.teacherId !== undefined
        ? input.teacherId
        : isSameStudentAndPin
          ? existing?.teacherId ?? null
          : null,
    sessionToken: resolvedToken,
    sessionExpiresAt: resolvedExpiresAt,
    updatedAt: new Date().toISOString(),
  };

  writeCanonicalSessionRaw(JSON.stringify(record));
  dispatchSessionChanged(record);
  return record;
}

export function isPinRateLimitedError(err: unknown): boolean {
  const msg =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? err.message
        : err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message ?? '')
          : '';
  if (!msg) return false;
  return /PIN_RATE_LIMITED|nhập sai mã pin quá \d+ lần/i.test(msg);
}

export function extractPinRateLimitRetrySeconds(err: unknown): number | null {
  const msg =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? err.message
        : err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message ?? '')
          : '';
  if (!msg || !isPinRateLimitedError(msg)) return null;
  const match = msg.match(/(\d+)\s*giây/i);
  if (!match) return null;
  const sec = Number(match[1]);
  return Number.isFinite(sec) && sec > 0 ? sec : null;
}

export function unwrapPinAuthRpcPayload<T>(payload: T): T {
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const errCode = typeof obj.error_code === 'string' ? obj.error_code.trim() : '';
    const errMsg = typeof obj.error_message === 'string' ? obj.error_message.trim() : '';
    if (obj.ok === false || errCode.length > 0) {
      throw new Error(errMsg || errCode || 'INVALID_STUDENT_PIN: Mã PIN không hợp lệ.');
    }
  }
  return payload;
}

export function isInvalidStudentPinError(err: unknown): boolean {
  const msg =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? err.message
        : err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message ?? '')
          : '';
  if (!msg || /ASSIGNMENT_NOT_ASSIGNED/i.test(msg) || isPinRateLimitedError(msg)) {
    return false;
  }
  return /INVALID_STUDENT_PIN|mã pin.*không chính xác|mã pin học sinh không hợp lệ|không tìm thấy phiên học sinh hợp lệ/i.test(
    msg
  );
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
