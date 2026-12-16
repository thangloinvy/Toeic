import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
  normalizeCoverUrl,
  pickBookCoverFallbackPalette,
} from '../../utils/readingCoverHelpers';

export type ReadingBookCoverSize =
  | 'mini'
  | 'card'
  | 'hero'
  | 'shelf'
  | 'featured'
  | 'preview';

interface ReadingBookCoverProps {
  title: string;
  coverUrl?: string | null;
  level?: string | null;
  size?: ReadingBookCoverSize;
  completedBadge?: boolean;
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

/**
 * Bìa sách Đọc mở rộng dùng chung (tỉ lệ 2:3 chuẩn sách đọc, hiệu ứng gáy sách nổi nhẹ,
 * tự chuyển sang bìa gradient thiết kế riêng theo tên sách nếu chưa có ảnh hoặc URL lỗi).
 */
export const ReadingBookCover: React.FC<ReadingBookCoverProps> = ({
  title,
  coverUrl,
  level,
  size = 'card',
  completedBadge = false,
  onClick,
  className = '',
}) => {
  const normalizedUrl = normalizeCoverUrl(coverUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [normalizedUrl]);

  const palette = pickBookCoverFallbackPalette(title);
  const showImage = Boolean(normalizedUrl && !imgFailed);
  const cleanTitle = title.trim() || 'Graded Reader';
  const cleanLevel = level?.trim() || '';

  const innerContent = (
    <>
      {showImage ? (
        <img
          src={normalizedUrl!}
          alt={`Bìa sách ${cleanTitle}`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      ) : (
        <div
          className={`w-full h-full bg-gradient-to-br ${palette.gradientClass} text-white ${
            size === 'mini' ? 'p-1.5' : 'p-2.5'
          } flex flex-col justify-between transition-transform duration-300 ease-out group-hover:scale-[1.03]`}
        >
          <div className={size === 'mini' ? 'space-y-0.5' : 'space-y-1'}>
            <span
              className={`block ${
                size === 'mini'
                  ? 'text-[6px] font-bold uppercase tracking-wide'
                  : 'text-[8px] sm:text-[9px] font-extrabold uppercase tracking-[0.14em]'
              } ${palette.labelClass}`}
            >
              Reader
            </span>
            <div className={`${size === 'mini' ? 'w-3' : 'w-5'} h-0.5 rounded-full ${palette.accentBarClass}`} />
          </div>

          <div className="space-y-1">
            <div
              className={`${
                size === 'mini' ? 'text-[8px] line-clamp-3' : 'text-[11px] sm:text-xs line-clamp-4'
              } font-extrabold leading-tight text-white drop-shadow-2xs text-left`}
            >
              {cleanTitle}
            </div>
            {size !== 'mini' && cleanLevel && cleanLevel.length <= 16 ? (
              <div className="text-[9px] font-semibold text-white/75 truncate text-left">
                {cleanLevel}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Subtle left book-spine highlight & page-edge realism */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-[6px] bg-gradient-to-r from-black/25 via-white/25 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-black/10"
      />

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

  const containerClass = `relative aspect-[2/3] ${SIZE_CLASSES[size]} rounded-xl overflow-hidden shrink-0 select-none bg-slate-100 shadow-[0_8px_18px_-8px_rgba(15,23,42,0.38)] ${className}`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`Mở sách ${cleanTitle}`}
        className={`${containerClass} group/cover cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 text-left block`}
      >
        {innerContent}
      </button>
    );
  }

  return <div className={containerClass}>{innerContent}</div>;
};
