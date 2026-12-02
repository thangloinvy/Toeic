import React, { useEffect, useState } from 'react';
import { AlertCircle, ExternalLink, Maximize2, X } from 'lucide-react';
import { VocabMediaType } from '../../types';
import { normalizeMediaUrl } from '../../utils/vocabMedia';

interface VocabMediaPreviewProps {
  mediaUrl?: string | null;
  mediaType?: VocabMediaType | null;
  alt?: string;
  className?: string;
  enableZoom?: boolean;
}

export const VocabMediaPreview: React.FC<VocabMediaPreviewProps> = ({
  mediaUrl,
  mediaType,
  alt = 'Minh họa từ vựng',
  className = 'h-24 w-36 rounded-lg object-cover border border-slate-200 bg-slate-50',
  enableZoom = false,
}) => {
  const [failed, setFailed] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  const normalized = normalizeMediaUrl(mediaUrl ?? '');
  const cleanUrl = normalized.url;
  const resolvedType: VocabMediaType =
    normalized.type === 'gif' && (mediaUrl ?? '').includes('giphy.com')
      ? 'gif'
      : (mediaType ?? normalized.type);

  useEffect(() => {
    setFailed(false);
  }, [cleanUrl, resolvedType]);

  if (!cleanUrl) return null;

  if (failed) {
    return (
      <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Link ảnh/GIF không hợp lệ hoặc không phải link trực tiếp</span>
        </span>
        <a
          href={cleanUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-rose-800 underline hover:text-rose-950"
        >
          <span>Mở link</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    );
  }

  const mediaEl =
    resolvedType === 'video' ? (
      <video
        src={cleanUrl}
        autoPlay
        loop
        muted
        playsInline
        onError={() => setFailed(true)}
        className={className}
      />
    ) : (
      <img
        src={cleanUrl}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={className}
      />
    );

  if (!enableZoom) {
    return mediaEl;
  }

  return (
    <>
      <div className="relative inline-block group">
        <button
          type="button"
          onClick={() => setZoomOpen(true)}
          className="block focus:outline-none rounded-lg overflow-hidden"
          title="Bấm để phóng to"
        >
          {mediaEl}
          <span className="absolute bottom-1.5 right-1.5 p-1 rounded bg-slate-900/70 text-white opacity-0 group-hover:opacity-100 transition-opacity">
            <Maximize2 className="w-3 h-3" />
          </span>
        </button>
      </div>

      {zoomOpen ? (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          onClick={() => setZoomOpen(false)}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-2xl p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomOpen(false)}
              className="absolute top-3 right-3 p-1.5 rounded-full bg-slate-900/80 text-white hover:bg-slate-900"
              aria-label="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex justify-center">
              {resolvedType === 'video' ? (
                <video
                  src={cleanUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  controls
                  className="max-h-[75vh] w-auto rounded-xl object-contain"
                />
              ) : (
                <img
                  src={cleanUrl}
                  alt={alt}
                  referrerPolicy="no-referrer"
                  className="max-h-[75vh] w-auto rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};
