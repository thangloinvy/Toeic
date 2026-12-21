import React from 'react';
import {
  BookOpen,
  FileText,
  Headphones,
  Mic,
  PenTool,
  PlayCircle,
  RotateCcw,
  Stethoscope,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  EXAM_DRAFT_TTL_MS,
  FALLBACK_LS_DRAFT_PREFIX,
  buildExamDraftKey,
} from '../../utils/examDraftStore';
import { getExamDraftStorageKey } from '../../services/dataService';
import type { StudentAssignmentIconName } from '../../utils/studentCopyFormatter';
import type { UnifiedStudentTaskKind } from '../../utils/studentUnifiedTasks';

export type StudentHubTabId =
  | 'assignments'
  | 'insights'
  | 'srs'
  | 'arcade'
  | 'reading'
  | 'speed-reading'
  | 'writing'
  | 'speaking'
  | 'paraphrase';

export type PrimaryNavTab = 'assignments' | 'reading' | 'writing' | 'vocab' | 'insights';
export type AssignmentFilter = 'todo' | 'redo' | 'completed';

export function getTodayAssignmentFilter(studentId: string | undefined): AssignmentFilter {
  try {
    const value = studentId && sessionStorage.getItem(`fluencycoach:today-filter:${studentId}`);
    if (value === 'redo' || value === 'completed') return value;
  } catch {
    /* Keep the default when session storage is unavailable. */
  }
  return 'todo';
}

export const COCKPIT_KIND_META: Record<
  UnifiedStudentTaskKind,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  error_redo: {
    label: 'Làm lại câu yếu',
    icon: RotateCcw,
  },
  listening_redo: {
    label: 'Nghe 2 bước (Redo)',
    icon: Headphones,
  },
  exam: {
    label: 'Đề thi',
    icon: FileText,
  },
  worksheet: { label: 'Phiếu bài tập', icon: FileText },
  video_worksheet: {
    label: 'Xem video & trả lời',
    icon: PlayCircle,
  },
  writing: {
    label: 'IELTS Writing',
    icon: PenTool,
  },
  structure_clinic: {
    label: 'Phòng khám Cấu trúc',
    icon: Stethoscope,
  },
  speaking: {
    label: 'Speaking',
    icon: Mic,
  },
  speed_reading: {
    label: 'Đọc nhanh',
    icon: Zap,
  },
  reading: {
    label: 'Đọc mở rộng',
    icon: BookOpen,
  },
};

export const EXAM_TYPE_ICON_MAP: Record<
  StudentAssignmentIconName,
  React.ComponentType<{ className?: string }>
> = {
  zap: Zap,
  target: Target,
  trophy: Trophy,
  'file-text': FileText,
};

export function formatVietnameseWeekdayDate(d: Date): string {
  const days = [
    'Chủ nhật',
    'Thứ Hai',
    'Thứ Ba',
    'Thứ Tư',
    'Thứ Năm',
    'Thứ Sáu',
    'Thứ Bảy',
  ];
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${days[d.getDay()] ?? ''}, ${dd}/${mm}`;
}

export function formatSmartDueBadge(
  dueAt: string,
  isOverdue: boolean
): { label: string; urgent: boolean } {
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) {
    return { label: 'Có hạn nộp', urgent: false };
  }
  const now = new Date();
  const timeStr = due.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const isSameDay =
    due.getFullYear() === now.getFullYear() &&
    due.getMonth() === now.getMonth() &&
    due.getDate() === now.getDate();
  const dateStr = `${String(due.getDate()).padStart(2, '0')}/${String(
    due.getMonth() + 1
  ).padStart(2, '0')}`;

  if (isOverdue) {
    return {
      label: isSameDay ? `Quá hạn: ${timeStr} hôm nay` : `Quá hạn: ${timeStr} · ${dateStr}`,
      urgent: true,
    };
  }
  const diffMs = due.getTime() - now.getTime();
  if (diffMs <= 24 * 3600 * 1000) {
    return {
      label: isSameDay ? `Hạn: ${timeStr} hôm nay` : `Hạn: ${timeStr} · ${dateStr}`,
      urgent: true,
    };
  }
  return {
    label: `Hạn: ${timeStr} · ${dateStr}`,
    urgent: false,
  };
}

export function hasBrowserDraftForCode(code: string, studentId: string): boolean {
  if (typeof window === 'undefined' || !code.trim()) return false;
  const markers = [
    FALLBACK_LS_DRAFT_PREFIX + buildExamDraftKey(studentId, code),
    getExamDraftStorageKey(code),
  ];
  return markers.some((key) => {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return false;
      const draft = JSON.parse(raw);
      return (
        draft?.studentId === studentId &&
        (draft.status === 'pending_sync' ||
          (Number.isFinite(draft.updatedAt) &&
            draft.updatedAt > 0 &&
            Date.now() - draft.updatedAt <= EXAM_DRAFT_TTL_MS))
      );
    } catch {
      return false;
    }
  });
}

export class StudentLoadTimeout extends Error {}

export const OFFLINE_LOGIN =
  'Không có kết nối mạng. Em kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại.';

export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  timeoutMessage: string
): Promise<T> {
  let timer: number | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = window.setTimeout(() => {
          reject(new StudentLoadTimeout(timeoutMessage));
        }, ms);
      }),
    ]);
  } finally {
    if (timer !== null) {
      window.clearTimeout(timer);
    }
  }
}
