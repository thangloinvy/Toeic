import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Verifies an active Supabase Auth session for Teacher Portal calls and returns
 * the canonical `auth.uid()` (`session.user.id`), preventing stale client-side IDs
 * or missing sessions from triggering RLS / permission errors.
 */
export async function resolveAuthenticatedTeacherId(
  sb: SupabaseClient,
  fallbackTeacherId?: string
): Promise<string> {
  const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
  if (!sessionErr && sessionData?.session?.user?.id) {
    return sessionData.session.user.id;
  }

  const { data: userData, error: userErr } = await sb.auth.getUser();
  if (!userErr && userData?.user?.id) {
    return userData.user.id;
  }

  if (fallbackTeacherId && import.meta.env.MODE === 'test') {
    return fallbackTeacherId;
  }

  throw new Error(
    'Phiên đăng nhập Giáo viên Supabase đã hết hạn hoặc chưa đăng nhập. Vui lòng đăng xuất và đăng nhập lại.'
  );
}

/**
 * Formats PostgreSQL / PostgREST permission or RLS errors into a clear Vietnamese message
 * directing the teacher to run migration 006 if needed.
 */
export function formatPermissionError(
  errMessage: string | undefined | null,
  fallbackMessage: string
): string {
  const raw = (errMessage ?? '').trim();
  if (!raw) return fallbackMessage;
  if (/permission denied|row-level security|violates row-level security/i.test(raw)) {
    return `${raw} — Vui lòng chạy file supabase/migrations/006_fix_all_permissions.sql trong Supabase SQL Editor để cấp đủ quyền GRANT/RLS cho các bảng mới.`;
  }
  return raw;
}
