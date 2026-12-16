import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { LucianRailGroup } from './LucianExpandingRail';

interface LucianRadialMobileMenuProps<T extends string = string> {
  open: boolean;
  onClose: () => void;
  groups: readonly LucianRailGroup<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  originCoords?: { x: number; y: number } | null;
  brandTitle?: string;
  footerSlot?: React.ReactNode;
}

/**
 * #045 LucianRadialMobileMenu — Full-screen dark radial navigation overlay
 * expanding smoothly from trigger center via `clip-path: circle(150vmax at var(--cx) var(--cy))`
 * for Teacher Portal on screens < 1024px.
 */
export function LucianRadialMobileMenu<T extends string = string>({
  open,
  onClose,
  groups,
  activeId,
  onSelect,
  originCoords,
  brandTitle = 'Fluency Coach',
  footerSlot,
}: LucianRadialMobileMenuProps<T>) {
  const [visible, setVisible] = useState(open);

  useEffect(() => {
    if (open) {
      setVisible(true);
      return;
    }
    const t = window.setTimeout(() => setVisible(false), 580);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!visible && !open) return null;

  const cx = originCoords?.x ?? 28;
  const cy = originCoords?.y ?? 28;

  return (
    <div
      data-open={open ? 'true' : 'false'}
      style={
        {
          '--cx': `${cx}px`,
          '--cy': `${cy}px`,
        } as React.CSSProperties
      }
      className="lucian-radial-overlay lg:hidden fixed inset-0 z-50 text-white flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5">
          <span
            style={{ background: 'var(--ux-grad)' }}
            className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-extrabold text-white"
          >
            FC
          </span>
          <span className="text-base font-extrabold tracking-tight">
            {brandTitle}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-transform active:scale-95"
          aria-label="Đóng menu điều hướng"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav
        aria-label="Điều hướng Cổng Giáo viên"
        className="flex-1 overflow-y-auto px-5 py-5 space-y-6 clean-scroll"
      >
        {groups.map((grp, grpIdx) => (
          <div key={grp.title} className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-white/50 px-1">
              {grp.title}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {grp.items.map((item, idx) => {
                const active = item.id === activeId;
                const Icon = item.icon;
                const count = item.badge ?? 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      onSelect(item.id);
                      onClose();
                    }}
                    style={
                      open
                        ? {
                            animation: `lucian-item-stagger 0.36s var(--ux-ease) forwards`,
                            animationDelay: `${120 + (grpIdx * 3 + idx) * 30}ms`,
                            opacity: 0,
                          }
                        : undefined
                    }
                    className={`min-h-[50px] px-4 py-3 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors ${
                      active
                        ? 'bg-white text-[var(--ux-ink)] font-extrabold shadow-lg'
                        : 'bg-white/8 text-white hover:bg-white/15 font-semibold'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-5 h-5 shrink-0" />
                      <span className="text-sm sm:text-base truncate">
                        {item.label}
                      </span>
                    </span>
                    {count > 0 ? (
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-extrabold tabular-nums ${
                          active
                            ? 'bg-[var(--ux-accent)] text-white'
                            : 'bg-rose-500 text-white'
                        }`}
                      >
                        {count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {footerSlot ? (
        <div className="px-5 py-4 border-t border-white/10 shrink-0 bg-black/20">
          {footerSlot}
        </div>
      ) : null}
    </div>
  );
}
