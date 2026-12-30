import { DEMO_TEACHER_ACCOUNT } from '../../data/demoSeed';
import { TeacherProfile } from '../../types';

const DEMO_AUTH_KEY = 'toeic_cbt_demo_auth_v1';

export function getDemoTeacherSession(): TeacherProfile | null {
  try {
    const raw = localStorage.getItem(DEMO_AUTH_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as TeacherProfile;
  } catch {
    return null;
  }
}

export function loginDemoTeacher(email: string, password: string): TeacherProfile {
  const e = email.trim().toLowerCase();
  if (
    e === DEMO_TEACHER_ACCOUNT.email.toLowerCase() &&
    password === DEMO_TEACHER_ACCOUNT.password
  ) {
    const profile: TeacherProfile = {
      id: DEMO_TEACHER_ACCOUNT.id,
      email: DEMO_TEACHER_ACCOUNT.email,
      name: DEMO_TEACHER_ACCOUNT.name,
      mode: 'demo',
    };
    localStorage.setItem(DEMO_AUTH_KEY, JSON.stringify(profile));
    return profile;
  }
  throw new Error(
    `Tài khoản Demo mặc định: ${DEMO_TEACHER_ACCOUNT.email} / ${DEMO_TEACHER_ACCOUNT.password}`
  );
}

export function logoutDemoTeacher(): void {
  try {
    localStorage.removeItem(DEMO_AUTH_KEY);
  } catch {
    // ignore
  }
}
