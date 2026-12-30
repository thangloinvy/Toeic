// The PIN screen can read the same mode as the data layer without loading the SDK.
export const SUPABASE_CONFIG_KEY = 'toeic_cbt_supabase_cfg_v1';
export const FORCE_DEMO_STORAGE_KEY = 'toeic_cbt_force_demo';

export interface SupabaseRuntimeConfig {
  url: string;
  anonKey: string;
}

export function getSafeStorage(): Storage | null {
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
    const raw = getSafeStorage()?.getItem(SUPABASE_CONFIG_KEY);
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
  return !isForceDemoEnabled() && isSupabaseConfigured();
}

export function clearForceDemoPreference(): void {
  try {
    getSafeStorage()?.removeItem(FORCE_DEMO_STORAGE_KEY);
  } catch {
    // Storage may be unavailable in private browsing.
  }
}
