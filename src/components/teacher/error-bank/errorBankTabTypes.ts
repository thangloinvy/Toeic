import type {
  ErrorBankRecord,
  ErrorStatus,
  StudentRecord,
  TagMasteryStatus,
  ToeicPart,
} from '../../../types';
import type { PickedOptionInfo } from '../../../utils/errorBankInsights';

export type ErrorBankMode = 'individual' | 'class_hotspots';

export interface ClassHotspotGroup {
  key: string;
  questionId: string | null;
  part: ToeicPart;
  sourceLabel: string;
  questionText: string;
  options: Record<string, string>;
  correctOption: string;
  passageText?: string | null;
  audioScript?: string | null;
  audioUrl?: string | null;
  explanation: string;
  evidenceSentence?: string | null;
  items: ErrorBankRecord[];
  uniqueStudents: Array<{
    student: StudentRecord;
    pickedOption: string;
    pickInfo: PickedOptionInfo;
    wrongCount: number;
  }>;
  topWrongOption: string | null;
  topWrongCount: number;
  totalMissCount: number;
}

export const STATUS_BADGE: Record<ErrorStatus, { label: string; cls: string }> = {
  new: { label: 'Mới sai', cls: 'bg-fc-error-bg text-fc-error border-fc-error/30' },
  reviewing: { label: 'Đang ôn tập', cls: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30' },
  resolved: { label: 'Đã xử lý câu cũ', cls: 'bg-fc-selected text-fc-pressed border-fc-selected-border' },
  mastered: { label: 'Đã làm chủ', cls: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30' },
  relapsed: { label: 'Tái phát cần vá', cls: 'bg-fc-error-bg text-fc-error border-fc-error/30' },
};

export const TAG_MASTERY_STYLE: Record<
  TagMasteryStatus,
  { label: string; cardCls: string; badgeCls: string }
> = {
  relapsed: {
    label: 'Tái phát · Vá gấp',
    cardCls: 'border-fc-error/30 bg-fc-error-bg/70',
    badgeCls: 'bg-fc-error text-white border-fc-error',
  },
  weak: {
    label: 'Còn yếu',
    cardCls: 'border-fc-divider bg-white',
    badgeCls: 'bg-fc-error-bg text-fc-error border-fc-error/30',
  },
  resolved_only: {
    label: 'Mới sửa câu cũ (chưa Transfer)',
    cardCls: 'border-fc-selected-border bg-fc-selected/50',
    badgeCls: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  },
  in_transfer: {
    label: 'Đang chuyển giao câu MỚI',
    cardCls: 'border-fc-pending/30 bg-fc-pending-bg/50',
    badgeCls: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
  },
  mastered: {
    label: 'Đã làm chủ (Transfer-Verified)',
    cardCls: 'border-fc-success/30 bg-fc-success-bg/50',
    badgeCls: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
  },
};

export function eConfidence(item: ErrorBankRecord): number {
  return Number(item.auto_confidence ?? 0);
}
