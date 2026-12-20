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
  new: { label: 'Mới sai', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  reviewing: { label: 'Đang ôn tập', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  resolved: { label: 'Đã xử lý câu cũ', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  mastered: { label: 'Đã làm chủ', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  relapsed: { label: 'Tái phát cần vá', cls: 'bg-rose-100 text-rose-900 border-rose-300' },
};

export const TAG_MASTERY_STYLE: Record<
  TagMasteryStatus,
  { label: string; cardCls: string; badgeCls: string }
> = {
  relapsed: {
    label: 'Tái phát · Vá gấp',
    cardCls: 'border-rose-300 bg-rose-50/70',
    badgeCls: 'bg-rose-600 text-white border-rose-700',
  },
  weak: {
    label: 'Còn yếu',
    cardCls: 'border-slate-200 bg-white',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  resolved_only: {
    label: 'Mới sửa câu cũ (chưa Transfer)',
    cardCls: 'border-sky-200 bg-sky-50/50',
    badgeCls: 'bg-sky-100 text-sky-900 border-sky-200',
  },
  in_transfer: {
    label: 'Đang chuyển giao câu MỚI',
    cardCls: 'border-amber-200 bg-amber-50/50',
    badgeCls: 'bg-amber-100 text-amber-900 border-amber-200',
  },
  mastered: {
    label: 'Đã làm chủ (Transfer-Verified)',
    cardCls: 'border-emerald-200 bg-emerald-50/50',
    badgeCls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
};

export function eConfidence(item: ErrorBankRecord): number {
  return Number(item.auto_confidence ?? 0);
}
