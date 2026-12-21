import React, { useState } from 'react';
import { ChevronRight, Home } from 'lucide-react';

export interface FcBreadcrumbItem {
  id: string;
  label: string;
  onClick?: () => void;
  current?: boolean;
}

interface FcBreadcrumbProps {
  items: readonly FcBreadcrumbItem[];
  homeLabel?: string;
  onHomeClick?: () => void;
  className?: string;
}

/**
 * #415 FcBreadcrumb — 42px Warm Paper navigation bar collapsing middle levels
 * behind `…` via smooth `grid-template-columns: 0fr <-> 1fr` when path length >= 4.
 */
export const FcBreadcrumb: React.FC<FcBreadcrumbProps> = ({
  items,
  homeLabel = 'Trang chủ',
  onHomeClick,
  className = '',
}) => {
  const [expanded, setExpanded] = useState(false);

  const shouldCollapse = items.length >= 4;
  const firstItem = items[0];
  const middleItems = shouldCollapse ? items.slice(1, -1) : items.slice(1);
  const lastItem = shouldCollapse ? items[items.length - 1] : null;

  const renderCrumbButton = (item: FcBreadcrumbItem, isLast: boolean) => {
    if (isLast || item.current || !item.onClick) {
      return (
        <span
          aria-current={isLast || item.current ? 'page' : undefined}
          className="px-2 py-1 text-[13px] font-bold text-[var(--fc-ui-text)] truncate max-w-[200px] sm:max-w-[260px]"
        >
          {item.label}
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={item.onClick}
        className="px-2 py-1 rounded-lg text-[13px] font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-primary)] hover:bg-[var(--fc-ui-workspace)] transition-colors truncate max-w-[180px]"
      >
        {item.label}
      </button>
    );
  };

  return (
    <nav
      aria-label="Breadcrumb"
      className={`fc-breadcrumb w-full h-auto px-3 py-1.5 flex flex-wrap items-center gap-1 ${className}`}
    >
      <button
        type="button"
        onClick={onHomeClick ?? firstItem?.onClick}
        title={homeLabel}
        aria-label={homeLabel}
        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[13px] font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-primary)] hover:bg-[var(--fc-ui-workspace)] transition-colors shrink-0"
      >
        <Home className="w-3.5 h-3.5" />
      </button>

      {firstItem ? (
        <>
          <ChevronRight className="w-3.5 h-3.5 text-[var(--fc-study-control)] shrink-0" />
          {renderCrumbButton(firstItem, items.length === 1)}
        </>
      ) : null}

      {shouldCollapse ? (
        <>
          {!expanded ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              title="Hiện đầy đủ các cấp thư mục"
              aria-label="Mở rộng đường dẫn"
              className="inline-flex items-center gap-1 text-[13px] font-bold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-primary)] px-1.5 py-0.5 rounded-md hover:bg-[var(--fc-ui-workspace)] transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5 text-[var(--fc-study-control)]" />
              <span>…</span>
            </button>
          ) : null}

          <span
            data-expanded={expanded ? 'true' : 'false'}
            className="fc-bc-collapse items-center"
          >
            <span className="fc-bc-collapse-inner gap-1">
              {middleItems.map((mid) => (
                <React.Fragment key={mid.id}>
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--fc-study-control)] shrink-0" />
                  {renderCrumbButton(mid, false)}
                </React.Fragment>
              ))}
            </span>
          </span>

          {lastItem ? (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--fc-study-control)] shrink-0" />
              {renderCrumbButton(lastItem, true)}
            </>
          ) : null}
        </>
      ) : (
        middleItems.map((item, idx) => (
          <React.Fragment key={item.id}>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--fc-study-control)] shrink-0" />
            {renderCrumbButton(item, idx === middleItems.length - 1)}
          </React.Fragment>
        ))
      )}
    </nav>
  );
};
