import { SupabaseClient, createClient } from '@supabase/supabase-js';
import type { TypedSupabaseDatabase } from '../types/supabaseDatabase';
import {
  clearStudentSessionSync,
  getSavedStudentSessionSync,
  isInvalidStudentPinError,
  isPinRateLimitedError,
  saveStudentSessionSync,
} from '../utils/studentSessionStorage';

const CFG_KEY = 'toeic_cbt_supabase_cfg_v1';
export const FORCE_DEMO_STORAGE_KEY = 'toeic_cbt_force_demo';
export const STUDENT_TOKEN_HEADER = 'x-student-token';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const BOOTSTRAP_OR_PUBLIC_RPC_RE =
  /\/rest\/v1\/rpc\/(verify_student_pin|login_student_hub|start_student_exam|get_student_vocab_deck|start_student_vocab_session|get_assignment_public_info|revoke_current_student_session|redeem_student_login_link)(?:\/|\?|$)/i;

export interface SupabaseRuntimeConfig {
  url: string;
  anonKey: string;
}

let cachedClient: SupabaseClient<TypedSupabaseDatabase> | null = null;
let cachedKey = '';
let customBaseFetchForTests: typeof fetch | null = null;
let inflightTokenUpgrade: Promise<string | null> | null = null;
const rejectedPinKeys = new Set<string>();
let transientCooldownUntil = 0;

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return (globalThis as { localStorage?: Storage }).localStorage ?? null;
    }
    if (typeof window !== 'undefined') {
      return window.localStorage ?? null;
    }
  } catch {
    // ignore restricted storage access
  }
  return null;
}

function resolveBaseFetch(): typeof fetch {
  return customBaseFetchForTests ?? fetch;
}

function disposeCachedClient(): void {
  if (!cachedClient) {
    cachedKey = '';
    return;
  }
  const prev = cachedClient;
  cachedClient = null;
  cachedKey = '';
  try {
    const authAny = prev.auth as unknown as {
      dispose?: () => void;
      stopAutoRefresh?: () => Promise<void>;
    };
    if (typeof authAny.dispose === 'function') {
      authAny.dispose();
    } else if (typeof authAny.stopAutoRefresh === 'function') {
      void authAny.stopAutoRefresh();
    }
  } catch {
    // ignore cleanup errors
  }
}

export function setSupabaseBaseFetchForTests(fn: typeof fetch | null): void {
  customBaseFetchForTests = fn;
  disposeCachedClient();
}

export function resetStudentTokenUpgradeStateForTests(): void {
  inflightTokenUpgrade = null;
  rejectedPinKeys.clear();
  transientCooldownUntil = 0;
}

export function isForceDemoEnabled(): boolean {
  try {
    return getSafeStorage()?.getItem(FORCE_DEMO_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.origin;
  } catch {
    return trimmed
      .replace(/\/+(rest|auth|storage|functions)\/v1.*$/i, '')
      .replace(/\/+$/, '');
  }
}

export function getBuildTimeSupabaseEnv(): SupabaseRuntimeConfig {
  const envUrl = normalizeSupabaseUrl(
    String(
      import.meta.env.VITE_SUPABASE_URL ??
        import.meta.env.NEXT_PUBLIC_SUPABASE_URL ??
        ''
    )
  );
  const envKey = String(
    import.meta.env.VITE_SUPABASE_ANON_KEY ??
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
      import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
      import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      ''
  ).trim();
  return { url: envUrl, anonKey: envKey };
}

export function hasSupabaseEnvConfig(): boolean {
  const env = getBuildTimeSupabaseEnv();
  return Boolean(env.url && env.anonKey);
}

export function getSupabaseConfig(): SupabaseRuntimeConfig {
  const env = getBuildTimeSupabaseEnv();
  if (env.url && env.anonKey) {
    return env;
  }

  try {
    const raw = getSafeStorage()?.getItem(CFG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SupabaseRuntimeConfig>;
      const cleanUrl = normalizeSupabaseUrl(String(parsed.url ?? ''));
      if (cleanUrl && parsed.anonKey) {
        return { url: cleanUrl, anonKey: parsed.anonKey.trim() };
      }
    }
  } catch {
    // ignore storage errors
  }

  return { url: '', anonKey: '' };
}

export function isSupabaseConfigured(): boolean {
  const cfg = getSupabaseConfig();
  return Boolean(cfg.url && cfg.anonKey);
}

export function isLiveSupabaseMode(): boolean {
  if (isForceDemoEnabled()) return false;
  if (!isSupabaseConfigured()) return false;
  return getSupabaseClient() !== null;
}

export function saveSupabaseConfig(url: string, anonKey: string): void {
  try {
    const storage = getSafeStorage();
    storage?.setItem(
      CFG_KEY,
      JSON.stringify({ url: normalizeSupabaseUrl(url), anonKey: anonKey.trim() })
    );
    storage?.removeItem(FORCE_DEMO_STORAGE_KEY);
    disposeCachedClient();
    rejectedPinKeys.clear();
    transientCooldownUntil = 0;
  } catch {
    // ignore
  }
}

export function clearSupabaseConfig(): void {
  try {
    getSafeStorage()?.removeItem(CFG_KEY);
    disposeCachedClient();
    rejectedPinKeys.clear();
    transientCooldownUntil = 0;
  } catch {
    // ignore
  }
}

export function clearForceDemoMode(): void {
  try {
    getSafeStorage()?.removeItem(FORCE_DEMO_STORAGE_KEY);
    disposeCachedClient();
    rejectedPinKeys.clear();
    transientCooldownUntil = 0;
  } catch {
    // ignore
  }
}

export function isSessionTokenExpired(expiresAt?: string | null): boolean {
  const clean = expiresAt?.trim();
  if (!clean) return false;
  const expiresMs = Date.parse(clean);
  if (!Number.isFinite(expiresMs)) return false;
  return expiresMs <= Date.now() + 60_000;
}

/**
 * Silent Token Upgrade: tự động nâng cấp phiên cũ `{ studentId, pin }` sang
 * `sessionToken` qua RPC `verify_student_pin` (deduplicated promise, chống lặp vô hạn).
 * Nếu PIN đã bị giáo viên đổi/xóa -> xóa phiên cũ sạch sẽ để UI hiển thị form nhập PIN mới.
 */
export async function ensureStudentSessionToken(options?: {
  forceRefresh?: boolean;
}): Promise<string | null> {
  if (isForceDemoEnabled()) return null;

  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) return null;

  const session = getSavedStudentSessionSync();
  if (!session || !session.pin) return null;

  const expired = isSessionTokenExpired(session.sessionExpiresAt);
  if (!options?.forceRefresh && session.sessionToken && !expired) {
    return session.sessionToken;
  }

  const pinKey = `${session.studentId}::${session.pin.trim().toUpperCase()}`;
  if (rejectedPinKeys.has(pinKey)) {
    clearStudentSessionSync();
    return null;
  }

  if (Date.now() < transientCooldownUntil) {
    return null;
  }

  if (inflightTokenUpgrade) {
    return inflightTokenUpgrade;
  }

  inflightTokenUpgrade = (async (): Promise<string | null> => {
    try {
      const baseFetch = resolveBaseFetch();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${cfg.anonKey}`,
      };
      if (session.sessionToken && session.sessionToken.trim().length >= 32) {
        headers[STUDENT_TOKEN_HEADER] = session.sessionToken.trim();
      }
      const res = await baseFetch(`${cfg.url}/rest/v1/rpc/verify_student_pin`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          p_pin: session.pin,
          p_student_id: UUID_RE.test(session.studentId) ? session.studentId : null,
          p_assignment_code: null,
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        if (isPinRateLimitedError(errText)) {
          transientCooldownUntil = Date.now() + 30_000;
          return null;
        }
        if (isInvalidStudentPinError(errText)) {
          rejectedPinKeys.add(pinKey);
          clearStudentSessionSync();
          return null;
        }
        if (/PGRST202|could not find the function|schema cache/i.test(errText)) {
          // Migration 022 chưa chạy trên DB -> tạm hoãn 60s để không spam RPC
          transientCooldownUntil = Date.now() + 60_000;
          return null;
        }
        transientCooldownUntil = Date.now() + 5_000;
        return null;
      }

      const payload = (await res.json()) as {
        ok?: boolean;
        error_code?: string | null;
        error_message?: string | null;
        retry_after_seconds?: number | null;
        student?: { id?: string; name?: string; teacher_id?: string | null };
        session_token?: string | null;
        session_expires_at?: string | null;
      } | null;

      if (payload?.ok === false || payload?.error_code) {
        if (
          payload.error_code === 'PIN_RATE_LIMITED' ||
          isPinRateLimitedError(payload.error_message)
        ) {
          const waitMs = Math.max(5_000, Number(payload.retry_after_seconds ?? 30) * 1000);
          transientCooldownUntil = Date.now() + waitMs;
          return null;
        }
        if (
          payload.error_code === 'INVALID_STUDENT_PIN' ||
          isInvalidStudentPinError(payload.error_message)
        ) {
          rejectedPinKeys.add(pinKey);
          clearStudentSessionSync();
          return null;
        }
      }

      const token = payload?.session_token?.trim();
      if (!token) {
        transientCooldownUntil = Date.now() + 10_000;
        return null;
      }

      rejectedPinKeys.delete(pinKey);
      transientCooldownUntil = 0;

      saveStudentSessionSync({
        studentId: payload?.student?.id ?? session.studentId,
        pin: session.pin,
        name: payload?.student?.name ?? session.name ?? null,
        teacherId: payload?.student?.teacher_id ?? session.teacherId ?? null,
        sessionToken: token,
        sessionExpiresAt: payload?.session_expires_at ?? null,
      });

      return token;
    } catch {
      // Lỗi mạng / timeout tạm thời -> GIỮ NGUYÊN phiên học sinh, tránh đăng xuất oan
      transientCooldownUntil = Date.now() + 5_000;
      return null;
    } finally {
      inflightTokenUpgrade = null;
    }
  })();

  return inflightTokenUpgrade;
}

export async function revokeStudentSessionOnServerBestEffort(
  token?: string | null
): Promise<void> {
  const cleanToken = token?.trim();
  if (!cleanToken || isForceDemoEnabled()) return;
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) return;

  try {
    const baseFetch = resolveBaseFetch();
    await baseFetch(`${cfg.url}/rest/v1/rpc/revoke_current_student_session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${cfg.anonKey}`,
        [STUDENT_TOKEN_HEADER]: cleanToken,
      },
      body: JSON.stringify({}),
    });
  } catch {
    // Best-effort server revoke; local session is already cleared immediately
  }
}

function createSupabaseFetch(cfg: SupabaseRuntimeConfig): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const baseFetch = resolveBaseFetch();
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    let isRestV1Request = false;
    let pathname = '';
    try {
      const parsed = new URL(rawUrl, cfg.url);
      pathname = parsed.pathname;
      isRestV1Request =
        parsed.origin === cfg.url && parsed.pathname.startsWith('/rest/v1/');
    } catch {
      isRestV1Request = false;
    }

    // Không đính x-student-token vào /functions/v1/, /auth/v1/, /storage/v1/;
    // mọi request tới /rest/v1/ đều dùng x-student-token nhất quán.
    if (!isRestV1Request) {
      return baseFetch(input, init);
    }

    const isBootstrapRpc = BOOTSTRAP_OR_PUBLIC_RPC_RE.test(pathname);
    if (!isBootstrapRpc) {
      const currentSession = getSavedStudentSessionSync();
      if (
        currentSession?.pin &&
        (!currentSession.sessionToken ||
          isSessionTokenExpired(currentSession.sessionExpiresAt))
      ) {
        await ensureStudentSessionToken({
          forceRefresh: Boolean(currentSession.sessionToken),
        });
      }
      if (inflightTokenUpgrade) {
        await inflightTokenUpgrade;
      }
    }

    const freshToken = getSavedStudentSessionSync()?.sessionToken?.trim() ?? '';
    const existingHeaders = new Headers(
      init?.headers ??
        (typeof input === 'object' && !(input instanceof URL) && 'headers' in input
          ? input.headers
          : undefined)
    );
    if (freshToken && !existingHeaders.has(STUDENT_TOKEN_HEADER)) {
      existingHeaders.set(STUDENT_TOKEN_HEADER, freshToken);
    }

    const requestInit: RequestInit = freshToken
      ? { ...init, headers: existingHeaders }
      : (init ?? {});

    const response = await baseFetch(input, requestInit);

    if (
      !isBootstrapRpc &&
      (response.status === 400 || response.status === 401 || response.status === 403) &&
      getSavedStudentSessionSync()?.pin
    ) {
      const errBody = await response.clone().text().catch(() => '');
      if (/UNAUTHORIZED_STUDENT_ACCESS/i.test(errBody)) {
        const refreshedToken = await ensureStudentSessionToken({
          forceRefresh: true,
        });
        if (refreshedToken && refreshedToken !== freshToken) {
          const retryHeaders = new Headers(existingHeaders);
          retryHeaders.set(STUDENT_TOKEN_HEADER, refreshedToken);
          return baseFetch(input, {
            ...requestInit,
            headers: retryHeaders,
          });
        }
      }
    }

    return response;
  };
}

export function getSupabaseClient(): SupabaseClient<TypedSupabaseDatabase> | null {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) return null;

  const signature = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedKey === signature) {
    return cachedClient;
  }

  disposeCachedClient();
  cachedClient = createClient<TypedSupabaseDatabase>(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
    global: {
      fetch: createSupabaseFetch(cfg),
    },
  });
  cachedKey = signature;
  return cachedClient;
}
