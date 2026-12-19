import type { TeacherTab } from '../types';

export type StudentHubRouteTabId =
  | 'assignments'
  | 'insights'
  | 'srs'
  | 'arcade'
  | 'reading'
  | 'paraphrase'
  | 'speed-reading'
  | 'writing'
  | 'speaking';

export type StudentFocusedRoomKind =
  | 'video'
  | 'error_redo'
  | 'listening_redo'
  | 'practice';

export const VALID_TEACHER_TABS: readonly TeacherTab[] = [
  'classes',
  'assignments',
  'submissions',
  'error-bank',
  'vocab',
  'reading',
  'analytics',
  'writing',
  'speaking',
  'speed-reading',
];

export const VALID_STUDENT_HUB_TABS: readonly StudentHubRouteTabId[] = [
  'paraphrase',
  'assignments',
  'insights',
  'srs',
  'arcade',
  'reading',
  'speed-reading',
  'writing',
  'speaking',
];

const VALID_FOCUSED_ROOMS: readonly StudentFocusedRoomKind[] = [
  'video',
  'error_redo',
  'listening_redo',
  'practice',
];

export interface ParsedRoute {
  portal: 'teacher' | 'student' | 'student_vocab' | 'student_hub' | 'not_found';
  assignmentCode: string | null;
  studentId?: string | null;
  bookId?: string | null;
  quickToken?: string | null;
}

export function parseTeacherUrlState(search?: string): {
  tab: TeacherTab | null;
  classId: string | null;
} {
  const rawSearch =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  const params = new URLSearchParams(rawSearch);
  const rawTab = params.get('tab')?.trim() ?? '';
  const tab =
    rawTab === 'paraphrase' || (VALID_TEACHER_TABS as readonly string[]).includes(rawTab)
      ? (rawTab as TeacherTab)
      : null;
  const rawClass = params.get('class')?.trim() ?? '';
  const classId = rawClass && rawClass !== 'all' ? rawClass : null;
  return { tab, classId };
}

export function syncTeacherUrlState(
  params: { tab: TeacherTab; classId?: string | 'all' },
  mode: 'push' | 'replace' = 'push'
): void {
  if (typeof window === 'undefined' || window.location.protocol === 'file:') return;
  if (parseCurrentRoute().portal !== 'teacher') return;
  const url = new URL(window.location.href);
  url.searchParams.set('tab', params.tab);
  if (params.classId && params.classId !== 'all') {
    url.searchParams.set('class', params.classId);
  } else {
    url.searchParams.delete('class');
  }
  const nextRel = `${url.pathname}${url.search}${url.hash}`;
  const currentRel = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextRel === currentRel) return;
  if (mode === 'push') {
    window.history.pushState({ portal: 'teacher', tab: params.tab }, '', nextRel);
  } else {
    window.history.replaceState({ portal: 'teacher', tab: params.tab }, '', nextRel);
  }
}

export function parseStudentHubUrlState(search?: string): {
  tab: StudentHubRouteTabId | null;
  room: StudentFocusedRoomKind | null;
  bookId: string | null;
} {
  const rawSearch =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  const params = new URLSearchParams(rawSearch);
  const rawTab = params.get('tab')?.trim() ?? '';
  const tab = (VALID_STUDENT_HUB_TABS as readonly string[]).includes(rawTab)
    ? (rawTab as StudentHubRouteTabId)
    : null;
  const rawRoom = params.get('room')?.trim() ?? '';
  const room = (VALID_FOCUSED_ROOMS as readonly string[]).includes(rawRoom)
    ? (rawRoom as StudentFocusedRoomKind)
    : null;
  const rawBookId = params.get('bookId')?.trim() ?? '';
  return { tab, room, bookId: rawBookId || null };
}

export function syncStudentHubUrlState(
  params: {
    tab: StudentHubRouteTabId;
    room?: StudentFocusedRoomKind | null;
    bookId?: string | null;
    sectionId?: string | null;
    videoId?: string | null;
    taskId?: string | null;
    clinicId?: string | null;
  },
  mode: 'push' | 'replace' = 'push'
): void {
  if (typeof window === 'undefined' || window.location.protocol === 'file:') return;
  if (parseCurrentRoute().portal !== 'student_hub') return;
  const url = new URL(window.location.href);
  url.searchParams.delete('quick_token');
  url.searchParams.set('tab', params.tab);
  if (params.room) {
    url.searchParams.set('room', params.room);
  } else {
    url.searchParams.delete('room');
  }
  if (params.bookId) {
    url.searchParams.set('bookId', params.bookId);
  } else {
    url.searchParams.delete('bookId');
  }
  if (params.sectionId) {
    url.searchParams.set('sectionId', params.sectionId);
  } else {
    url.searchParams.delete('sectionId');
  }
  if (params.videoId) {
    url.searchParams.set('videoId', params.videoId);
  } else {
    url.searchParams.delete('videoId');
  }
  if (params.taskId) {
    url.searchParams.set('taskId', params.taskId);
  } else {
    url.searchParams.delete('taskId');
  }
  if (params.clinicId) {
    url.searchParams.set('clinicId', params.clinicId);
  } else {
    url.searchParams.delete('clinicId');
  }
  const nextRel = `${url.pathname}${url.search}${url.hash}`;
  const currentRel = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextRel === currentRel) return;
  if (mode === 'push') {
    window.history.pushState(
      { portal: 'student_hub', tab: params.tab, room: params.room ?? null },
      '',
      nextRel
    );
  } else {
    window.history.replaceState(
      { portal: 'student_hub', tab: params.tab, room: params.room ?? null },
      '',
      nextRel
    );
  }
}

export function parseCurrentRoute(): ParsedRoute {
  if (typeof window === 'undefined') {
    return {
      portal: 'teacher',
      assignmentCode: null,
      studentId: null,
      bookId: null,
    };
  }

  const params = new URLSearchParams(window.location.search);
  const hashQueryPart = window.location.hash.includes('?')
    ? window.location.hash.split('?')[1]
    : '';
  const hashParams = new URLSearchParams(hashQueryPart);
  const queryStudentId = params.get('studentId') || hashParams.get('studentId') || null;
  const queryBookId = params.get('bookId') || hashParams.get('bookId') || null;
  const queryQuickToken = params.get('quick_token') || hashParams.get('quick_token') || null;

  const studentHubHashMatch = window.location.hash.match(/^#\/student(?:\/|\?|$)/i);
  if (studentHubHashMatch) {
    return {
      portal: 'student_hub',
      assignmentCode: null,
      studentId: queryStudentId,
      bookId: queryBookId,
      quickToken: queryQuickToken,
    };
  }

  const studentHubPathMatch = window.location.pathname.match(/\/student\/?$/i);
  if (studentHubPathMatch || params.get('portal') === 'student_hub') {
    return {
      portal: 'student_hub',
      assignmentCode: null,
      studentId: queryStudentId,
      bookId: queryBookId,
      quickToken: queryQuickToken,
    };
  }

  const vocabHashMatch = window.location.hash.match(/^#\/vocab(?:\/([^/?#]+))?/i);
  if (vocabHashMatch) {
    return {
      portal: 'student_vocab',
      assignmentCode: null,
      studentId: vocabHashMatch[1] ? decodeURIComponent(vocabHashMatch[1]) : null,
    };
  }

  const vocabPathMatch = window.location.pathname.match(/\/vocab(?:\/([^/?#]+))?/i);
  if (vocabPathMatch) {
    return {
      portal: 'student_vocab',
      assignmentCode: null,
      studentId: vocabPathMatch[1] ? decodeURIComponent(vocabPathMatch[1]) : null,
    };
  }

  const queryCode = params.get('exam');
  if (queryCode) {
    return {
      portal: 'student',
      assignmentCode: decodeURIComponent(queryCode.trim()),
      studentId: queryStudentId,
    };
  }

  const hashMatch = window.location.hash.match(/^#\/exam\/([^/?#]+)/i);
  if (hashMatch?.[1]) {
    return {
      portal: 'student',
      assignmentCode: decodeURIComponent(hashMatch[1]),
      studentId: queryStudentId,
    };
  }

  const pathMatch = window.location.pathname.match(/\/exam\/([^/?#]+)/i);
  if (pathMatch?.[1]) {
    return {
      portal: 'student',
      assignmentCode: decodeURIComponent(pathMatch[1]),
      studentId: queryStudentId,
    };
  }

  const pathname = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (pathname.endsWith('/exam')) {
    return { portal: 'student', assignmentCode: '', studentId: queryStudentId };
  }

  // Keep legacy entry aliases and file-based demo exports working.
  if (window.location.protocol === 'file:' ||
      ['', '/index.html', '/teacher', '/login', '/video'].includes(pathname)) {
    return { portal: 'teacher', assignmentCode: null };
  }
  return { portal: 'not_found', assignmentCode: null };
}

export function buildStudentExamLink(code: string): string {
  if (typeof window === 'undefined') return `/exam/${code}`;
  if (window.location.protocol === 'file:') {
    const base = window.location.href.split('?')[0].split('#')[0];
    return `${base}?exam=${encodeURIComponent(code)}`;
  }
  return `${window.location.origin}/exam/${encodeURIComponent(code)}`;
}

export function buildStudentVocabLink(studentId?: string | null): string {
  const basePath = studentId ? `/vocab/${encodeURIComponent(studentId)}` : '/vocab';
  if (typeof window === 'undefined') return basePath;
  if (window.location.protocol === 'file:') {
    const base = window.location.href.split('?')[0].split('#')[0];
    return `${base}#${basePath}`;
  }
  return `${window.location.origin}${basePath}`;
}

export function buildStudentHubLink(options?: {
  studentId?: string | null;
  bookId?: string | null;
}): string {
  const queryParts: string[] = [];
  if (options?.studentId) {
    queryParts.push(`studentId=${encodeURIComponent(options.studentId)}`);
  }
  if (options?.bookId) {
    queryParts.push(`bookId=${encodeURIComponent(options.bookId)}`);
  }
  const suffix = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
  const basePath = `/student${suffix}`;
  if (typeof window === 'undefined') return basePath;
  if (window.location.protocol === 'file:') {
    const base = window.location.href.split('?')[0].split('#')[0];
    return `${base}#${basePath}`;
  }
  return `${window.location.origin}${basePath}`;
}

export function navigateToPath(path: string): void {
  if (typeof window === 'undefined') return;
  if (window.location.protocol === 'file:') {
    if (path.startsWith('/exam/') || path.startsWith('/student') || path.startsWith('/vocab')) {
      window.location.hash = `#${path}`;
    } else {
      window.location.hash = '';
      const cleanUrl = window.location.href.split('?')[0].split('#')[0];
      window.history.replaceState({}, '', cleanUrl);
    }
    window.dispatchEvent(new Event('popstate'));
    return;
  }
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}
