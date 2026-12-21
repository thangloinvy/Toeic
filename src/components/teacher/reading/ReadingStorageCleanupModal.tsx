import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { dataService } from '../../../services/dataService';
import type { ReadingStorageScanResult } from '../../../services/domains/readingStorageHelper';

interface ReadingStorageCleanupModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function formatBytesReadable(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ReadingStorageCleanupModal: React.FC<
  ReadingStorageCleanupModalProps
> = ({ open, onClose, onNotify }) => {
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [scanResult, setScanResult] = useState<ReadingStorageScanResult | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runScan = useCallback(async () => {
    setScanning(true);
    setErrorMsg(null);
    try {
      const res = await dataService.scanOrphanReadingMedia();
      setScanResult(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể quét danh sách file trên Supabase Storage.'
      );
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setScanResult(null);
      setErrorMsg(null);
      return;
    }
    void runScan();
  }, [open, runScan]);

  const handleCleanup = async () => {
    if (!scanResult || scanResult.orphanFiles.length === 0 || cleaning) return;
    setCleaning(true);
    setErrorMsg(null);
    try {
      const res = await dataService.cleanupOrphanReadingMedia(
        scanResult.orphanFiles
      );
      onNotify(
        res.deletedCount > 0
          ? `Đã xóa sạch ${res.deletedCount} ảnh mồ côi trên Supabase Storage (giải phóng ${formatBytesReadable(res.deletedBytes)})!`
          : 'Không có ảnh mồ côi nào cần xóa thêm.',
        res.deletedCount > 0 ? 'success' : 'info'
      );
      await runScan();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể xóa ảnh trên Supabase Storage.';
      setErrorMsg(msg);
      onNotify(msg, 'error');
    } finally {
      setCleaning(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="🧹 Dọn ảnh thừa / mồ côi trên Supabase Storage"
      subtitle="Quét bucket reading-media để xóa ảnh từ sách/chương đã xóa hoặc ảnh cũ đã thay thế trước đây"
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="p-3.5 rounded-xl bg-[var(--fc-study-success-bg)]/70 border border-[var(--fc-study-success)]/25 flex items-start gap-2.5 text-xs text-[var(--fc-study-success-ink)]">
          <ShieldCheck className="w-4 h-4 text-[var(--fc-study-success-ink)] shrink-0 mt-0.5" />
          <p>
            Hệ thống <b>chỉ xóa</b> các file không còn được dùng trong bất kỳ{' '}
            <code>cover_url</code> hay <code>content_markdown</code> nào của các
            sách đang tồn tại (kể cả sách Bản nháp). Từ nay mọi thao tác xóa sách,
            xóa chương hoặc đổi ảnh đều tự động xóa kèm file cũ trên Storage.
          </p>
        </div>

        {scanning ? (
          <div className="p-10 text-center space-y-2 text-xs text-fc-muted">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--fc-study-primary)] mx-auto" />
            <p className="font-semibold">
              Đang quét toàn bộ thư mục trên bucket <code>reading-media</code>...
            </p>
          </div>
        ) : errorMsg ? (
          <div className="p-4 rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-xs text-[var(--fc-study-error)] space-y-2">
            <div className="font-bold">Lỗi khi quét Storage:</div>
            <p>{errorMsg}</p>
          </div>
        ) : scanResult ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                <div className="text-[11px] font-semibold text-fc-muted">
                  Tổng file trên Storage
                </div>
                <div className="text-base font-extrabold text-[var(--fc-ui-text)] mt-0.5">
                  {scanResult.totalFiles} ảnh ({formatBytesReadable(scanResult.totalBytes)})
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--fc-study-success-bg)]/60 border border-[var(--fc-study-success)]/25">
                <div className="text-[11px] font-semibold text-[var(--fc-study-success-ink)]">
                  Đang sử dụng (Được bảo vệ)
                </div>
                <div className="text-base font-extrabold text-[var(--fc-study-success-ink)] mt-0.5">
                  {scanResult.activeFiles} ảnh
                </div>
              </div>
              <div
                className={`p-3 rounded-xl border ${
                  scanResult.orphanFiles.length > 0
                    ? 'bg-[var(--fc-study-error-bg)]/70 border-[var(--fc-study-error)]/25'
                    : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)]'
                }`}
              >
                <div
                  className={`text-[11px] font-semibold ${
                    scanResult.orphanFiles.length > 0
                      ? 'text-[var(--fc-study-error)]'
                      : 'text-fc-muted'
                  }`}
                >
                  Ảnh mồ côi có thể xóa
                </div>
                <div
                  className={`text-base font-extrabold mt-0.5 ${
                    scanResult.orphanFiles.length > 0
                      ? 'text-[var(--fc-study-error)]'
                      : 'text-fc-text'
                  }`}
                >
                  {scanResult.orphanFiles.length} ảnh (
                  {formatBytesReadable(scanResult.orphanBytes)})
                </div>
              </div>
            </div>

            {scanResult.orphanFiles.length === 0 ? (
              <div className="p-6 rounded-2xl bg-[var(--fc-study-success-bg)]/50 border border-[var(--fc-study-success)]/25 text-center space-y-1.5">
                <CheckCircle2 className="w-7 h-7 text-[var(--fc-study-success)] mx-auto" />
                <div className="text-sm font-extrabold text-[var(--fc-study-success-ink)]">
                  Supabase Storage đã sạch sẽ — không có ảnh mồ côi nào!
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-[var(--fc-study-workspace)] border-b border-[var(--fc-ui-divider)] flex items-center justify-between text-xs font-extrabold text-fc-text">
                  <span className="inline-flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-[var(--fc-study-error)]" />
                    <span>
                      Danh sách {scanResult.orphanFiles.length} ảnh không còn sách
                      nào sử dụng
                    </span>
                  </span>
                </div>
                <div className="max-h-60 overflow-y-auto divide-y divide-fc-divider clean-scroll text-xs">
                  {scanResult.orphanFiles.map((file) => (
                    <div
                      key={file.path}
                      className="px-3.5 py-2 flex items-center justify-between gap-3"
                    >
                      <span className="font-mono text-[11px] text-fc-text truncate">
                        {file.path}
                      </span>
                      <span className="text-[11px] font-semibold text-fc-muted shrink-0 tabular-nums">
                        {formatBytesReadable(file.sizeBytes)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--fc-ui-divider)]">
          <button
            type="button"
            disabled={scanning || cleaning}
            onClick={() => void runScan()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-fc-control bg-white hover:bg-[var(--fc-study-workspace)] text-xs font-bold text-fc-text disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>Quét lại Storage</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={cleaning}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-fc-control text-xs font-bold text-fc-text hover:bg-[var(--fc-study-workspace)]"
            >
              Đóng
            </button>
            {scanResult && scanResult.orphanFiles.length > 0 ? (
              <button
                type="button"
                disabled={cleaning || scanning}
                onClick={() => void handleCleanup()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-error)] hover:opacity-90 text-xs font-bold text-white disabled:opacity-50"
              >
                {cleaning ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>
                  {cleaning
                    ? 'Đang xóa ảnh mồ côi...'
                    : `Xóa sạch ${scanResult.orphanFiles.length} ảnh mồ côi`}
                </span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </Modal>
  );
};
