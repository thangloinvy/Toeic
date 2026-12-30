import { useInstructionLanguage } from './ExerciseInstruction';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GripVertical,
  MapPin,
  MousePointerClick,
  Plus,
  RotateCcw,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { speakEnglishWord } from '../../utils/vocabStudy';
import {
  commitMatchingPair,
  isInteractiveMatchChildElement,
  MatchingPairItem,
  normalizeMatchingAnswerMap,
  normalizeMatchingItems,
  normalizeMatchingToken,
  parseReadingMatchTileToken,
  resolveMatchTileIdAtPoint,
  unpairByRightId,
} from '../../utils/matchingBoardHelper';

export const UNIFIED_MATCH_STYLES_CSS = `
  @keyframes matchTileShake {
    0%, 100% { transform: translateX(0); }
    20% { transform: translateX(-6px); }
    40% { transform: translateX(6px); }
    60% { transform: translateX(-4px); }
    80% { transform: translateX(4px); }
  }
  @keyframes penaltyFloatUp {
    0% { opacity: 1; transform: translateY(0) scale(1); }
    100% { opacity: 0; transform: translateY(-18px) scale(1.1); }
  }
`;

export const MATCH_PAIR_COLORS = [
  'bg-indigo-50 text-indigo-950 border-indigo-300',
  'bg-emerald-50 text-emerald-950 border-emerald-300',
  'bg-amber-50 text-amber-950 border-amber-300',
  'bg-sky-50 text-sky-950 border-sky-300',
  'bg-rose-50 text-rose-950 border-rose-300',
  'bg-violet-50 text-violet-950 border-violet-300',
];

const MATCH_CHIP_COLORS = [
  'bg-indigo-100 text-indigo-900 border-indigo-300',
  'bg-emerald-100 text-emerald-900 border-emerald-300',
  'bg-amber-100 text-amber-900 border-amber-300',
  'bg-sky-100 text-sky-900 border-sky-300',
  'bg-rose-100 text-rose-900 border-rose-300',
  'bg-violet-100 text-violet-900 border-violet-300',
];

export interface ActivePointerDragPreview {
  tileId: string;
  label: string;
  clientX: number;
  clientY: number;
}

function findScrollableVerticalAncestor(el: EventTarget | null): HTMLElement | null {
  let cur: HTMLElement | null =
    el && typeof (el as HTMLElement).parentElement !== 'undefined'
      ? ((el as HTMLElement).parentElement as HTMLElement | null)
      : null;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const style = window.getComputedStyle(cur);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      cur.scrollHeight > cur.clientHeight + 2
    ) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
}

interface UsePointerMatchDragOptions {
  enabled: boolean;
  onDragStartTile?: (tileId: string) => void;
  onDragHoverTile?: (targetTileId: string | null, sourceTileId: string) => void;
  onDropTile?: (sourceTileId: string, targetTileId: string) => void;
  onDragCancel?: () => void;
}

/**
 * Bộ điều khiển Kéo-Thả dựa trên Pointer Events thống nhất cho cả Chuột, Trackpad & Cảm ứng.
 * - Di chuyển < 8px -> giữ nguyên như Click/Tap cực nhạy (không bị trình duyệt nuốt sự kiện).
 * - Di chuyển >= 8px -> khóa bôi đen chữ, hiển thị thẻ nổi (Floating Ghost), tự cuộn khung khi chạm mép
 *   và nhận diện ô đích qua elementsFromPoint.
 * - Trên màn hình cảm ứng (touch), kéo từ nút Grip (⠿) để không xung đột thao tác cuộn trang; chạm thẻ vẫn chọn tức thì.
 */
export function usePointerMatchDrag({
  enabled,
  onDragStartTile,
  onDragHoverTile,
  onDropTile,
  onDragCancel,
}: UsePointerMatchDragOptions) {
  const [dragPreview, setDragPreview] = useState<ActivePointerDragPreview | null>(null);
  const [hoveredTileId, setHoveredTileId] = useState<string | null>(null);

  const sessionRef = useRef<{
    pointerId: number;
    pointerType: string;
    tileId: string;
    label: string;
    startX: number;
    startY: number;
    active: boolean;
    lastHoverId: string | null;
  } | null>(null);

  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const pointerPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const rafAutoScrollRef = useRef<number | null>(null);
  const prevBodyUserSelectRef = useRef<string | null>(null);

  const suppressNextClickUntilRef = useRef<number>(0);

  const callbacksRef = useRef({
    onDragStartTile,
    onDragHoverTile,
    onDropTile,
    onDragCancel,
  });
  callbacksRef.current = {
    onDragStartTile,
    onDragHoverTile,
    onDropTile,
    onDragCancel,
  };

  const stopAutoScroll = useCallback(() => {
    if (rafAutoScrollRef.current !== null) {
      window.cancelAnimationFrame(rafAutoScrollRef.current);
      rafAutoScrollRef.current = null;
    }
  }, []);

  const restoreBodyUserSelect = useCallback(() => {
    if (prevBodyUserSelectRef.current !== null) {
      document.body.style.userSelect = prevBodyUserSelectRef.current;
      prevBodyUserSelectRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      sessionRef.current = null;
      scrollContainerRef.current = null;
      stopAutoScroll();
      restoreBodyUserSelect();
      setDragPreview(null);
      setHoveredTileId(null);
    }
  }, [enabled, stopAutoScroll, restoreBodyUserSelect]);

  useEffect(() => {
    const cleanup = () => {
      sessionRef.current = null;
      scrollContainerRef.current = null;
      stopAutoScroll();
      restoreBodyUserSelect();
      setDragPreview(null);
      setHoveredTileId(null);
    };

    const runAutoScrollStep = () => {
      const s = sessionRef.current;
      if (!s || !s.active) {
        rafAutoScrollRef.current = null;
        return;
      }

      const container = scrollContainerRef.current;
      const { x, y } = pointerPosRef.current;
      const edgePx = 60;
      const maxSpeed = 10;
      let delta = 0;

      if (container) {
        const rect = container.getBoundingClientRect();
        if (y < rect.top + edgePx && container.scrollTop > 0) {
          const ratio = Math.min(1, Math.max(0, (rect.top + edgePx - y) / edgePx));
          delta = -Math.max(2, Math.round(ratio * maxSpeed));
        } else if (
          y > rect.bottom - edgePx &&
          container.scrollTop + container.clientHeight < container.scrollHeight
        ) {
          const ratio = Math.min(1, Math.max(0, (y - (rect.bottom - edgePx)) / edgePx));
          delta = Math.max(2, Math.round(ratio * maxSpeed));
        }
        if (delta !== 0) {
          container.scrollTop += delta;
        }
      } else {
        const vh = window.innerHeight || 0;
        if (y < edgePx && window.scrollY > 0) {
          const ratio = Math.min(1, Math.max(0, (edgePx - y) / edgePx));
          delta = -Math.max(2, Math.round(ratio * maxSpeed));
        } else if (
          y > vh - edgePx &&
          window.scrollY + vh < document.documentElement.scrollHeight
        ) {
          const ratio = Math.min(1, Math.max(0, (y - (vh - edgePx)) / edgePx));
          delta = Math.max(2, Math.round(ratio * maxSpeed));
        }
        if (delta !== 0) {
          window.scrollBy(0, delta);
        }
      }

      if (delta !== 0) {
        const nextHover = resolveMatchTileIdAtPoint(x, y, s.tileId);
        if (nextHover !== s.lastHoverId) {
          s.lastHoverId = nextHover;
          setHoveredTileId(nextHover);
          callbacksRef.current.onDragHoverTile?.(nextHover, s.tileId);
        }
      }

      rafAutoScrollRef.current = window.requestAnimationFrame(runAutoScrollStep);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const s = sessionRef.current;
      if (!s || e.pointerId !== s.pointerId) return;

      pointerPosRef.current = { x: e.clientX, y: e.clientY };

      const dx = e.clientX - s.startX;
      const dy = e.clientY - s.startY;
      const distSq = dx * dx + dy * dy;
      const threshold = s.pointerType === 'touch' ? 6 : 8;

      if (!s.active) {
        if (distSq < threshold * threshold) return;
        s.active = true;
        suppressNextClickUntilRef.current = performance.now() + 260;
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
          // ignore
        }
        if (prevBodyUserSelectRef.current === null) {
          prevBodyUserSelectRef.current = document.body.style.userSelect;
          document.body.style.userSelect = 'none';
        }
        if (rafAutoScrollRef.current === null) {
          rafAutoScrollRef.current = window.requestAnimationFrame(runAutoScrollStep);
        }
        callbacksRef.current.onDragStartTile?.(s.tileId);
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      setDragPreview({
        tileId: s.tileId,
        label: s.label,
        clientX: e.clientX,
        clientY: e.clientY,
      });

      const nextHover = resolveMatchTileIdAtPoint(e.clientX, e.clientY, s.tileId);
      if (nextHover !== s.lastHoverId) {
        s.lastHoverId = nextHover;
        setHoveredTileId(nextHover);
        callbacksRef.current.onDragHoverTile?.(nextHover, s.tileId);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const s = sessionRef.current;
      if (!s || e.pointerId !== s.pointerId) return;

      const wasActive = s.active;
      const sourceId = s.tileId;
      const finalTarget = wasActive
        ? resolveMatchTileIdAtPoint(e.clientX, e.clientY, sourceId) ?? s.lastHoverId
        : null;

      cleanup();

      if (wasActive) {
        suppressNextClickUntilRef.current = performance.now() + 220;
        if (finalTarget && finalTarget !== sourceId) {
          callbacksRef.current.onDropTile?.(sourceId, finalTarget);
        } else {
          callbacksRef.current.onDragCancel?.();
        }
      }
    };

    const handlePointerCancel = (e: PointerEvent) => {
      const s = sessionRef.current;
      if (!s || e.pointerId !== s.pointerId) return;
      const wasActive = s.active;
      cleanup();
      if (wasActive) {
        callbacksRef.current.onDragCancel?.();
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      cleanup();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [stopAutoScroll, restoreBodyUserSelect]);

  const beginTilePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>, tileId: string, label: string) => {
      if (!enabled) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (isInteractiveMatchChildElement(e.target)) return;

      const isFromGripHandle = Boolean(
        (e.target as HTMLElement | null)?.closest?.('[data-match-drag-handle="true"]')
      );
      // Trên cảm ứng (touch): chỉ kích hoạt kéo khi bấm vào nút Grip ⠿ để chạm thẻ & cuộn trang không bao giờ bị kẹt
      if (e.pointerType === 'touch' && !isFromGripHandle) {
        return;
      }

      scrollContainerRef.current = findScrollableVerticalAncestor(e.currentTarget);
      pointerPosRef.current = { x: e.clientX, y: e.clientY };
      sessionRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType || 'mouse',
        tileId,
        label,
        startX: e.clientX,
        startY: e.clientY,
        active: false,
        lastHoverId: null,
      };
    },
    [enabled]
  );

  const shouldSuppressClick = useCallback(() => {
    return performance.now() < suppressNextClickUntilRef.current;
  }, []);

  return {
    dragPreview,
    hoveredTileId,
    beginTilePointerDown,
    shouldSuppressClick,
  };
}

export const PointerDragFloatingGhost: React.FC<{
  preview: ActivePointerDragPreview | null;
}> = ({ preview }) => {
  if (!preview) return null;
  return (
    <div
      style={{
        left: `${preview.clientX + 14}px`,
        top: `${preview.clientY - 18}px`,
      }}
      className="fixed z-[90] pointer-events-none max-w-[260px] px-3 py-2 rounded-xl bg-fc-primary text-white text-xs font-extrabold shadow-xl ring-2 ring-white/80 flex items-center gap-2 -translate-y-1/2"
    >
      <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">{preview.label}</span>
    </div>
  );
};

interface InteractiveMatchTileProps {
  tileId: string;
  dragLabel?: string;
  draggable?: boolean;
  disabled?: boolean;
  isSelected?: boolean;
  isDropTarget?: boolean;
  isBeingDragged?: boolean;
  isSuccess?: boolean;
  isWrong?: boolean;
  badgeText?: string;
  badgeClassName?: string;
  stateClassName?: string;
  className?: string;
  showGrip?: boolean;
  onSelect?: () => void;
  onPointerStartDrag?: (
    e: React.PointerEvent<HTMLElement>,
    tileId: string,
    label: string
  ) => void;
  shouldSuppressClick?: () => boolean;
  /** Legacy HTML5 drag handlers kept optional for compatibility */
  onDragStartTile?: (tileId: string) => void;
  onDragEndTile?: () => void;
  onDragOverTile?: (tileId: string) => void;
  onDragLeaveTile?: (tileId: string) => void;
  onDropTile?: (sourceTileId: string, targetTileId: string) => void;
  children: React.ReactNode;
}

/**
 * Thẻ ghép cặp thống nhất giữa Vocabulary Match Arcade và Đọc mở rộng Matching:
 * hỗ trợ chạm chọn 2 bước cực nhạy + kéo-thả Pointer Events (chuột/trackpad/touch) không kẹt sự kiện.
 */
export const InteractiveMatchTile: React.FC<InteractiveMatchTileProps> = ({
  tileId,
  dragLabel,
  draggable = false,
  disabled = false,
  isSelected = false,
  isDropTarget = false,
  isBeingDragged = false,
  isSuccess = false,
  isWrong = false,
  badgeText,
  badgeClassName = 'bg-fc-selected text-fc-hover',
  stateClassName,
  className = '',
  showGrip = true,
  onSelect,
  onPointerStartDrag,
  shouldSuppressClick,
  children,
}) => {
  let borderStyle =
    stateClassName ??
    'bg-white border-2 border-fc-divider hover:border-fc-selected-border text-fc-text';

  if (isSuccess) {
    borderStyle = 'bg-fc-success-bg border-2 border-fc-success text-fc-success-ink';
  } else if (isWrong) {
    borderStyle = 'bg-fc-error-bg border-2 border-fc-error text-fc-error';
  } else if (isDropTarget) {
    borderStyle =
      'bg-fc-selected border-2 border-dashed border-fc-primary text-fc-pressed shadow-md ring-4 ring-fc-selected-border/70 scale-[1.01]';
  } else if (isSelected) {
    borderStyle =
      'bg-fc-selected border-2 border-fc-primary text-fc-pressed shadow-sm ring-2 ring-fc-selected-border';
  }

  return (
    <div
      role={disabled ? undefined : 'button'}
      tabIndex={disabled ? undefined : 0}
      data-match-tile-id={tileId}
      data-match-disabled={disabled ? 'true' : 'false'}
      onPointerDown={(e) => {
        if (!draggable || disabled) return;
        onPointerStartDrag?.(e, tileId, dragLabel || tileId);
      }}
      onDragStart={(e) => e.preventDefault()}
      onClick={() => {
        if (disabled) return;
        if (shouldSuppressClick?.()) return;
        onSelect?.();
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === 'Enter' || e.key === ' ') {
          if (isInteractiveMatchChildElement(e.target) && e.target !== e.currentTarget) {
            return;
          }
          e.preventDefault();
          onSelect?.();
        }
      }}
      style={isWrong ? { animation: 'matchTileShake 0.4s ease-in-out' } : undefined}
      className={`relative rounded-2xl transition-all select-none ${
        disabled ? '' : 'cursor-pointer'
      } ${isBeingDragged ? 'opacity-50 scale-[0.98]' : ''} ${borderStyle} ${className}`}
    >
      {badgeText ? (
        <span
          className={`absolute top-2 left-2 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider ${badgeClassName}`}
        >
          {badgeText}
        </span>
      ) : null}

      {showGrip && draggable && !disabled ? (
        <span
          data-match-drag-handle="true"
          title="Giữ và kéo để nối cặp"
          className="absolute top-2 right-2 p-1 rounded-md text-fc-muted hover:text-fc-primary hover:bg-fc-selected/80 touch-none cursor-grab active:cursor-grabbing"
        >
          <GripVertical className="w-3.5 h-3.5" />
        </span>
      ) : null}

      {children}
    </div>
  );
};

export type ReadingMatchingPairItem = MatchingPairItem;

interface UnifiedReadingMatchingBoardProps {
  leftItems: ReadingMatchingPairItem[];
  rightItems: ReadingMatchingPairItem[];
  allowReuse?: boolean;
  value: Record<string, string>;
  answerKey?: Record<string, string>;
  itemExplanations?: Record<string, string>;
  showExplanations?: boolean;
  interactive: boolean;
  isReview: boolean;
  hasKey: boolean;
  opinionOnly?: boolean;
  onChange?: (next: Record<string, string>) => void;
  onQuickSaveWord?: (draft: { word: string; meaning: string }) => void;
  onJumpToEvidence?: (evidenceText: string) => void;
}

function isShortEnglishVocabTerm(raw: string): boolean {
  const cleaned = String(raw ?? '')
    .replace(/^\d+[.)]\s*/, '')
    .trim();
  if (!cleaned || cleaned.length > 42) return false;
  const words = cleaned.split(/\s+/).filter(Boolean);
  return words.length >= 1 && words.length <= 4 && /[a-zA-Z]/.test(cleaned);
}

/**
 * Giao diện bài tập Matching cho Đọc mở rộng:
 * - Tự co giãn theo chiều rộng khung (@container):
 *   + Chia đôi màn hình hẹp (<640px): 1 cột rộng dễ đọc + bảng chọn nhanh ngay dưới từng câu (không phải cuộn đi cuộn lại).
 *   + Khung rộng (>=640px): 2 cột song song Trái <-> Phải.
 * - Hỗ trợ cả 3 cách thao tác mượt mà: Chọn nhanh từ ô đáp án, Chạm nối 2 thẻ hai chiều, và Kéo-thả Pointer Events (chuột + cảm ứng).
 */
export const UnifiedReadingMatchingBoard: React.FC<UnifiedReadingMatchingBoardProps> = ({
  leftItems: rawLeftItems,
  rightItems: rawRightItems,
  allowReuse,
  value: rawValue,
  answerKey: rawAnswerKey = {},
  itemExplanations,
  showExplanations = true,
  interactive,
  isReview,
  hasKey,
  opinionOnly = false,
  onChange,
  onQuickSaveWord,
  onJumpToEvidence,
}) => {
  const leftItems = useMemo(
    () => normalizeMatchingItems(rawLeftItems, 'left'),
    [rawLeftItems]
  );
  const rightItems = useMemo(
    () => normalizeMatchingItems(rawRightItems, 'right'),
    [rawRightItems]
  );

  const value = useMemo(
    () => normalizeMatchingAnswerMap(rawValue, leftItems, rightItems),
    [rawValue, leftItems, rightItems]
  );
  const answerKey = useMemo(
    () => normalizeMatchingAnswerMap(rawAnswerKey, leftItems, rightItems),
    [rawAnswerKey, leftItems, rightItems]
  );

  const isCompactVocabStyle = useMemo(
    () =>
      leftItems.length >= 2 &&
      leftItems.every((li) => isShortEnglishVocabTerm(li.text)),
    [leftItems]
  );

  const { lang, vi, toggle } = useInstructionLanguage();
  const [viewMode, setViewMode] = useState<'columns' | 'vocab_grid'>(() =>
    interactive && !isReview && isCompactVocabStyle ? 'vocab_grid' : 'columns'
  );
  const [selectedTile, setSelectedTile] = useState<{ side: 'left' | 'right'; id: string } | null>(
    null
  );
  const [openPickerLeftId, setOpenPickerLeftId] = useState<string | null>(null);
  const [draggingToken, setDraggingToken] = useState<string | null>(null);
  const [flashLeftId, setFlashLeftId] = useState<string | null>(null);
  const [shakeTokens, setShakeTokens] = useState<string[]>([]);

  const flashTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const prevModeRef = useRef({ interactive, isReview, isCompactVocabStyle });

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const prev = prevModeRef.current;
    prevModeRef.current = { interactive, isReview, isCompactVocabStyle };

    if (isReview) {
      setViewMode('columns');
      return;
    }

    const isNowVocabTaking = interactive && !isReview && isCompactVocabStyle;
    const wasVocabTaking = prev.interactive && !prev.isReview && prev.isCompactVocabStyle;
    if (isNowVocabTaking && !wasVocabTaking) {
      setViewMode('vocab_grid');
      setOpenPickerLeftId(null);
    }
  }, [interactive, isReview, isCompactVocabStyle]);

  const rightById = useMemo(
    () => new Map(rightItems.map((r) => [r.id, r])),
    [rightItems]
  );

  const expectedLeftsByRightId = useMemo(() => {
    const map = new Map<string, ReadingMatchingPairItem[]>();
    if (!hasKey || opinionOnly) return map;
    for (const li of leftItems) {
      const expectedRightId = answerKey[li.id];
      if (!expectedRightId) continue;
      const arr = map.get(expectedRightId) ?? [];
      arr.push(li);
      map.set(expectedRightId, arr);
    }
    return map;
  }, [answerKey, leftItems, hasKey, opinionOnly]);

  const normalizedExplanationByLeftId = useMemo(() => {
    const map = new Map<string, string>();
    if (!itemExplanations) return map;
    for (const li of leftItems) {
      const direct = itemExplanations[li.id];
      if (direct?.trim()) {
        map.set(li.id, direct.trim());
        continue;
      }
      const normLeft = normalizeMatchingToken(li.id);
      const fuzzyEntry = Object.entries(itemExplanations).find(
        ([k, v]) => normalizeMatchingToken(k) === normLeft && String(v ?? '').trim()
      );
      if (fuzzyEntry?.[1]?.trim()) {
        map.set(li.id, fuzzyEntry[1].trim());
      }
    }
    return map;
  }, [itemExplanations, leftItems]);

  const leftListByRightId = useMemo(() => {
    const map = new Map<string, Array<{ item: ReadingMatchingPairItem; idx: number }>>();
    leftItems.forEach((li, idx) => {
      const rId = value[li.id];
      if (!rId) return;
      const arr = map.get(rId) ?? [];
      arr.push({ item: li, idx });
      map.set(rId, arr);
    });
    return map;
  }, [leftItems, value]);

  const pairedCount = useMemo(
    () => leftItems.filter((li) => Boolean(value[li.id])).length,
    [leftItems, value]
  );

  const commitPair = useCallback(
    (leftId: string, rightId: string) => {
      if (!interactive || !onChange) return;
      const next = commitMatchingPair(value, leftId, rightId, leftItems, rightItems, allowReuse);
      if (rightId) {
        setFlashLeftId(leftId);
        if (flashTimerRef.current !== null) {
          window.clearTimeout(flashTimerRef.current);
        }
        flashTimerRef.current = window.setTimeout(() => {
          flashTimerRef.current = null;
          setFlashLeftId((cur) => (cur === leftId ? null : cur));
        }, 280);
      }
      onChange(next);
      setSelectedTile(null);
      setOpenPickerLeftId(null);
    },
    [interactive, onChange, value, leftItems, rightItems, allowReuse]
  );

  const triggerShake = useCallback((pair: string[]) => {
    setShakeTokens(pair);
    if (shakeTimerRef.current !== null) {
      window.clearTimeout(shakeTimerRef.current);
    }
    shakeTimerRef.current = window.setTimeout(() => {
      shakeTimerRef.current = null;
      setShakeTokens([]);
    }, 420);
  }, []);

  const handleUnpairRight = useCallback(
    (rightId: string) => {
      if (!interactive || !onChange) return;
      onChange(unpairByRightId(value, rightId));
      setSelectedTile(null);
    },
    [interactive, onChange, value]
  );

  const handleCardSelect = useCallback(
    (side: 'left' | 'right', id: string) => {
      if (!interactive) return;

      if (!selectedTile) {
        setSelectedTile({ side, id });
        if (side === 'left' && viewMode === 'columns') {
          setOpenPickerLeftId((cur) => (cur === id ? null : id));
        } else {
          setOpenPickerLeftId(null);
        }
        return;
      }

      if (selectedTile.side === side && selectedTile.id === id) {
        setSelectedTile(null);
        if (side === 'left') {
          setOpenPickerLeftId(null);
        }
        return;
      }

      if (selectedTile.side === side) {
        if (viewMode === 'vocab_grid') {
          const pair = [
            `${side === 'left' ? 'L' : 'R'}:${selectedTile.id}`,
            `${side === 'left' ? 'L' : 'R'}:${id}`,
          ];
          triggerShake(pair);
        }
        setSelectedTile({ side, id });
        if (side === 'left' && viewMode === 'columns') {
          setOpenPickerLeftId(id);
        } else {
          setOpenPickerLeftId(null);
        }
        return;
      }

      const leftId = side === 'left' ? id : selectedTile.id;
      const rightId = side === 'right' ? id : selectedTile.id;
      commitPair(leftId, rightId);
    },
    [interactive, selectedTile, commitPair, viewMode, triggerShake]
  );

  const pointerDrag = usePointerMatchDrag({
    enabled: interactive,
    onDragStartTile: (tok) => {
      setDraggingToken(tok);
      setOpenPickerLeftId(null);
    },
    onDropTile: (rawSource, rawTarget) => {
      setDraggingToken(null);
      const src = parseReadingMatchTileToken(rawSource);
      const dst = parseReadingMatchTileToken(rawTarget);
      if (!src || !dst) return;
      if (src.side === dst.side) {
        triggerShake([rawSource, rawTarget]);
        return;
      }
      const leftId = src.side === 'left' ? src.id : dst.id;
      const rightId = src.side === 'right' ? src.id : dst.id;
      commitPair(leftId, rightId);
    },
    onDragCancel: () => {
      setDraggingToken(null);
    },
  });

  const activeDragParsed = draggingToken ? parseReadingMatchTileToken(draggingToken) : null;

  if (leftItems.length === 0 || rightItems.length === 0) {
    return (
      <div className="rounded-xl border border-fc-pending/30 bg-fc-pending-bg/70 px-3.5 py-3 text-xs text-fc-pending">
        Bài tập nối cặp này chưa có đủ dữ liệu cột Trái/Phải. Giáo viên vui lòng bấm{' '}
        <b>Sửa nội dung bài tập</b> để bổ sung mục ghép cặp.
      </div>
    );
  }

  return (
    <div className="@container space-y-3">
      <style>{UNIFIED_MATCH_STYLES_CSS}</style>
      <PointerDragFloatingGhost preview={pointerDrag.dragPreview} />

      {/* Top instruction & progress counter */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fc-muted px-0.5">
        <span className="inline-flex items-center gap-1.5">
          <MousePointerClick className="w-3.5 h-3.5 text-fc-primary shrink-0" />
          <span>
            {interactive ? <><span lang={lang}>{vi
              ? 'Chạm vào câu để chọn đáp án ngay, chạm 2 thẻ, hoặc kéo thẻ nối cặp.'
              : 'Tap a question to choose an answer, tap two cards, or drag one card onto another.'}</span>{toggle}</>
              : 'Kết quả ghép cặp bên dưới:'}
          </span>
        </span>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isReview ? (
            <div className="inline-flex bg-fc-workspace p-0.5 rounded-lg border border-fc-divider text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode('columns')}
                className={`px-2 py-0.5 rounded-md font-bold transition-all ${
                  viewMode === 'columns'
                    ? 'bg-white text-fc-hover shadow-2xs'
                    : 'text-fc-muted hover:text-fc-text'
                }`}
              >
                Cột nối
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenPickerLeftId(null);
                  setViewMode('vocab_grid');
                }}
                className={`px-2 py-0.5 rounded-md font-bold transition-all ${
                  viewMode === 'vocab_grid'
                    ? 'bg-white text-fc-hover shadow-2xs'
                    : 'text-fc-muted hover:text-fc-text'
                }`}
              >
                Thẻ Vocab
              </button>
            </div>
          ) : null}
          <span className="font-bold text-fc-hover bg-fc-selected border border-fc-selected-border px-2.5 py-0.5 rounded-full tabular-nums">
            Đã ghép: {pairedCount}/{leftItems.length} cặp
          </span>
          {interactive && pairedCount > 0 && onChange ? (
            <button
              type="button"
              onClick={() => {
                onChange({});
                setSelectedTile(null);
                setOpenPickerLeftId(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-fc-divider bg-white hover:bg-fc-workspace text-[11px] font-semibold text-fc-muted"
              title="Xóa toàn bộ các cặp đang nối"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Làm lại</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Live Sticky Selection Helper */}
      {interactive && selectedTile ? (
        <div className="sticky top-0 z-20 rounded-xl bg-fc-primary text-white px-3 py-2 shadow-sm flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold" lang={lang}>
            {!vi ? selectedTile.side === 'left'
              ? `Choose an answer for item (${selectedTile.id}).`
              : `Tap a question (1–${leftItems.length}) to match card (${selectedTile.id}).`
              : selectedTile.side === 'left'
              ? `Đang chọn mục (${selectedTile.id}) — Chạm 1 đáp án bên dưới/cột phải để ghép`
              : `Đang chọn thẻ (${selectedTile.id}) — Chạm vào câu (1–${leftItems.length}) để ghép`}
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectedTile(null);
              setOpenPickerLeftId(null);
            }}
            className="px-2 py-0.5 rounded-lg bg-white/20 hover:bg-white/30 text-[11px] font-extrabold shrink-0"
          >
            Bỏ chọn
          </button>
        </div>
      ) : null}

      {viewMode === 'vocab_grid' && !isReview ? (
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-fc-hover px-1">
              Từ / Mục cần nối ({leftItems.length})
            </div>
            <div className="grid grid-cols-2 @[540px]:grid-cols-3 gap-2.5">
              {leftItems.map((li, idx) => {
                const pairedRightId = value[li.id] ?? '';
                const pairedRightObj = pairedRightId ? rightById.get(pairedRightId) : undefined;
                const tileToken = `L:${li.id}`;
                const isSelected =
                  selectedTile?.side === 'left' && selectedTile.id === li.id;
                const isDropTarget =
                  pointerDrag.hoveredTileId === tileToken &&
                  activeDragParsed?.side === 'right';
                const shortTerm = isShortEnglishVocabTerm(li.text);
                const cardStateClass = pairedRightId
                  ? `border-2 ${MATCH_PAIR_COLORS[idx % MATCH_PAIR_COLORS.length]}`
                  : 'bg-white border-2 border-fc-divider hover:border-fc-selected-border text-fc-text';

                return (
                  <InteractiveMatchTile
                    key={tileToken}
                    tileId={tileToken}
                    dragLabel={`${li.id}. ${li.text}`}
                    draggable={interactive}
                    disabled={!interactive}
                    isSelected={isSelected}
                    isDropTarget={isDropTarget}
                    isBeingDragged={draggingToken === tileToken}
                    isSuccess={flashLeftId === li.id}
                    isWrong={shakeTokens.includes(tileToken)}
                    badgeText={`TRÁI · ${li.id}`}
                    badgeClassName="bg-fc-selected text-fc-hover"
                    stateClassName={cardStateClass}
                    showGrip={interactive}
                    onPointerStartDrag={pointerDrag.beginTilePointerDown}
                    shouldSuppressClick={pointerDrag.shouldSuppressClick}
                    onSelect={() => handleCardSelect('left', li.id)}
                    className="min-h-[96px] p-3 pt-8 flex flex-col items-center justify-center text-center gap-1.5"
                  >
                    <div className="text-xs sm:text-sm font-extrabold text-fc-text leading-snug break-words">
                      {li.text}
                    </div>
                    {shortTerm ? (
                      <button
                        type="button"
                        data-no-match-drag="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          void speakEnglishWord(li.text);
                        }}
                        className="p-1 rounded-full hover:bg-fc-selected text-fc-primary"
                        title="Nghe phát âm"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    ) : null}
                    {pairedRightId ? (
                      <div
                        data-no-match-drag="true"
                        onClick={(e) => e.stopPropagation()}
                        className="w-full inline-flex items-start justify-between gap-1.5 px-2 py-1 rounded-xl bg-white/95 border border-fc-divider text-[10.5px] font-bold text-fc-text text-left"
                      >
                        <span
                          className="line-clamp-2 leading-snug break-words min-w-0 flex-1"
                          title={pairedRightObj?.text ?? ''}
                        >
                          ↔ ({pairedRightId}) {pairedRightObj?.text ?? ''}
                        </span>
                        {interactive ? (
                          <button
                            type="button"
                            onClick={() => commitPair(li.id, '')}
                            className="text-fc-error hover:text-fc-error shrink-0 mt-0.5"
                            title="Gỡ cặp"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </InteractiveMatchTile>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-fc-divider/80">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-fc-success-ink px-1">
              Nghĩa / Thẻ ghép ({rightItems.length})
            </div>
            <div className="grid grid-cols-2 @[540px]:grid-cols-3 gap-2.5">
              {rightItems.map((ri) => {
                const matchedLeftEntries = leftListByRightId.get(ri.id) ?? [];
                const firstMatchIdx = matchedLeftEntries[0]?.idx;
                const tileToken = `R:${ri.id}`;
                const isSelected =
                  selectedTile?.side === 'right' && selectedTile.id === ri.id;
                const isDropTarget =
                  pointerDrag.hoveredTileId === tileToken &&
                  activeDragParsed?.side === 'left';
                const cardStateClass =
                  firstMatchIdx !== undefined
                    ? `border-2 ${MATCH_PAIR_COLORS[firstMatchIdx % MATCH_PAIR_COLORS.length]} opacity-85`
                    : 'bg-fc-workspace/90 border-2 border-fc-divider hover:border-fc-success text-fc-text';

                return (
                  <InteractiveMatchTile
                    key={tileToken}
                    tileId={tileToken}
                    dragLabel={`${ri.id}. ${ri.text}`}
                    draggable={interactive}
                    disabled={!interactive}
                    isSelected={isSelected}
                    isDropTarget={isDropTarget}
                    isBeingDragged={draggingToken === tileToken}
                    isSuccess={
                      Boolean(flashLeftId) &&
                      matchedLeftEntries.some((m) => m.item.id === flashLeftId)
                    }
                    isWrong={shakeTokens.includes(tileToken)}
                    badgeText={`PHẢI · ${ri.id}`}
                    badgeClassName="bg-fc-success-bg text-fc-success-ink"
                    stateClassName={cardStateClass}
                    showGrip={interactive}
                    onPointerStartDrag={pointerDrag.beginTilePointerDown}
                    shouldSuppressClick={pointerDrag.shouldSuppressClick}
                    onSelect={() => handleCardSelect('right', ri.id)}
                    className="min-h-[96px] p-3 pt-8 flex flex-col items-center justify-center text-center gap-1.5"
                  >
                    <div className="text-xs sm:text-sm font-semibold text-fc-text leading-snug break-words">
                      {ri.text}
                    </div>
                    {matchedLeftEntries.length > 0 ? (
                      <div
                        data-no-match-drag="true"
                        onClick={(e) => e.stopPropagation()}
                        className="flex flex-wrap items-center justify-center gap-1"
                      >
                        {matchedLeftEntries.map(({ item, idx }) => (
                          <span
                            key={item.id}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${
                              MATCH_CHIP_COLORS[idx % MATCH_CHIP_COLORS.length]
                            }`}
                          >
                            <span>↔ {item.id}</span>
                            {interactive ? (
                              <button
                                type="button"
                                onClick={() => commitPair(item.id, '')}
                                className="hover:text-fc-error"
                                title={`Gỡ nối với ${item.id}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            ) : null}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </InteractiveMatchTile>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
      <div className="grid grid-cols-1 @[520px]:grid-cols-2 gap-3 items-start">
        {/* Left Column: Prompts + Attached Slot + Inline Quick-Picker */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-fc-muted px-1">
            Danh sách câu cần nối ({leftItems.length})
          </div>

          {leftItems.map((li, idx) => {
            const pairedRightId = value[li.id] ?? '';
            const expectedRightId = answerKey[li.id] ?? '';
            const isSelected =
              selectedTile?.side === 'left' && selectedTile.id === li.id;
            const tileToken = `L:${li.id}`;
            const isDropTarget =
              pointerDrag.hoveredTileId === tileToken &&
              activeDragParsed?.side === 'right';
            const isBeingDragged = draggingToken === tileToken;
            const isPickerOpen = interactive && openPickerLeftId === li.id;

            const showReviewState = isReview && hasKey && !opinionOnly;
            const isCorrect =
              showReviewState &&
              Boolean(pairedRightId) &&
              normalizeMatchingToken(pairedRightId) ===
                normalizeMatchingToken(expectedRightId);
            const expectedRightObj = expectedRightId
              ? rightById.get(expectedRightId)
              : undefined;
            const pairedRightObj = pairedRightId ? rightById.get(pairedRightId) : undefined;
            const shortTerm = isShortEnglishVocabTerm(li.text);
            const explanationText = normalizedExplanationByLeftId.get(li.id) ?? '';

            let cardStateClass =
              'bg-white border-2 border-fc-divider hover:border-fc-selected-border text-fc-text';
            if (showReviewState) {
              cardStateClass = isCorrect
                ? 'bg-fc-success-bg border-2 border-fc-success text-fc-success-ink'
                : 'bg-fc-error-bg border-2 border-fc-error text-fc-error';
            } else if (pairedRightId) {
              cardStateClass = `border-2 ${MATCH_PAIR_COLORS[idx % MATCH_PAIR_COLORS.length]}`;
            }

            return (
              <div key={li.id} className="space-y-1.5">
                <InteractiveMatchTile
                  tileId={tileToken}
                  dragLabel={`${li.id}. ${li.text}`}
                  draggable={interactive}
                  disabled={!interactive}
                  isSelected={isSelected}
                  isDropTarget={isDropTarget}
                  isBeingDragged={isBeingDragged}
                  isSuccess={flashLeftId === li.id}
                  stateClassName={cardStateClass}
                  showGrip={interactive}
                  onPointerStartDrag={pointerDrag.beginTilePointerDown}
                  shouldSuppressClick={pointerDrag.shouldSuppressClick}
                  onSelect={() => handleCardSelect('left', li.id)}
                  className="p-3.5 pr-8 space-y-2.5"
                >
                  {/* Full-width Left Prompt Text */}
                  <div className="flex items-start gap-2.5">
                    <span className="px-2 py-0.5 rounded-md bg-white border border-fc-divider text-xs font-extrabold text-fc-text shrink-0 tabular-nums">
                      {li.id}
                    </span>
                    <div className="flex-1 min-w-0 text-xs sm:text-sm font-semibold leading-relaxed break-words text-fc-text">
                      {li.text}
                    </div>
                    {shortTerm ? (
                      <button
                        type="button"
                        data-no-match-drag="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          void speakEnglishWord(li.text);
                        }}
                        className="p-1.5 rounded-full hover:bg-fc-selected text-fc-primary shrink-0"
                        title="Nghe phát âm"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    ) : null}
                  </div>

                  {/* Bottom Attachment Slot (Readable Full Text + Easy Change/Unlink) */}
                  {pairedRightId ? (
                    <div
                      data-no-match-drag="true"
                      onClick={(e) => e.stopPropagation()}
                      className={`flex items-start justify-between gap-2 rounded-xl px-2.5 py-2 border text-xs ${
                        showReviewState
                          ? isCorrect
                            ? 'bg-fc-success-bg/70 border-fc-success/30 text-fc-success-ink'
                            : 'bg-fc-error-bg/70 border-fc-error/30 text-fc-error'
                          : 'bg-white/90 border-fc-divider text-fc-text'
                      }`}
                    >
                      <div className="flex items-start gap-1.5 min-w-0 flex-1">
                        <span className="px-1.5 py-0.5 rounded bg-fc-rail text-white text-[10px] font-extrabold shrink-0">
                          {pairedRightId}
                        </span>
                        <span className="leading-snug break-words font-medium">
                          {pairedRightObj?.text ?? `Mục (${pairedRightId})`}
                        </span>
                      </div>

                      {interactive ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const nextOpen = openPickerLeftId === li.id ? null : li.id;
                              setOpenPickerLeftId(nextOpen);
                              setSelectedTile(nextOpen ? { side: 'left', id: li.id } : null);
                            }}
                            className="px-2 py-0.5 rounded-lg bg-fc-workspace hover:bg-fc-selected text-fc-text hover:text-fc-pressed text-[11px] font-bold"
                            title="Đổi sang đáp án khác"
                          >
                            Đổi
                          </button>
                          <button
                            type="button"
                            onClick={() => commitPair(li.id, '')}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg text-fc-error hover:bg-fc-error-bg hover:text-fc-error text-[11px] font-bold"
                            title="Gỡ cặp nối này"
                          >
                            <X className="w-3 h-3" />
                            <span>Gỡ</span>
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : interactive ? (
                    <div
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-dashed text-xs font-semibold transition-colors ${
                        isDropTarget
                          ? 'border-fc-primary bg-fc-selected/80 text-fc-pressed'
                          : isPickerOpen
                            ? 'border-fc-primary bg-fc-selected text-fc-pressed'
                            : 'border-fc-control bg-fc-workspace/80 hover:border-fc-primary hover:bg-fc-selected/50 text-fc-muted hover:text-fc-hover'
                      }`}
                    >
                      <span lang={lang}>
                        {selectedTile?.side === 'right'
                          ? vi ? `Bấm để nối với (${selectedTile.id})` : `Tap to match with (${selectedTile.id})`
                          : isDropTarget
                            ? vi ? 'Thả vào đây để nối cặp!' : 'Drop here to match.'
                            : vi ? 'Chạm chọn đáp án hoặc kéo thẻ vào đây' : 'Tap to choose or drag a card here.'}
                      </span>
                      {isPickerOpen ? (
                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      )}
                    </div>
                  ) : (
                    <div className="px-2.5 py-1.5 rounded-lg bg-fc-workspace text-[11px] text-fc-muted italic">
                      Chưa nối đáp án
                    </div>
                  )}

                  {/* Explicit Review Breakdown: Student Choice vs Correct Key */}
                  {showReviewState ? (
                    <div
                      data-no-match-drag="true"
                      className="pt-0.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isCorrect ? (
                        <span className="inline-flex items-center gap-1 font-extrabold text-fc-success-ink">
                          <CheckCircle2 className="w-3.5 h-3.5 text-fc-success" />
                          <span>Chính xác ({pairedRightId})</span>
                        </span>
                      ) : (
                        <div className="space-y-1 text-fc-error w-full">
                          <div className="inline-flex items-center gap-1 font-bold">
                            <XCircle className="w-3.5 h-3.5 text-fc-error" />
                            <span>
                              Em chọn: {pairedRightId ? `(${pairedRightId})` : 'Chưa nối'}
                            </span>
                          </div>
                          {expectedRightId ? (
                            <div className="font-extrabold text-fc-success-ink bg-fc-success-bg border border-fc-success/30 px-2.5 py-1 rounded-lg leading-snug break-words">
                              ✓ Đáp án đúng: ({expectedRightId})
                              {expectedRightObj ? ` — ${expectedRightObj.text}` : ''}
                            </div>
                          ) : null}
                        </div>
                      )}

                      {onQuickSaveWord && shortTerm ? (
                        <button
                          type="button"
                          onClick={() =>
                            onQuickSaveWord({
                              word: li.text.replace(/^\d+[.)]\s*/, '').trim(),
                              meaning:
                                expectedRightObj?.text ?? pairedRightObj?.text ?? '',
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-selected hover:bg-fc-selected-border border border-fc-selected-border text-[10px] font-bold text-fc-hover"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Lưu SRS</span>
                        </button>
                      ) : null}
                    </div>
                  ) : isReview && shortTerm && onQuickSaveWord && pairedRightObj?.text ? (
                    <div
                      data-no-match-drag="true"
                      className="pt-0.5 flex justify-end"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onQuickSaveWord({
                            word: li.text.replace(/^\d+[.)]\s*/, '').trim(),
                            meaning: pairedRightObj.text,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-selected hover:bg-fc-selected-border border border-fc-selected-border text-[10px] font-bold text-fc-hover"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Lưu SRS</span>
                      </button>
                    </div>
                  ) : null}

                  {isReview && showExplanations && explanationText ? (
                    <div
                      data-no-match-drag="true"
                      onClick={(e) => e.stopPropagation()}
                      className="px-3 py-1.5 rounded-lg bg-fc-pending-bg border border-fc-pending/30 text-xs text-fc-pending font-medium flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>💡 Giải thích: {explanationText}</span>
                      {onJumpToEvidence ? (
                        <button
                          type="button"
                          onClick={() => onJumpToEvidence(explanationText)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-fc-pending-bg border border-fc-pending/30 text-[11px] font-bold text-fc-pending shrink-0"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>Tìm trong truyện</span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </InteractiveMatchTile>

                {/* Inline Quick-Pick Drawer right under active Left item (eliminates Split-Screen scroll ping-pong) */}
                {isPickerOpen ? (
                  <div
                    data-no-match-drag="true"
                    className="ml-3 sm:ml-4 rounded-xl border-2 border-fc-selected-border bg-white p-2.5 shadow-md space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-fc-pressed px-1">
                      <span lang={lang}>{vi ? 'Chọn đáp án ghép cho mục' : 'Choose a match for item'} ({li.id})</span>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenPickerLeftId(null);
                          setSelectedTile(null);
                        }}
                        className="text-fc-muted hover:text-fc-text px-1"
                      >
                        Đóng
                      </button>
                    </div>
                    <div className="space-y-1 max-h-60 overflow-y-auto pr-0.5">
                      {rightItems.map((ri) => {
                        const usedBy = leftListByRightId.get(ri.id) ?? [];
                        const isPickedForCurrent = pairedRightId === ri.id;
                        const usedElsewhere = usedBy.filter((u) => u.item.id !== li.id);
                        return (
                          <button
                            key={ri.id}
                            type="button"
                            onClick={() => commitPair(li.id, ri.id)}
                            className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs flex items-start justify-between gap-2 transition-colors ${
                              isPickedForCurrent
                                ? 'bg-fc-selected border-fc-primary text-fc-pressed font-bold'
                                : usedElsewhere.length > 0
                                  ? 'bg-fc-workspace border-fc-divider text-fc-muted hover:bg-fc-selected/50 hover:border-fc-selected-border'
                                  : 'bg-white border-fc-divider text-fc-text hover:bg-fc-selected hover:border-fc-primary'
                            }`}
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              <span className="px-1.5 py-0.5 rounded bg-fc-workspace border border-fc-divider text-[11px] font-extrabold text-fc-text shrink-0">
                                {ri.id}
                              </span>
                              <span className="leading-snug break-words">{ri.text}</span>
                            </div>
                            {isPickedForCurrent ? (
                              <span className="text-[10px] font-extrabold text-fc-hover shrink-0">
                                ✓ Đang chọn
                              </span>
                            ) : usedElsewhere.length > 0 ? (
                              <span className="text-[10px] font-semibold text-fc-muted shrink-0">
                                Đang ở {usedElsewhere.map((u) => u.item.id).join(', ')}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Right Column: Draggable & Clickable Choice Cards */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-fc-muted px-1">
            Kho thẻ ghép ({rightItems.length})
          </div>

          {rightItems.map((ri) => {
            const matchedLeftEntries = leftListByRightId.get(ri.id) ?? [];
            const expectedLefts = expectedLeftsByRightId.get(ri.id) ?? [];
            const showRightReviewState = isReview && hasKey && !opinionOnly;
            const firstMatchIdx = matchedLeftEntries[0]?.idx;
            const isSelected =
              selectedTile?.side === 'right' && selectedTile.id === ri.id;
            const tileToken = `R:${ri.id}`;
            const isDropTarget =
              pointerDrag.hoveredTileId === tileToken &&
              activeDragParsed?.side === 'left';
            const isBeingDragged = draggingToken === tileToken;

            let cardStateClass =
              firstMatchIdx !== undefined
                ? `border-2 ${MATCH_PAIR_COLORS[firstMatchIdx % MATCH_PAIR_COLORS.length]} opacity-85`
                : 'bg-white border-2 border-fc-divider hover:border-fc-selected-border text-fc-text';
            if (showRightReviewState) {
              const allMatchedCorrect =
                matchedLeftEntries.length > 0 &&
                matchedLeftEntries.every(
                  ({ item }) =>
                    normalizeMatchingToken(answerKey[item.id]) ===
                    normalizeMatchingToken(ri.id)
                );
              cardStateClass = allMatchedCorrect
                ? 'bg-fc-success-bg/70 border-2 border-fc-success text-fc-success-ink'
                : matchedLeftEntries.length > 0
                  ? 'bg-fc-error-bg/60 border-2 border-fc-error/30 text-fc-error'
                  : 'bg-white border-2 border-fc-divider text-fc-text';
            }

            return (
              <InteractiveMatchTile
                key={ri.id}
                tileId={tileToken}
                dragLabel={`${ri.id}. ${ri.text}`}
                draggable={interactive}
                disabled={!interactive}
                isSelected={isSelected}
                isDropTarget={isDropTarget}
                isBeingDragged={isBeingDragged}
                isSuccess={
                  Boolean(flashLeftId) &&
                  matchedLeftEntries.some((m) => m.item.id === flashLeftId)
                }
                stateClassName={cardStateClass}
                showGrip={interactive}
                onPointerStartDrag={pointerDrag.beginTilePointerDown}
                shouldSuppressClick={pointerDrag.shouldSuppressClick}
                onSelect={() => handleCardSelect('right', ri.id)}
                className="p-3.5 pr-8"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <span className="px-2 py-0.5 rounded-md bg-white border border-fc-divider text-xs font-extrabold text-fc-text shrink-0">
                      {ri.id}
                    </span>
                    <span className="text-xs sm:text-sm font-medium leading-relaxed break-words">
                      {ri.text}
                    </span>
                  </div>
                </div>

                {matchedLeftEntries.length > 0 || (showRightReviewState && expectedLefts.length > 0) ? (
                  <div
                    data-no-match-drag="true"
                    onClick={(e) => e.stopPropagation()}
                    className="mt-2 flex flex-wrap items-center gap-1.5"
                  >
                    {matchedLeftEntries.map(({ item, idx }) => {
                      const chipCorrect =
                        showRightReviewState &&
                        normalizeMatchingToken(answerKey[item.id]) ===
                          normalizeMatchingToken(ri.id);
                      const chipClass = showRightReviewState
                        ? chipCorrect
                          ? 'bg-fc-success-bg text-fc-success-ink border-fc-success'
                          : 'bg-fc-error-bg text-fc-error border-fc-error'
                        : MATCH_CHIP_COLORS[idx % MATCH_CHIP_COLORS.length];
                      return (
                        <span
                          key={item.id}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${chipClass}`}
                        >
                          <span>↔ Câu {item.id}</span>
                          {interactive ? (
                            <button
                              type="button"
                              onClick={() => commitPair(item.id, '')}
                              className="hover:text-fc-error"
                              title={`Gỡ nối với câu ${item.id}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          ) : null}
                        </span>
                      );
                    })}
                    {showRightReviewState && expectedLefts.length > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-success text-white text-[10px] font-extrabold">
                        ✓ Đáp án của câu {expectedLefts.map((l) => l.id).join(', ')}
                      </span>
                    ) : null}
                    {interactive && matchedLeftEntries.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => handleUnpairRight(ri.id)}
                        className="text-[10px] font-bold text-fc-error hover:underline"
                      >
                        Gỡ hết
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </InteractiveMatchTile>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
};
