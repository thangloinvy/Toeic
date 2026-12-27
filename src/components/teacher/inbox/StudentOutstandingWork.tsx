import { useState } from 'react';
import { ReminderPreview, type Reminder } from '../ReminderPreview';
import { ArrowLeft, Copy } from 'lucide-react';
import type { studentWork } from '../../../utils/classProgressMatrix';

type Props = {
  name: string;
  skillLabels: Record<ReturnType<typeof studentWork>['remaining'][number]['skill'], { label: string }>;
  work: ReturnType<typeof studentWork>;
  onBack: () => void;
  hubLink: string;
  className: string;
};

const deadline = new Intl.DateTimeFormat('vi-VN', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

export function StudentOutstandingWork({ name, work, onBack, hubLink, className, skillLabels }: Props) {
  const { remaining, pending, assigned } = work;
  const overdue = remaining.filter(item => item.overdue).length;
  const [preview, setPreview] = useState<Reminder | null>(null);
  const previewReminder = () => {
    const lines = remaining.map((item, i) =>
      (i + 1) + '. ' + skillLabels[item.skill].label + ' · ' + item.title + ' · ' + item.reason +
      (item.dueAt ? (item.overdue ? ' · Quá hạn ' : ' · Hạn ') + deadline.format(new Date(item.dueAt)) : '')
    );
    setPreview({scope: name + ' · ' + className + ' · Gồm cả bài cá nhân', recipients: 1, tasks: remaining.length,
      text: ['Chào ' + name + ', em còn các bài sau cần hoàn thành nhé.', ...lines, hubLink].join('\n')});
  };

  return (
    <section aria-label="Bài chưa hoàn thành của học sinh" className="space-y-4 text-fc-text">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <button type="button" onClick={onBack} className="inline-flex min-h-10 items-center gap-1 text-xs font-semibold text-fc-pressed">
            <ArrowLeft size={15} /> Cả lớp
          </button>
          <h2 tabIndex={-1} className="scroll-mt-28 break-words text-lg font-bold">{name}</h2>
          <p className="text-xs text-fc-muted">{className} · Tất cả kỹ năng và thời hạn</p>
          <p role="status" className="mt-1 text-sm">
            <strong>{remaining.length} mục chưa hoàn thành</strong> · {overdue} quá hạn · {pending} chờ chấm
          </p>
          <p className="mt-1 text-xs text-fc-muted">Tính trên {assigned} mục được giao, gồm cả bài cá nhân. Mỗi phần đọc đang mở tính là một mục.</p>
        </div>
        {remaining.length > 0 && (
          <button type="button" onClick={previewReminder} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--fc-study-primary)] px-4 text-sm font-semibold text-white">
            <Copy size={16} /> Xem trước lời nhắc riêng
          </button>
        )}
      </div>
      {remaining.length ? (
        <ol className="divide-y divide-fc-divider rounded-xl border border-fc-divider">
          {remaining.map(item => (
            <li key={item.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 text-sm">
              <div className="min-w-0 flex-1 basis-52">
                <p className="text-xs text-fc-muted">{skillLabels[item.skill].label}</p>
                <p className="font-semibold [overflow-wrap:anywhere]">{item.title}</p>
                {item.dueAt && <time dateTime={item.dueAt} className={item.overdue ? 'text-xs font-bold text-fc-error' : 'text-xs text-fc-muted'}>
                  {item.overdue ? 'Quá hạn ' : 'Hạn '}{deadline.format(new Date(item.dueAt))}
                </time>}
              </div>
              <span className="rounded-md bg-fc-workspace px-2 py-1 text-xs font-semibold">{item.reason}</span>
            </li>
          ))}
        </ol>
      ) : <p className="rounded-xl bg-fc-workspace p-4 text-sm">{assigned ? 'Không có mục cần nhắc.' : 'Chưa có bài đang mở được giao cho học sinh này.'}</p>}
      {preview && <ReminderPreview reminder={preview} onClose={() => setPreview(null)} />}
    </section>
  );
}
