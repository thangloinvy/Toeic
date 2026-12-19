import React, { useState } from 'react';
import { BookOpen, CheckCircle2 } from 'lucide-react';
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
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const palette = pickBookCoverFallbackPalette(title);
  const showImage = Boolean(normalizedUrl && normalizedUrl !== failedUrl);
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
          onError={() => setFailedUrl(normalizedUrl)}
          className="w-full h-full object-contain"
        />
      ) : (
        <div className={`flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br ${palette.gradientClass} px-1 text-center text-white`}>
          <BookOpen className="w-[38%] shrink-0" aria-hidden="true" />
          {size !== 'mini' && cleanLevel && cleanLevel.length <= 8 && (
            <span className="text-[9px] font-semibold text-white/90">{cleanLevel}</span>
          )}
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
