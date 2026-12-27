import { useState } from 'react';
import { Modal } from '../ui/Modal';

export interface Reminder {
  scope: string;
  recipients: number;
  tasks: number;
  text: string;
}

export function ReminderPreview({reminder, onClose}: {reminder: Reminder; onClose: () => void}) {
  const [state, setState] = useState<'ready' | 'copying' | 'copied' | 'failed'>('ready');
  const copy = async () => {
    setState('copying');
    try {
      await navigator.clipboard.writeText(reminder.text);
      setState('copied');
    } catch {
      setState('failed');
    }
  };
  return (
    <Modal open title="Xem trước lời nhắc" onClose={onClose} maxWidthClass="max-w-xl">
      <div className="space-y-3 text-sm">
        <p className="font-semibold break-words">{reminder.scope}</p>
        <p>{reminder.recipients} học sinh · {reminder.tasks} mục cần nhắc</p>
        <textarea readOnly aria-label="Nội dung lời nhắc" className="h-64 max-h-[42vh] w-full rounded-lg border border-fc-divider p-3"
          value={reminder.text} onFocus={event => event.target.select()} />
        {state === 'failed' && <p role="alert">Không thể sao chép tự động. Hãy chọn và sao chép nội dung ở trên.</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <p role="status" className="mr-auto text-xs">{state === 'copied' ? 'Đã sao chép. Chưa gửi tin nhắn.' : 'Chưa gửi tin nhắn.'}</p>
          <button type="button" className="fc-button min-h-11 px-3" onClick={onClose}>Đóng</button>
          <button type="button" className="fc-button min-h-11 px-3" data-variant="primary"
            disabled={state === 'copying'} onClick={copy}>Sao chép</button>
        </div>
      </div>
    </Modal>
  );
}
