import { ArrowDown, ExternalLink, Play, RotateCcw, Video } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { VideoWorksheetMedia } from '../../utils/videoWorksheetMedia';

interface StudentVideoPlayerProps {
  media: VideoWorksheetMedia;
  onJumpToAnswers: () => void;
}

type NativeProblem = 'playback-blocked' | 'unavailable';

function userStartedEmbed(media: VideoWorksheetMedia): string | null {
  if (!media.embedUrl) return null;
  if (media.provider !== 'YouTube' && media.provider !== 'Vimeo') return media.embedUrl;
  const url = new URL(media.embedUrl);
  // This URL is not mounted before the learner explicitly chooses Play.
  url.searchParams.set('autoplay', '1');
  return url.href;
}

export function StudentVideoPlayer({ media, onJumpToAnswers }: StudentVideoPlayerProps) {
  const [enabled, setEnabled] = useState(false);
  const [nativeProblem, setNativeProblem] = useState<NativeProblem | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const playControl = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef<'stage' | 'play' | null>(null);
  const nativeVideo = useRef<HTMLVideoElement>(null);
  const nativeSource = useRef<HTMLSourceElement>(null);
  const playbackAttempt = useRef(0);
  const nativeActive = useRef(false);
  const direct = media.directVideoUrl;
  const embed = userStartedEmbed(media);
  const inPage = Boolean(embed || direct);
  const providerAutoplay = media.provider === 'YouTube' || media.provider === 'Vimeo';

  useEffect(() => {
    const video = nativeVideo.current;
    const source = nativeSource.current;
    return () => {
      nativeActive.current = false;
      playbackAttempt.current++;
      video?.pause();
      if (source?.hasAttribute('src')) {
        source.removeAttribute('src');
        video?.load();
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    const target = moveFocus.current === 'play' || nativeProblem ? playControl.current : stage.current;
    moveFocus.current = null;
    target?.focus({ preventScroll: true });
  }, [enabled, nativeProblem]);

  const reportNativeProblem = (problem: NativeProblem) => {
    if (!nativeActive.current) return;
    const focused = document.activeElement;
    // Move focus to Retry only if the learner is still at the player.
    if (focused === stage.current || focused === nativeVideo.current) moveFocus.current = 'play';
    setNativeProblem(problem);
  };
  const reportNativeError = () => reportNativeProblem('unavailable');

  const clearNativeProblemOnPlaying = (video: HTMLVideoElement) => {
    const source = nativeSource.current;
    if (!nativeActive.current || video !== nativeVideo.current || !source?.hasAttribute('src') ||
        video.currentSrc !== source.src || video.paused || video.ended || video.readyState < 2) return;
    // The learner may recover using the native controls, without pressing
    // our Retry button. Actual playback is stronger evidence than play()
    // resolution or loaded metadata; ignore any older pending rejection.
    playbackAttempt.current++;
    if (document.activeElement === playControl.current || moveFocus.current === 'play') {
      moveFocus.current = 'stage';
    }
    setNativeProblem(null);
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
    setEnabled(true);
    setNativeProblem(null);
    try {
      if (reattach) {
        source.setAttribute('src', direct);
        video.load();
      }
      // No effect, rendering wait, or await before play(): preserve this click's
      // user activation, even while the browser fetches the MP4.
      void video.play().catch((reason: unknown) => {
        if (nativeActive.current && playbackAttempt.current === attempt) {
          reportNativeProblem(reason instanceof DOMException && reason.name === 'NotAllowedError'
            ? 'playback-blocked' : 'unavailable');
        }
      });
    } catch {
      if (nativeActive.current && playbackAttempt.current === attempt) reportNativeProblem('unavailable');
    }
  };

  const hide = () => {
    nativeActive.current = false;
    playbackAttempt.current++;
    const video = nativeVideo.current;
    const source = nativeSource.current;
    video?.pause();
    if (source?.hasAttribute('src')) {
      source.removeAttribute('src');
      video?.load();
    }
    moveFocus.current = 'play';
    setEnabled(false);
    setNativeProblem(null);
  };

  const retrying = enabled && nativeProblem !== null;
  const playLabel = retrying ? 'Phát lại' : 'Phát video';
  return (
    <section className="atelier-panel video-worksheet-media min-w-0" aria-labelledby="video-worksheet-media-title"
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
                hidden={!enabled} onError={reportNativeError} onPlaying={event => clearNativeProblemOnPlaying(event.currentTarget)}>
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
