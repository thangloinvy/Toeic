import React from 'react';
import { LucianElasticTabs, LucianElasticTabItem } from './LucianElasticTabs';

export interface LucianTimelineFilter<F extends string = string> {
  id: F;
  label: string;
  count?: number;
}

export interface LucianTimelineItem<F extends string = string> {
  id: string;
  categories: readonly F[];
  title: string;
  subtitle?: string;
  timestamp: string;
  badge?: string;
  badgeClass?: string;
  isNew?: boolean;
  note?: string | null;
  actionLabel?: string;
  onAction?: () => void;
  secondaryAction?: React.ReactNode;
}

interface LucianFilterTimelineProps<F extends string = string> {
  title?: string;
  subtitle?: string;
  filters: readonly LucianTimelineFilter<F>[];
  activeFilter: F;
  onFilterChange: (id: F) => void;
  items: readonly LucianTimelineItem<F>[];
  emptyMessage?: string;
  headerRightSlot?: React.ReactNode;
  className?: string;
}

/**
 * #271 LucianFilterTimeline — Filterable activity & teacher feedback timeline with
 * sticky sliding pill counts, pulsing `is-new` dots, and zero-jump
 * `grid-template-rows: 1fr -> 0fr` collapse animation for non-matching entries.
 */
export function LucianFilterTimeline<F extends string = string>({
  title,
  subtitle,
  filters,
  activeFilter,
  onFilterChange,
  items,
  emptyMessage = 'Chưa có hoạt động hoặc nhận xét nào trong mục này.',
  headerRightSlot,
  className = '',
}: LucianFilterTimelineProps<F>) {
  const tabItems: LucianElasticTabItem<F>[] = filters.map((f) => ({
    id: f.id,
    label: f.label,
    badge: f.count,
  }));

  const visibleCount = items.filter(
    (it) => it.categories.includes(activeFilter) || activeFilter === 'all'
  ).length;

  return (
    <section className={`lucian-card w-full h-auto overflow-hidden ${className}`}>
      {/* Sticky Filter Header */}
      <div className="px-5 py-4 border-b border-[var(--ux-line)] bg-[var(--ux-surface)] space-y-3">
        {(title || headerRightSlot) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              {title ? (
                <h3 className="text-[17px] sm:text-[18px] font-extrabold text-[var(--ux-ink)]">
                  {title}
                </h3>
              ) : null}
              {subtitle ? (
                <p className="text-[13.5px] text-[var(--ux-ink-2)] mt-0.5">
                  {subtitle}
                </p>
              ) : null}
            </div>
            {headerRightSlot}
          </div>
        )}

        <div className="overflow-x-auto clean-scroll pb-0.5">
          <LucianElasticTabs
            size="sm"
            items={tabItems}
            value={activeFilter}
            onChange={onFilterChange}
          />
        </div>
      </div>

      {/* Vertical Timeline Body */}
      <div className="px-5 py-4">
        {items.length === 0 || visibleCount === 0 ? (
          <div className="py-8 text-center text-[14.5px] text-[var(--ux-ink-2)]">
            {emptyMessage}
          </div>
        ) : null}

        {items.length > 0 ? (
          <div className="relative pl-6">
            {/* Vertical Timeline Rail */}
            {visibleCount > 0 ? (
              <div
                aria-hidden="true"
                className="absolute left-[9px] top-3 bottom-3 w-[2px] bg-[var(--ux-line)] rounded-full"
              />
            ) : null}

            {items.map((item) => {
              const matches =
                activeFilter === 'all' || item.categories.includes(activeFilter);

              return (
                <div
                  key={item.id}
                  data-hidden={matches ? 'false' : 'true'}
                  aria-hidden={!matches}
                  className="lucian-tl-row mb-3 last:mb-0"
                >
                  <div className="lucian-tl-row-inner">
                    <div className="relative pl-3 py-1">
                      {/* Timeline Node Dot */}
                      <span
                        className={`lucian-tl-dot absolute -left-[21px] top-3.5 w-3 h-3 rounded-full border-2 border-[var(--ux-surface)] ${
                          item.isNew
                            ? 'is-new bg-[var(--ux-accent)]'
                            : 'bg-[var(--ux-ink-3)]'
                        }`}
                      />

                      <div className="rounded-2xl border border-[var(--ux-line)] bg-[var(--ux-surface-2)]/55 hover:bg-[var(--ux-surface-2)] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 transition-colors">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {item.badge ? (
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[12px] font-bold border ${
                                  item.badgeClass ??
                                  'bg-white border-[var(--ux-line-2)] text-[var(--ux-ink)]'
                                }`}
                              >
                                {item.badge}
                              </span>
                            ) : null}
                            <span className="text-[15.5px] font-extrabold text-[var(--ux-ink)] truncate">
                              {item.title}
                            </span>
                            <span className="text-[12.5px] font-medium text-[var(--ux-ink-2)] tabular-nums">
                              · {item.timestamp}
                            </span>
                          </div>

                          {item.subtitle ? (
                            <div className="text-[13.5px] text-[var(--ux-ink-2)]">
                              {item.subtitle}
                            </div>
                          ) : null}

                          {item.note ? (
                            <div className="mt-1.5 px-3 py-2 rounded-xl bg-[var(--ux-surface)] border border-[var(--ux-line)] text-[14px] text-[var(--ux-ink)] leading-relaxed">
                              {item.note}
                            </div>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.secondaryAction}
                          {item.actionLabel && item.onAction ? (
                            <button
                              type="button"
                              onClick={item.onAction}
                              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-[13px] font-bold transition-colors ${
                                item.isNew
                                  ? 'bg-[var(--ux-accent)] hover:bg-[var(--ux-accent-hover)] text-white'
                                  : 'bg-[var(--ux-surface)] hover:bg-[var(--ux-surface-3)] text-[var(--ux-ink)] border border-[var(--ux-line-2)]'
                              }`}
                            >
                              {item.actionLabel}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </section>
  );
}
