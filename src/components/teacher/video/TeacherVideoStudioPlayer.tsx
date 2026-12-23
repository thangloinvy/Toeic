import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, ExternalLink, FileText, Play, Plus, Video } from 'lucide-react';
import { resolveVideoWorksheetMedia } from '../../../utils/videoWorksheetMedia';
import {
  VIDEO_PLAYBACK_RATES,
  buildUserStartedEmbedUrl,
  clampSeekTime,
  resolveNativeVideoCandidates,
  type VideoPlaybackRate,
} from '../../../utils/videoPlaybackHelper';
import {
  formatVideoTimestamp,
  parseVideoTimestamp,
} from '../../../utils/videoWorksheetStudioModel';
import { VideoWorksheetMarkdown } from '../../shared/video-worksheet/VideoWorksheetMarkdown';

interface TeacherVideoStudioPlayerProps {
  videoUrl: string | null;
  teacherGuidance?: string | null;
  activeQuestionIndex: number | null;
  activeTimestamp?: number | null;
  seekRequest?: { seconds: number; nonce: number } | null;
  onMarkTimestamp: (seconds: number) => void;
}

export function TeacherVideoStudioPlayer({
  videoUrl,
  teacherGuidance,
  activeQuestionIndex,
  activeTimestamp,
  seekRequest,
  onMarkTimestamp,
}: TeacherVideoStudioPlayerProps) {
  const media = useMemo(() => resolveVideoWorksheetMedia(videoUrl), [videoUrl]);
  const direct = media?.directVideoUrl;
  const candidates = useMemo(
    () => (direct ? resolveNativeVideoCandidates(direct) : []),
    [direct]
  );
  const embed = media ? buildUserStartedEmbedUrl(media) : null;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [embedStarted, setEmbedStarted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<VideoPlaybackRate>(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [manualTsDraft, setManualTsDraft] = useState('');
  const [manualTsError, setManualTsError] = useState('');

  useEffect(() => {
    setCandidateIdx(0);
    setEmbedStarted(false);
    setCurrentTime(0);
    setDuration(0);
  }, [videoUrl]);

  useEffect(() => {
    if (!seekRequest || !videoRef.current || !direct) return;
    const video = videoRef.current;
    const target = clampSeekTime(0, seekRequest.seconds, video.duration);
    try {
      video.currentTime = target;
      setCurrentTime(target);
      void video.play().catch(() => undefined);
    } catch {
      // ignore if metadata not yet loaded
    }
  }, [seekRequest, direct]);

  const seekBy = (delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    const target = clampSeekTime(video.currentTime, delta, video.duration);
    video.currentTime = target;
    setCurrentTime(target);
  };

  const changeRate = (rate: VideoPlaybackRate) => {
    setPlaybackRate(rate);
    const video = videoRef.current;
    if (video) {
      video.defaultPlaybackRate = rate;
      video.playbackRate = rate;
    }
  };

  const handleManualMark = () => {
    const parsed = parseVideoTimestamp(manualTsDraft);
    if (parsed === null) {
      setManualTsError('Nhập đúng định dạng mm:ss (VD: 01:24).');
      return;
    }
    setManualTsError('');
    setManualTsDraft('');
    onMarkTimestamp(parsed);
  };

  const activeSrc = direct ? candidates[candidateIdx] ?? direct : null;

  return (
    <div data-testid="teacher-video-studio-player" className="space-y-2.5 border-b border-[var(--fc-ui-divider)] pb-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-ui-text)]">
          <Video className="h-3.5 w-3.5 text-[var(--fc-study-primary)]" aria-hidden="true" />
          <span>Video bài học</span>
        </span>
        {media ? (
          <a
            href={media.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--fc-study-primary)] hover:underline"
          >
            <span>{media.provider}</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        ) : null}
      </div>

      {!media ? (
        <p className="rounded-lg border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-3 py-2.5 text-xs text-[var(--fc-ui-muted)]">
          Bài tập này chưa gắn liên kết video.
        </p>
      ) : activeSrc ? (
        <div className="space-y-2">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-text)]">
            <video
              ref={videoRef}
              src={activeSrc}
              controls
              playsInline
              preload="metadata"
              aria-label="Trình phát video đối chiếu bài làm"
              className="h-full w-full object-contain"
              onLoadedMetadata={(e) => {
                setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0);
                e.currentTarget.playbackRate = playbackRate;
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onError={() => {
                if (candidateIdx + 1 < candidates.length) {
                  setCandidateIdx((prev) => prev + 1);
                }
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-[var(--fc-ui-muted)]">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {formatVideoTimestamp(currentTime)} / {formatVideoTimestamp(duration)}
            </span>
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Điều khiển nhanh video">
              <button
                type="button"
                onClick={() => seekBy(-5)}
                className="min-h-7 rounded-md border border-[var(--fc-ui-divider)] bg-white px-2 font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
              >
                -5s
              </button>
              <button
                type="button"
                onClick={() => seekBy(5)}
                className="min-h-7 rounded-md border border-[var(--fc-ui-divider)] bg-white px-2 font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
              >
                +5s
              </button>
              {VIDEO_PLAYBACK_RATES.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  aria-pressed={playbackRate === rate}
                  onClick={() => changeRate(rate)}
                  className={`min-h-7 rounded-md border px-1.5 font-semibold tabular-nums ${
                    playbackRate === rate
                      ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                      : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)]'
                  }`}
                >
                  {rate}×
                </button>
              ))}
            </div>
          </div>

          {activeQuestionIndex !== null ? (
            <button
              type="button"
              onClick={() => onMarkTimestamp(Math.floor(currentTime))}
              className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/65 px-2.5 text-xs font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Gắn mốc {formatVideoTimestamp(currentTime)} cho Câu {activeQuestionIndex + 1}
              </span>
            </button>
          ) : null}
        </div>
      ) : embed ? (
        <div className="space-y-2">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-text)]">
            {embedStarted ? (
              <iframe
                src={embed}
                title={`Video đối chiếu · ${media.provider}`}
                className="h-full w-full"
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-presentation"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEmbedStarted(true)}
                className="flex h-full w-full flex-col items-center justify-center gap-2 text-white hover:bg-white/10 transition-colors"
              >
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white/20">
                  <Play className="h-6 w-6 fill-current" aria-hidden="true" />
                </span>
                <span className="text-xs font-semibold">Phát video ({media.provider})</span>
              </button>
            )}
          </div>
          {activeQuestionIndex !== null ? (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={manualTsDraft}
                  onChange={(e) => {
                    setManualTsDraft(e.target.value);
                    setManualTsError('');
                  }}
                  placeholder={activeTimestamp != null ? formatVideoTimestamp(activeTimestamp) : 'mm:ss (VD: 01:24)'}
                  aria-label="Nhập mốc thời gian bằng chứng"
                  className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2 text-xs tabular-nums text-[var(--fc-ui-text)]"
                />
                <button
                  type="button"
                  onClick={handleManualMark}
                  className="inline-flex h-8 shrink-0 items-center rounded-lg border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-2.5 text-xs font-bold text-[var(--fc-study-primary)]"
                >
                  Gắn mốc
                </button>
              </div>
              {manualTsError ? (
                <p className="text-[11px] font-medium text-[var(--fc-study-error)]">{manualTsError}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {teacherGuidance?.trim() ? (
        <details className="rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/60 px-2.5 py-1.5 text-xs">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold text-[var(--fc-ui-text)]">
            <FileText className="h-3.5 w-3.5 text-[var(--fc-ui-muted)]" aria-hidden="true" />
            <span>Hướng dẫn / Transcript</span>
          </summary>
          <div className="mt-2 max-h-40 overflow-y-auto border-t border-[var(--fc-ui-divider)] pt-2 text-[var(--fc-ui-text)]">
            <VideoWorksheetMarkdown source={teacherGuidance} />
          </div>
        </details>
      ) : null}
    </div>
  );
}
