import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div aria-live="polite" className="fixed bottom-20 right-3 z-50 flex flex-col gap-2 w-[calc(100%-1.5rem)] max-w-sm pointer-events-none sm:bottom-5 sm:right-5">
      {toasts.map((toast) => {
        const styles =
          toast.type === 'success'
            ? 'bg-fc-success-bg border-fc-success/30 text-fc-success-ink'
            : toast.type === 'error'
              ? 'bg-fc-error-bg border-fc-error/30 text-fc-error'
              : 'bg-fc-rail border-fc-rail text-white';

        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error'
              ? AlertCircle
              : Info;

        const iconColor =
          toast.type === 'success'
            ? 'text-fc-success'
            : toast.type === 'error'
              ? 'text-fc-error'
              : 'text-fc-selected-border';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-xl border shadow-lg transition-all ${styles}`}
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
            <p className="text-sm font-medium leading-snug flex-1 min-w-0 [overflow-wrap:anywhere]">{toast.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="relative opacity-60 hover:opacity-100 p-0.5 rounded before:absolute before:-inset-[13px]"
              aria-label="Đóng thông báo"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
