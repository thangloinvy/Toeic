// Lucian #075: display only states reported by the import path, and measure only real file completion.
export type ImportMediaState = 'queued' | 'compressing' | 'transferring' | 'stored' | 'inline' | 'failed';
export interface ImportMediaItem { id: string; name: string; state: ImportMediaState }
export interface ImportJobState {
  stage: 'media' | 'writing' | 'refresh' | 'failed';
  message: string;
  detail?: string;
  media?: ImportMediaItem[];
}

const mediaLabel: Record<ImportMediaState, string> = {
  queued: 'Đang chờ',
  compressing: 'Đang nén',
  transferring: 'Đang gửi ảnh',
  stored: 'Đã lưu ảnh lên Storage',
  inline: 'Sẵn sàng đính kèm (không lưu lên Storage)',
  failed: 'Không xử lý được',
};

export function ImportJobProgress({ job, id }: { job: ImportJobState; id?: string }) {
  const media = job.media ?? [];
  const processed = media.filter(row => row.state === 'stored' || row.state === 'inline').length;
  return (
    <section id={id} tabIndex={id ? -1 : undefined} data-testid="import-job-progress" data-stage={job.stage}
      aria-label="Tiến độ nhập" className="min-w-0 rounded-xl border border-[var(--atelier-rule)] bg-[var(--atelier-sheet)] p-3 text-sm text-[var(--atelier-ink)]">
      <p role={job.stage === 'failed' ? 'alert' : 'status'} className="font-semibold [overflow-wrap:anywhere]">
        {job.message}{media.length > 0 && job.stage === 'media' ? <span className="sr-only"> · {processed}/{media.length} ảnh sẵn sàng</span> : null}
      </p>
      {job.detail ? <p className="mt-1 text-xs text-[var(--atelier-muted)] [overflow-wrap:anywhere]">{job.detail}</p> : null}
      {media.length > 0 ? (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span>{processed}/{media.length} ảnh sẵn sàng</span>
            <progress className="atelier-progress h-2 flex-1 min-w-16" max={media.length} value={processed} aria-label="Số ảnh đã xử lý" />
          </div>
          <ul className="mt-2 max-h-36 overflow-y-auto divide-y divide-[var(--atelier-rule)] rounded-md border border-[var(--atelier-rule)]">
            {media.map(row => (
              <li key={row.id} data-state={row.state} className="flex flex-wrap justify-between gap-x-2 gap-y-1 px-2 py-1.5 text-xs [overflow-wrap:anywhere]">
                <span className="min-w-0 font-semibold">{row.name}</span>
                <span className={row.state === 'failed' ? 'text-[var(--atelier-danger)]' : 'text-[var(--atelier-muted)]'}>
                  {mediaLabel[row.state]}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : job.stage !== 'failed' ? (
        <p className="mt-1 text-xs text-[var(--atelier-muted)]">Chưa có tỷ lệ hoàn thành đo được cho bước này.</p>
      ) : null}
    </section>
  );
}
