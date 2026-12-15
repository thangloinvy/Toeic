import {
  ArrowDown, ExternalLink, Loader2, PictureInPicture2, Pin, Play, RotateCcw, Video,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  VIDEO_PLAYBACK_RATES,
  buildUserStartedEmbedUrl,
  clampSeekTime,
  classifyNativePlayRejection,
  resolveNativeVideoCandidates,
  type VideoPlaybackRate,
} from '../../utils/videoPlaybackHelper';
import type { VideoWorksheetMedia } from '../../utils/videoWorksheetMedia';

interface StudentVideoPlayerProps {
  media: VideoWorksheetMedia;
  onJumpToAnswers: () => void;
}

type NativeProblem = 'playback-blocked' | 'unavailable';
type WebKitPresentationMode = 'inline' | 'fullscreen' | 'picture-in-picture';

const LOAD_WATCHDOG_MS = 12_000;

interface SafariVideoElement extends HTMLVideoElement {
  webkitPresentationMode?: WebKitPresentationMode;
  webkitSupportsPresentationMode?: (mode: WebKitPresentationMode) => boolean;
  webkitSetPresentationMode?: (mode: WebKitPresentationMode) => void;
}

export function StudentVideoPlayer({ media, onJumpToAnswers }: StudentVideoPlayerProps) {
  const [enabled, setEnabled] = useState(false);
  const [nativeProblem, setNativeProblem] = useState<NativeProblem | null>(null);
  const [loading, setLoading] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<VideoPlaybackRate>(1);
  const [pipSupported, setPipSupported] = useState(false);
  const [inPip, setInPip] = useState(false);
  const [pinnedMobile, setPinnedMobile] = useState(false);

  const stage = useRef<HTMLDivElement>(null);
  const playControl = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef<'stage' | 'play' | null>(null);
  const nativeVideo = useRef<HTMLVideoElement>(null);
  const nativeSource = useRef<HTMLSourceElement>(null);
  const playbackAttempt = useRef(0);
  const playbackRateRef = useRef<VideoPlaybackRate>(1);
  playbackRateRef.current = playbackRate;
  const nativeActive = useRef(false);
  const wantPlayRef = useRef(false);
  const candidateIndexRef = useRef(0);
  const attemptedSrcRef = useRef<string | null>(null);
  const lastTimeRef = useRef(0);
  const pendingSeekRef = useRef(0);
  const loadWatchdogRef = useRef<number | undefined>(undefined);

  const direct = media.directVideoUrl;
  const candidates = useMemo(
    () => (direct ? resolveNativeVideoCandidates(direct) : []),
    [direct]
  );
  const embed = buildUserStartedEmbedUrl(media);
  const inPage = Boolean(embed || direct);
  const providerAutoplay = media.provider === 'YouTube' || media.provider === 'Vimeo';

  useEffect(() => {
    const video = nativeVideo.current as SafariVideoElement | null;
    const source = nativeSource.current;
    if (!video) return;

    // WebKit/iOS Safari requires webkit-playsinline + x-webkit-airplay attributes on DOM creation.
    video.setAttribute('webkit-playsinline', 'true');
    video.setAttribute('x-webkit-airplay', 'allow');
    video.setAttribute('controlsList', 'nodownload');

    const hasStandardPip =
      typeof document !== 'undefined' &&
      Boolean(document.pictureInPictureEnabled) &&
      typeof video.requestPictureInPicture === 'function' &&
      !video.disablePictureInPicture;
    const hasWebKitPip =
      typeof video.webkitSupportsPresentationMode === 'function' &&
      video.webkitSupportsPresentationMode('picture-in-picture');
    setPipSupported(hasStandardPip || hasWebKitPip);

    const onEnterPip = () => setInPip(true);
    const onLeavePip = () => setInPip(false);
    const onWebKitModeChange = () => {
      setInPip(video.webkitPresentationMode === 'picture-in-picture');
    };

    video.addEventListener('enterpictureinpicture', onEnterPip);
    video.addEventListener('leavepictureinpicture', onLeavePip);
    video.addEventListener('webkitpresentationmodechanged', onWebKitModeChange);

    const clearWatchdogOnUnmount = () => {
      if (loadWatchdogRef.current !== undefined) {
        window.clearTimeout(loadWatchdogRef.current);
        loadWatchdogRef.current = undefined;
      }
    };

    return () => {
      nativeActive.current = false;
      wantPlayRef.current = false;
      playbackAttempt.current++;
      attemptedSrcRef.current = null;
      clearWatchdogOnUnmount();
      video.removeEventListener('enterpictureinpicture', onEnterPip);
      video.removeEventListener('leavepictureinpicture', onLeavePip);
      video.removeEventListener('webkitpresentationmodechanged', onWebKitModeChange);
      if (typeof document !== 'undefined' && document.pictureInPictureElement === video) {
        void document.exitPictureInPicture().catch(() => undefined);
      } else if (video.webkitPresentationMode === 'picture-in-picture') {
        video.webkitSetPresentationMode?.('inline');
      }
      video.pause();
      if (source?.hasAttribute('src')) {
        source.removeAttribute('src');
        video.load();
      }
    };
  }, [direct]);

  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    const target = moveFocus.current === 'play' || nativeProblem ? playControl.current : stage.current;
    moveFocus.current = null;
    target?.focus({ preventScroll: true });
  }, [enabled, nativeProblem]);

  const clearLoadWatchdog = () => {
    if (loadWatchdogRef.current !== undefined) {
      window.clearTimeout(loadWatchdogRef.current);
      loadWatchdogRef.current = undefined;
    }
  };

  const reportNativeProblem = (problem: NativeProblem) => {
    if (!nativeActive.current) return;
    wantPlayRef.current = false;
    clearLoadWatchdog();
    const focused = document.activeElement;
    // Move focus to Retry only if the learner is still at the player.
    if (focused === stage.current || focused === nativeVideo.current) moveFocus.current = 'play';
    setLoading(false);
    setNativeProblem(problem);
  };

  const applyPlaybackRateToElement = (video: HTMLVideoElement | null, rate = playbackRateRef.current) => {
    if (!video) return;
    video.defaultPlaybackRate = rate;
    video.playbackRate = rate;
  };

  const armLoadWatchdog = (expectedSrc: string) => {
    clearLoadWatchdog();
    loadWatchdogRef.current = window.setTimeout(() => {
      loadWatchdogRef.current = undefined;
      const video = nativeVideo.current;
      if (!nativeActive.current || !video || attemptedSrcRef.current !== expectedSrc) return;
      if (video.readyState >= 2) {
        setLoading(false);
        return;
      }
      advanceCandidateOrFail(expectedSrc);
    }, LOAD_WATCHDOG_MS);
  };

  const advanceCandidateOrFail = (failingSrc?: string | null) => {
    if (!nativeActive.current) return;
    const video = nativeVideo.current;
    const source = nativeSource.current;

    // Ignore duplicate error/timeout triggers for an already replaced or cleared candidate.
    if (failingSrc && attemptedSrcRef.current && failingSrc !== attemptedSrcRef.current) {
      return;
    }

    clearLoadWatchdog();
    const nextIndex = candidateIndexRef.current + 1;
    if (video && source && nextIndex < candidates.length) {
      const nextSrc = candidates[nextIndex];
      wantPlayRef.current = true;
      candidateIndexRef.current = nextIndex;
      attemptedSrcRef.current = nextSrc;
      pendingSeekRef.current = lastTimeRef.current;
      const attempt = ++playbackAttempt.current;
      setLoading(true);
      source.setAttribute('src', nextSrc);
      video.load();
      applyPlaybackRateToElement(video);
      armLoadWatchdog(nextSrc);
      void video.play().catch((reason: unknown) => handlePlayRejection(reason, attempt));
      return;
    }

    attemptedSrcRef.current = null;
    reportNativeProblem('unavailable');
  };

  const handlePlayRejection = (reason: unknown, attempt: number) => {
    if (!nativeActive.current || playbackAttempt.current !== attempt) return;
    const outcome = classifyNativePlayRejection(reason);
    if (outcome === 'ignore') {
      const video = nativeVideo.current;
      if (video && video.paused && video.readyState >= 2) {
        clearLoadWatchdog();
        setLoading(false);
      }
      return;
    }
    if (outcome === 'unavailable') {
      advanceCandidateOrFail(attemptedSrcRef.current);
      return;
    }
    reportNativeProblem('playback-blocked');
  };

  const reportNativeError = () => {
    advanceCandidateOrFail(nativeSource.current?.getAttribute('src') ?? null);
  };

  const clearNativeProblemOnPlaying = (video: HTMLVideoElement) => {
    const source = nativeSource.current;
    if (!nativeActive.current || video !== nativeVideo.current || !source?.hasAttribute('src') ||
        video.currentSrc !== source.src || video.paused || video.ended || video.readyState < 2) return;
    // The learner may recover using the native controls, without pressing
    // our Retry button. Actual playback is stronger evidence than play()
    // resolution or loaded metadata; ignore any older pending rejection.
    playbackAttempt.current++;
    wantPlayRef.current = false;
    clearLoadWatchdog();
    setLoading(false);
    applyPlaybackRateToElement(video);
    if (document.activeElement === playControl.current || moveFocus.current === 'play') {
      moveFocus.current = 'stage';
    }
    setNativeProblem(null);
  };

  const handleLoadedMetadata = (video: HTMLVideoElement) => {
    applyPlaybackRateToElement(video);
    if (pendingSeekRef.current > 0.25) {
      const target = clampSeekTime(0, pendingSeekRef.current, video.duration);
      pendingSeekRef.current = 0;
      if (target > 0) {
        try {
          video.currentTime = target;
        } catch {
          // Ignore seek errors before Safari finishes buffer range initialization.
        }
      }
    }
  };

  const play = () => {
    moveFocus.current = 'stage';
    if (!direct) { setEnabled(true); return; }
    const video = nativeVideo.current;
    const source = nativeSource.current;
    if (!video || !source) return;
    const attempt = ++playbackAttempt.current;
    const reattach = !source.hasAttribute('src') || nativeProblem === 'unavailable';
    nativeActive.current = true;
    wantPlayRef.current = true;
    // Unhide synchronously inside the click gesture so Safari/WebKit never treats play() as hidden/blocked.
    video.hidden = false;
    video.controls = true;
    setEnabled(true);
    setNativeProblem(null);
    try {
      if (reattach) {
        candidateIndexRef.current = 0;
        const firstSrc = candidates[0] ?? direct;
        attemptedSrcRef.current = firstSrc;
        pendingSeekRef.current = lastTimeRef.current;
        setLoading(true);
        source.setAttribute('src', firstSrc);
        video.load();
        armLoadWatchdog(firstSrc);
      } else if (video.readyState < 3) {
        setLoading(true);
        if (video.readyState < 2 && attemptedSrcRef.current) {
          armLoadWatchdog(attemptedSrcRef.current);
        }
      }
      applyPlaybackRateToElement(video);
      // No effect, rendering wait, or await before play(): preserve this click's
      // user activation, even while the browser fetches the MP4.
      void video.play().catch((reason: unknown) => handlePlayRejection(reason, attempt));
    } catch {
      if (nativeActive.current && playbackAttempt.current === attempt) reportNativeProblem('unavailable');
    }
  };

  const hide = () => {
    nativeActive.current = false;
    wantPlayRef.current = false;
    playbackAttempt.current++;
    clearLoadWatchdog();
    attemptedSrcRef.current = null;
    candidateIndexRef.current = 0;
    pendingSeekRef.current = 0;
    const video = nativeVideo.current as SafariVideoElement | null;
    const source = nativeSource.current;
    if (video) {
      if (typeof document !== 'undefined' && document.pictureInPictureElement === video) {
        void document.exitPictureInPicture().catch(() => undefined);
      } else if (video.webkitPresentationMode === 'picture-in-picture') {
        video.webkitSetPresentationMode?.('inline');
      }
      video.pause();
    }
    if (source?.hasAttribute('src')) {
      source.removeAttribute('src');
      video?.load();
    }
    moveFocus.current = 'play';
    setLoading(false);
    setInPip(false);
    setPinnedMobile(false);
    setEnabled(false);
    setNativeProblem(null);
  };

  const seekBy = (deltaSeconds: number) => {
    const video = nativeVideo.current;
    if (!video || !enabled) return;
    const target = clampSeekTime(video.currentTime, deltaSeconds, video.duration);
    video.currentTime = target;
    lastTimeRef.current = target;
  };

  const selectPlaybackRate = (rate: VideoPlaybackRate) => {
    setPlaybackRate(rate);
    playbackRateRef.current = rate;
    applyPlaybackRateToElement(nativeVideo.current, rate);
  };

  const togglePictureInPicture = () => {
    const video = nativeVideo.current as SafariVideoElement | null;
    if (!video || !enabled) return;
    if (typeof document !== 'undefined' && typeof video.requestPictureInPicture === 'function') {
      if (document.pictureInPictureElement === video) {
        void document.exitPictureInPicture().catch(() => undefined);
      } else {
        void video.requestPictureInPicture().catch(() => undefined);
      }
      return;
    }
    if (typeof video.webkitSetPresentationMode === 'function') {
      const next: WebKitPresentationMode =
        video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture';
      video.webkitSetPresentationMode(next);
    }
  };

  const retrying = enabled && nativeProblem !== null;
  const playLabel = retrying ? 'Phát lại' : 'Phát video';
  return (
    <section
      className={`atelier-panel video-worksheet-media min-w-0${pinnedMobile && enabled ? ' video-worksheet-media--pinned-mobile' : ''}`}
      aria-labelledby="video-worksheet-media-title"
      data-testid="video-worksheet-media">
      <div className="video-worksheet-media__heading">
        <Video aria-hidden="true" size={18} />
        <h2 id="video-worksheet-media-title">Video bài học</h2>
        <span>{media.provider}</span>
      </div>
      {inPage ? (
        <>
          <div className="video-worksheet-media__stage" id="video-worksheet-player"
            ref={stage} role="group" aria-label="Khung phát video bài học" tabIndex={-1}>
            {direct && (
              <video ref={nativeVideo} className="video-worksheet-media__embed video-worksheet-media__native"
                controls={enabled} playsInline preload={enabled ? 'metadata' : 'none'} aria-label="Trình phát MP4 bài học"
                hidden={!enabled}
                onError={reportNativeError}
                onWaiting={event => {
                  if (!nativeActive.current) return;
                  setLoading(true);
                  if (event.currentTarget.readyState < 2 && attemptedSrcRef.current) {
                    armLoadWatchdog(attemptedSrcRef.current);
                  }
                }}
                onLoadedMetadata={event => handleLoadedMetadata(event.currentTarget)}
                onLoadedData={() => { clearLoadWatchdog(); setLoading(false); }}
                onCanPlay={event => {
                  clearLoadWatchdog();
                  setLoading(false);
                  const video = event.currentTarget;
                  if (nativeActive.current && wantPlayRef.current && video.paused && !video.ended) {
                    void video.play().catch((reason: unknown) => handlePlayRejection(reason, playbackAttempt.current));
                  }
                }}
                onCanPlayThrough={() => { clearLoadWatchdog(); setLoading(false); }}
                onPause={event => {
                  clearLoadWatchdog();
                  setLoading(false);
                  if (event.currentTarget.currentTime > 0) wantPlayRef.current = false;
                }}
                onTimeUpdate={event => {
                  const t = event.currentTarget.currentTime;
                  if (Number.isFinite(t) && t > 0) lastTimeRef.current = t;
                  if (!event.currentTarget.paused) {
                    clearLoadWatchdog();
                    setLoading(false);
                  }
                }}
                onPlaying={event => clearNativeProblemOnPlaying(event.currentTarget)}>
                <source ref={nativeSource} type="video/mp4" onError={reportNativeError} />
                Trình duyệt không hỗ trợ trình phát MP4.
              </video>
            )}
            {enabled && embed && (
              <iframe className="video-worksheet-media__embed"
                title={'Trình phát video bài học · ' + media.provider}
                tabIndex={0} src={embed}
                allow={providerAutoplay ? 'autoplay; fullscreen; encrypted-media; picture-in-picture' : 'fullscreen; encrypted-media; picture-in-picture'}
                allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-presentation" />
            )}
            {enabled && direct && loading && !nativeProblem && (
              <div className="video-worksheet-media__loading" aria-live="polite">
                <Loader2 className="animate-spin" size={18} aria-hidden="true" />
                <span>Đang tải video…</span>
              </div>
            )}
            {(!enabled || retrying) && (
              <div className="video-worksheet-media__cover">
                <button ref={playControl} type="button" className="video-worksheet-media__play"
                  aria-label={playLabel} aria-expanded={enabled} aria-controls="video-worksheet-player"
                  aria-describedby={retrying ? 'video-worksheet-player-status' : 'video-worksheet-player-consent'}
                  onClick={play}>
                  {retrying ? <RotateCcw size={27} aria-hidden="true" /> : <Play size={27} fill="currentColor" aria-hidden="true" />}
                </button>
                {!enabled && <p className="video-worksheet-media__consent" id="video-worksheet-player-consent">
                  Video chỉ kết nối với {media.provider} khi em bấm phát.
                </p>}
              </div>
            )}
          </div>
          {enabled && direct && !nativeProblem && (
            <div className="video-worksheet-media__controls" role="toolbar" aria-label="Điều khiển nhanh trình phát">
              <button type="button" className="video-worksheet-media__chip"
                aria-label="Tua lùi 5 giây" onClick={() => seekBy(-5)}>
                -5s
              </button>
              <button type="button" className="video-worksheet-media__chip"
                aria-label="Tua tới 5 giây" onClick={() => seekBy(5)}>
                +5s
              </button>
              {VIDEO_PLAYBACK_RATES.map(rate => (
                <button key={rate} type="button" className="video-worksheet-media__chip"
                  aria-label={`Tốc độ ${rate}x`}
                  aria-pressed={playbackRate === rate}
                  onClick={() => selectPlaybackRate(rate)}>
                  {rate}×
                </button>
              ))}
              {pipSupported && (
                <button type="button" className="video-worksheet-media__chip"
                  aria-pressed={inPip}
                  onClick={togglePictureInPicture}>
                  <PictureInPicture2 size={14} aria-hidden="true" /> Ảnh trong ảnh
                </button>
              )}
              <button type="button"
                className="video-worksheet-media__chip video-worksheet-media__pin-mobile"
                aria-pressed={pinnedMobile}
                onClick={() => setPinnedMobile(prev => !prev)}>
                <Pin size={14} aria-hidden="true" /> {pinnedMobile ? 'Bỏ ghim' : 'Ghim video'}
              </button>
            </div>
          )}
          {(enabled || !direct) && (
            <div className="video-worksheet-media__buttons">
              {enabled && (
                <button type="button" aria-expanded onClick={hide} aria-controls="video-worksheet-player"
                  className="atelier-button video-worksheet-media__action">Ẩn trình phát</button>
              )}
              {!direct && (
                <a href={media.externalUrl} target="_blank" rel="noopener noreferrer"
                  className="atelier-button video-worksheet-media__action">
                  Mở video (tab mới) <ExternalLink size={15} aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="video-worksheet-media__external">
          <p>Với liên kết này, em có thể mở video ở tab mới.</p>
          <a href={media.externalUrl} target="_blank" rel="noopener noreferrer"
            className="atelier-button video-worksheet-media__action" data-variant="primary">
            Mở video (tab mới) <ExternalLink size={15} aria-hidden="true" />
          </a>
        </div>
      )}
      {enabled && direct && nativeProblem && (
        <p className="video-worksheet-media__help" role="status" id="video-worksheet-player-status">
          {nativeProblem === 'unavailable'
            ? 'Không phát được video trong trang. Kiểm tra kết nối rồi bấm Phát lại.'
            : 'Trình duyệt chưa phát video. Thử bấm Phát lại hoặc dùng nút phát trong khung video.'}
        </p>
      )}
      {enabled && embed && (
        <p className="video-worksheet-media__help">
          Nếu video không phát trong trang, em có thể mở video ở tab mới.
        </p>
      )}
      <button type="button" className="video-worksheet-media__jump" onClick={onJumpToAnswers}>
        Đến phần trả lời <ArrowDown size={15} aria-hidden="true" />
      </button>
    </section>
  );
}
