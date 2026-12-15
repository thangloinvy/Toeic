import { useId, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ExamSubmitDialogProps {
  total: number;
  answered: number;
  localStatus: 'memory-only' | 'saved' | 'saving';
  onClose: () => void;
  onReview: () => void;
  onSubmit: () => void;
}

/** Mounted only while confirming. The native modal makes the exam inert and
 * restores focus to its opener on Escape without changing unrelated dialogs. */
export function ExamSubmitDialog({
  total, answered, localStatus, onClose, onReview, onSubmit,
}: ExamSubmitDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const safeAction = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const remaining = total - answered;

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    safeAction.current?.focus();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="atelier-dialog m-auto w-[calc(100%-2rem)] max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain p-0"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="atelier-heading">Xác nhận nộp bài?</h2>
          <button type="button" aria-label="Đóng" onClick={onClose}
            data-variant="ghost" className="atelier-button grid min-w-[44px] place-items-center">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        <div id={descriptionId} className="mt-2 space-y-2 text-sm leading-relaxed text-[var(--atelier-muted)]">
          {remaining > 0 ? (
            <>
              <strong className="atelier-dialog-question block">Còn {remaining} câu chưa làm.</strong>
              Em đã làm {answered}/{total} câu. Em có thể quay lại kiểm tra hoặc nộp bài ngay.
            </>
          ) : (
            <>Em đã hoàn thành đủ {total} câu. Bấm xác nhận để gửi kết quả về giáo viên.</>
          )}
          <p>
            {localStatus === 'memory-only' ? 'Bản nháp chỉ còn trong tab này. '
              : localStatus === 'saved' ? 'Đã lưu bản nháp trên máy. '
              : 'Đang lưu bản nháp trên máy. '}
            Bài chỉ được tính là đã nộp khi có xác nhận.
          </p>
        </div>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <button ref={safeAction} type="button" onClick={remaining > 0 ? onReview : onClose}
            className="atelier-button px-3 py-2 text-sm">
            {remaining > 0 ? 'Quay lại câu chưa làm' : 'Quay lại kiểm tra'}
          </button>
          <button type="button" onClick={onSubmit}
            data-variant="success" className="atelier-button px-4 py-2 text-sm">
            Nộp bài ngay
          </button>
        </div>
      </div>
    </dialog>
  );
}
