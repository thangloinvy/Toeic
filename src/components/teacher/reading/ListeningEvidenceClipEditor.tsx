import { useEffect, useRef, useState } from 'react';
import { formatClockSec, parseOptionalSecond } from '../../../utils/listeningTrueFalseTemplate';
import { usePlayableAudioSrc } from '../../../hooks/usePlayableAudioSrc';

interface Props {
  url: string;
  question: number;
  start: number | null | undefined;
  end: number | null | undefined;
  onStart: (value: number) => void;
  onEnd: (value: number) => void;
  onDuration: (duration: number) => void;
}

/** A teacher-only player. One mounted player per editor: selecting another question stops this one. */
export function ListeningEvidenceClipEditor({ url, question, start, end, onStart, onEnd, onDuration }: Props) {
  const { activeSrc, advanceOnError } = usePlayableAudioSrc(url);
  const audioRef = useRef<HTMLAudioElement>(null);
  const pending = useRef<{ start: number; end: number } | null>(null);
  const activeEnd = useRef<number | null>(null);
  const frame = useRef(0);
  const [duration, setDuration] = useState<number | null>(null);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const valid = typeof start === 'number' && typeof end === 'number' &&
    Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start &&
    (duration === null || end <= duration);

  function stop() {
    pending.current = null;
    activeEnd.current = null;
    cancelAnimationFrame(frame.current);
    audioRef.current?.pause();
    setPlaying(false);
  }
  useEffect(() => {
    const player = audioRef.current;
    return () => {
      pending.current = null;
      activeEnd.current = null;
      cancelAnimationFrame(frame.current);
      player?.pause();
    };
  }, []);
  useEffect(() => {
    stop();
  }, [start, end]);

  function monitor() {
    const el = audioRef.current;
    if (!el || activeEnd.current === null) return;
    if (el.currentTime >= activeEnd.current || el.ended) {
      const stopAt = activeEnd.current;
      stop();
      el.currentTime = stopAt;
      return;
    }
    frame.current = requestAnimationFrame(monitor);
  }

  function beginAfterSeek() {
    const el = audioRef.current;
    const clip = pending.current;
    if (!el || !clip || el.seeking || Math.abs(el.currentTime - clip.start) > 0.1) return;
    pending.current = null;
    activeEnd.current = clip.end;
    setPlaying(true);
    void el.play().then(() => {
      if (activeEnd.current === clip.end) {
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(monitor);
      }
    }).catch(() => { stop(); setError('Không phát được audio. Hãy thử lại.'); });
  }

  function preview() {
    const el = audioRef.current;
    if (!el || !valid || start == null || end == null || duration === null) return;
    stop();
    setError('');
    pending.current = { start, end };
    el.currentTime = start;
    if (!el.seeking) beginAfterSeek();
  }

  function mark(which: 'start' | 'end') {
    const el = audioRef.current;
    const sec = parseOptionalSecond(el?.currentTime);
    if (sec !== null) (which === 'start' ? onStart : onEnd)(sec);
  }
  const button = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-bold text-fc-text disabled:opacity-50';
  return (
    <div className="space-y-2 rounded-xl border border-[var(--fc-study-selected-border)] bg-white p-3" data-testid="listening-evidence-editor">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <strong className="text-fc-text">Đoạn bằng chứng · Câu {question}</strong>
        <span className="tabular-nums text-fc-muted">{formatClockSec(position)} / {duration === null ? 'Đang tải…' : formatClockSec(duration)}</span>
      </div>
      <audio
        key={activeSrc}
        ref={audioRef} src={activeSrc} controls preload="metadata" className="w-full"
        onLoadedMetadata={e => { const total = e.currentTarget.duration; if (Number.isFinite(total)) { setDuration(total); onDuration(total); } }}
        onTimeUpdate={e => { setPosition(e.currentTarget.currentTime); if (activeEnd.current !== null && e.currentTarget.currentTime >= activeEnd.current) monitor(); }}
        onSeeked={beginAfterSeek}
        onPause={() => { if (activeEnd.current !== null) { activeEnd.current = null; cancelAnimationFrame(frame.current); setPlaying(false); } }}
        onEnded={stop}
        onError={() => {
          if (advanceOnError()) {
            setError('');
            return;
          }
          stop();
          setError('Không tải được nguồn audio. Kiểm tra lại đường dẫn.');
        }}
        aria-label={`Audio chọn đoạn câu ${question}`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button} disabled={duration === null} onClick={() => mark('start')}>Lấy mốc bắt đầu</button>
        <button type="button" className={button} disabled={duration === null} onClick={() => mark('end')}>Lấy mốc kết thúc</button>
        <button type="button" className={button} disabled={duration === null || !valid} onClick={playing ? stop : preview}>
          {playing ? 'Dừng đoạn' : 'Nghe thử đoạn'}
        </button>
      </div>
      {valid ? <p className="text-xs text-fc-muted">Đoạn {start}s–{end}s · chỉ phát trong phạm vi đã chọn.</p> :
        <p className="text-xs text-fc-muted">Chọn mốc bắt đầu và kết thúc hợp lệ trong thời lượng audio.</p>}
      {error && <p role="alert" className="text-xs text-[var(--fc-study-error)]">{error}</p>}
    </div>
  );
}
