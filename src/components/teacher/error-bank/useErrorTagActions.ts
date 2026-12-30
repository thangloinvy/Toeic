import React from 'react';
import { dataService } from '../../../services/dataService';
import { ErrorTag, StudentRecord } from '../../../types';

interface Options {
  onReloadWorkspace: (() => Promise<void>) | undefined;
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
  highConfidenceUnverifiedIds: string[];
  setBulkBusy: React.Dispatch<React.SetStateAction<boolean>>;
  activeStudent: StudentRecord | null;
}

export function useErrorTagActions({ onReloadWorkspace, onNotify, highConfidenceUnverifiedIds, setBulkBusy, activeStudent }: Options) {
  const handleVerifyItem = async (id: string) => {
    await dataService.verifyErrorBankItem(id, true);
    if (onReloadWorkspace) await onReloadWorkspace();
    onNotify?.('Đã xác nhận nhãn lỗi!');
  };

  const handleSaveItemTags = async (
    id: string,
    payload: {
      error_tags: ErrorTag[];
      primary_tag?: ErrorTag | null;
      teacher_note?: string;
    }
  ) => {
    await dataService.updateErrorBankTags(id, payload);
    if (onReloadWorkspace) await onReloadWorkspace();
    onNotify?.('Đã lưu và xác nhận nhãn lỗi giáo viên!');
  };

  const handleBulkVerifyHighConfidence = async () => {
    if (highConfidenceUnverifiedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const count = await dataService.bulkVerifyErrorBankItems(
        highConfidenceUnverifiedIds
      );
      if (onReloadWorkspace) await onReloadWorkspace();
      onNotify?.(`Đã duyệt nhanh ${count} câu có độ tin cậy cao (≥85%)!`);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể duyệt hàng loạt.',
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBackfillAutoTags = async () => {
    setBulkBusy(true);
    try {
      const count = await dataService.backfillAutoTagsForStudent(
        activeStudent?.id
      );
      if (onReloadWorkspace) await onReloadWorkspace();
      onNotify?.(
        count > 0
          ? `Đã tự động gắn nhãn cho ${count} câu lỗi của ${activeStudent?.name ?? 'học sinh'}.`
          : 'Tất cả câu lỗi hiện có đều đã được duyệt hoặc gắn nhãn đầy đủ.'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể tự động gắn nhãn câu cũ.',
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleReanalyzeListeningScript = async () => {
    setBulkBusy(true);
    try {
      const count = await dataService.reanalyzeListeningErrorsFromScript({
        studentId: activeStudent?.id,
        includeLowConfidenceVerified: true,
        forceUpgradeEngineV2: true,
      });
      if (onReloadWorkspace) await onReloadWorkspace();
      onNotify?.(
        count > 0
          ? `Đã chẩn đoán lại ${count} câu Listening bằng Engine Ngữ dụng học đa tầng v2!`
          : 'Không có câu lỗi Listening nào cần chẩn đoán lại.'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể phân tích lại lỗi Listening.',
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  return { handleBulkVerifyHighConfidence, handleReanalyzeListeningScript, handleBackfillAutoTags,
    handleVerifyItem, handleSaveItemTags };
}
