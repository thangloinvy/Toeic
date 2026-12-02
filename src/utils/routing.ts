export interface ParsedRoute {
  portal: 'teacher' | 'student';
  assignmentCode: string | null;
}

export function parseCurrentRoute(): ParsedRoute {
  if (typeof window === 'undefined') {
    return { portal: 'teacher', assignmentCode: null };
  }

  const params = new URLSearchParams(window.location.search);
  const queryCode = params.get('exam');
  if (queryCode) {
    return { portal: 'student', assignmentCode: decodeURIComponent(queryCode.trim()) };
  }

  const hashMatch = window.location.hash.match(/^#\/exam\/([^/?#]+)/i);
  if (hashMatch?.[1]) {
    return { portal: 'student', assignmentCode: decodeURIComponent(hashMatch[1]) };
  }

  const pathMatch = window.location.pathname.match(/\/exam\/([^/?#]+)/i);
  if (pathMatch?.[1]) {
    return { portal: 'student', assignmentCode: decodeURIComponent(pathMatch[1]) };
  }

  if (window.location.pathname.toLowerCase().endsWith('/exam')) {
    return { portal: 'student', assignmentCode: '' };
  }

  return { portal: 'teacher', assignmentCode: null };
}

export function buildStudentExamLink(code: string): string {
  if (typeof window === 'undefined') return `/exam/${code}`;
  if (window.location.protocol === 'file:') {
    return `${window.location.href.split('?')[0].split('#')[0]}?exam=${encodeURIComponent(code)}`;
  }
  return `${window.location.origin}/exam/${encodeURIComponent(code)}`;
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
