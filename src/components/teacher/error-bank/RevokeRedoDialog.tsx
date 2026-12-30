import React from 'react';
import { ErrorRedoTaskRecord } from '../../../types';
import { ConfirmModal } from '../../ui/ConfirmModal';
import { errorRedoService } from '../../../services/modules/errorRedoService';
import { listeningRedoService } from '../../../services/modules/listeningRedoService';

interface RevokeRedoDialogProps {
  revokeRedoTarget: { id: string; kind: "targeted_redo" | "listening_redo"; title: string; itemCount: number; } | null;
  revokingRedo: boolean;
  setRevokingRedo: React.Dispatch<React.SetStateAction<boolean>>;
  setDeletedListeningRedoIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setDeletedErrorRedoIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setFetchedErrorRedos: React.Dispatch<React.SetStateAction<ErrorRedoTaskRecord[]>>;
  activeRedoTaskFilterId: string | null;
  setActiveRedoTaskFilterId: React.Dispatch<React.SetStateAction<string | null>>;
  setRevokeRedoTarget: React.Dispatch<React.SetStateAction<{ id: string; kind: "targeted_redo" | "listening_redo"; title: string; itemCount: number; } | null>>;
  onRefreshModules: (() => void) | undefined;
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
}

export function RevokeRedoDialog({ revokeRedoTarget, revokingRedo, setRevokingRedo, setDeletedListeningRedoIds,
  setDeletedErrorRedoIds, setFetchedErrorRedos, activeRedoTaskFilterId, setActiveRedoTaskFilterId,
  setRevokeRedoTarget, onRefreshModules, onNotify }: RevokeRedoDialogProps) {
  return (
    <ConfirmModal
      open={Boolean(revokeRedoTarget)}
      title="Thu hồi phiếu làm lại câu sai?"
      message={
        revokeRedoTarget
          ? `Phiếu "${revokeRedoTarget.title}" (${revokeRedoTarget.itemCount} câu) sẽ bị xóa. Các câu sai bên trong sẽ quay lại trạng thái "Chưa giao" để bạn giao lại khi cần.`
          : ''
      }
      confirmLabel={revokingRedo ? 'Đang thu hồi...' : 'Thu hồi phiếu'}
      onConfirm={async () => {
        if (!revokeRedoTarget) return;
        setRevokingRedo(true);
        try {
          if (revokeRedoTarget.kind === 'listening_redo') {
            await listeningRedoService.deleteTask(revokeRedoTarget.id);
            setDeletedListeningRedoIds((prev) => ({ ...prev, [revokeRedoTarget.id]: true }));
          } else {
            await errorRedoService.deleteTask(revokeRedoTarget.id);
            setDeletedErrorRedoIds((prev) => ({ ...prev, [revokeRedoTarget.id]: true }));
            setFetchedErrorRedos((prev) => prev.filter((r) => r.id !== revokeRedoTarget.id));
          }
          if (activeRedoTaskFilterId === revokeRedoTarget.id) {
            setActiveRedoTaskFilterId(null);
          }
          setRevokeRedoTarget(null);
          onRefreshModules?.();
          onNotify?.('Đã thu hồi phiếu — các câu sai đã quay lại đầu danh sách "Chưa giao".', 'info');
        } catch (err) {
          onNotify?.(
            err instanceof Error ? err.message : 'Không thể thu hồi phiếu làm lại.',
            'error'
          );
        } finally {
          setRevokingRedo(false);
        }
      }}
      onCancel={() => {
        if (!revokingRedo) setRevokeRedoTarget(null);
      }}
    />
  );
}
