export interface ParsedRoute {
  portal: 'teacher' | 'student' | 'student_vocab' | 'student_hub';
  assignmentCode: string | null;
  studentId?: string | null;
  bookId?: string | null;
  quickToken?: string | null;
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

  if (window.location.pathname.toLowerCase().endsWith('/exam')) {
    return { portal: 'student', assignmentCode: '', studentId: queryStudentId };
  }

  return { portal: 'teacher', assignmentCode: null };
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
