import React, { useLayoutEffect, useRef, useState } from 'react';
import type { StorySceneLayers } from '../../types/reading';
import {
  normalizeCoverUrl,
  normalizeStorySceneLayers,
} from '../../utils/readingCoverHelpers';
import {
  BOOK_COVER_SIZES,
  STORY_SCENE_SIZES,
  sceneCrossOrigin,
  buildResponsiveSrcSet,
} from '../../utils/responsiveWebp';
import { frameStyle, measureScene, releaseFrame } from './exploreFraming';
import { BookOpening, type PreviewStatus } from './book3d/BookOpening';
import ellisExplorePopupArt from './art/ellis-explore-popup.webp';
import exploreHarbor from './art/explore-harbor.jpg';
import todaySunArt from './art/sun.webp';
import light from './art/beacon/light.svg?no-inline';
import clouds from './art/beacon/clouds.svg?no-inline';
import base from './art/beacon/base.svg?no-inline';
import midground from './art/beacon/midground.svg?no-inline';
import foreground from './art/beacon/front.svg?no-inline';

const beacon = {
  light_url: light, clouds_url: clouds, base_url: base,
  midground_url: midground, foreground_url: foreground,
};

// Remember images already decoded in this session so returning to the "Hôm nay" tab
// renders the artwork immediately without opacity fade-in or flicker.
const loadedSceneUrlCache = new Set<string>();

export type StorySceneSize = 'desktop' | 'laptop' | 'mobile' | 'preview';

export interface StorySceneProps {
  bookTitle?: string | null;
  author?: string | null;
  level?: string | null;
  storySceneUrl?: string | null;
  storySceneLayers?: StorySceneLayers | null;
  coverUrl?: string | null;
  fallbackArtSrc?: string;
  size?: StorySceneSize;
  className?: string;
  onPreview?: (status: PreviewStatus) => void;
}

const SIZE_MAX_WIDTH: Record<StorySceneSize, string> = {
  desktop: 'max-w-[760px]',
  laptop: 'max-w-[640px]',
  mobile: 'max-w-full',
  preview: 'max-w-[440px]',
};

const COVER_FRAME_HEIGHT: Record<StorySceneSize, string> = {
  desktop: 'h-[240px] w-[164px]',
  laptop: 'h-[220px] w-[148px]',
  mobile: 'h-[192px] w-[128px]',
  preview: 'h-[168px] w-[112px]',
};

function isEllisBook(title?: string | null): boolean {
  return /ellis island|red sketchbook/i.test(String(title ?? '').trim());
}

/**
 * Dynamic Explore StoryScene (Figma v4.1–v4.3 `StoryScene (22:225)`):
 * Tier 1: TeacherScene — layered Banana 3 WebPs (base loaded FIRST with high priority,
 *         decorative layers deferred with low priority until base is ready) OR single 16:9
 *         `story_scene_url` (or built-in Ellis Island pop-up diorama for Ellis Island books).
 * Tier 2: FallbackCover — book's 2:3 `cover_url` centered inside the golden halo.
 * Tier 3: FallbackTitle — editorial dark cover (`#102E3A` + gold frame + Lora title + author),
 *         with ZERO technical stamps or broken image placeholders.
 */
export const StoryScene: React.FC<StorySceneProps> = ({
  bookTitle,
  author,
  level,
  storySceneUrl,
  storySceneLayers,
  coverUrl,
  fallbackArtSrc = todaySunArt,
  size = 'desktop',
  className = '',
  onPreview,
}) => {
  const [failedUrls, setFailedUrls] = useState<Record<string, true>>({});
  const [loadedUrls, setLoadedUrls] = useState<Record<string, true>>({});
  const isUrlReady = (url: string) => Boolean(loadedUrls[url] || loadedSceneUrlCache.has(url));
  const markFailed = (url: string) => {
    loadedSceneUrlCache.delete(url);
    onPreview?.('image-error');
    setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };
  const markLoaded = (url: string) => {
    loadedSceneUrlCache.add(url);
    setLoadedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };
  const bindReadyRef = (url: string) => (el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth > 0 && !isUrlReady(url)) {
      markLoaded(url);
    }
  };

  const cleanTitle = String(bookTitle ?? '').trim();
  const cleanAuthor = String(author ?? '').trim();
  const cleanLevel = String(level ?? '').trim();

  const saved = normalizeStorySceneLayers(storySceneLayers);
  const variants = saved?.variants;
  const mode = saved?.mode;
  const multi = mode === 'hybrid' || mode === 'layered';
  const layers = multi && !saved?.base_url ? beacon : saved;
  const validLayerBase =
    layers?.base_url && !failedUrls[layers.base_url] ? layers.base_url : null;
  const validLayerMidground =
    layers?.midground_url && !failedUrls[layers.midground_url]
      ? layers.midground_url
      : null;
  const validLayerClouds =
    layers?.clouds_url && !failedUrls[layers.clouds_url] ? layers.clouds_url : null;
  const validLayerFront =
    layers?.foreground_url && !failedUrls[layers.foreground_url]
      ? layers.foreground_url
      : null;
  const validLayerLight =
    layers?.light_url && !failedUrls[layers.light_url] ? layers.light_url : null;

  const customSceneUrl = normalizeCoverUrl(storySceneUrl);
  const validCustomScene =
    customSceneUrl && !failedUrls[customSceneUrl] ? customSceneUrl : null;
  const builtInEllisScene =
    !validCustomScene && isEllisBook(cleanTitle) ? ellisExplorePopupArt : null;
  const singleSceneUrl = mode === 'book3d' ? null : validCustomScene ?? builtInEllisScene;

  const normalizedCover = normalizeCoverUrl(coverUrl);
  const validCoverUrl =
    normalizedCover && !failedUrls[normalizedCover] ? normalizedCover : null;

  const showLayers = mode !== 'book3d' && !(mode === 'static' && validCustomScene);
  const sceneRef = useRef<HTMLDivElement>(null);
  const urls = showLayers && validLayerBase
    ? [validLayerBase, validLayerLight, validLayerClouds, validLayerMidground, validLayerFront]
    : [singleSceneUrl];
  const artwork = size === 'desktop' ? releaseFrame(urls.filter((url): url is string => !!url)) : null;
  const frameKey = JSON.stringify(urls);
  const knownFrame = !!artwork;
  const baseReady = !!validLayerBase && isUrlReady(validLayerBase);
  const [measured, setMeasured] = useState<{ key: string; style: React.CSSProperties | undefined }>();
  useLayoutEffect(() => {
    const node = sceneRef.current;
    if (size !== 'desktop' || !node || (showLayers && validLayerBase && !baseReady)) return;
    if (knownFrame) return;
    const images = Array.from(node.querySelectorAll<HTMLImageElement>('.fc-scene-layer'));
    const fit = () => {
      if (!images.every(img => img.complete)) return;
      setMeasured({ key: frameKey, style: frameStyle(measureScene(images)) });
    };
    fit();
    node.addEventListener('load', fit, true);
    return () => node.removeEventListener('load', fit, true);
  }, [size, frameKey, knownFrame, baseReady, showLayers, validLayerBase]);
  const sceneStyle = size === 'desktop'
    ? frameStyle(artwork) ??
      (measured?.key === frameKey ? measured.style : undefined)
    : undefined;

  // The reference panorama is also the neutral background for non-book tasks.
  if (size === 'desktop' && !validCustomScene && !validLayerBase &&
      mode !== 'book3d' && !failedUrls[exploreHarbor]) {
    return (
      <div className="fc-story-scene today-panorama" data-story-scene-mode="explore" aria-hidden="true">
        <img
          className="today-hero-art"
          src={exploreHarbor}
          width={1536}
          height={1024}
          alt=""
          fetchPriority="high"
          onError={() => markFailed(exploreHarbor)}
        />
      </div>
    );
  }

  const widthClass = SIZE_MAX_WIDTH[size];
  const coverSizeClass = COVER_FRAME_HEIGHT[size];

  const hybrid = mode === 'hybrid' && !!validLayerBase;
  const wants3d = hybrid || mode === 'book3d' || (!mode && !validCustomScene && !validLayerBase);
  const opening = (size === 'desktop' || onPreview) && cleanTitle && wants3d
    ? <BookOpening title={cleanTitle} cover={validCoverUrl} onPreview={onPreview}
        hybridId={hybrid ? JSON.stringify([cleanTitle, validCoverUrl, layers]) : undefined} />
    : null;
  const motion = mode === 'static' ? 'fc-scene-still' : hybrid ? 'fc-scene-hybrid' : '';

  if (showLayers && validLayerBase) {
    const baseSrcSet = buildResponsiveSrcSet(variants?.base);
    const lightSrcSet = buildResponsiveSrcSet(variants?.light);
    const cloudsSrcSet = buildResponsiveSrcSet(variants?.clouds);
    const midSrcSet = buildResponsiveSrcSet(variants?.midground);
    const frontSrcSet = buildResponsiveSrcSet(variants?.foreground);

    return (
      <div
        className={`fc-story-scene fc-story-scene--layered relative mx-auto w-full ${widthClass} aspect-[16/9] select-none ${motion} ${className}`}
        ref={sceneRef}
        style={sceneStyle}
        data-art-poster={artwork?.poster || undefined}
        data-story-scene-mode="layered"
        data-hybrid={hybrid || undefined}
        data-base-ready={baseReady ? 'true' : 'false'}
        aria-hidden="true"
      >
        <div className="fc-scene-halo" />
        <div className="fc-scene-shadow" />
        {/* Primary background/base layer loads FIRST with high priority */}
        <img
          ref={bindReadyRef(validLayerBase)}
          crossOrigin={sceneCrossOrigin(validLayerBase)}
          src={validLayerBase}
          srcSet={baseSrcSet}
          sizes={baseSrcSet ? STORY_SCENE_SIZES : undefined}
          alt=""
          width={960}
          height={540}
          loading="eager"
          decoding="async"
          fetchPriority="high"
          referrerPolicy="no-referrer"
          data-scene-ready={!hybrid && !baseReady ? 'false' : 'true'}
          onLoad={() => markLoaded(validLayerBase)}
          onError={() => markFailed(validLayerBase)}
          className="fc-scene-layer fc-scene-layer--base today-hero-art"
        />
        {/* Decorative layers mount AFTER base is ready with low fetch priority */}
        {baseReady && validLayerLight ? (
          <img
            crossOrigin={sceneCrossOrigin(validLayerLight)}
            src={validLayerLight}
            srcSet={lightSrcSet}
            sizes={lightSrcSet ? STORY_SCENE_SIZES : undefined}
            alt=""
            decoding="async"
            fetchPriority="low"
            referrerPolicy="no-referrer"
            onError={() => markFailed(validLayerLight)}
            className="fc-scene-layer fc-scene-layer--light"
          />
        ) : null}
        {baseReady && validLayerClouds ? (
          <img
            crossOrigin={sceneCrossOrigin(validLayerClouds)}
            src={validLayerClouds}
            srcSet={cloudsSrcSet}
            sizes={cloudsSrcSet ? STORY_SCENE_SIZES : undefined}
            alt=""
            decoding="async"
            fetchPriority="low"
            referrerPolicy="no-referrer"
            onError={() => markFailed(validLayerClouds)}
            className="fc-scene-layer fc-scene-layer--clouds"
          />
        ) : null}
        {baseReady && validLayerMidground ? (
          <img
            crossOrigin={sceneCrossOrigin(validLayerMidground)}
            src={validLayerMidground}
            srcSet={midSrcSet}
            sizes={midSrcSet ? STORY_SCENE_SIZES : undefined}
            alt=""
            decoding="async"
            fetchPriority="low"
            referrerPolicy="no-referrer"
            onError={() => markFailed(validLayerMidground)}
            className="fc-scene-layer fc-scene-layer--midground"
          />
        ) : null}
        {baseReady && validLayerFront ? (
          <img
            crossOrigin={sceneCrossOrigin(validLayerFront)}
            src={validLayerFront}
            srcSet={frontSrcSet}
            sizes={frontSrcSet ? STORY_SCENE_SIZES : undefined}
            alt=""
            decoding="async"
            fetchPriority="low"
            referrerPolicy="no-referrer"
            onError={() => markFailed(validLayerFront)}
            className="fc-scene-layer fc-scene-layer--front"
          />
        ) : null}
        {opening}
      </div>
    );
  }

  // Tier 1B: Single flat 16:9 TeacherScene (custom URL or built-in Ellis Island pop-up)
  if (singleSceneUrl) {
    const sceneSrcSet = validCustomScene ? buildResponsiveSrcSet(variants?.scene) : undefined;
    return (
      <div
        className={`fc-story-scene fc-story-scene--scene relative mx-auto w-full ${widthClass} aspect-[16/9] select-none ${motion} ${className}`}
        ref={sceneRef}
        style={sceneStyle}
        data-story-scene-mode="teacher-scene"
        aria-hidden="true"
      >
        <div className="fc-scene-halo" />
        <div className="fc-scene-shadow" />
        <img
          ref={bindReadyRef(singleSceneUrl)}
          crossOrigin={sceneCrossOrigin(singleSceneUrl)}
          src={singleSceneUrl}
          srcSet={sceneSrcSet}
          sizes={sceneSrcSet ? STORY_SCENE_SIZES : undefined}
          alt=""
          width={960}
          height={540}
          loading="eager"
          decoding="async"
          fetchPriority="high"
          referrerPolicy="no-referrer"
          data-scene-ready={isUrlReady(singleSceneUrl) ? 'true' : 'false'}
          onLoad={() => markLoaded(singleSceneUrl)}
          onError={() => markFailed(singleSceneUrl)}
          className="fc-scene-layer fc-scene-layer--base today-hero-art"
        />
        {opening}
      </div>
    );
  }

  // Tier 2: FallbackCover — book's 2:3 cover framed inside golden Explore halo
  if (cleanTitle && validCoverUrl) {
    return (
      <div
        className={`fc-story-scene fc-story-scene--cover relative mx-auto flex w-full ${widthClass} items-center justify-center py-4 sm:py-6 select-none ${motion} ${className}`}
        data-story-scene-mode="fallback-cover"
        aria-hidden="true"
      >
        <div className="fc-scene-halo fc-scene-halo--cover" />
        <div className="fc-scene-shadow fc-scene-shadow--cover" />
        <div
          className={`fc-story-cover relative z-[2] ${coverSizeClass} overflow-hidden rounded-[8px] border border-[var(--fc-explore-divider)] bg-[var(--fc-explore-surface)] shadow-[0_14px_26px_-10px_rgb(0_0_0/0.45)]`}
        >
          <img
            ref={bindReadyRef(validCoverUrl)}
            src={validCoverUrl}
            sizes={BOOK_COVER_SIZES}
            alt=""
            loading="eager"
            decoding="async"
            fetchPriority="high"
            referrerPolicy="no-referrer"
            data-scene-ready={isUrlReady(validCoverUrl) ? 'true' : 'false'}
            onLoad={() => markLoaded(validCoverUrl)}
            onError={() => markFailed(validCoverUrl)}
            className="today-hero-art h-full w-full object-contain"
          />
        </div>
        {opening}
      </div>
    );
  }

  // Tier 3: FallbackTitle — Figma v4.1 editorial typographic book cover (no technical stamps)
  if (cleanTitle) {
    return (
      <div
        className={`fc-story-scene fc-story-scene--title relative mx-auto flex w-full ${widthClass} items-center justify-center py-4 sm:py-6 select-none ${motion} ${className}`}
        data-story-scene-mode="fallback-title"
        aria-hidden="true"
      >
        <div className="fc-scene-halo fc-scene-halo--cover" />
        <div className="fc-scene-shadow fc-scene-shadow--cover" />
        <div
          className={`fc-story-cover relative z-[2] ${coverSizeClass} rounded-[8px] border border-[var(--fc-explore-divider)] bg-[var(--fc-explore-surface)] shadow-[0_14px_26px_-10px_rgb(0_0_0/0.45)]`}
        >
          <span
            aria-hidden="true"
            className="absolute -left-[5px] top-[3px] bottom-[3px] w-[4px] rounded-l-[3px] bg-[var(--fc-explore-divider)]"
          />
          <div className="absolute inset-[9px] flex flex-col items-center justify-between rounded-[4px] border border-[color:var(--fc-explore-gold)]/70 px-2.5 py-4 text-center">
            <span className="h-px w-7 bg-[var(--fc-explore-gold)]" />
            <span
              style={{ fontFamily: 'var(--fc-font-display)' }}
              className="line-clamp-3 text-base sm:text-lg font-semibold leading-snug text-[var(--fc-explore-text)]"
            >
              {cleanTitle}
            </span>
            <span className="line-clamp-2 text-[11px] sm:text-xs leading-tight text-[var(--fc-explore-muted)]">
              {cleanAuthor || cleanLevel || ''}
            </span>
          </div>
        </div>
        {opening}
      </div>
    );
  }

  // Non-reading fallback (e.g. student has no books assigned yet)
  return (
    <div
      className={`fc-story-scene fc-story-scene--mascot relative mx-auto flex w-full ${widthClass} items-center justify-center py-2 select-none ${motion} ${className}`}
      data-story-scene-mode="fallback-art"
      aria-hidden="true"
    >
      <div className="fc-scene-halo fc-scene-halo--cover" />
      <img
        src={fallbackArtSrc}
        alt=""
        width={720}
        height={501}
        decoding="async"
        fetchPriority="high"
        className={`today-hero-art relative z-[2] ${size === 'preview' ? 'max-h-[240px]' : 'h-full max-h-full'} w-auto object-contain`}
      />
    </div>
  );
};
