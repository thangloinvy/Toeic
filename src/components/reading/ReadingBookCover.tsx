import React, { useState } from 'react';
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
}

const SIZE_CLASSES: Record<ReadingBookCoverSize, string> = {
  mini: 'w-11 sm:w-12',
  card: 'w-[72px] sm:w-[88px]',
  hero: 'w-[88px] sm:w-[112px]',
  shelf: 'w-28 sm:w-36',
  featured: 'w-40 sm:w-48',
  preview: 'w-20',
};

interface EditorialCoverPalette {
  bg: string;
  border: string;
  innerBorder: string;
  titleColor: string;
  mutedColor: string;
}

const EDITORIAL_FALLBACK_PALETTES: readonly EditorialCoverPalette[] = [
  {
    bg: 'bg-[#0F2537]',
    border: 'border-[#1E3A52]',
    innerBorder: 'border-[#FCD36A]/35',
    titleColor: 'text-[#FAF9F6]',
    mutedColor: 'text-[#FCD36A]',
  },
  {
    bg: 'bg-[#FEF3C7]',
    border: 'border-[#FDE68A]',
    innerBorder: 'border-[#B45309]/25',
    titleColor: 'text-[#0F172A]',
    mutedColor: 'text-[#92400E]',
  },
  {
    bg: 'bg-[#EEF2FF]',
    border: 'border-[#C7D2FE]',
    innerBorder: 'border-[#4338CA]/25',
    titleColor: 'text-[#0F172A]',
    mutedColor: 'text-[#3730A3]',
  },
  {
    bg: 'bg-[#ECFDF5]',
    border: 'border-[#A7F3D0]',
    innerBorder: 'border-[#15803D]/25',
    titleColor: 'text-[#0F172A]',
    mutedColor: 'text-[#15803D]',
  },
  {
    bg: 'bg-[#232A36]',
    border: 'border-[#334155]',
    innerBorder: 'border-[#FCD36A]/30',
    titleColor: 'text-[#FAF9F6]',
    mutedColor: 'text-[#FCD36A]',
  },
];

function pickEditorialPalette(title: string): EditorialCoverPalette {
  const key = String(title ?? '').trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return EDITORIAL_FALLBACK_PALETTES[hash % EDITORIAL_FALLBACK_PALETTES.length];
}

/**
 * Bìa sách Đọc mở rộng dùng chung (tỉ lệ 2:3 nguyên bản, không cắt ảnh).
 * Khi chưa có ảnh bìa thật (coverUrl trống hoặc lỗi), hiển thị bìa chữ editorial
 * theo phong cách Design System v3.2: tên sách + cấp độ + tác giả.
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
}) => {
  const normalizedUrl = normalizeCoverUrl(coverUrl);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const palette = pickEditorialPalette(title);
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
          onError={() => setFailedUrl(normalizedUrl)}
          className="w-full h-full object-contain"
        />
      ) : (
        <div
          className={`flex h-full w-full flex-col ${palette.bg} ${isCompact ? 'p-1.5' : 'p-2.5'}`}
        >
          <div
            className={`flex h-full w-full flex-col items-center justify-between rounded-[4px] border ${palette.innerBorder} ${isCompact ? 'px-1 py-1.5' : 'px-2 py-2.5'} text-center`}
          >
            <span
              className={`${palette.mutedColor} font-bold uppercase tracking-[0.09em] leading-tight line-clamp-1 ${isCompact ? 'text-[7px]' : isLarge ? 'text-[10px]' : 'text-[8px]'}`}
            >
              {cleanLevel || 'READER'}
            </span>

            <div className="flex w-full flex-col items-center gap-1.5">
              <span aria-hidden="true" className={`h-px w-6 border-t ${palette.innerBorder}`} />
              <span
                style={{ fontFamily: 'var(--atelier-font-display)' }}
                className={`${palette.titleColor} font-semibold leading-tight line-clamp-3 ${isCompact ? 'text-[9px]' : isLarge ? 'text-base sm:text-lg' : 'text-[11px]'}`}
              >
                {cleanTitle}
              </span>
              <span aria-hidden="true" className={`h-px w-6 border-t ${palette.innerBorder}`} />
            </div>

            {!isCompact ? (
              <span
                className={`${palette.mutedColor} font-medium leading-tight line-clamp-1 ${isLarge ? 'text-[11px]' : 'text-[8px]'}`}
              >
                {cleanAuthor || 'Fluency Coach'}
              </span>
            ) : (
              <span className="sr-only">{cleanAuthor}</span>
            )}
          </div>
        </div>
      )}

      {/* Subtle book-spine shade */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-[6px] bg-black/10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-black/10"
      />

      {hasRibbon && (
        <span
          aria-hidden="true"
          className="absolute top-0 right-3 h-6 w-3 rounded-b-[2px] bg-[var(--atelier-bookmark-ribbon)] shadow-sm"
        />
      )}

      {completedBadge ? (
        <span
          title="Đã hoàn thành 100%"
          className="absolute top-1.5 right-1.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white shadow-sm ring-2 ring-white"
        >
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      ) : null}
    </>
  );

  const containerClass = `relative aspect-[2/3] ${SIZE_CLASSES[size]} rounded-xl overflow-hidden shrink-0 select-none ${showImage ? 'bg-slate-100' : `${palette.bg} border ${palette.border}`} shadow-[0_8px_18px_-8px_rgba(15,23,42,0.28)] ${className}`;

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
