import type { TeacherProfile } from '../../types';
import { getSupabaseClient } from '../supabaseClient';
import { loadDemoStore, useLiveSupabase } from './sharedRpcHelpers';

// Keep the login screen independent of workspace queries and study modules.
export const teacherAuthDomain = {
  async getCurrentTeacher(): Promise<TeacherProfile | null> {
    if (useLiveSupabase()) {
      const sb = getSupabaseClient();
      if (!sb) return null;
      const { data } = await sb.auth.getUser();
      if (!data.user) return null;
      return {
        id: data.user.id,
        email: data.user.email ?? 'teacher@supabase',
        name:
          (data.user.user_metadata?.full_name as string | undefined) ||
          data.user.email ||
          'Giáo viên TOEIC',
        mode: 'supabase',
      };
    }
    const { getDemoTeacherSession } = await loadDemoStore();
    return getDemoTeacherSession();
  },

  async signInTeacher(email: string, password: string): Promise<TeacherProfile> {
    if (useLiveSupabase()) {
      const sb = getSupabaseClient()!;
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error || !data.user) {
        throw new Error(error?.message || 'Đăng nhập Supabase thất bại.');
      }
      void Promise.resolve(sb.rpc('claim_initial_solo_teacher')).catch(() => undefined);
      return {
        id: data.user.id,
        email: data.user.email ?? email,
        name:
          (data.user.user_metadata?.full_name as string | undefined) ||
          data.user.email ||
          'Giáo viên TOEIC',
        mode: 'supabase',
      };
    }
    const { loginDemoTeacher } = await loadDemoStore();
    return loginDemoTeacher(email, password);
  },

  async signUpTeacher(email: string, password: string, fullName: string): Promise<TeacherProfile> {
    if (!useLiveSupabase()) {
      throw new Error('Đăng ký tài khoản mới chỉ khả dụng khi đã kết nối Supabase Live.');
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    if (error || !data.user) {
      throw new Error(error?.message || 'Đăng ký tài khoản Supabase thất bại.');
    }
    return {
      id: data.user.id,
      email: data.user.email ?? email,
      name: fullName || email,
      mode: 'supabase',
    };
  },

  async signOutTeacher(): Promise<void> {
    if (useLiveSupabase()) {
      const sb = getSupabaseClient();
      await sb?.auth.signOut();
      return;
    }
    const { logoutDemoTeacher } = await loadDemoStore();
    logoutDemoTeacher();
  },
};
