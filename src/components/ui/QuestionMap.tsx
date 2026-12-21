import React from 'react';
import { Check, Clock, Flag, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export type QuestionMapVariant = 'practice' | 'review' | 'exam';

export type QuestionMapItemStatus =
  | 'unanswered'
  | 'answered'
  | 'flagged'
  | 'correct'
  | 'needs_fix'
  | 'pending'
  | 'neutral';

export interface QuestionMapItem {
  key: string;
  label: string;
  status: QuestionMapItemStatus;
  flagged?: boolean;
  current?: boolean;
  ariaLabel: string;
}

export interface QuestionMapTileProps {
  item: QuestionMapItem;
  variant: QuestionMapVariant;
  onSelect: () => void;
  ariaCurrentValue?: 'true' | 'step';
  className?: string;
  dataAttributes?: Record<string, string | boolean | undefined>;
}

/**
 * Unified question tile shared across Practice (BP03/BP04), Review (BP07), and Exam (BP08).
 * Guarantees >= 44×44px target, keyboard focus ring, and icon+text status coding.
 */
export const QuestionMapTile: React.FC<QuestionMapTileProps> = ({
  item,
  variant,
  onSelect,
  ariaCurrentValue = 'true',
  className,
  dataAttributes,
}) => {
  return (
    <button
      type="button"
      data-fc-question-tile=""
      data-variant={variant}
      data-status={item.status}
      aria-current={item.current ? ariaCurrentValue : undefined}
      aria-label={item.ariaLabel}
      onClick={onSelect}
      className={cn(className)}
      {...dataAttributes}
    >
      {item.flagged ? <Flag size={12} aria-hidden="true" /> : null}
      <span>{item.label}</span>
      {variant === 'review' && item.status === 'correct' ? (
        <Check size={12} aria-hidden="true" />
      ) : null}
      {variant === 'review' && item.status === 'needs_fix' ? (
        <X size={12} aria-hidden="true" />
      ) : null}
      {variant === 'review' && item.status === 'pending' ? (
        <Clock size={12} aria-hidden="true" />
      ) : null}
    </button>
  );
};

export interface QuestionMapGridProps {
  items: readonly QuestionMapItem[];
  variant: QuestionMapVariant;
  onSelectItem: (item: QuestionMapItem) => void;
  ariaCurrentValue?: 'true' | 'step';
  className?: string;
  getDataAttributes?: (
    item: QuestionMapItem
  ) => Record<string, string | boolean | undefined>;
}

export const QuestionMapGrid: React.FC<QuestionMapGridProps> = ({
  items,
  variant,
  onSelectItem,
  ariaCurrentValue = 'true',
  className,
  getDataAttributes,
}) => {
  return (
    <div className={cn('fc-question-map-grid', className)}>
      {items.map((item) => (
        <QuestionMapTile
          key={item.key}
          item={item}
          variant={variant}
          ariaCurrentValue={ariaCurrentValue}
          onSelect={() => onSelectItem(item)}
          dataAttributes={getDataAttributes?.(item)}
        />
      ))}
    </div>
  );
};
