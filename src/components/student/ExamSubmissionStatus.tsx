// Lucian UX/UI Prompt #091 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#091
import { AlertCircle, Check, Clock, Download, RefreshCw } from 'lucide-react';
import './exam-submission-status.css';

type Status = 'saving' | 'saved' | 'unsaved' | 'sending' | 'queued' | 'failed';

interface ExamSubmissionStatusProps {
  savedLocally: boolean;
  memoryOnly: boolean;
  sending: boolean;
  retrying: boolean;
  queued: boolean;
  failed: boolean;
  onRetry: () => void;
  onBackup: () => void;
}

const headings: Record<Status, string> = {
  saving: 'Đang lưu trên máy…',
  saved: 'Đã lưu trên máy',
  unsaved: 'Chưa thể lưu bài trên thiết bị.',
  sending: 'Đang gửi bài…',
  queued: 'Chưa nộp · Chờ đồng bộ',
  failed: 'Không thể nộp bài',
};

export function ExamSubmissionStatus({
  savedLocally, memoryOnly, sending, retrying, queued, failed, onRetry, onBackup,
}: ExamSubmissionStatusProps) {
  const state: Status = sending ? 'sending'
    : failed ? 'failed'
    : queued ? 'queued'
    : memoryOnly ? 'unsaved'
    : savedLocally ? 'saved'
    : 'saving';

  const note = memoryOnly
    ? 'Bài chỉ còn trong tab này. Hãy giữ tab mở và tải bản sao.'
    : state === 'sending' ? 'Đang chờ máy chủ xác nhận.'
    : state === 'queued' ? 'Sẽ thử gửi lại khi có kết nối.'
    : state === 'failed' ? 'Chưa nộp. Em có thể thử nộp lại.'
    : 'Bản nháp · Chưa nộp';

  const important = state !== 'saving' && state !== 'saved';

  return (
    <div
      className="ux exam-queue-status"
      data-state={state}
      data-testid="exam-submission-status"
      {...(queued ? { 'data-sync-pending': true } : {})}
    >
      <div className="exam-queue-banner">
        <span className="exam-queue-icon" aria-hidden="true">
          {state === 'queued' ? (
            <svg viewBox="0 0 24 24" className="exam-queue-signal">
              <path className="exam-queue-signal-arc" d="M2.8 9.2a13.2 13.2 0 0 1 18.4 0" />
              <path className="exam-queue-signal-arc" d="M5.7 12.4a9 9 0 0 1 12.6 0" />
              <path className="exam-queue-signal-arc" d="M8.6 15.6a4.8 4.8 0 0 1 6.8 0" />
              <circle cx="12" cy="19" r="1.3" fill="currentColor" stroke="none" />
              <path d="M4.5 3.5l15 17" />
            </svg>
          ) : state === 'saved' ? <Check />
            : state === 'unsaved' || state === 'failed' ? <AlertCircle />
            : state === 'sending' ? <RefreshCw />
            : <Clock />}
        </span>
        <div className="exam-queue-text">
          <strong>{headings[state]}</strong>
          <small>{note}</small>
        </div>
        {(queued || memoryOnly) && (
          <div className="exam-queue-actions">
            {queued && (
              <button type="button" className="atelier-button" onClick={onRetry} disabled={sending || retrying}>
                <RefreshCw size={15} aria-hidden="true" />
                Thử nộp lại ngay
              </button>
            )}
            <button type="button" data-variant="ghost" className="atelier-button" onClick={onBackup}>
              <Download size={15} aria-hidden="true" />
              {memoryOnly ? 'Tải bản sao bài làm ngay (.json)' : 'Tải file sao lưu bài làm .json'}
            </button>
          </div>
        )}
      </div>
      {/* Saving and saved may alternate on every edit. Announce only workflow milestones and recovery. */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {important ? headings[state].replace(/[.…]$/, '') + '. ' + note : ''}
      </div>
    </div>
  );
}
