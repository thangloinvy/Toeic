import type { ReactNode } from 'react';
import { BookOpen, Check, ChevronRight } from 'lucide-react';
import './referenceTimeline.css';

export interface ReaderControls {
  book: string;
  contents?: ReactNode;
  preview?: boolean;
  font: 'sm' | 'md' | 'lg';
  onFont: (size: ReaderControls['font']) => void;
  onBack: () => void;
  read: boolean;
  saving: boolean;
  onRead: () => void;
  onNext?: () => void;
  onLookup?: (word: string, example: string) => void;
  toast?: string | null;
}

export function ReferenceToolbar({ book, contents, preview, onBack, shortTitle, english, children }:
  Pick<ReaderControls, 'book' | 'contents' | 'preview' | 'onBack'> & {
    shortTitle?: string; english?: boolean; children: ReactNode;
  }) {
  return <header className="ref-toolbar">
    <button type="button" className="ref-back" aria-label={preview ? 'Đóng xem trước' : 'Quay về Tủ sách Đọc mở rộng'}
      data-testid="reading-back-to-shelf-btn" onClick={onBack}>
      <BookOpen aria-hidden /><span>{english ? 'Extensive reading' : 'Đọc mở rộng'}</span>
    </button>
    <ChevronRight size={16} aria-hidden className="ref-wide" />
    <div className="ref-book"><span className="ref-wide">{book}</span>
      <span className="ref-small">{shortTitle || book}</span></div>
    {contents}
    {children}
  </header>;
}

export function ReferenceProgress({ read, onNext, saving, onRead, english }:
  Pick<ReaderControls, 'read' | 'onNext' | 'saving' | 'onRead'> & { english?: boolean }) {
  return <div className="ref-progress" aria-live="polite">
    {read ? <><span><Check size={16} aria-hidden />{english ? 'Read' : 'Đã đọc xong'}</span>
      {onNext && <button type="button" className="ref-done" onClick={onNext}>{english ? 'Continue' : 'Tiếp tục'}</button>}</>
      : <button type="button" className="ref-done" disabled={saving} onClick={onRead}>
        {saving ? (english ? 'Saving…' : 'Đang lưu…') : (english ? 'Mark as read' : 'Đánh dấu đã đọc')}
      </button>}
  </div>;
}
