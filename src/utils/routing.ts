export interface ParsedRoute {
  portal: 'teacher' | 'student' | 'student_vocab';
  assignmentCode: string | null;
  studentId?: string | null;
  isPreview: boolean;
}

export function parseCurrentRoute(): ParsedRoute {
  if (typeof window === 'undefined') {
    return { portal: 'teacher', assignmentCode: null, studentId: null, isPreview: false };
  }

  const params = new URLSearchParams(window.location.search);
  const hashQueryPart = window.location.hash.includes('?')
    ? window.location.hash.split('?')[1]
    : '';
  const hashParams = new URLSearchParams(hashQueryPart);
  const isPreview =
    params.get('mode') === 'preview' || hashParams.get('mode') === 'preview';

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
      isPreview,
    };
  }

  const hashMatch = window.location.hash.match(/^#\/exam\/([^/?#]+)/i);
  if (hashMatch?.[1]) {
    return {
      portal: 'student',
      assignmentCode: decodeURIComponent(hashMatch[1]),
      isPreview,
    };
  }

  const pathMatch = window.location.pathname.match(/\/exam\/([^/?#]+)/i);
  if (pathMatch?.[1]) {
    return {
      portal: 'student',
      assignmentCode: decodeURIComponent(pathMatch[1]),
      isPreview,
    };
  }

  if (window.location.pathname.toLowerCase().endsWith('/exam')) {
    return { portal: 'student', assignmentCode: '', isPreview };
  }

  return { portal: 'teacher', assignmentCode: null, isPreview: false };
}

export function buildStudentExamLink(code: string, options?: { preview?: boolean }): string {
  const previewSuffix = options?.preview ? '?mode=preview' : '';
  if (typeof window === 'undefined') return `/exam/${code}${previewSuffix}`;
  if (window.location.protocol === 'file:') {
    const base = window.location.href.split('?')[0].split('#')[0];
    return `${base}?exam=${encodeURIComponent(code)}${options?.preview ? '&mode=preview' : ''}`;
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

export function navigateToPath(path: string): void {
  if (typeof window === 'undefined') return;
  if (window.location.protocol === 'file:') {
    if (path.startsWith('/exam/')) {
      const code = path.slice('/exam/'.length);
      window.location.hash = `#/exam/${code}`;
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
