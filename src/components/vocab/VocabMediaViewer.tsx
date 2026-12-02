import React, { useEffect, useState } from 'react';
import { AlertCircle, ExternalLink, Loader2, Maximize2, X } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { VocabMediaType } from '../../types';
import { isValidHttpUrl, needsRemoteMediaResolve, normalizeMediaUrl } from '../../utils/vocabMedia';

export interface VocabMediaViewerProps {
  mediaUrl?: string | null;
  mediaType?: VocabMediaType | null;
  alt?: string;
  className?: string;
  enableZoom?: boolean;
  onResolvedUrl?: (resolvedUrl: string, mediaType: VocabMediaType) => void;
}

type RenderStage = 'img' | 'video' | 'resolving' | 'failed';

export const VocabMediaViewer: React.FC<VocabMediaViewerProps> = ({
  mediaUrl,
  mediaType,
  alt = 'Minh họa từ vựng',
  className = 'h-24 w-36 rounded-lg object-cover border border-slate-200 bg-slate-50',
  enableZoom = false,
  onResolvedUrl,
}) => {
  const normalized = normalizeMediaUrl(mediaUrl ?? '');
  const initialUrl = normalized.url;
  const initialType: VocabMediaType =
    normalized.type !== 'image' ? normalized.type : (mediaType ?? normalized.type);

  const [activeUrl, setActiveUrl] = useState(initialUrl);
  const [activeType, setActiveType] = useState<VocabMediaType>(initialType);
  const [stage, setStage] = useState<RenderStage>(() => {
    if (!initialUrl) return 'failed';
    if (needsRemoteMediaResolve(initialUrl)) return 'resolving';
    return initialType === 'video' ? 'video' : 'img';
  });
  const [hasTriedResolve, setHasTriedResolve] = useState(false);
  const [loadingAsset, setLoadingAsset] = useState(true);
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    const norm = normalizeMediaUrl(mediaUrl ?? '');
    const nextUrl = norm.url;
    const nextType: VocabMediaType =
      norm.type !== 'image' ? norm.type : (mediaType ?? norm.type);

    setActiveUrl(nextUrl);
    setActiveType(nextType);
    setHasTriedResolve(false);
    setLoadingAsset(true);

    if (!nextUrl || !isValidHttpUrl(nextUrl)) {
      setStage('failed');
      return;
    }

    if (needsRemoteMediaResolve(nextUrl)) {
      let cancelled = false;
      setStage('resolving');
      setHasTriedResolve(true);
      void dataService.resolveMediaUrl(nextUrl).then((res) => {
        if (cancelled) return;
        if (res?.resolvedUrl) {
          setActiveUrl(res.resolvedUrl);
          setActiveType(res.mediaType);
          setStage(res.mediaType === 'video' ? 'video' : 'img');
          onResolvedUrl?.(res.resolvedUrl, res.mediaType);
        } else {
          setStage('failed');
        }
      });
      return () => {
        cancelled = true;
      };
    }

    setStage(nextType === 'video' ? 'video' : 'img');
  }, [mediaUrl, mediaType]);

  if (!initialUrl) return null;

  const triggerRemoteResolveFallback = () => {
    if (hasTriedResolve || !isValidHttpUrl(activeUrl)) {
      setStage('failed');
      return;
    }
    setHasTriedResolve(true);
    setStage('resolving');
    void dataService.resolveMediaUrl(activeUrl).then((res) => {
      if (res?.resolvedUrl && res.resolvedUrl !== activeUrl) {
        setActiveUrl(res.resolvedUrl);
        setActiveType(res.mediaType);
        setLoadingAsset(true);
        setStage(res.mediaType === 'video' ? 'video' : 'img');
        onResolvedUrl?.(res.resolvedUrl, res.mediaType);
      } else {
        setStage('failed');
      }
    });
  };

  if (stage === 'resolving') {
    return (
      <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0" />
        <span>Đang tự động tìm link ảnh gốc...</span>
      </div>
    );
  }

  if (stage === 'failed') {
    return (
      <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Link ảnh/GIF không hợp lệ hoặc không phải link trực tiếp</span>
        </span>
        {isValidHttpUrl(initialUrl) ? (
          <a
            href={initialUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-rose-800 underline hover:text-rose-950"
          >
            <span>Mở link</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        ) : null}
      </div>
    );
  }

  const mediaEl = (
    <div className="relative inline-block">
      {loadingAsset ? (
        <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 border border-slate-200 text-[11px] text-slate-500">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
          <span>Đang tải ảnh...</span>
        </div>
      ) : null}

      {stage === 'video' ? (
        <video
          key={`vid-${activeUrl}`}
          src={activeUrl}
          autoPlay
          loop
          muted
          playsInline
          onLoadedData={() => setLoadingAsset(false)}
          onError={() => {
            setLoadingAsset(false);
            triggerRemoteResolveFallback();
          }}
          className={`${className} ${loadingAsset ? 'hidden' : ''}`}
        />
      ) : (
        <img
          key={`img-${activeUrl}`}
          src={activeUrl}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={() => setLoadingAsset(false)}
          onError={() => {
            // Fallback 1: Nếu <img> lỗi -> tự động thử phát bằng <video>
            setLoadingAsset(true);
            setStage('video');
          }}
          className={`${className} ${loadingAsset ? 'hidden' : ''}`}
        />
      )}
    </div>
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
          {!loadingAsset ? (
            <span className="absolute bottom-1.5 right-1.5 p-1 rounded bg-slate-900/70 text-white opacity-0 group-hover:opacity-100 transition-opacity">
              <Maximize2 className="w-3 h-3" />
            </span>
          ) : null}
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
              {stage === 'video' || activeType === 'video' ? (
                <video
                  src={activeUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  controls
                  className="max-h-[75vh] w-auto rounded-xl object-contain"
                />
              ) : (
                <img
                  src={activeUrl}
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
