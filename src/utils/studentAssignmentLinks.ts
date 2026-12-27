import {
  buildStudentExamLink,
  VALID_STUDENT_HUB_TABS,
  type StudentFocusedRoomKind,
  type StudentHubRouteTabId,
} from './routing';

export type StudentAssignmentLinkTarget =
  | { kind: 'exam'; code: string }
  | { kind: 'reading_book'; bookId: string; sectionId?: string | null }
  | { kind: 'text_worksheet'; worksheetId: string; sectionId?: string | null }
  | { kind: 'video_worksheet'; videoId: string }
  | { kind: 'writing_task'; taskId: string }
  | { kind: 'structure_clinic'; clinicId: string }
  | { kind: 'speaking_task'; taskId: string }
  | { kind: 'speed_reading_task'; taskId: string };

export interface StudentDeepLink {
  tab: StudentHubRouteTabId | null;
  room: StudentFocusedRoomKind | null;
  bookId: string | null;
  sectionId: string | null;
  videoId: string | null;
  taskId: string | null;
  clinicId: string | null;
}

const VALID_FOCUSED_ROOMS: readonly StudentFocusedRoomKind[] = [
  'video',
  'error_redo',
  'listening_redo',
  'practice',
];

export const STUDENT_ASSIGNMENT_KIND_LABELS: Record<
  StudentAssignmentLinkTarget['kind'],
  string
> = {
  exam: 'Bài tập / Đề luyện tập',
  reading_book: 'Sách Đọc mở rộng',
  text_worksheet: 'Phiếu bài tập',
  video_worksheet: 'Bài tập Video',
  writing_task: 'Bài luyện viết Writing',
  structure_clinic: 'Phiếu Phòng khám Cấu trúc',
  speaking_task: 'Bài luyện nói Speaking',
  speed_reading_task: 'Bài luyện Đọc nhanh',
};

function buildStudentPathWithQuery(
  query: Record<string, string | null | undefined>,
  options?: { origin?: string; fileBaseHref?: string }
): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    const clean = typeof v === 'string' ? v.trim() : '';
    if (clean) params.set(k, clean);
  }
  const qs = params.toString();
  const rel = qs ? `/student?${qs}` : '/student';

  if (options?.fileBaseHref) {
    const base = options.fileBaseHref.split('?')[0].split('#')[0];
    return `${base}#${rel}`;
  }
  if (options?.origin) {
    return `${options.origin.replace(/\/+$/, '')}${rel}`;
  }
  if (typeof window === 'undefined') return rel;
  if (window.location.protocol === 'file:') {
    const base = window.location.href.split('?')[0].split('#')[0];
    return `${base}#${rel}`;
  }
  return `${window.location.origin}${rel}`;
}

export function buildStudentAssignmentLink(
  target: StudentAssignmentLinkTarget,
  options?: { origin?: string; fileBaseHref?: string }
): string {
  if (target.kind === 'exam') {
    const code = target.code.trim();
    if (options?.fileBaseHref) {
      const base = options.fileBaseHref.split('?')[0].split('#')[0];
      return `${base}?exam=${encodeURIComponent(code)}`;
    }
    if (options?.origin) {
      return `${options.origin.replace(/\/+$/, '')}/exam/${encodeURIComponent(code)}`;
    }
    return buildStudentExamLink(code);
  }

  switch (target.kind) {
    case 'reading_book':
      return buildStudentPathWithQuery(
        { tab: 'reading', bookId: target.bookId, sectionId: target.sectionId },
        options
      );
    case 'text_worksheet':
      return buildStudentPathWithQuery(
        { tab: 'reading', bookId: target.worksheetId, sectionId: target.sectionId },
        options
      );
    case 'video_worksheet':
      return buildStudentPathWithQuery(
        { room: 'video', videoId: target.videoId },
        options
      );
    case 'writing_task':
      return buildStudentPathWithQuery(
        { tab: 'writing', taskId: target.taskId },
        options
      );
    case 'structure_clinic':
      return buildStudentPathWithQuery(
        { tab: 'writing', clinicId: target.clinicId },
        options
      );
    case 'speaking_task':
      return buildStudentPathWithQuery(
        { tab: 'speaking', taskId: target.taskId },
        options
      );
    case 'speed_reading_task':
      return buildStudentPathWithQuery(
        { tab: 'speed-reading', taskId: target.taskId },
        options
      );
  }
}

export function parseStudentDeepLink(
  search?: string,
  hash?: string
): StudentDeepLink {
  const rawSearch =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  const rawHash =
    hash !== undefined
      ? hash
      : typeof window !== 'undefined'
        ? window.location.hash
        : '';

  const searchParams = new URLSearchParams(rawSearch);
  const hashQuery = rawHash.includes('?') ? rawHash.split('?')[1] : '';
  const hashParams = new URLSearchParams(hashQuery);

  const readParam = (key: string): string | null => {
    const val = (searchParams.get(key) ?? hashParams.get(key) ?? '').trim();
    return val || null;
  };

  const rawTab = readParam('tab');
  let tab: StudentHubRouteTabId | null =
    rawTab && (VALID_STUDENT_HUB_TABS as readonly string[]).includes(rawTab)
      ? (rawTab as StudentHubRouteTabId)
      : null;

  const rawRoom = readParam('room');
  let room: StudentFocusedRoomKind | null =
    rawRoom && (VALID_FOCUSED_ROOMS as readonly string[]).includes(rawRoom)
      ? (rawRoom as StudentFocusedRoomKind)
      : null;

  const bookId = readParam('bookId');
  const sectionId = readParam('sectionId');
  const videoId = readParam('videoId');
  const taskId = readParam('taskId');
  const clinicId = readParam('clinicId');

  if (!tab && bookId) tab = 'reading';
  if (!tab && clinicId) tab = 'writing';
  if (!room && videoId) room = 'video';

  return {
    tab,
    room,
    bookId,
    sectionId,
    videoId,
    taskId,
    clinicId,
  };
}

export function hasStudentDeepLinkTarget(link: StudentDeepLink): boolean {
  return Boolean(link.bookId || link.videoId || link.taskId || link.clinicId);
}

export function buildStudentAssignmentInviteMessage(params: {
  target: StudentAssignmentLinkTarget;
  title: string;
  subtitle?: string | null;
  recipientName?: string | null;
  trackLabel?: string | null;
  timeLimitMinutes?: number | null;
  dueAt?: string | null;
  studentPin?: string | null;
  note?: string | null;
  link?: string;
}): string {
  const kindLabel = STUDENT_ASSIGNMENT_KIND_LABELS[params.target.kind];
  const link = params.link ?? buildStudentAssignmentLink(params.target);
  const greetingName = params.recipientName?.trim() || 'em';
  const trackText = params.trackLabel?.trim() ? ` (${params.trackLabel.trim()})` : '';
  const titleText = params.subtitle?.trim()
    ? `${params.title.trim()} — ${params.subtitle.trim()}`
    : params.title.trim();

  const lines: string[] = [
    `Chào ${greetingName}, thầy/cô gửi ${kindLabel.toLowerCase()}${trackText}:`,
    `• Bài: ${titleText}`,
  ];

  if (typeof params.timeLimitMinutes === 'number' && params.timeLimitMinutes > 0) {
    lines.push(`• Thời gian: ${params.timeLimitMinutes} phút`);
  }

  if (params.dueAt) {
    const parsedDue = Date.parse(params.dueAt);
    if (Number.isFinite(parsedDue)) {
      lines.push(
        `• Hạn hoàn thành: ${new Date(parsedDue).toLocaleString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })}`
      );
    }
  }

  if (params.note?.trim()) {
    lines.push(`• Lời dặn: "${params.note.trim()}"`);
  }

  lines.push(`• Link làm bài: ${link}`);

  if (params.studentPin?.trim()) {
    lines.push(`• Mã PIN của em: ${params.studentPin.trim()}`);
  }

  lines.push(
    'Em bấm vào link để mở thẳng bài tập (nhập mã PIN cá nhân nếu trình duyệt yêu cầu) nhé!'
  );

  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '-9999px';
    document.body.appendChild(textarea);
    try {
      textarea.select();
      return document.execCommand('copy');
    } finally {
      textarea.remove();
    }
  } catch {
    return false;
  }
}
