import React, { useEffect, useState } from 'react';
import { Type } from 'lucide-react';

export type StudentFontScale = 'sm' | 'md' | 'lg' | 'xl';

const STORAGE_KEY = 'student_portal_font_scale';
const SCALE_CLASSES: StudentFontScale[] = ['sm', 'md', 'lg', 'xl'];
const CHANGE_EVENT = 'student-font-scale-changed';

export function loadStudentFontScale(): StudentFontScale {
  if (typeof window === 'undefined') return 'md';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'sm' || saved === 'md' || saved === 'lg' || saved === 'xl') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'md';
}

export function applyStudentFontScaleToDocument(scale: StudentFontScale): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const s of SCALE_CLASSES) {
    root.classList.remove(`student-scale-${s}`);
  }
  root.classList.add(`student-scale-${scale}`);
}

export function clearStudentFontScaleFromDocument(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const s of SCALE_CLASSES) {
    root.classList.remove(`student-scale-${s}`);
  }
}

const SCALE_OPTIONS: Array<{
  id: StudentFontScale;
  label: string;
  hint: string;
}> = [
  { id: 'sm', label: 'A-', hint: 'Cỡ nhỏ hơn một chút (95%)' },
  { id: 'md', label: 'Chuẩn', hint: 'Cỡ chuẩn dễ đọc (100%)' },
  { id: 'lg', label: 'A+', hint: 'Cỡ to rõ (112%)' },
  { id: 'xl', label: 'A++', hint: 'Cỡ siêu lớn (125%)' },
];

export const StudentFontScaleControl: React.FC<{
  compact?: boolean;
  stepperOnly?: boolean;
  value?: StudentFontScale;
  onChange?: (next: StudentFontScale) => void;
}> = ({ compact = false, stepperOnly = false, value, onChange }) => {
  const isControlled = value !== undefined && typeof onChange === 'function';
  const [scale, setScale] = useState<StudentFontScale>(() => loadStudentFontScale());
  const activeScale = isControlled ? value : scale;

  useEffect(() => {
    if (isControlled) return;
    applyStudentFontScaleToDocument(scale);
    const onSync = (e: Event) => {
      const next = (e as CustomEvent<StudentFontScale>).detail;
      if (next && next !== scale) {
        setScale(next);
      }
    };
    window.addEventListener(CHANGE_EVENT, onSync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onSync);
    };
  }, [isControlled, scale]);

  const handleSelect = (next: StudentFontScale) => {
    if (isControlled) {
      onChange(next);
      return;
    }
    setScale(next);
    applyStudentFontScaleToDocument(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent<StudentFontScale>(CHANGE_EVENT, { detail: next }));
  };

  if (stepperOnly) {
    const curIdx = SCALE_CLASSES.indexOf(activeScale);
    const canDecrease = curIdx > 0;
    const canIncrease = curIdx < SCALE_CLASSES.length - 1;
    return (
      <div
        className="inline-flex items-center rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] p-0.5 shadow-2xs"
        role="group"
        aria-label="Điều chỉnh cỡ chữ học sinh"
      >
        <button
          type="button"
          disabled={!canDecrease}
          onClick={() => canDecrease && handleSelect(SCALE_CLASSES[curIdx - 1])}
          title="Thu nhỏ cỡ chữ"
          className="size-11 rounded-lg text-xs font-extrabold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
        >
          A-
        </button>
        <span className="w-px h-4 bg-[var(--fc-ui-divider)]" aria-hidden="true" />
        <button
          type="button"
          disabled={!canIncrease}
          onClick={() => canIncrease && handleSelect(SCALE_CLASSES[curIdx + 1])}
          title="Phóng to cỡ chữ"
          className="size-11 rounded-lg text-xs font-extrabold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
        >
          A+
        </button>
      </div>
    );
  }

  return (
    <div
      className="inline-flex flex-wrap max-w-full items-center gap-1 bg-fc-workspace border border-fc-divider rounded-xl p-1"
      role="group"
      aria-label="Điều chỉnh cỡ chữ học sinh"
    >
      {!compact ? (
        <span className="inline-flex items-center gap-1 px-2 text-xs sm:text-sm font-bold text-fc-text">
          <Type className="w-3.5 h-3.5 text-fc-primary" />
          <span className="hidden sm:inline">Cỡ chữ:</span>
        </span>
      ) : null}
      {SCALE_OPTIONS.map((opt) => {
        const active = activeScale === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            title={opt.hint}
            aria-pressed={active}
            onClick={() => handleSelect(opt.id)}
            className={`min-h-11 min-w-11 px-2 py-1 rounded-lg text-xs sm:text-sm font-bold transition-all ${
              active
                ? 'bg-fc-primary text-white shadow-2xs'
                : 'text-fc-text hover:bg-white hover:text-fc-text'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};
