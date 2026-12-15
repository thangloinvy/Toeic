// Lucian UX/UI Prompt #194 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#194
const MIN_RANGE = 0.5;
const MEDIA_TIME_TOLERANCE = 0.001;

export function canMarkLoopStart(time: number, duration: number): boolean {
  return Number.isFinite(time) && Number.isFinite(duration) && time >= 0 &&
    duration - time >= MIN_RANGE - MEDIA_TIME_TOLERANCE;
}

export function canMarkLoopEnd(start: number, time: number, duration: number): boolean {
  return canMarkLoopStart(start, duration) && Number.isFinite(time) &&
    time <= duration + MEDIA_TIME_TOLERANCE && time - start >= MIN_RANGE - MEDIA_TIME_TOLERANCE;
}

function markerTime(value: number): string {
  const tenths = Math.floor(Math.max(0, value) * 10);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')},${tenths % 10}`;
}

interface ListeningLoopControlsProps {
  start: number | null;
  end: number | null;
  currentTime: number;
  duration: number;
  onStart: () => void;
  onEnd: () => void;
  onReset: () => void;
}

export function ListeningLoopControls({ start, end, currentTime, duration, onStart, onEnd, onReset }: ListeningLoopControlsProps) {
  const ready = Number.isFinite(duration) && duration >= MIN_RANGE;
  const hasRange = start !== null && end !== null;
  const invalidMarkers = start !== null && (!canMarkLoopStart(start, duration) ||
    (end !== null && !canMarkLoopEnd(start, end, duration)));
  const message = !ready ? 'Chờ tải thời lượng audio.'
    : invalidMarkers ? 'Audio ngắn hơn các mốc đã lưu. Hãy đặt lại hoặc xóa A–B.'
      : hasRange ? `Đang bật lặp từ ${markerTime(start)} đến ${markerTime(end)}.`
      : start !== null ? `A: ${markerTime(start)}. Di chuyển ít nhất nửa giây rồi đặt điểm B.`
        : 'Chọn điểm đầu A và điểm cuối B để nghe lặp một đoạn.';
  return (
    <fieldset className="min-w-0 border-t border-[var(--atelier-rule)] pt-2.5 space-y-2"
      data-testid="listening-practice-loop">
      <legend className="pe-2 text-xs font-bold text-[var(--atelier-ink)]">Lặp đoạn A–B</legend>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="atelier-button px-3 text-sm"
          onClick={onStart} disabled={!ready || !canMarkLoopStart(currentTime, duration)}>
          Đặt điểm A
        </button>
        <button type="button" className="atelier-button px-3 text-sm"
          onClick={onEnd} disabled={!ready || start === null || !canMarkLoopEnd(start, currentTime, duration)}>
          Đặt điểm B
        </button>
        <button type="button" className="atelier-button px-3 text-sm"
          onClick={onReset} disabled={start === null}>
          Xóa A–B
        </button>
      </div>
      <p aria-live="polite" className="text-xs text-[var(--atelier-muted)]">
        {message}
      </p>
    </fieldset>
  );
}
