import React, { useEffect, useRef, useState } from 'react';
import { Check, Plus } from 'lucide-react';

export interface FcMorphMenuItem {
  id: string;
  label: string;
  subtitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

interface FcMorphingMenuProps {
  label?: string;
  items: readonly FcMorphMenuItem[];
  align?: 'left' | 'right';
}

/**
 * #475 FcMorphingMenu — Pill "+ Tạo nhanh" morphing smoothly into a menu
 * with rotating 135deg icon, sliding hover highlight, and emerald confirm check.
 */
export const FcMorphingMenu: React.FC<FcMorphingMenuProps> = ({
  label = 'Tạo nhanh',
  items,
  align = 'right',
}) => {
  const [open, setOpen] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [justPickedId, setJustPickedId] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const confirmTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
      }
    };
  }, []);

  const expandedHeight = 54 + items.length * 46 + 10;

  const handlePick = (item: FcMorphMenuItem) => {
    setJustPickedId(item.id);
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
    }
    confirmTimerRef.current = window.setTimeout(() => {
      setJustPickedId(null);
      setOpen(false);
      item.onSelect();
    }, 180);
  };

  return (
    <div
      ref={wrapRef}
      className="relative inline-flex items-center w-[132px] h-[46px] shrink-0 z-40"
    >
      <div
        data-open={open ? 'true' : 'false'}
        style={{
          width: open ? '278px' : '132px',
          height: open ? `${expandedHeight}px` : '46px',
          maxHeight: 'calc(100vh - 24px)',
          transform: 'none',
        }}
        className={`fc-morph-wrap absolute top-0 ${
          align === 'right' ? 'right-0' : 'left-0'
        } overflow-hidden flex flex-col`}
      >
        {/* Trigger Row (always 44px tall) */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="h-11 w-full px-2.5 flex items-center justify-between gap-2 text-left shrink-0 focus-visible:outline-offset-[-3px]"
        >
          <span className="flex items-center gap-2 min-w-0">
            <span
              style={{ backgroundColor: justPickedId ? 'var(--fc-study-success)' : 'var(--fc-ui-primary)' }}
              className="fc-morph-plus w-7 h-7 rounded-full text-white flex items-center justify-center shrink-0 shadow-xs"
            >
              {justPickedId ? (
                <Check className="w-4 h-4 stroke-[2.5]" />
              ) : (
                <Plus className="w-4 h-4 stroke-[2.5]" />
              )}
            </span>
            <span className="text-[13px] font-bold text-[var(--fc-ui-text)] truncate">
              {open ? 'Chọn loại bài' : label}
            </span>
          </span>
        </button>

        {/* Morphed Menu Items */}
        {open ? (
          <div className="relative px-1.5 pb-2 pt-1 border-t border-[var(--fc-ui-divider)] overflow-y-auto clean-scroll">
            {hoverIdx !== null ? (
              <div
                aria-hidden="true"
                className="absolute left-1.5 right-1.5 h-[44px] rounded-xl bg-[var(--fc-study-selected)] transition-transform duration-200 pointer-events-none"
                style={{
                  top: '4px',
                  transform: `translateY(${hoverIdx * 46}px)`,
                  transitionTimingFunction: 'var(--fc-spring)',
                }}
              />
            ) : null}

            <div className="relative z-10 space-y-0.5">
              {items.map((item, idx) => {
                const Icon = item.icon;
                const confirmed = justPickedId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setHoverIdx(idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                    onClick={() => handlePick(item)}
                    className="w-full h-[44px] px-2.5 rounded-xl flex items-center justify-between gap-2 text-left transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {Icon ? (
                        <Icon className="w-4 h-4 text-[var(--fc-ui-primary)] shrink-0" />
                      ) : null}
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-[var(--fc-ui-text)] truncate">
                          {item.label}
                        </span>
                        {item.subtitle ? (
                          <span className="block text-[10px] text-[var(--fc-ui-muted)] truncate">
                            {item.subtitle}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    {confirmed ? (
                      <Check
                        className="w-4 h-4 shrink-0"
                        style={{ color: 'var(--fc-study-success)' }}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
