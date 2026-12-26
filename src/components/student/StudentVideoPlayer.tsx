import {
  ArrowDown,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  PictureInPicture2,
  Pin,
  Play,
  Repeat,
  RotateCcw,
  Video,
} from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  VIDEO_PLAYBACK_RATES,
  buildUserStartedEmbedUrl,
  clampSeekTime,
  classifyNativePlayRejection,
  resolveNativeVideoCandidates,
  type VideoPlaybackRate,
} from '../../utils/videoPlaybackHelper';
import type { VideoWorksheetMedia } from '../../utils/videoWorksheetMedia';
import {
  formatStudentProviderLabel,
  readVideoPlaybackPosition,
  storeVideoPlaybackPosition,
  type StudentChapterTimestamp,
} from '../../utils/studentVideoWorksheetTemplate';
import { formatVideoTimestamp } from '../../utils/videoWorksheetStudioModel';

interface StudentVideoPlayerProps {
  questionNav?: React.ReactNode;
  media: VideoWorksheetMedia;
  title?: string;
  studentId?: string;
  assignmentId?: string;
  chapterTimestamps?: StudentChapterTimestamp[];
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  seekRequest?: { seconds: number; nonce: number } | null;
  onJumpToAnswers: () => void;
}

type NativeProblem = 'playback-blocked' | 'unavailable';
type WebKitPresentationMode = 'inline' | 'fullscreen' | 'picture-in-picture';

const LOAD_WATCHDOG_MS = 12_000;
const REPLAY_INTERVALS = [5, 10, 15] as const;

interface SafariVideoElement extends HTMLVideoElement {
  webkitPresentationMode?: WebKitPresentationMode;
  webkitSupportsPresentationMode?: (mode: WebKitPresentationMode) => boolean;
  webkitSetPresentationMode?: (mode: WebKitPresentationMode) => void;
}

function VideoPosterArtwork({ title, label }: { title: string; label: string }) {
  const gradId = useId();
  const displayTitle = title.trim() || 'Video bài học';
  const fontSize = displayTitle.length > 26 ? 26 : displayTitle.length > 16 ? 34 : 46;

  return (
    <svg
      className="video-worksheet-media__poster"
      viewBox="0 0 560 315"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6c66c8" />
          <stop offset="56%" stopColor="#f2aa8c" />
          <stop offset="100%" stopColor="#ffd7a1" />
        </linearGradient>
      </defs>
      <path fill={`url(#${gradId})`} d="M0 0H560V315H0z" />
      <circle cx="412" cy="116" r="68" fill="#fff2be" opacity="0.92" />
      <path
        fill="#7f6f9b"
        d="M0 142Q72 118 112 134L204 98 288 142 356 114 424 148 560 100V315H0Z"
        opacity="0.88"
      />
      <path fill="#484a7d" d="M0 138Q99 156 172 158T332 162T560 124V315H0Z" />
      <path fill="#2d325b" d="M0 156Q326 232 560 136V315H0Z" />
      <path
        fill="#dd9484"
        d="M356 176Q183 192 322 210C422 224 340 248 34 315H390C516 223 403 208 328 202Q204 194 356 176"
      />
      <path fill="#172540" d="M0 198L292 242 0 315ZM560 172L426 218 560 315Z" />
      <g
        stroke="#172540"
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
        strokeWidth="8"
        opacity="0.92"
      >
        <path d="M362 206l-13 20 -26 -5M362 206l17 14 -6 24M352 187l-13 -1 -10 13M354 189l14 9 14 -11" />
        <path stroke="#f06e49" strokeWidth="17" d="M352 186l10 21" />
        <circle cx="350" cy="168" r="6" fill="#172540" />
      </g>
      <text
        x="28"
        y="44"
        fill="#fff"
        fontSize="12"
        fontWeight="700"
        letterSpacing="2"
        opacity="0.9"
      >
        {label.toUpperCase()}
      </text>
      <text
        x="26"
        y="92"
        fill="#fff"
        fontSize={fontSize}
        fontWeight="700"
        fontFamily="Georgia, serif"
      >
        {displayTitle.length > 32 ? `${displayTitle.slice(0, 30)}…` : displayTitle}
      </text>
    </svg>
  );
}

export function StudentVideoPlayer({
  media,
  title = 'Video bài học',
  studentId,
  assignmentId,
  questionNav,
  chapterTimestamps = [],
  focusMode = false,
  onToggleFocusMode,
  seekRequest,
  onJumpToAnswers,
}: StudentVideoPlayerProps) {
  const [enabled, setEnabled] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [nativeProblem, setNativeProblem] = useState<NativeProblem | null>(null);
  const [loading, setLoading] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<VideoPlaybackRate>(1);
  const [replaySeconds, setReplaySeconds] = useState<(typeof REPLAY_INTERVALS)[number]>(5);
  const [abStart, setAbStart] = useState<number | null>(null);
  const [abEnd, setAbEnd] = useState<number | null>(null);
  const [savedResumeTime, setSavedResumeTime] = useState<number>(() =>
    studentId && assignmentId ? readVideoPlaybackPosition(studentId, assignmentId) : 0
  );
  const [currentTime, setCurrentTime] = useState(0);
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
  const lastTimeRef = useRef(savedResumeTime);
  const lastSavedWallRef = useRef(0);
  const pendingSeekRef = useRef(savedResumeTime);
  const loadWatchdogRef = useRef<number | undefined>(undefined);
  const abLoopRef = useRef<{ a: number | null; b: number | null }>({ a: null, b: null });
  abLoopRef.current = { a: abStart, b: abEnd };

  const direct = media.directVideoUrl;
  const candidates = useMemo(
    () => (direct ? resolveNativeVideoCandidates(direct) : []),
    [direct]
  );
  const embed = buildUserStartedEmbedUrl(media);
  const inPage = Boolean(embed || direct);
  const providerAutoplay = media.provider === 'YouTube' || media.provider === 'Vimeo';
  const friendlyProvider = formatStudentProviderLabel(media.provider);

  const persistPosition = (seconds: number, force = false) => {
    if (!studentId || !assignmentId) return;
    const now = Date.now();
    if (!force && now - lastSavedWallRef.current < 3_000) return;
    lastSavedWallRef.current = now;
    storeVideoPlaybackPosition(studentId, assignmentId, seconds);
    if (seconds > 2) setSavedResumeTime(seconds);
  };

  useEffect(() => {
    if (!studentId || !assignmentId) return;
    const restored = readVideoPlaybackPosition(studentId, assignmentId);
    setSavedResumeTime(restored);
    lastTimeRef.current = restored;
    pendingSeekRef.current = restored;
  }, [studentId, assignmentId]);

  useEffect(() => {
    const video = nativeVideo.current as SafariVideoElement | null;
    const source = nativeSource.current;
    if (!video) return;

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

    return () => {
      nativeActive.current = false;
      wantPlayRef.current = false;
      playbackAttempt.current++;
      attemptedSrcRef.current = null;
      if (loadWatchdogRef.current !== undefined) {
        window.clearTimeout(loadWatchdogRef.current);
        loadWatchdogRef.current = undefined;
      }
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
  }, [enabled, nativeProblem, minimized]);

  useEffect(() => {
    if (!seekRequest || !direct) return;
    const video = nativeVideo.current;
    pendingSeekRef.current = seekRequest.seconds;
    lastTimeRef.current = seekRequest.seconds;
    setMinimized(false);
    if (!enabled) {
      return;
    }
    if (!video) return;
    const target = clampSeekTime(0, seekRequest.seconds, video.duration);
    try {
      video.currentTime = target;
      setCurrentTime(target);
      void video.play().catch(() => undefined);
    } catch {
      // Ignore if metadata is not yet available
    }
  }, [seekRequest, direct, enabled]);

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
    if (
      !nativeActive.current ||
      video !== nativeVideo.current ||
      !source?.hasAttribute('src') ||
      video.currentSrc !== source.src ||
      video.paused ||
      video.ended ||
      video.readyState < 2
    ) {
      return;
    }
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
          setCurrentTime(target);
        } catch {
          // Ignore seek errors before Safari finishes buffer range initialization.
        }
      }
    }
  };

  const play = () => {
    moveFocus.current = 'stage';
    setMinimized(false);
    if (!direct) {
      setEnabled(true);
      return;
    }
    const video = nativeVideo.current;
    const source = nativeSource.current;
    if (!video || !source) return;
    const attempt = ++playbackAttempt.current;
    const reattach = !source.hasAttribute('src') || nativeProblem === 'unavailable';
    nativeActive.current = true;
    wantPlayRef.current = true;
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
    const video = nativeVideo.current as SafariVideoElement | null;
    const source = nativeSource.current;
    if (video) {
      if (video.currentTime > 1) {
        lastTimeRef.current = video.currentTime;
        pendingSeekRef.current = video.currentTime;
        persistPosition(video.currentTime, true);
      }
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

  const toggleMinimize = () => {
    if (!minimized && enabled) {
      const video = nativeVideo.current;
      if (video) {
        if (video.currentTime > 1) {
          lastTimeRef.current = video.currentTime;
          pendingSeekRef.current = video.currentTime;
          persistPosition(video.currentTime, true);
        }
        video.pause();
      }
      setPinnedMobile(false);
      setMinimized(true);
      return;
    }
    setMinimized((prev) => !prev);
  };

  const seekBy = (deltaSeconds: number) => {
    const video = nativeVideo.current;
    if (!video || !enabled) return;
    const target = clampSeekTime(video.currentTime, deltaSeconds, video.duration);
    video.currentTime = target;
    lastTimeRef.current = target;
    setCurrentTime(target);
    persistPosition(target, true);
  };

  const jumpToTimestamp = (seconds: number) => {
    lastTimeRef.current = seconds;
    pendingSeekRef.current = seconds;
    setCurrentTime(seconds);
    setMinimized(false);
    if (!enabled) {
      play();
      return;
    }
    const video = nativeVideo.current;
    if (video) {
      const target = clampSeekTime(0, seconds, video.duration);
      video.currentTime = target;
      void video.play().catch(() => undefined);
    }
  };

  const selectPlaybackRate = (rate: VideoPlaybackRate) => {
    setPlaybackRate(rate);
    playbackRateRef.current = rate;
    applyPlaybackRateToElement(nativeVideo.current, rate);
  };

  const markAbPoint = (point: 'a' | 'b') => {
    const video = nativeVideo.current;
    if (!video || !enabled) return;
    const t = Math.max(0, video.currentTime);
    if (point === 'a') {
      setAbStart(t);
      if (abEnd !== null && abEnd <= t + 0.5) setAbEnd(null);
    } else {
      if (abStart === null) {
        setAbStart(Math.max(0, t - 5));
        setAbEnd(t);
      } else if (t > abStart + 0.5) {
        setAbEnd(t);
      }
    }
  };

  const clearAbLoop = () => {
    setAbStart(null);
    setAbEnd(null);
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
  const hasResumeHint = !enabled && savedResumeTime > 2;

  return (
    <section
      className={`fc-panel video-worksheet-media min-w-0${pinnedMobile && enabled && !minimized ? ' video-worksheet-media--pinned-mobile' : ''}${minimized ? ' video-worksheet-media--minimized' : ''}${focusMode ? ' video-worksheet-media--focus' : ''}`}
      aria-labelledby="video-worksheet-media-title"
      data-testid="video-worksheet-media"
      data-minimized={minimized ? 'true' : 'false'}
    >
      <div className="video-worksheet-media__heading">
        <Video aria-hidden="true" size={18} />
        <h2 id="video-worksheet-media-title">Video bài học</h2>
        {media.provider !== 'GitHub Release' && (
          <span className="video-worksheet-media__provider">{friendlyProvider}</span>
        )}
        <div className="video-worksheet-media__head-actions">
          {onToggleFocusMode && inPage && !minimized && (
            <button
              type="button"
              className="video-worksheet-media__icon-btn"
              aria-pressed={focusMode}
              aria-label={focusMode ? 'Thu gọn khung video' : 'Mở rộng video'}
              title={focusMode ? 'Thu gọn khung video' : 'Mở rộng video'}
              onClick={onToggleFocusMode}
            >
              {focusMode ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
              <span className="hidden sm:inline">{focusMode ? 'Thu gọn' : 'Tập trung'}</span>
            </button>
          )}
          <button
            type="button"
            className="video-worksheet-media__icon-btn"
            aria-expanded={!minimized}
            aria-label={minimized ? 'Mở lại video' : 'Thu nhỏ video'}
            onClick={toggleMinimize}
          >
            {minimized ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronUp size={15} aria-hidden="true" />}
            <span>{minimized ? 'Mở lại' : 'Thu nhỏ'}</span>
          </button>
        </div>
      </div>

      {!minimized ? (
        <>
          {inPage ? (
            <>
              <div
                className="video-worksheet-media__stage"
                id="video-worksheet-player"
                ref={stage}
                role="group"
                aria-label="Khung phát video bài học"
                tabIndex={-1}
              >
                {(!enabled || retrying) && (
                  <VideoPosterArtwork title={title} label={friendlyProvider} />
                )}
                {direct && (
                  <video
                    ref={nativeVideo}
                    className="video-worksheet-media__embed video-worksheet-media__native"
                    controls={enabled}
                    playsInline
                    preload={enabled ? 'metadata' : 'none'}
                    aria-label="Trình phát MP4 bài học"
                    hidden={!enabled}
                    onError={reportNativeError}
                    onWaiting={(event) => {
                      if (!nativeActive.current) return;
                      setLoading(true);
                      if (event.currentTarget.readyState < 2 && attemptedSrcRef.current) {
                        armLoadWatchdog(attemptedSrcRef.current);
                      }
                    }}
                    onLoadedMetadata={(event) => handleLoadedMetadata(event.currentTarget)}
                    onLoadedData={() => {
                      clearLoadWatchdog();
                      setLoading(false);
                    }}
                    onCanPlay={(event) => {
                      clearLoadWatchdog();
                      setLoading(false);
                      const video = event.currentTarget;
                      if (nativeActive.current && wantPlayRef.current && video.paused && !video.ended) {
                        void video
                          .play()
                          .catch((reason: unknown) => handlePlayRejection(reason, playbackAttempt.current));
                      }
                    }}
                    onCanPlayThrough={() => {
                      clearLoadWatchdog();
                      setLoading(false);
                    }}
                    onPause={(event) => {
                      clearLoadWatchdog();
                      setLoading(false);
                      if (event.currentTarget.currentTime > 0) {
                        wantPlayRef.current = false;
                        persistPosition(event.currentTarget.currentTime, true);
                      }
                    }}
                    onTimeUpdate={(event) => {
                      const video = event.currentTarget;
                      const t = video.currentTime;
                      if (Number.isFinite(t) && t >= 0) {
                        if (t > 0) lastTimeRef.current = t;
                        setCurrentTime(t);
                        persistPosition(t);
                        const loop = abLoopRef.current;
                        if (loop.a !== null && loop.b !== null && loop.b > loop.a + 0.5 && t >= loop.b) {
                          video.currentTime = loop.a;
                        }
                      }
                      if (!video.paused) {
                        clearLoadWatchdog();
                        setLoading(false);
                      }
                    }}
                    onPlaying={(event) => clearNativeProblemOnPlaying(event.currentTarget)}
                  >
                    <source ref={nativeSource} type="video/mp4" onError={reportNativeError} />
                    Trình duyệt không hỗ trợ trình phát MP4.
                  </video>
                )}
                {enabled && embed && (
                  <iframe
                    className="video-worksheet-media__embed"
                    title={'Trình phát video bài học · ' + media.provider}
                    tabIndex={0}
                    src={embed}
                    allow={
                      providerAutoplay
                        ? 'autoplay; fullscreen; encrypted-media; picture-in-picture'
                        : 'fullscreen; encrypted-media; picture-in-picture'
                    }
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    sandbox="allow-scripts allow-same-origin allow-presentation"
                  />
                )}
                {enabled && direct && loading && !nativeProblem && (
                  <div className="video-worksheet-media__loading" aria-live="polite">
                    <Loader2 className="animate-spin" size={18} aria-hidden="true" />
                    <span>Đang tải video…</span>
                  </div>
                )}
                {(!enabled || retrying) && (
                  <div className="video-worksheet-media__cover">
                    <button
                      ref={playControl}
                      type="button"
                      className="video-worksheet-media__play"
                      aria-label={playLabel}
                      aria-expanded={enabled}
                      aria-controls="video-worksheet-player"
                      aria-describedby={retrying ? 'video-worksheet-player-status' : 'video-worksheet-player-consent'}
                      onClick={play}
                    >
                      {retrying ? (
                        <RotateCcw size={27} aria-hidden="true" />
                      ) : (
                        <Play size={27} fill="currentColor" aria-hidden="true" />
                      )}
                    </button>
                    {!enabled && (
                      <p className="video-worksheet-media__consent" id="video-worksheet-player-consent">
                        {hasResumeHint
                          ? `Tiếp tục từ ${formatVideoTimestamp(savedResumeTime)}`
                          : media.provider === 'GitHub Release'
                            ? 'Bấm phát để bắt đầu nghe.'
                            : `Video chỉ kết nối với ${friendlyProvider} khi em bấm phát.`}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {enabled && direct && !nativeProblem && (
                <div className="video-worksheet-media__controls" role="toolbar" aria-label="Điều khiển nhanh trình phát">
                  <button
                    type="button"
                    className="video-worksheet-media__chip"
                    aria-label={`Nghe lại ${replaySeconds} giây`}
                    onClick={() => seekBy(-replaySeconds)}
                  >
                    <RotateCcw size={13} aria-hidden="true" /> -{replaySeconds}s
                  </button>
                  <button
                    type="button"
                    className="video-worksheet-media__chip"
                    aria-label="Tua tới 5 giây"
                    onClick={() => seekBy(5)}
                  >
                    +5s
                  </button>
                  <label className="video-worksheet-media__interval" aria-label="Khoảng nghe lại">
                    <select
                      value={replaySeconds}
                      onChange={(e) => setReplaySeconds(Number(e.target.value) as (typeof REPLAY_INTERVALS)[number])}
                      className="video-worksheet-media__select"
                      aria-label="Chọn giây nghe lại"
                    >
                      {REPLAY_INTERVALS.map((sec) => (
                        <option key={sec} value={sec}>
                          Lùi {sec}s
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="video-worksheet-media__rate-group" role="group" aria-label="Tốc độ phát">
                    {VIDEO_PLAYBACK_RATES.map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        className="video-worksheet-media__chip"
                        aria-label={`Tốc độ ${rate}x`}
                        aria-pressed={playbackRate === rate}
                        onClick={() => selectPlaybackRate(rate)}
                      >
                        {rate}×
                      </button>
                    ))}
                  </div>
                  <div className="video-worksheet-media__ab-group" role="group" aria-label="Lặp đoạn A–B">
                    <button
                      type="button"
                      className="video-worksheet-media__chip"
                      aria-pressed={abStart !== null}
                      onClick={() => markAbPoint('a')}
                    >
                      <Repeat size={12} aria-hidden="true" />
                      {abStart !== null ? `A ${formatVideoTimestamp(abStart)}` : 'Đặt A'}
                    </button>
                    <button
                      type="button"
                      className="video-worksheet-media__chip"
                      aria-pressed={abEnd !== null}
                      onClick={() => markAbPoint('b')}
                    >
                      {abEnd !== null ? `B ${formatVideoTimestamp(abEnd)}` : 'Đặt B'}
                    </button>
                    {(abStart !== null || abEnd !== null) && (
                      <button
                        type="button"
                        className="video-worksheet-media__chip"
                        onClick={clearAbLoop}
                      >
                        Xóa lặp
                      </button>
                    )}
                  </div>
                  {pipSupported && (
                    <button
                      type="button"
                      className="video-worksheet-media__chip"
                      aria-pressed={inPip}
                      onClick={togglePictureInPicture}
                    >
                      <PictureInPicture2 size={14} aria-hidden="true" /> Ảnh trong ảnh
                    </button>
                  )}
                  <button
                    type="button"
                    className="video-worksheet-media__chip video-worksheet-media__pin-mobile"
                    aria-pressed={pinnedMobile}
                    onClick={() => setPinnedMobile((prev) => !prev)}
                  >
                    <Pin size={14} aria-hidden="true" /> {pinnedMobile ? 'Bỏ ghim' : 'Ghim video'}
                  </button>
                </div>
              )}

              {chapterTimestamps.length > 0 && direct && (
                <div className="video-worksheet-media__chapters" role="navigation" aria-label="Mốc thời gian bài học">
                  {chapterTimestamps.map((ch) => (
                    <button
                      key={`${ch.seconds}-${ch.label}`}
                      type="button"
                      className="video-worksheet-media__chapter-chip"
                      onClick={() => jumpToTimestamp(ch.seconds)}
                    >
                      <span className="tabular-nums font-bold">{formatVideoTimestamp(ch.seconds)}</span>
                      <span>{ch.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {(enabled || !direct) && (
                <div className="video-worksheet-media__buttons">
                  {enabled && (
                    <button
                      type="button"
                      aria-expanded
                      onClick={hide}
                      aria-controls="video-worksheet-player"
                      className="fc-button video-worksheet-media__action"
                    >
                      Ẩn trình phát
                    </button>
                  )}
                  {!direct && (
                    <a
                      href={media.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="fc-button video-worksheet-media__action"
                    >
                      Mở video (tab mới) <ExternalLink size={15} aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="video-worksheet-media__external">
              <p>Với liên kết này, em có thể mở video ở tab mới.</p>
              <a
                href={media.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="fc-button video-worksheet-media__action"
                data-variant="primary"
              >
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
              Video nhúng không hỗ trợ tự tua theo câu. Nếu video không phát, em có thể mở ở tab mới.
            </p>
          )}
          {questionNav}
          <div className="video-worksheet-media__foot">
            <button type="button" className="video-worksheet-media__jump" onClick={onJumpToAnswers}>
              Đến phần trả lời <ArrowDown size={15} aria-hidden="true" />
            </button>
            {enabled && direct && currentTime > 0 && (
              <span className="text-xs font-semibold text-[var(--fc-ui-muted)] tabular-nums">
                {formatVideoTimestamp(currentTime)}
              </span>
            )}
          </div>
        </>
      ) : (
        <p className="text-xs text-[var(--fc-ui-muted)]">
          {savedResumeTime > 2
            ? `Đã thu nhỏ · vị trí đã lưu ${formatVideoTimestamp(savedResumeTime)}`
            : 'Đã thu nhỏ để mở rộng không gian trả lời.'}
        </p>
      )}
    </section>
  );
}
