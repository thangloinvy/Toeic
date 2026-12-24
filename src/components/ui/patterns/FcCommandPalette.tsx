import React, { useEffect, useRef } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';

export interface FcCommandItem {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  onExecute: () => void;
}

interface FcCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  query: string;
  onQueryChange: (q: string) => void;
  entries: readonly FcCommandItem[];
  activeIndex: number;
  onActiveIndexChange: (idx: number) => void;
  placeholder?: string;
  headerSlot?: React.ReactNode;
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
      <mark key={idx} className="fc-cmd-mark">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

/**
 * #046 FcCommandPalette — Shutter clip-path reveal, keyword <mark> highlights,
 * sliding left-accent active bar, and full keyboard navigation.
 */
export const FcCommandPalette: React.FC<FcCommandPaletteProps> = ({
  open,
  onClose,
  query,
  onQueryChange,
  entries,
  activeIndex,
  onActiveIndexChange,
  placeholder = 'Tìm học sinh, phòng học liệu hoặc thao tác nhanh...',
  headerSlot,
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
      className="fixed inset-0 z-50 bg-fc-rail/35 backdrop-blur-xs flex items-start justify-center pt-[10vh] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="fc-cmd-shutter w-full max-w-xl bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] rounded-[22px] shadow-2xl overflow-hidden">
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--fc-ui-divider)]">
          <Search className="w-4 h-4 text-[var(--fc-ui-primary)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={placeholder}
            className="flex-1 text-sm sm:text-base text-[var(--fc-ui-text)] placeholder:text-[var(--fc-study-control)] bg-transparent focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              className="p-1 text-[var(--fc-study-control)] hover:text-[var(--fc-ui-text)]"
              aria-label="Xóa từ khóa"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-mono text-[var(--fc-ui-muted)] bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] rounded-md">
            ESC
          </kbd>
        </div>

        {headerSlot}

        {/* Results */}
        <div className="max-h-[55vh] overflow-y-auto py-2 clean-scroll">
          {entries.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--fc-ui-muted)]">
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
                    <div className="px-4 pt-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--fc-study-control)]">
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
                        ? 'fc-cmd-active'
                        : 'hover:bg-[var(--fc-ui-workspace)]/70'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-[var(--fc-ui-primary)] text-white'
                            : 'bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--fc-ui-text)] truncate">
                          {renderHighlightedText(entry.label, query)}
                        </div>
                        {entry.subtitle ? (
                          <div className="text-xs text-[var(--fc-ui-muted)] truncate">
                            {renderHighlightedText(entry.subtitle, query)}
                          </div>
                        ) : null}
                      </div>
                    </div>
                    {isSelected ? (
                      <CornerDownLeft className="w-4 h-4 text-[var(--fc-ui-primary)] shrink-0" />
                    ) : null}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)] flex items-center justify-between text-xs text-[var(--fc-ui-muted)]">
          <span>↑↓ Di chuyển • Enter Mở nhanh</span>
          <span>⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
};
