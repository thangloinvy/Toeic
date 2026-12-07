export interface ParsedRoute {
  portal: 'teacher' | 'student' | 'student_vocab' | 'student_hub';
  assignmentCode: string | null;
  studentId?: string | null;
  bookId?: string | null;
  isPreview: boolean;
}

export function parseCurrentRoute(): ParsedRoute {
  if (typeof window === 'undefined') {
    return {
      portal: 'teacher',
      assignmentCode: null,
      studentId: null,
      bookId: null,
      isPreview: false,
    };
  }

  const params = new URLSearchParams(window.location.search);
  const hashQueryPart = window.location.hash.includes('?')
    ? window.location.hash.split('?')[1]
    : '';
  const hashParams = new URLSearchParams(hashQueryPart);
  const isPreview =
    params.get('mode') === 'preview' || hashParams.get('mode') === 'preview';
  const queryStudentId = params.get('studentId') || hashParams.get('studentId') || null;
  const queryBookId = params.get('bookId') || hashParams.get('bookId') || null;

  const studentHubHashMatch = window.location.hash.match(/^#\/student(?:\/|\?|$)/i);
  if (studentHubHashMatch) {
    return {
      portal: 'student_hub',
      assignmentCode: null,
      studentId: queryStudentId,
      bookId: queryBookId,
      isPreview,
    };
  }

  const studentHubPathMatch = window.location.pathname.match(/\/student\/?$/i);
  if (studentHubPathMatch || params.get('portal') === 'student_hub') {
    return {
      portal: 'student_hub',
      assignmentCode: null,
      studentId: queryStudentId,
      bookId: queryBookId,
      isPreview,
    };
  }

  const vocabHashMatch = window.location.hash.match(/^#\/vocab(?:\/([^/?#]+))?/i);
  if (vocabHashMatch) {
    return {
      portal: 'student_vocab',
      assignmentCode: null,
      studentId: vocabHashMatch[1] ? decodeURIComponent(vocabHashMatch[1]) : null,
      isPreview,
    };
  }

  const vocabPathMatch = window.location.pathname.match(/\/vocab(?:\/([^/?#]+))?/i);
  if (vocabPathMatch) {
    return {
      portal: 'student_vocab',
      assignmentCode: null,
      studentId: vocabPathMatch[1] ? decodeURIComponent(vocabPathMatch[1]) : null,
      isPreview,
    };
  }

  const queryCode = params.get('exam');
  if (queryCode) {
    return {
      portal: 'student',
      assignmentCode: decodeURIComponent(queryCode.trim()),
      studentId: queryStudentId,
      isPreview,
    };
  }

  const hashMatch = window.location.hash.match(/^#\/exam\/([^/?#]+)/i);
  if (hashMatch?.[1]) {
    return {
      portal: 'student',
      assignmentCode: decodeURIComponent(hashMatch[1]),
      studentId: queryStudentId,
      isPreview,
    };
  }

  const pathMatch = window.location.pathname.match(/\/exam\/([^/?#]+)/i);
  if (pathMatch?.[1]) {
    return {
      portal: 'student',
      assignmentCode: decodeURIComponent(pathMatch[1]),
      studentId: queryStudentId,
      isPreview,
    };
  }

  if (window.location.pathname.toLowerCase().endsWith('/exam')) {
    return { portal: 'student', assignmentCode: '', studentId: queryStudentId, isPreview };
  }

  return { portal: 'teacher', assignmentCode: null, isPreview: false };
}

export function buildStudentExamLink(
  code: string,
  options?: { preview?: boolean; studentId?: string | null }
): string {
  const queryParts: string[] = [];
  if (options?.preview) queryParts.push('mode=preview');
  if (options?.preview && options?.studentId) {
    queryParts.push(`studentId=${encodeURIComponent(options.studentId)}`);
  }
  const previewSuffix = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
  if (typeof window === 'undefined') return `/exam/${code}${previewSuffix}`;
  if (window.location.protocol === 'file:') {
    const base = window.location.href.split('?')[0].split('#')[0];
    const extra = queryParts.length > 0 ? `&${queryParts.join('&')}` : '';
    return `${base}?exam=${encodeURIComponent(code)}${extra}`;
  }
  return `${window.location.origin}/exam/${encodeURIComponent(code)}${previewSuffix}`;
}

export function buildStudentVocabLink(
  studentId?: string | null,
  options?: { preview?: boolean }
): string {
  const basePath = studentId ? `/vocab/${encodeURIComponent(studentId)}` : '/vocab';
  const previewSuffix = options?.preview ? '?mode=preview' : '';
  if (typeof window === 'undefined') return `${basePath}${previewSuffix}`;
  if (window.location.protocol === 'file:') {
    const base = window.location.href.split('?')[0].split('#')[0];
    return `${base}#${basePath}${previewSuffix}`;
  }
  return `${window.location.origin}${basePath}${previewSuffix}`;
}

export function buildStudentHubLink(options?: {
  preview?: boolean;
  studentId?: string | null;
  bookId?: string | null;
}): string {
  const queryParts: string[] = [];
  if (options?.preview) queryParts.push('mode=preview');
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
