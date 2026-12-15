// Lucian UX/UI Prompt #090 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#090
import { AlertTriangle, RotateCcw, Square } from 'lucide-react';
import type { RefObject } from 'react';

export type AudioRetryStatus = 'initial' | 'failed' | 'loading' | 'ready' | 'cancelled';

interface Props {
  status: AudioRetryStatus;
  version: number;
  retryRef: RefObject<HTMLButtonElement | null>;
  onRetry: () => void;
  onCancel: () => void;
}

export function ListeningAudioRetryNotice({ status, version, retryRef, onRetry, onCancel }: Props) {
  if (status === 'initial' || (status === 'ready' && version === 0)) return null;
  if (status === 'ready') return (
    <p role="status" className="text-sm text-[var(--atelier-success)]" data-testid="listening-audio-retry-status">
      Audio đã sẵn sàng. Bấm Nghe câu này để phát.
    </p>
  );
  const loading = status === 'loading';
  const failed = status === 'failed';
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--atelier-rule)] bg-[var(--atelier-sky-soft)] p-3"
      data-testid="listening-audio-retry-status">
      <div className="flex min-w-0 items-start gap-2 text-sm">
        {failed && <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--atelier-caution)]" aria-hidden="true" />}
        <p role={failed ? 'alert' : 'status'} className="text-[var(--atelier-ink)]">
          {loading ? 'Đang tải lại audio…' : failed
            ? 'Không tải được audio. Bài đang làm và các mốc A–B vẫn được giữ.'
            : 'Đã dừng tải audio. Em có thể tải lại khi muốn nghe.'}
        </p>
      </div>
      <button ref={retryRef} type="button" onClick={loading ? onCancel : onRetry}
        className="atelier-button inline-flex items-center gap-2 px-3 text-sm">
        {loading ? <Square className="size-4" aria-hidden="true" /> : <RotateCcw className="size-4" aria-hidden="true" />}
        {loading ? 'Dừng tải lại' : 'Tải lại audio'}
      </button>
    </div>
  );
}
