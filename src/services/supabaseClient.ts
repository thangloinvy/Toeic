import { SupabaseClient, createClient } from '@supabase/supabase-js';

const CFG_KEY = 'toeic_cbt_supabase_cfg_v1';

export interface SupabaseRuntimeConfig {
  url: string;
  anonKey: string;
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.origin;
  } catch {
    return trimmed.replace(/\/+(rest|auth|storage|functions)\/v1.*$/i, '').replace(/\/+$/, '');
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
    const raw = localStorage.getItem(CFG_KEY);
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

export function saveSupabaseConfig(url: string, anonKey: string): void {
  try {
    localStorage.setItem(
      CFG_KEY,
      JSON.stringify({ url: normalizeSupabaseUrl(url), anonKey: anonKey.trim() })
    );
    cachedClient = null;
    cachedKey = '';
  } catch {
    // ignore
  }
}

export function clearSupabaseConfig(): void {
  try {
    localStorage.removeItem(CFG_KEY);
    cachedClient = null;
    cachedKey = '';
  } catch {
    // ignore
  }
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) return null;

  const signature = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedKey === signature) {
    return cachedClient;
  }

  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  cachedKey = signature;
  return cachedClient;
}
