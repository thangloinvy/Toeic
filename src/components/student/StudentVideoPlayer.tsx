import { ArrowDown, ExternalLink, PlayCircle, Video } from 'lucide-react';
import { useState } from 'react';
import type { VideoWorksheetMedia } from '../../utils/videoWorksheetMedia';

interface StudentVideoPlayerProps {
  media: VideoWorksheetMedia;
  onJumpToAnswers: () => void;
}

export function StudentVideoPlayer({ media, onJumpToAnswers }: StudentVideoPlayerProps) {
  const [enabled, setEnabled] = useState(false);
  const embed = media.embedUrl;
  return (
    <section className="atelier-panel video-worksheet-media min-w-0" aria-labelledby="video-worksheet-media-title"
      data-testid="video-worksheet-media">
      <div className="video-worksheet-media__heading">
        <Video aria-hidden="true" size={18} />
        <h2 id="video-worksheet-media-title">Video bài học</h2>
        <span>{media.provider}</span>
      </div>
      {embed ? (
        <>
          <div className="video-worksheet-media__buttons">
            <button type="button" aria-expanded={enabled} aria-controls="video-worksheet-player"
              data-variant={enabled ? undefined : 'primary'} className="atelier-button video-worksheet-media__action"
              onClick={() => setEnabled(value => !value)}>
              {enabled ? 'Ẩn trình phát' : 'Tải video trong trang'}
            </button>
            <a href={media.externalUrl} target="_blank" rel="noopener noreferrer"
              className="atelier-button video-worksheet-media__action">
              Mở video (tab mới) <ExternalLink size={15} aria-hidden="true" />
            </a>
          </div>
          <div className="video-worksheet-media__stage" id="video-worksheet-player">
            {enabled ? (
              <iframe className="video-worksheet-media__embed"
                title={"Trình phát video bài học · " + media.provider}
                src={embed} allow="fullscreen; encrypted-media; picture-in-picture" allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-presentation" />
            ) : (
              <div className="video-worksheet-media__cover">
                <span aria-hidden="true" className="video-worksheet-media__icon"><PlayCircle size={27} /></span>
                <p>Vừa xem, vừa trả lời</p>
                <span>Video chỉ kết nối với {media.provider} khi em bấm tải.</span>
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
      {embed && enabled && (
        <p className="video-worksheet-media__help">Nếu video không phát trong trang, em có thể mở video ở tab mới.</p>
      )}
      <button type="button" className="video-worksheet-media__jump" onClick={onJumpToAnswers}>
        Đến phần trả lời <ArrowDown size={15} aria-hidden="true" />
      </button>
    </section>
  );
}
