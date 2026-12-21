import React from 'react';
import { Lock } from 'lucide-react';

export interface FcStepItem {
  id: string;
  label: string;
  shortLabel?: string;
  description?: string;
  unlocked?: boolean;
  completed?: boolean;
}

interface FcStepperProps {
  steps: FcStepItem[];
  activeIndex: number;
  onStepClick?: (index: number, step: FcStepItem) => void;
  children?: React.ReactNode;
  className?: string;
}

export const FcStepper: React.FC<FcStepperProps> = ({
  steps,
  activeIndex,
  onStepClick,
  children,
  className = '',
}) => {
  const total = steps.length;
  const clampedActive = Math.max(0, Math.min(total - 1, activeIndex));
  const progress = total > 1 ? clampedActive / (total - 1) : 1;

  return (
    <div className={`w-full h-auto space-y-5 ${className}`}>
      <div className="relative px-1 sm:px-4 pt-1 pb-2 overflow-x-clip">
        {/* Horizontal progress track aligned through circle centers */}
        {total > 1 ? (
          <div
            className="fc-stepper-line absolute top-[22px] z-0"
            style={{
              left: `calc(100% / ${total * 2})`,
              right: `calc(100% / ${total * 2})`,
            }}
            aria-hidden="true"
          >
            <div
              className="fc-stepper-fill"
              style={{ '--p': String(progress) } as React.CSSProperties}
            />
          </div>
        ) : null}

        <div
          className="relative z-10 grid gap-2"
          style={{
            gridTemplateColumns: `repeat(${Math.max(1, total)}, minmax(0, 1fr))`,
          }}
        >
          {steps.map((step, idx) => {
            const isActive = idx === clampedActive;
            const isDone =
              typeof step.completed === 'boolean'
                ? step.completed && !isActive
                : idx < clampedActive;
            const isUnlocked = step.unlocked !== false || isDone || isActive;
            const canClick = Boolean(onStepClick && isUnlocked);

            return (
              <button
                key={step.id}
                type="button"
                disabled={!canClick}
                onClick={() => canClick && onStepClick?.(idx, step)}
                className={`group flex flex-col items-center text-center gap-2 focus:outline-none ${
                  canClick ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'
                }`}
              >
                <span
                  className={`fc-stepper-dot ${
                    isActive
                      ? 'is-active'
                      : isDone
                        ? 'is-done'
                        : 'bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)] border border-[var(--fc-study-control)]'
                  }`}
                >
                  {isDone ? (
                    <svg
                      viewBox="0 0 18 18"
                      className="w-4 h-4 fill-none stroke-current"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M4 9.5 L7.5 13 L14 5.5" className="fc-check-path" />
                    </svg>
                  ) : !isUnlocked ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : (
                    <span>{idx + 1}</span>
                  )}
                </span>

                <span
                  className={`text-xs sm:text-sm font-bold leading-snug transition-colors ${
                    isActive
                      ? 'text-[var(--fc-ui-primary)]'
                      : isDone
                        ? 'text-[var(--fc-ui-text)]'
                        : 'text-[var(--fc-ui-muted)]'
                  }`}
                >
                  <span className="hidden sm:inline">{step.label}</span>
                  <span className="sm:hidden">{step.shortLabel ?? step.label}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {children ? (
        <div key={steps[clampedActive]?.id ?? clampedActive} className="fc-step-panel w-full h-auto">
          {children}
        </div>
      ) : null}
    </div>
  );
};
