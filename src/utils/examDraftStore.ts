import type { AnswerOption, TimeLogByPartSeconds } from '../types';

export const EXAM_DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
export const IDB_EXAM_DRAFT_DB_NAME = 'toeic_cbt_exam_drafts_db_v1';
export const IDB_EXAM_DRAFT_STORE_NAME = 'exam_drafts';
export const FALLBACK_LS_DRAFT_PREFIX = 'toeic_idb_exam_draft_v1:';
export const LEGACY_DRAFT_MARKER_PREFIX = 'toeic_exam_draft_';

export type ExamDraftStatus = 'in_progress' | 'pending_sync';

export interface PersistedExamDraft {
  draftKey: string;
  studentId: string;
  studentName?: string;
  assignmentId?: string;
  assignmentCode: string;
  assignmentTitle?: string;
  clientAttemptId: string;
  status: ExamDraftStatus;
  pin: string;
  startedAt: string;
  updatedAt: number;
  remainingSeconds: number;
  elapsedTotal: number;
  currentIndex: number;
  answers: Record<string, AnswerOption | (string & {})>;
  textAnswers: Record<string, string>;
  multiAnswers: Record<string, string[]>;
  initialOptions: Record<string, AnswerOption | (string & {})>;
  luckyGuesses: Record<string, boolean>;
  timeSpentByQ: Record<string, number>;
  answerChanges: Record<string, number>;
  audioReplays: Record<string, number>;
  tabSwitchCount: number;
  timeLogByPart: TimeLogByPartSeconds;
  pendingSyncAt?: string | null;
  lastSyncError?: string | null;
}

export interface ExamDraftStorageDriver {
  get(key: string): Promise<PersistedExamDraft | null>;
  put(draft: PersistedExamDraft): Promise<void | 'indexeddb' | 'local' | 'memory'>;
  delete(key: string): Promise<void>;
  getAll(): Promise<PersistedExamDraft[]>;
}

export function buildExamDraftKey(studentId: string, assignmentCode: string): string {
  const cleanStudent = String(studentId ?? '').trim();
  const cleanCode = String(assignmentCode ?? '').trim().toUpperCase();
  return `${cleanStudent}:${cleanCode}`;
}

export function generateClientAttemptId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  // RFC 4122 v4 bits
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function getFallbackStorageKey(draftKey: string): string {
  return `${FALLBACK_LS_DRAFT_PREFIX}${draftKey}`;
}

function getLegacyMarkerKey(assignmentCode: string): string {
  return `${LEGACY_DRAFT_MARKER_PREFIX}${String(assignmentCode ?? '').trim().toUpperCase()}`;
}

function createMemoryDriver(): ExamDraftStorageDriver {
  const mem = new Map<string, PersistedExamDraft>();
  return {
    async get(key) {
      return mem.get(key) ?? null;
    },
    async put(draft) {
      mem.set(draft.draftKey, draft);
      return 'memory';
    },
    async delete(key) {
      mem.delete(key);
    },
    async getAll() {
      return Array.from(mem.values());
    },
  };
}

function createLocalStorageDriver(): ExamDraftStorageDriver {
  const memoryFallback = createMemoryDriver();
  const hasLs = () => {
    try {
      return typeof window !== 'undefined' && Boolean(window.localStorage);
    } catch {
      return false;
    }
  };
  return {
    async get(key) {
      if (!hasLs()) return memoryFallback.get(key);
      try {
        const raw = window.localStorage.getItem(getFallbackStorageKey(key));
        const cached = await memoryFallback.get(key);
        if (!raw) return cached;
        const saved = JSON.parse(raw) as PersistedExamDraft;
        return cached && cached.updatedAt >= saved.updatedAt ? cached : saved;
      } catch {
        return memoryFallback.get(key);
      }
    },
    async put(draft) {
      await memoryFallback.put(draft);
      if (!hasLs()) return 'memory';
      try {
        window.localStorage.setItem(getFallbackStorageKey(draft.draftKey), JSON.stringify(draft));
        return 'local';
      } catch {
        return 'memory';
      }
    },
    async delete(key) {
      await memoryFallback.delete(key);
      if (!hasLs()) return;
      try {
        window.localStorage.removeItem(getFallbackStorageKey(key));
      } catch {
        // ignore
      }
    },
    async getAll() {
      if (!hasLs()) return memoryFallback.getAll();
      const out: PersistedExamDraft[] = [];
      try {
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const lsKey = window.localStorage.key(i);
          if (!lsKey || !lsKey.startsWith(FALLBACK_LS_DRAFT_PREFIX)) continue;
          const raw = window.localStorage.getItem(lsKey);
          if (!raw) continue;
          try {
            const parsed = JSON.parse(raw) as PersistedExamDraft;
            if (parsed?.draftKey) out.push(parsed);
          } catch {
            // ignore corrupt record
          }
        }
      } catch {
        return memoryFallback.getAll();
      }
      return out.length > 0 ? out : memoryFallback.getAll();
    },
  };
}

export function createBrowserIndexedDbDriver(): ExamDraftStorageDriver {
  const lsFallback = createLocalStorageDriver();
  let dbPromise: Promise<IDBDatabase | null> | null = null;

  const openDb = (): Promise<IDBDatabase | null> => {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        if (typeof window === 'undefined' || !('indexedDB' in window) || !window.indexedDB) {
          resolve(null);
          return;
        }
        const req = window.indexedDB.open(IDB_EXAM_DRAFT_DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_EXAM_DRAFT_STORE_NAME)) {
            db.createObjectStore(IDB_EXAM_DRAFT_STORE_NAME, { keyPath: 'draftKey' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return dbPromise;
  };

  return {
    async get(key) {
      const db = await openDb();
      if (!db) return lsFallback.get(key);
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_EXAM_DRAFT_STORE_NAME, 'readonly');
          const store = tx.objectStore(IDB_EXAM_DRAFT_STORE_NAME);
          const req = store.get(key);
          req.onsuccess = () => resolve((req.result as PersistedExamDraft | undefined) ?? null);
          req.onerror = () => resolve(lsFallback.get(key));
        } catch {
          resolve(lsFallback.get(key));
        }
      });
    },
    async put(draft) {
      const db = await openDb();
      if (!db) return lsFallback.put(draft);
      return new Promise<void | 'indexeddb' | 'local' | 'memory'>((resolve) => {
        const fallback = () => resolve(lsFallback.put(draft));
        try {
          const tx = db.transaction(IDB_EXAM_DRAFT_STORE_NAME, 'readwrite');
          tx.oncomplete = () => resolve('indexeddb');
          tx.onabort = fallback;
          tx.objectStore(IDB_EXAM_DRAFT_STORE_NAME).put(draft);
        } catch {
          fallback();
        }
      });
    },
    async delete(key) {
      await lsFallback.delete(key);
      const db = await openDb();
      if (!db) return;
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(IDB_EXAM_DRAFT_STORE_NAME, 'readwrite');
          const store = tx.objectStore(IDB_EXAM_DRAFT_STORE_NAME);
          const req = store.delete(key);
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    },
    async getAll() {
      const db = await openDb();
      if (!db) return lsFallback.getAll();
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_EXAM_DRAFT_STORE_NAME, 'readonly');
          const store = tx.objectStore(IDB_EXAM_DRAFT_STORE_NAME);
          const req = store.getAll();
          req.onsuccess = () => resolve((req.result as PersistedExamDraft[]) ?? []);
          req.onerror = () => resolve(lsFallback.getAll());
        } catch {
          resolve(lsFallback.getAll());
        }
      });
    },
  };
}

function readLocalFallbackRecord(draftKey: string): PersistedExamDraft | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(getFallbackStorageKey(draftKey));
    if (!raw) return null;
    return JSON.parse(raw) as PersistedExamDraft;
  } catch {
    return null;
  }
}

function writeLocalFallbackRecord(draft: PersistedExamDraft): boolean {
  let saved = false;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(
      getFallbackStorageKey(draft.draftKey),
      JSON.stringify(draft)
    );
    saved = true;
    // Keep StudentHub legacy draft badge in sync seamlessly
    window.localStorage.setItem(
      getLegacyMarkerKey(draft.assignmentCode),
      JSON.stringify({
        pin: draft.pin,
        studentId: draft.studentId,
        clientAttemptId: draft.clientAttemptId,
        startedAt: draft.startedAt,
        currentIndex: draft.currentIndex,
        elapsedTotal: draft.elapsedTotal,
        answers: draft.answers,
        updatedAt: draft.updatedAt,
      })
    );
  } catch {
    // The optional marker may fail independently of the full backup.
  }
  return saved;
}

function removeLocalFallbackRecord(draftKey: string, assignmentCode?: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(getFallbackStorageKey(draftKey));
    const codePart =
      assignmentCode ??
      (draftKey.includes(':') ? draftKey.split(':').slice(1).join(':') : '');
    if (codePart) {
      window.localStorage.removeItem(getLegacyMarkerKey(codePart));
    }
  } catch {
    // ignore
  }
}

function normalizePersistedDraft(
  raw: PersistedExamDraft,
  nowMs: number
): PersistedExamDraft {
  const assignmentCode = String(raw.assignmentCode ?? '').trim().toUpperCase();
  const studentId = String(raw.studentId ?? '').trim();
  return {
    ...raw,
    draftKey: raw.draftKey || buildExamDraftKey(studentId, assignmentCode),
    studentId,
    assignmentCode,
    clientAttemptId: raw.clientAttemptId || generateClientAttemptId(),
    status: raw.status === 'pending_sync' ? 'pending_sync' : 'in_progress',
    pin: String(raw.pin ?? ''),
    startedAt: raw.startedAt || new Date(nowMs).toISOString(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : nowMs,
    remainingSeconds: Math.max(0, Number(raw.remainingSeconds ?? 0)),
    elapsedTotal: Math.max(0, Number(raw.elapsedTotal ?? 0)),
    currentIndex: Math.max(0, Number(raw.currentIndex ?? 0)),
    answers: raw.answers ?? {},
    textAnswers: raw.textAnswers ?? {},
    multiAnswers: raw.multiAnswers ?? {},
    initialOptions: raw.initialOptions ?? {},
    luckyGuesses: raw.luckyGuesses ?? {},
    timeSpentByQ: raw.timeSpentByQ ?? {},
    answerChanges: raw.answerChanges ?? {},
    audioReplays: raw.audioReplays ?? {},
    tabSwitchCount: Math.max(0, Number(raw.tabSwitchCount ?? 0)),
    timeLogByPart: raw.timeLogByPart ?? {},
    pendingSyncAt: raw.pendingSyncAt ?? null,
    lastSyncError: raw.lastSyncError ?? null,
  };
}

export interface CreateExamDraftStoreOptions {
  driver?: ExamDraftStorageDriver;
  now?: () => number;
  ttlMs?: number;
}

export function createExamDraftStore(options?: CreateExamDraftStoreOptions) {
  const driver = options?.driver ?? createBrowserIndexedDbDriver();
  const now = options?.now ?? (() => Date.now());
  const ttlMs = options?.ttlMs ?? EXAM_DRAFT_TTL_MS;

  const volatile = new Map<string, PersistedExamDraft>();
  const pending = new Map<string, PersistedExamDraft>();
  const listeners = new Set<(draft: PersistedExamDraft, durable: boolean) => void>();

  async function persist(draft: PersistedExamDraft) {
    const key = draft.draftKey;
    pending.set(key, draft);
    const local = writeLocalFallbackRecord(draft);
    if (!local) volatile.set(key, draft);
    let durable = local;
    try {
      const result = await driver.put(draft);
      durable = local || result === 'indexeddb' || result === 'local';
    } catch {
      // Keep the in-memory copy if neither backend can commit.
    }
    if (pending.get(key) === draft) {
      pending.delete(key);
      if (durable) volatile.delete(key);
      for (const listener of listeners) listener(draft, durable);
    }
    return { ...draft, durable };
  }

  const isExpired = (draft: PersistedExamDraft): boolean =>
    draft.status !== 'pending_sync' && now() - Number(draft.updatedAt || 0) > ttlMs;

  return {
    buildKey: buildExamDraftKey,
    subscribe(listener: (draft: PersistedExamDraft, durable: boolean) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    async saveExamDraft(draftInput: PersistedExamDraft) {
      const normalized = normalizePersistedDraft(
        {
          ...draftInput,
          updatedAt: draftInput.updatedAt > 0 ? draftInput.updatedAt : now(),
        },
        now()
      );
      return persist(normalized);
    },

    flushExamDraftSync(draftInput: PersistedExamDraft): PersistedExamDraft {
      const normalized = normalizePersistedDraft(
        {
          ...draftInput,
          updatedAt: now(),
        },
        now()
      );
      void persist(normalized);
      return normalized;
    },

    async listDraftCodes(studentId: string): Promise<Set<string>> {
      const all = await driver.getAll().catch(() => []);
      const codes = new Set<string>();
      for (const draft of [...all, ...pending.values(), ...volatile.values()]) {
        if (draft?.studentId === studentId && draft.assignmentCode && !isExpired(draft)) {
          codes.add(draft.assignmentCode.trim().toUpperCase());
        }
      }
      return codes;
    },

    async loadExamDraft(params: {
      studentId: string;
      assignmentCode: string;
      fallbackPin?: string;
    }): Promise<PersistedExamDraft | null> {
      const key = buildExamDraftKey(params.studentId, params.assignmentCode);
      let driverRecord: PersistedExamDraft | null = null;
      try {
        driverRecord = await driver.get(key);
      } catch {
        driverRecord = null;
      }
      const lsRecord = readLocalFallbackRecord(key);

      let chosen: PersistedExamDraft | null = null;
      if (driverRecord && lsRecord) {
        chosen = lsRecord.updatedAt > driverRecord.updatedAt ? lsRecord : driverRecord;
      } else {
        chosen = driverRecord ?? lsRecord;
      }

      const cached = pending.get(key) ?? volatile.get(key);
      if (cached && (!chosen || cached.updatedAt >= chosen.updatedAt)) chosen = cached;

      // Migrate legacy pre-Sprint-3 localStorage draft if present
      if (!chosen && typeof window !== 'undefined') {
        try {
          const legacyRaw = window.localStorage.getItem(
            getLegacyMarkerKey(params.assignmentCode)
          );
          if (legacyRaw) {
            const legacy = JSON.parse(legacyRaw) as Partial<PersistedExamDraft> & {
              pin?: string;
            };
            const legacyMatchesStudent =
              !legacy.studentId ||
              legacy.studentId.trim() === params.studentId.trim();
            const legacyMatchesPin =
              !params.fallbackPin ||
              !legacy.pin ||
              legacy.pin.trim().toUpperCase() === params.fallbackPin.trim().toUpperCase();
            if (
              legacy &&
              legacyMatchesStudent &&
              legacyMatchesPin &&
              (legacy.answers || legacy.elapsedTotal)
            ) {
              chosen = normalizePersistedDraft(
                {
                  draftKey: key,
                  studentId: params.studentId,
                  assignmentCode: params.assignmentCode,
                  clientAttemptId: legacy.clientAttemptId || generateClientAttemptId(),
                  status: 'in_progress',
                  pin: legacy.pin || params.fallbackPin || '',
                  startedAt: legacy.startedAt || new Date(now()).toISOString(),
                  updatedAt: legacy.updatedAt ?? now(),
                  remainingSeconds: legacy.remainingSeconds ?? 0,
                  elapsedTotal: legacy.elapsedTotal ?? 0,
                  currentIndex: legacy.currentIndex ?? 0,
                  answers: legacy.answers ?? {},
                  textAnswers: legacy.textAnswers ?? {},
                  multiAnswers: legacy.multiAnswers ?? {},
                  initialOptions: legacy.initialOptions ?? {},
                  luckyGuesses: legacy.luckyGuesses ?? {},
                  timeSpentByQ: legacy.timeSpentByQ ?? {},
                  answerChanges: legacy.answerChanges ?? {},
                  audioReplays: legacy.audioReplays ?? {},
                  tabSwitchCount: legacy.tabSwitchCount ?? 0,
                  timeLogByPart: legacy.timeLogByPart ?? {},
                },
                now()
              );
            }
          }
        } catch {
          // ignore invalid legacy JSON
        }
      }

      if (!chosen) return null;
      const normalized = normalizePersistedDraft(chosen, now());
      if (isExpired(normalized)) {
        await this.deleteExamDraft(params.studentId, params.assignmentCode);
        return null;
      }
      return normalized;
    },

    async markExamDraftPendingSync(params: {
      draft: PersistedExamDraft;
      errorMessage?: string | null;
    }) {
      const ts = now();
      const updated = normalizePersistedDraft(
        {
          ...params.draft,
          status: 'pending_sync',
          pendingSyncAt: params.draft.pendingSyncAt ?? new Date(ts).toISOString(),
          lastSyncError: params.errorMessage ?? params.draft.lastSyncError ?? null,
          updatedAt: ts,
        },
        ts
      );
      return this.saveExamDraft(updated);
    },

    async deleteExamDraft(studentId: string, assignmentCode: string): Promise<void> {
      const key = buildExamDraftKey(studentId, assignmentCode);
      pending.delete(key);
      volatile.delete(key);
      removeLocalFallbackRecord(key, assignmentCode);
      try {
        await driver.delete(key);
      } catch {
        // ignore
      }
    },

    async deleteExamDraftsByAssignmentCode(assignmentCode: string): Promise<number> {
      const cleanCode = String(assignmentCode ?? '').trim().toUpperCase();
      if (!cleanCode) return 0;
      const keysToDelete = new Set<string>();
      try {
        const all = await driver.getAll();
        for (const item of all) {
          if (item.assignmentCode?.trim().toUpperCase() === cleanCode) {
            keysToDelete.add(item.draftKey);
          }
        }
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined') {
        try {
          for (let i = 0; i < window.localStorage.length; i += 1) {
            const k = window.localStorage.key(i);
            if (!k || !k.startsWith(FALLBACK_LS_DRAFT_PREFIX)) continue;
            const draftKey = k.slice(FALLBACK_LS_DRAFT_PREFIX.length);
            if (draftKey.endsWith(`:${cleanCode}`)) {
              keysToDelete.add(draftKey);
            }
          }
          window.localStorage.removeItem(getLegacyMarkerKey(cleanCode));
        } catch {
          // ignore
        }
      }
      let deleted = 0;
      for (const dk of [...volatile.keys(), ...pending.keys()]) {
        if (dk.endsWith(':' + cleanCode)) keysToDelete.add(dk);
      }
      for (const dk of keysToDelete) {
        volatile.delete(dk);
        pending.delete(dk);
        removeLocalFallbackRecord(dk, cleanCode);
        try {
          await driver.delete(dk);
        } catch {
          // ignore
        }
        deleted += 1;
      }
      return deleted;
    },

    async pruneExpiredExamDrafts(): Promise<number> {
      const expiredKeys = new Set<string>();
      try {
        const all = await driver.getAll();
        for (const item of all) {
          if (isExpired(item)) {
            expiredKeys.add(item.draftKey);
          }
        }
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined') {
        try {
          for (let i = 0; i < window.localStorage.length; i += 1) {
            const lsKey = window.localStorage.key(i);
            if (!lsKey || !lsKey.startsWith(FALLBACK_LS_DRAFT_PREFIX)) continue;
            const raw = window.localStorage.getItem(lsKey);
            if (!raw) continue;
            try {
              const parsed = JSON.parse(raw) as PersistedExamDraft;
              if (parsed?.draftKey && isExpired(parsed)) {
                expiredKeys.add(parsed.draftKey);
              }
            } catch {
              expiredKeys.add(lsKey.slice(FALLBACK_LS_DRAFT_PREFIX.length));
            }
          }
        } catch {
          // ignore
        }
      }
      let pruned = 0;
      for (const dk of expiredKeys) {
        const fresh = pending.get(dk) ?? volatile.get(dk) ?? readLocalFallbackRecord(dk);
        if (fresh && !isExpired(fresh)) continue;
        const disk = await driver.get(dk).catch(() => null);
        if (disk && !isExpired(disk)) continue;
        volatile.delete(dk);
        removeLocalFallbackRecord(dk);
        try {
          await driver.delete(dk);
        } catch {
          // ignore
        }
        pruned += 1;
      }
      return pruned;
    },
  };
}

export const examDraftStore = createExamDraftStore();

export interface DebouncedDraftSaver {
  schedule(draft: PersistedExamDraft): void;
  flushNow(draftOverride?: PersistedExamDraft): Promise<void>;
  flushSync(draftOverride?: PersistedExamDraft): void;
  cancel(): void;
}

export function createDebouncedDraftSaver(options?: {
  store?: ReturnType<typeof createExamDraftStore>;
  debounceMs?: number;
}): DebouncedDraftSaver {
  const store = options?.store ?? examDraftStore;
  const debounceMs = options?.debounceMs ?? 250;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latestDraft: PersistedExamDraft | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return {
    schedule(draft) {
      latestDraft = draft;
      clearTimer();
      timer = setTimeout(() => {
        timer = null;
        if (latestDraft) {
          void store.saveExamDraft(latestDraft);
        }
      }, debounceMs);
    },

    async flushNow(draftOverride) {
      clearTimer();
      const target = draftOverride ?? latestDraft;
      if (!target) return;
      latestDraft = target;
      await store.saveExamDraft(target);
    },

    flushSync(draftOverride) {
      clearTimer();
      const target = draftOverride ?? latestDraft;
      if (!target) return;
      latestDraft = target;
      store.flushExamDraftSync(target);
    },

    cancel() {
      clearTimer();
      latestDraft = null;
    },
  };
}

export function isTransientNetworkSubmitError(
  error: unknown,
  navigatorOnline = true
): boolean {
  const msg =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  const norm = msg.toLowerCase();

  // Explicit auth / authorization / validation business errors should never be queued as offline retries
  if (
    norm.includes('invalid_student_pin') ||
    norm.includes('pin_rate_limited') ||
    norm.includes('unauthorized_student_access') ||
    norm.includes('assignment_not_published') ||
    norm.includes('không tìm thấy bài tập') ||
    norm.includes('mã pin không hợp lệ')
  ) {
    return false;
  }

  if (navigatorOnline === false) return true;

  return (
    norm.includes('failed to fetch') ||
    norm.includes('fetch failed') ||
    norm.includes('networkerror') ||
    norm.includes('network error') ||
    norm.includes('network request failed') ||
    norm.includes('load failed') ||
    norm.includes('err_internet_disconnected') ||
    norm.includes('err_network') ||
    norm.includes('timeout') ||
    norm.includes('timed out') ||
    norm.includes('econnreset') ||
    norm.includes('etimedout') ||
    norm.includes('502') ||
    norm.includes('503') ||
    norm.includes('504')
  );
}

export function buildEmergencySubmissionBackupJson(draft: PersistedExamDraft): string {
  return JSON.stringify(
    {
      schema: 'toeic_cbt_emergency_exam_backup_v1',
      exportedAt: new Date().toISOString(),
      clientAttemptId: draft.clientAttemptId,
      studentId: draft.studentId,
      studentName: draft.studentName ?? null,
      assignmentCode: draft.assignmentCode,
      assignmentTitle: draft.assignmentTitle ?? null,
      startedAt: draft.startedAt,
      elapsedTotal: draft.elapsedTotal,
      remainingSeconds: draft.remainingSeconds,
      status: draft.status,
      answers: draft.answers,
      textAnswers: draft.textAnswers,
      multiAnswers: draft.multiAnswers,
      initialOptions: draft.initialOptions,
      luckyGuesses: draft.luckyGuesses,
      timeSpentByQ: draft.timeSpentByQ,
      answerChanges: draft.answerChanges,
      audioReplays: draft.audioReplays,
      tabSwitchCount: draft.tabSwitchCount,
      timeLogByPart: draft.timeLogByPart,
    },
    null,
    2
  );
}
