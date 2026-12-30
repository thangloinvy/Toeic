import React, { useState } from 'react';
import { cn } from '@/lib/utils';
import { CheckCircle2 } from 'lucide-react';
import { normalizeCoverUrl } from '../../utils/readingCoverHelpers';

export type ReadingBookCoverSize =
  | 'mini'
  | 'card'
  | 'hero'
  | 'shelf'
  | 'featured'
  | 'preview';

interface ReadingBookCoverProps {
  title: string;
  author?: string | null;
  coverUrl?: string | null;
  level?: string | null;
  size?: ReadingBookCoverSize;
  completedBadge?: boolean;
  hasRibbon?: boolean;
  onClick?: () => void;
  className?: string;
  onImageError?: (url: string) => void;
  onImageLoad?: (url: string) => void;
}

const SIZE_CLASSES: Record<ReadingBookCoverSize, string> = {
  mini: 'w-11 sm:w-12',
  card: 'w-[72px] sm:w-[88px]',
  hero: 'w-[88px] sm:w-[112px]',
  shelf: 'w-28 sm:w-36',
  featured: 'w-40 sm:w-48',
  preview: 'w-20',
};

/**
 * Bìa sách Đọc mở rộng dùng chung (tỉ lệ 2:3 nguyên bản, không cắt ảnh).
 * Khi chưa có ảnh bìa thật (coverUrl trống hoặc lỗi), hiển thị bìa biên tập
 * theo chuẩn Design System v4.1 (`BookCover · State=FallbackTitle`):
 * nền `#102E3A`, gáy sách mảnh, khung vàng `#FFDA79`, tên sách Lora + tác giả,
 * không chứa tem kỹ thuật.
 */
export const ReadingBookCover: React.FC<ReadingBookCoverProps> = ({
  title,
  author,
  coverUrl,
  level,
  size = 'card',
  completedBadge = false,
  hasRibbon = false,
  onClick,
  className = '',
  onImageError,
  onImageLoad,
}) => {
  const normalizedUrl = normalizeCoverUrl(coverUrl);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const showImage = Boolean(normalizedUrl && normalizedUrl !== failedUrl);
  const cleanTitle = title.trim() || 'Graded Reader';
  const cleanLevel = level?.trim() || '';
  const cleanAuthor = author?.trim() || '';

  const isCompact = size === 'mini' || size === 'preview';
  const isLarge = size === 'featured' || size === 'shelf';

  const innerContent = (
    <>
      {showImage ? (
        <img
          src={normalizedUrl!}
          alt={`Bìa sách ${cleanTitle}`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => onImageLoad?.(normalizedUrl!)}
          onError={() => {
            setFailedUrl(normalizedUrl);
            onImageError?.(normalizedUrl!);
          }}
          className="w-full h-full object-contain"
        />
      ) : (
        <div
          className={`flex h-full w-full flex-col bg-[var(--fc-explore-surface)] ${isCompact ? 'p-1.5' : 'p-2.5'}`}
        >
          <div
            className={`flex h-full w-full flex-col items-center justify-between rounded-[4px] border-[0.75px] border-[var(--fc-explore-gold)]/75 ${isCompact ? 'px-1.5 py-2' : 'px-2.5 py-4'} text-center`}
          >
            <span aria-hidden="true" className={`${isCompact ? 'w-4' : 'w-7'} h-px shrink-0 bg-[var(--fc-explore-gold)]`} />

            <span
              style={{ fontFamily: 'var(--fc-font-display)' }}
              className={`text-[var(--fc-explore-text)] font-semibold leading-snug line-clamp-3 ${isCompact ? 'text-[9px]' : isLarge ? 'text-base sm:text-lg' : 'text-[11px]'}`}
            >
              {cleanTitle}
            </span>

            {!isCompact ? (
              <span
                className={`text-[var(--fc-explore-muted)] font-normal leading-tight line-clamp-2 ${isLarge ? 'text-xs' : 'text-[9px]'}`}
              >
                {cleanAuthor || cleanLevel}
              </span>
            ) : (
              <span className="sr-only">{cleanAuthor || cleanLevel}</span>
            )}
          </div>
        </div>
      )}

      {/* Subtle book-spine shade */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-0 ${showImage ? 'w-[6px] bg-black/10' : 'w-[4px] bg-[var(--fc-explore-divider)]'}`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ${showImage ? 'ring-black/10' : 'ring-[var(--fc-explore-divider)]'}`}
      />

      {hasRibbon && (
        <span
          aria-hidden="true"
          className="absolute top-0 right-3 h-6 w-3 rounded-b-[2px] bg-[var(--fc-explore-ribbon)] shadow-sm"
        />
      )}

      {completedBadge ? (
        <span
          title="Đã hoàn thành 100%"
          className="absolute top-1.5 right-1.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-fc-success text-white shadow-sm ring-2 ring-white"
        >
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      ) : null}
    </>
  );

  const containerClass = cn(`relative aspect-[2/3] ${SIZE_CLASSES[size]} rounded-xl overflow-hidden shrink-0 select-none ${showImage ? 'bg-[var(--fc-explore-surface)]/60' : 'bg-[var(--fc-explore-surface)] border border-[var(--fc-explore-divider)]'} shadow-[0_8px_18px_-8px_rgba(7,29,38,0.42)]`, className);

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`Mở sách ${cleanTitle}`}
        className={`${containerClass} fc-book-lift group/cover cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-study-primary)] focus-visible:ring-offset-2 text-left block`}
      >
        {innerContent}
      </button>
    );
  }

  return <div className={containerClass}>{innerContent}</div>;
};
