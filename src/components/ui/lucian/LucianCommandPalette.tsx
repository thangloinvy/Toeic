import React, { useEffect, useRef } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';

export interface LucianCommandItem {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  onExecute: () => void;
}

interface LucianCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  query: string;
  onQueryChange: (q: string) => void;
  entries: readonly LucianCommandItem[];
  activeIndex: number;
  onActiveIndexChange: (idx: number) => void;
  placeholder?: string;
}

function renderHighlightedText(text: string, rawQuery: string): React.ReactNode {
  const q = rawQuery.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    regex.test(part) ? (
      <mark key={idx} className="lucian-cmd-mark">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

/**
 * #046 LucianCommandPalette — Shutter clip-path reveal, keyword <mark> highlights,
 * sliding left-accent active bar, and full keyboard navigation.
 */
export const LucianCommandPalette: React.FC<LucianCommandPaletteProps> = ({
  open,
  onClose,
  query,
  onQueryChange,
  entries,
  activeIndex,
  onActiveIndexChange,
  placeholder = 'Tìm học sinh, phòng học liệu hoặc thao tác nhanh...',
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-xs flex items-start justify-center pt-[10vh] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lucian-cmd-shutter w-full max-w-xl bg-[var(--ux-surface)] border border-[var(--ux-line)] rounded-[22px] shadow-2xl overflow-hidden">
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--ux-line)]">
          <Search className="w-4 h-4 text-[var(--ux-accent)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={placeholder}
            className="flex-1 text-sm sm:text-base text-[var(--ux-ink)] placeholder:text-[var(--ux-ink-3)] bg-transparent focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              className="p-1 text-[var(--ux-ink-3)] hover:text-[var(--ux-ink)]"
              aria-label="Xóa từ khóa"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-mono text-[var(--ux-ink-2)] bg-[var(--ux-surface-2)] border border-[var(--ux-line)] rounded-md">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-[55vh] overflow-y-auto py-2 clean-scroll">
          {entries.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--ux-ink-2)]">
              Không tìm thấy kết quả phù hợp với &quot;{query}&quot;
            </div>
          ) : (
            entries.map((entry, idx) => {
              const Icon = entry.icon;
              const isSelected = idx === activeIndex;
              const prevGroup = idx > 0 ? entries[idx - 1]?.group : null;
              const showGroup = entry.group !== prevGroup;

              return (
                <React.Fragment key={entry.id}>
                  {showGroup ? (
                    <div className="px-4 pt-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--ux-ink-3)]">
                      {entry.group}
                    </div>
                  ) : null}
                  <button
                    type="button"
                    onMouseEnter={() => onActiveIndexChange(idx)}
                    onClick={() => {
                      entry.onExecute();
                      onClose();
                    }}
                    className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-all ${
                      isSelected
                        ? 'lucian-cmd-active'
                        : 'hover:bg-[var(--ux-surface-2)]/70'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-[var(--ux-accent)] text-white'
                            : 'bg-[var(--ux-surface-2)] text-[var(--ux-ink-2)]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--ux-ink)] truncate">
                          {renderHighlightedText(entry.label, query)}
                        </div>
                        {entry.subtitle ? (
                          <div className="text-xs text-[var(--ux-ink-2)] truncate">
                            {renderHighlightedText(entry.subtitle, query)}
                          </div>
                        ) : null}
                      </div>
                    </div>
                    {isSelected ? (
                      <CornerDownLeft className="w-4 h-4 text-[var(--ux-accent)] shrink-0" />
                    ) : null}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--ux-line)] bg-[var(--ux-surface-2)] flex items-center justify-between text-xs text-[var(--ux-ink-2)]">
          <span>↑↓ Di chuyển • Enter Mở nhanh</span>
          <span>⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
};
