import { ArrowDown, ExternalLink, PlayCircle, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { resolveNativeWorksheetSource, type VideoWorksheetMedia } from '../../utils/videoWorksheetMedia';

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

  const reportNativeError = () => {
    if (nativeActive.current) setNativeProblem('unavailable');
  };

  const play = () => {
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
        const requestUrl = resolveNativeWorksheetSource(direct, navigator.userAgent, navigator.maxTouchPoints, nativeProblem === 'unavailable');
        source.setAttribute('src', requestUrl);
        video.load();
      }
      // No effect, rendering wait, or await before play(): preserve this click's
      // user activation, even while the browser fetches the MP4.
      void video.play().catch((reason: unknown) => {
        if (nativeActive.current && playbackAttempt.current === attempt) {
          setNativeProblem(reason instanceof DOMException && reason.name === 'NotAllowedError'
            ? 'playback-blocked' : 'unavailable');
        }
      });
    } catch {
      if (nativeActive.current && playbackAttempt.current === attempt) setNativeProblem('unavailable');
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
    setEnabled(false);
    setNativeProblem(null);
  };

  const retrying = enabled && nativeProblem !== null;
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
          <div className="video-worksheet-media__buttons">
            <button type="button" aria-expanded={enabled} aria-controls="video-worksheet-player"
              data-variant={!enabled || retrying ? 'primary' : undefined} className="atelier-button video-worksheet-media__action"
              onClick={enabled && !retrying ? hide : play}>
              {retrying ? 'Phát lại' : enabled ? 'Ẩn trình phát' : 'Phát video'}
            </button>
            {retrying && (
              <button type="button" className="atelier-button video-worksheet-media__action" onClick={hide}>Ẩn trình phát</button>
            )}
            {!direct && (
              <a href={media.externalUrl} target="_blank" rel="noopener noreferrer"
                className="atelier-button video-worksheet-media__action">
                Mở video (tab mới) <ExternalLink size={15} aria-hidden="true" />
              </a>
            )}
          </div>
          <div className="video-worksheet-media__stage" id="video-worksheet-player">
            {direct && (
              <video ref={nativeVideo} className="video-worksheet-media__embed video-worksheet-media__native"
                controls={enabled} playsInline preload={enabled ? 'metadata' : 'none'} aria-label="Trình phát MP4 bài học"
                hidden={!enabled} onError={reportNativeError}>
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
            {!enabled && (
              <div className="video-worksheet-media__cover">
                <span aria-hidden="true" className="video-worksheet-media__icon"><PlayCircle size={27} /></span>
                <p>Vừa xem, vừa trả lời</p>
                <span>Video chỉ kết nối với {media.provider} khi em bấm phát.</span>
              </div>
            )}
          </div>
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
        <p className="video-worksheet-media__help" role="status">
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
