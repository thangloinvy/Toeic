import type React from "react";

export interface FcBentoMiniBar {
  label: string;
  subLabel?: string;
  value: number;
  max: number;
  display: string;
  tooltip?: string;
  isLatest?: boolean;
}

export interface FcTimelineItem<F extends string = string> {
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
