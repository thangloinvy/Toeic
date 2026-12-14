import type { ComponentType } from 'react';

export interface LucianNotchedTabItem<T extends string = string> {
  id: T;
  label: string;
  icon: ComponentType<{ className?: string }>;
  badge?: number;
}

interface LucianNotchedTabBarProps<T extends string = string> {
  items: readonly LucianNotchedTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
}

/** The legacy public name remains while the spring/notch becomes a static dock.
 * A filled marker and aria-current keep the active tab clear without movement. */
export function LucianNotchedTabBar<T extends string = string>({
  items,
  value,
  onChange,
}: LucianNotchedTabBarProps<T>) {
  return (
    <nav
      aria-label="Điều hướng di động"
      className="atelier-dock md:hidden grid px-1"
      style={{ gridTemplateColumns: `repeat(${Math.max(1, items.length)}, minmax(0, 1fr))` }}
    >
      {items.map((item) => {
        const active = item.id === value;
        const Icon = item.icon;
        const badgeCount = item.badge ?? 0;
        return (
          <button key={item.id} type="button"
            aria-label={badgeCount ? `${item.label}, ${badgeCount} mục` : item.label}
            aria-current={active ? 'page' : undefined}
            onClick={() => onChange(item.id)}
            className="atelier-dock-tab flex min-w-0 flex-col items-center justify-center gap-1 px-1 py-2">
            <span className="atelier-dock-icon relative inline-flex items-center justify-center">
              <Icon className="size-[18px]" aria-hidden="true" />
              {badgeCount > 0 ? (
                <span aria-hidden="true" className="atelier-dock-count absolute -top-0.5 right-0 px-1 tabular-nums">
                  {badgeCount > 99 ? '99+' : badgeCount}
                </span>
              ) : null}
            </span>
            <span className="block max-w-full truncate text-center text-[11px] font-semibold leading-tight">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
