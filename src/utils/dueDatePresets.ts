export type DueDatePresetId =
  | 'tonight_22'
  | 'tomorrow_22'
  | 'plus_3_days'
  | 'this_sunday'
  | 'none';

export const DUE_DATE_PRESETS: Array<{
  id: DueDatePresetId;
  label: string;
}> = [
  { id: 'tonight_22', label: 'Tối nay 22:00' },
  { id: 'tomorrow_22', label: 'Ngày mai 22:00' },
  { id: 'plus_3_days', label: '3 ngày tới' },
  { id: 'this_sunday', label: 'Chủ nhật tuần này' },
  { id: 'none', label: 'Không giới hạn' },
];

function formatLocalDatetimeInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${hh}:${mm}`;
}

/**
 * Computes a local `YYYY-MM-DDTHH:mm` value suitable for `<input type="datetime-local" />`.
 */
export function computeDueDateLocalValue(
  presetId: DueDatePresetId,
  now: Date = new Date()
): string {
  if (presetId === 'none') return '';

  const d = new Date(now.getTime());
  if (presetId === 'tonight_22') {
    d.setHours(22, 0, 0, 0);
    if (d.getTime() <= now.getTime()) {
      d.setDate(d.getDate() + 1);
    }
    return formatLocalDatetimeInput(d);
  }

  if (presetId === 'tomorrow_22') {
    d.setDate(d.getDate() + 1);
    d.setHours(22, 0, 0, 0);
    return formatLocalDatetimeInput(d);
  }

  if (presetId === 'plus_3_days') {
    d.setDate(d.getDate() + 3);
    d.setHours(22, 0, 0, 0);
    return formatLocalDatetimeInput(d);
  }

  // this_sunday: upcoming Sunday 22:00 (if today is Sunday before 22:00, stay today; else next Sunday)
  const dayOfWeek = d.getDay(); // 0 = Sunday
  let daysToAdd = (7 - dayOfWeek) % 7;
  d.setDate(d.getDate() + daysToAdd);
  d.setHours(22, 0, 0, 0);
  if (d.getTime() <= now.getTime()) {
    d.setDate(d.getDate() + 7);
  }
  return formatLocalDatetimeInput(d);
}

export function isoToDateTimeLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return formatLocalDatetimeInput(d);
}

export function toIsoFromLocalInput(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
