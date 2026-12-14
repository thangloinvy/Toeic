import { useId, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ExamSubmitDialogProps {
  total: number;
  answered: number;
  onClose: () => void;
  onReview: () => void;
  onSubmit: () => void;
}

/** Mounted only while confirming. The native modal makes the exam inert and
 * restores focus to its opener on Escape without changing unrelated dialogs. */
export function ExamSubmitDialog({
  total, answered, onClose, onReview, onSubmit,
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
      className="m-auto w-[calc(100%-2rem)] max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/50"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="text-lg font-bold">Xác nhận nộp bài?</h2>
          <button type="button" aria-label="Đóng" onClick={onClose}
            className="grid min-h-[44px] min-w-[44px] place-items-center rounded-xl text-slate-600 hover:bg-slate-100">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        <p id={descriptionId} className="mt-2 text-sm leading-relaxed text-slate-700">
          {remaining > 0 ? (
            <>
              <strong className="block text-base text-amber-800">Còn {remaining} câu chưa làm.</strong>
              Em đã làm {answered}/{total} câu. Em có thể quay lại kiểm tra hoặc nộp bài ngay.
            </>
          ) : (
            <>Em đã hoàn thành đủ {total} câu. Bấm xác nhận để gửi kết quả về giáo viên.</>
          )}
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <button ref={safeAction} type="button" onClick={remaining > 0 ? onReview : onClose}
            className="min-h-[44px] rounded-xl border border-blue-700 bg-blue-50 px-3 py-2 text-sm font-bold text-blue-900 hover:bg-blue-100">
            {remaining > 0 ? 'Quay lại câu chưa làm' : 'Quay lại kiểm tra'}
          </button>
          <button type="button" onClick={onSubmit}
            className="min-h-[44px] rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800">
            Nộp bài ngay
          </button>
        </div>
      </div>
    </dialog>
  );
}
