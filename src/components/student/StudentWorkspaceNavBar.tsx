import React from 'react';
import { ArrowLeft } from 'lucide-react';

export interface WorkspaceQuickLink {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number | null;
  onClick: () => void;
}

interface StudentWorkspaceNavBarProps {
  backLabel?: string;
  onBackHome: () => void;
  centerSlot?: React.ReactNode;
  quickLinks?: WorkspaceQuickLink[];
}

/**
 * Contextual return & quick-switch strip rendered across student feature views
 * so learners can always return to "Hôm nay" or jump to another module in 1 tap.
 */
export const StudentWorkspaceNavBar: React.FC<StudentWorkspaceNavBarProps> = ({
  backLabel = 'Về Hôm nay',
  onBackHome,
  centerSlot,
  quickLinks = [],
}) => {
  return (
    <div
      data-testid="student-workspace-nav"
      className="flex flex-wrap items-center justify-between gap-2.5"
    >
      <div className="flex w-full md:w-auto flex-wrap items-center gap-2.5 min-w-0">
        <button
          type="button"
          data-testid="student-back-home-btn"
          onClick={onBackHome}
          className="hidden md:inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--atelier-rule)] bg-[var(--atelier-sheet)] px-3 py-1.5 text-xs font-bold text-[var(--ux-ink)] shadow-2xs transition-colors hover:bg-[var(--atelier-inset)] shrink-0"
        >
          <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>

        {centerSlot ? <div className="w-full md:w-auto min-w-0 max-w-full">{centerSlot}</div> : null}
      </div>

      {quickLinks.length > 0 ? (
        <div className="hidden md:flex flex-wrap items-center gap-1.5">
          {quickLinks.map((link) => {
            const Icon = link.icon;
            return (
              <button
                key={link.id}
                type="button"
                data-testid={`student-quick-jump-${link.id}`}
                onClick={link.onClick}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--atelier-rule)] bg-white/85 px-2.5 py-1 text-xs font-semibold text-[var(--ux-ink-2)] transition-colors hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-[var(--ux-ink)]"
              >
                <Icon className="size-3.5 shrink-0 text-[var(--atelier-accent)]" aria-hidden="true" />
                <span>{link.label}</span>
                {link.badge && link.badge > 0 ? (
                  <span className="inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-[var(--atelier-action-soft)] px-1 text-[10px] font-bold tabular-nums text-[var(--atelier-accent)]">
                    {link.badge > 99 ? '99+' : link.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};
