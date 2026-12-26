import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { shouldReduceMotion } from '../../utils/studentDisplayPrefs';
import type { UnifiedStudentTask } from '../../utils/studentUnifiedTasks';
import { navigateButtonRow } from '../ui/patterns/horizontalNavigation';
import type { AssignmentFilter } from './studentHubHelpers';

const filters = [
  { id: 'todo', label: 'Cần làm' },
  { id: 'redo', label: 'Cần sửa' },
  { id: 'completed', label: 'Đã xong' },
] as const;

interface Props {
  value: AssignmentFilter;
  groups: Record<AssignmentFilter, UnifiedStudentTask[]>;
  onChange: (filter: AssignmentFilter) => void;
  trackFilters: ReactNode;
  children: (filter: AssignmentFilter, preview: boolean) => ReactNode;
}

interface Swipe {
  pointer: number;
  x: number;
  y: number;
  time: number;
  width: number;
  tracking: boolean;
}

export function TodayTaskSwitcher({ value, groups, onChange, trackFilters, children }: Props) {
  const selected = filters.findIndex(filter => filter.id === value);
  const root = useRef<HTMLDivElement>(null);
  const swipe = useRef<Swipe | null>(null);
  // Only the adjacent page is mounted during a swipe. It stays inert until release.
  const [preview, setPreview] = useState<number | null>(null);

  function resetDrag() {
    swipe.current = null;
    root.current?.style.removeProperty('--drag-position');
    root.current?.removeAttribute('data-dragging');
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse') return;
    if (!event.isPrimary) {
      resetDrag();
      return;
    }
    // Leave edge swipes to browser history.
    if (event.clientX < 24 || event.clientX > window.innerWidth - 24) return;
    swipe.current = {
      pointer: event.pointerId, x: event.clientX, y: event.clientY,
      width: event.currentTarget.clientWidth, time: event.timeStamp, tracking: false,
    };
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const drag = swipe.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    const dx = drag.x - event.clientX;
    if (!drag.tracking) {
      const dy = Math.abs(drag.y - event.clientY);
      if (Math.max(Math.abs(dx), dy) < 8) return;
      if (Math.abs(dx) < dy * 1.25) return resetDrag();
      // Capture only after horizontal intent, so a tap still activates the task button.
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.tracking = true;
      root.current?.setAttribute('data-dragging', '');
    }
    const adjacent = selected + Math.sign(dx);
    const valid = dx !== 0 && !!filters[adjacent];
    const position = valid ? selected + Math.sign(dx) * Math.min(1, Math.abs(dx) / drag.width) : selected;
    root.current?.style.setProperty('--drag-position', String(position));
    if (!valid && preview !== null) setPreview(null);
    if (valid && preview !== adjacent && !shouldReduceMotion()) setPreview(adjacent);
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const drag = swipe.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    resetDrag();
    if (!drag.tracking) return;
    const dx = drag.x - event.clientX;
    const targetIndex = selected + Math.sign(dx);
    const target = filters[targetIndex];
    const flick = Math.abs(dx) >= 32 && Math.abs(dx) > (event.timeStamp - drag.time) * .5;
    if (!dx || !target) return setPreview(null);
    if (Math.abs(dx) < drag.width * .25 && !flick) return;
    setPreview(shouldReduceMotion() || Math.abs(dx) >= drag.width ? null : selected);
    if (root.current?.contains(document.activeElement)) {
      root.current.querySelectorAll<HTMLButtonElement>('.today-feed-filter')[targetIndex]
        ?.focus({ preventScroll: true });
    }
    onChange(target.id);
  }

  return (
    <div ref={root} className="today-task-switcher" style={{ '--selected': selected } as CSSProperties}>
      <div className="today-feed-filters" role="group" aria-label="Lọc bài tập theo trạng thái"
        onKeyDown={navigateButtonRow}>
        {filters.map(({ id, label }) => (
          <button type="button" key={id} aria-pressed={value === id}
            aria-controls="student-today-task-list" className="today-feed-filter"
            onClick={() => {
              resetDrag();
              setPreview(null);
              if (id !== value) onChange(id);
            }}>
            {label} <span className="today-filter-count">{groups[id].length}</span>
          </button>
        ))}
      </div>
      {trackFilters}
      <span className="sr-only" role="status">{filters[selected].label} · {groups[value].length} bài</span>
      <div id="student-today-task-list" className="today-task-viewport"
        onPointerDown={start} onPointerMove={move} onPointerUp={finish}
        onPointerCancel={resetDrag}
        onLostPointerCapture={event => {
          if (event.target === event.currentTarget) resetDrag();
        }}>
        {filters.map(({ id }, index) => {
          const inactive = index !== selected;
          if (inactive && index !== preview) return null;
          return (
            <div key={id} className="today-task-page" inert={inactive}
              style={{ '--page': index } as CSSProperties}
              onTransitionEnd={event => {
                if (event.target === event.currentTarget && inactive && !swipe.current?.tracking) setPreview(null);
              }}>
              {children(id, inactive)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
