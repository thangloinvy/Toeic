import { currentListeningCue, type ListeningCue } from '../../utils/listeningCues';

interface Props {
  cues: readonly ListeningCue[];
  time: number;
  duration: number;
  onPlay: (time: number) => void;
}

export function TimedTranscript({ cues, time, duration, onPlay }: Props) {
  const last = cues.at(-1);
  if (!last || !Number.isFinite(duration) || last.start >= duration) return null;
  const active = currentListeningCue(cues, time, duration);
  return (
    <details className="text-sm text-fc-text">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">Lời thoại đồng bộ · Chọn câu để nghe lại</summary>
      {cues.map(({ start, text }, index) => (
        <button key={start} type="button" onClick={() => onPlay(start)}
          aria-current={active === index ? 'true' : undefined}
          className="flex min-h-11 w-full items-baseline gap-3 rounded-lg border-l-4 border-transparent p-2 text-left hover:bg-fc-workspace aria-[current=true]:border-fc-primary aria-[current=true]:bg-fc-selected aria-[current=true]:text-fc-pressed">
          <span className="shrink-0 text-xs font-semibold tabular-nums">
            {Math.floor(start / 60)}:{String(Math.floor(start % 60)).padStart(2,'0')}
          </span>
          <span lang="en" className="text-base leading-relaxed [overflow-wrap:anywhere]">{text}</span>
        </button>
      ))}
    </details>
  );
}
