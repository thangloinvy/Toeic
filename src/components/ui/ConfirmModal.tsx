import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  variant = 'danger',
  onConfirm,
  onCancel,
}) => {
  return (
    <Modal open={open} onClose={onCancel} title={title} maxWidthClass="max-w-md">
      <div className="flex items-start gap-3">
        <div
          className={`p-2.5 rounded-xl shrink-0 ${
            variant === 'danger' ? 'bg-fc-error-bg text-fc-error' : 'bg-fc-selected text-fc-primary'
          }`}
        >
          <AlertTriangle className="w-5 h-5" />
        </div>
        <p className="text-sm text-fc-muted leading-relaxed pt-1">{message}</p>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2.5 mt-6">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 px-4 py-2 text-sm font-medium text-fc-text bg-white border border-fc-divider rounded-xl hover:bg-fc-workspace transition-colors"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`min-h-11 px-4 py-2 text-sm font-medium text-white rounded-xl transition-colors ${
            variant === 'danger'
              ? 'bg-fc-error hover:bg-fc-error'
              : 'bg-fc-primary hover:bg-fc-hover'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
};
