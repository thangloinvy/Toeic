import type { ComponentType } from 'react';
import { navigateButtonRow } from './horizontalNavigation';

export interface FcNotchedTabItem<T extends string = string> {
  id: T;
  label: string;
  icon: ComponentType<{ className?: string }>;
  badge?: number;
}

interface FcNotchedTabBarProps<T extends string = string> {
  items: readonly FcNotchedTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
}

export function FcNotchedTabBar<T extends string = string>({
  items,
  value,
  onChange,
}: FcNotchedTabBarProps<T>) {
  const activeIndex = items.findIndex(item => item.id === value);
  return (
    <nav
      aria-label="Điều hướng di động"
      className="fc-dock md:hidden grid px-1"
      onKeyDown={navigateButtonRow}
      style={{ gridTemplateColumns: `repeat(${Math.max(1, items.length)}, minmax(0, 1fr))` }}
    >
      {activeIndex >= 0 && (
        <span className="fc-dock-marker" aria-hidden="true"
          style={{ transform: `translateX(${activeIndex * 100}%)` }} />
      )}
      {items.map((item) => {
        const active = item.id === value;
        const Icon = item.icon;
        const badgeCount = item.badge ?? 0;
        return (
          <button key={item.id} type="button"
            aria-label={badgeCount ? `${item.label}, ${badgeCount} mục` : item.label}
            aria-current={active ? 'page' : undefined}
            onClick={() => onChange(item.id)}
            className="fc-dock-tab flex min-w-0 flex-col items-center gap-1 py-2">
            <span className="fc-dock-icon relative inline-flex items-center justify-center">
              <Icon className="size-[18px]" aria-hidden="true" />
              {badgeCount > 0 ? (
                <span aria-hidden="true" className="fc-dock-count absolute tabular-nums">
                  {badgeCount > 99 ? '99+' : badgeCount}
                </span>
              ) : null}
            </span>
            <span className="block max-w-full truncate text-center text-xs font-semibold leading-tight">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
