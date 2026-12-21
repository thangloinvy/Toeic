import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, Loader2, Maximize2, X } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { VocabMediaType } from '../../types';
import {
  extractGiphyId,
  getGiphyFallbackUrls,
  isValidDataImageUrl,
  isValidHttpUrl,
  isValidVocabMediaUrl,
  needsRemoteMediaResolve,
  normalizeMediaUrl,
} from '../../utils/vocabMedia';

export interface VocabMediaViewerProps {
  mediaUrl?: string | null;
  mediaType?: VocabMediaType | null;
  alt?: string;
  className?: string;
  enableZoom?: boolean;
  cardId?: string;
  variant?: 'full' | 'thumbnail';
  lazyPlay?: boolean;
  onResolvedUrl?: (resolvedUrl: string, mediaType: VocabMediaType) => void;
}

type RenderStage = 'img' | 'video' | 'resolving' | 'failed';

export const VocabMediaViewer: React.FC<VocabMediaViewerProps> = ({
  mediaUrl,
  mediaType,
  alt = 'Minh họa từ vựng',
  className,
  enableZoom = false,
  cardId,
  variant = 'full',
  lazyPlay = false,
  onResolvedUrl,
}) => {
  const rawInput = (mediaUrl ?? '').trim();
  const normalized = normalizeMediaUrl(rawInput, variant);
  const initialUrl = normalized.url;
  const initialType: VocabMediaType =
    normalized.type !== 'image' ? normalized.type : (mediaType ?? normalized.type);

  const [activeUrl, setActiveUrl] = useState(initialUrl);
  const [activeType, setActiveType] = useState<VocabMediaType>(initialType);
  const [stage, setStage] = useState<RenderStage>(() => {
    if (!initialUrl || !isValidVocabMediaUrl(initialUrl)) return 'failed';
    if (isValidDataImageUrl(initialUrl)) return 'img';
    if (needsRemoteMediaResolve(initialUrl)) return 'resolving';
    return initialType === 'video' ? 'video' : 'img';
  });
  const [giphyFallbackIdx, setGiphyFallbackIdx] = useState(0);
  const [hasTriedResolve, setHasTriedResolve] = useState(false);
  const [loadingAsset, setLoadingAsset] = useState(true);
  const [zoomOpen, setZoomOpen] = useState(false);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const persistedRef = useRef(false);

  const persistIfImproved = (resolvedUrl: string, resolvedType: VocabMediaType) => {
    if (!cardId || persistedRef.current) return;
    if (resolvedUrl && resolvedUrl !== rawInput) {
      persistedRef.current = true;
      void dataService.persistOptimizedVocabMedia(cardId, resolvedUrl, resolvedType);
    }
  };

  useEffect(() => {
    persistedRef.current = false;
    const norm = normalizeMediaUrl(rawInput, variant);
    const nextUrl = norm.url;
    const nextType: VocabMediaType =
      norm.type !== 'image' ? norm.type : (mediaType ?? norm.type);

    setActiveUrl(nextUrl);
    setActiveType(nextType);
    setGiphyFallbackIdx(0);
    setHasTriedResolve(false);
    setLoadingAsset(true);

    if (!nextUrl || !isValidVocabMediaUrl(nextUrl)) {
      setStage('failed');
      return;
    }

    if (isValidDataImageUrl(nextUrl)) {
      setStage('img');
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
          persistIfImproved(res.resolvedUrl, res.mediaType);
        } else {
          setStage('failed');
        }
      });
      return () => {
        cancelled = true;
      };
    }

    // Nếu link gốc là GIPHY web page -> lưu ngầm bản nén .mp4 vào DB (không lưu bản 200w.webp của thumbnail)
    if (cardId && variant === 'full' && nextUrl !== rawInput) {
      persistIfImproved(nextUrl, nextType);
    } else if (cardId && variant === 'thumbnail') {
      const fullNorm = normalizeMediaUrl(rawInput, 'full');
      if (fullNorm.url && fullNorm.url !== rawInput) {
        persistIfImproved(fullNorm.url, fullNorm.type);
      }
    }

    setStage(nextType === 'video' ? 'video' : 'img');
  }, [rawInput, mediaType, variant, cardId]);

  // IntersectionObserver cho danh sách giáo viên: chỉ play video khi nằm trong khung nhìn
  useEffect(() => {
    if (!lazyPlay || stage !== 'video') return;
    const el = videoRef.current;
    const target = wrapperRef.current;
    if (!el || !target || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            void el.play().catch(() => undefined);
          } else {
            el.pause();
          }
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [lazyPlay, stage, activeUrl]);

  if (!rawInput) return null;

  const boxSizeClass =
    variant === 'thumbnail'
      ? 'h-24 w-36'
      : 'h-44 w-full max-w-sm';

  const mediaClass =
    className ??
    (variant === 'thumbnail'
      ? 'h-24 w-36 rounded-lg object-cover border border-fc-divider bg-fc-workspace'
      : 'h-44 w-full max-w-sm rounded-xl object-contain border border-fc-divider bg-fc-workspace');

  const handleFallbackOrResolve = () => {
    const giphyId = extractGiphyId(activeUrl) ?? extractGiphyId(rawInput);
    if (giphyId) {
      const chain = getGiphyFallbackUrls(giphyId, variant);
      const nextIdx = giphyFallbackIdx + 1;
      if (nextIdx < chain.length) {
        const nextItem = chain[nextIdx];
        setGiphyFallbackIdx(nextIdx);
        setActiveUrl(nextItem.url);
        setActiveType(nextItem.type);
        setLoadingAsset(true);
        setStage(nextItem.type === 'video' ? 'video' : 'img');
        return;
      }
    }

    if (hasTriedResolve || !isValidHttpUrl(activeUrl)) {
      setLoadingAsset(false);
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
        persistIfImproved(res.resolvedUrl, res.mediaType);
      } else {
        setLoadingAsset(false);
        setStage('failed');
      }
    });
  };

  if (stage === 'resolving') {
    return (
      <div
        className={`${boxSizeClass} rounded-xl bg-fc-workspace border border-fc-divider flex items-center justify-center gap-2 px-3 text-xs text-fc-muted animate-pulse`}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin text-fc-primary shrink-0" />
        <span>Đang tự động tìm link ảnh gốc...</span>
      </div>
    );
  }

  if (stage === 'failed') {
    return (
      <div className="p-2.5 rounded-lg bg-fc-error-bg border border-fc-error/30 text-[11px] text-fc-error flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Link ảnh/GIF không hợp lệ hoặc không phải link trực tiếp</span>
        </span>
        {isValidHttpUrl(rawInput) ? (
          <a
            href={rawInput}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-fc-error underline hover:text-fc-error"
          >
            <span>Mở link</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        ) : null}
      </div>
    );
  }

  const mediaEl = (
    <div ref={wrapperRef} className={`relative overflow-hidden rounded-xl ${loadingAsset ? boxSizeClass : 'inline-block'}`}>
      {loadingAsset ? (
        <div
          className={`absolute inset-0 ${boxSizeClass} rounded-xl bg-fc-divider/80 animate-pulse flex items-center justify-center text-[11px] text-fc-muted`}
        >
          <span>Đang tải ảnh...</span>
        </div>
      ) : null}

      {stage === 'video' ? (
        <video
          ref={videoRef}
          key={`vid-${activeUrl}`}
          src={activeUrl}
          autoPlay={!lazyPlay}
          loop
          muted
          playsInline
          preload={lazyPlay ? 'metadata' : 'auto'}
          onLoadedData={() => setLoadingAsset(false)}
          onError={() => {
            setLoadingAsset(false);
            handleFallbackOrResolve();
          }}
          className={`${mediaClass} ${loadingAsset ? 'opacity-0' : 'opacity-100 transition-opacity duration-200'}`}
        />
      ) : (
        <img
          key={`img-${activeUrl}`}
          src={activeUrl}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoadingAsset(false)}
          onError={() => {
            if (isValidDataImageUrl(activeUrl)) {
              setLoadingAsset(false);
              setStage('failed');
              return;
            }
            const giphyId = extractGiphyId(activeUrl) ?? extractGiphyId(rawInput);
            if (giphyId) {
              handleFallbackOrResolve();
            } else {
              // Fallback chung: nếu <img> lỗi -> thử phát bằng <video>
              setLoadingAsset(true);
              setStage('video');
            }
          }}
          className={`${mediaClass} ${loadingAsset ? 'opacity-0' : 'opacity-100 transition-opacity duration-200'}`}
        />
      )}
    </div>
  );

  if (!enableZoom) {
    return mediaEl;
  }

  const zoomUrl = extractGiphyId(rawInput)
    ? normalizeMediaUrl(rawInput, 'full').url
    : activeUrl;
  const zoomIsVideo =
    stage === 'video' || activeType === 'video' || /\.mp4(?:\?|$)/i.test(zoomUrl);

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
            <span className="absolute bottom-1.5 right-1.5 p-1 rounded bg-fc-rail/70 text-white opacity-0 group-hover:opacity-100 transition-opacity">
              <Maximize2 className="w-3 h-3" />
            </span>
          ) : null}
        </button>
      </div>

      {zoomOpen ? (
        <div
          className="fixed inset-0 z-50 bg-fc-rail/75 flex items-center justify-center p-4"
          onClick={() => setZoomOpen(false)}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-2xl p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomOpen(false)}
              className="absolute top-3 right-3 p-1.5 rounded-full bg-fc-rail/80 text-white hover:bg-fc-rail"
              aria-label="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex justify-center">
              {zoomIsVideo ? (
                <video
                  src={zoomUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  controls
                  className="max-h-[75vh] w-auto rounded-xl object-contain"
                />
              ) : (
                <img
                  src={zoomUrl}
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
