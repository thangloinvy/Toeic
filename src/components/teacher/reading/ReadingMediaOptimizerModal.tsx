import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ImageDown,
  Link2,
  Loader2,
  Rocket,
  Sparkles,
} from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { dataService } from '../../../services/dataService';
import {
  GitHubReleaseNotConfiguredError,
  githubReleaseMediaService,
} from '../../../services/modules/githubReleaseMediaService';
import type { ReadingBookRecord, ReadingSectionRecord } from '../../../types/reading';
import {
  collectBookBase64Images,
  compressDataUrlToWebp,
  createStoredZipBlob,
  replaceBase64ImagesWithUrls,
  slugifyBookKey,
} from '../../../utils/readingBase64MediaOptimizer';

interface ReadingMediaOptimizerModalProps {
  open: boolean;
  onClose: () => void;
  book: ReadingBookRecord;
  sections: ReadingSectionRecord[];
  onNotify: (kind: 'success' | 'error' | 'info', msg: string) => void;
  onOptimized: () => Promise<void>;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ReadingMediaOptimizerModal: React.FC<ReadingMediaOptimizerModalProps> = ({
  open,
  onClose,
  book,
  sections,
  onNotify,
  onOptimized,
}) => {
  const occurrences = useMemo(
    () => collectBookBase64Images(book.title, sections),
    [book.title, sections]
  );
  const totalBytes = useMemo(
    () => occurrences.reduce((sum, o) => sum + o.approxBytes, 0),
    [occurrences]
  );
  const bookSlug = useMemo(() => slugifyBookKey(book.title), [book.title]);

  const [releaseTag, setReleaseTag] = useState('');
  const [manualReleaseUrl, setManualReleaseUrl] = useState('');
  const [busyMode, setBusyMode] = useState<'auto' | 'zip' | 'replace' | null>(null);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [notConfiguredHint, setNotConfiguredHint] = useState<string | null>(null);
  const [zipSummary, setZipSummary] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setReleaseTag(`reading-${bookSlug}`);
    setManualReleaseUrl('');
    setBusyMode(null);
    setProgressText(null);
    setNotConfiguredHint(null);
    setZipSummary(null);
  }, [open, bookSlug]);

  const applyUrlMapToSections = async (urlByDataUrl: Map<string, string>): Promise<number> => {
    let updatedSections = 0;
    for (const sec of sections) {
      const oldMd = sec.content_markdown ?? '';
      if (!oldMd) continue;
      const newMd = replaceBase64ImagesWithUrls(oldMd, urlByDataUrl);
      if (newMd !== oldMd) {
        await dataService.upsertReadingSection({
          ...sec,
          content_markdown: newMd,
        });
        updatedSections += 1;
      }
    }
    return updatedSections;
  };

  const handleAutoUploadAndReplace = async () => {
    if (occurrences.length === 0) return;
    const cleanTag = releaseTag.trim() || `reading-${bookSlug}`;
    setBusyMode('auto');
    setNotConfiguredHint(null);
    setProgressText(`Đang chuẩn bị nén ${occurrences.length} ảnh sang WebP...`);

    try {
      const urlByDataUrl = new Map<string, string>();
      let totalWebpBytes = 0;

      for (let i = 0; i < occurrences.length; i++) {
        const occ = occurrences[i];
        setProgressText(
          `Đang nén & upload ảnh ${i + 1}/${occurrences.length}: ${occ.suggestedFileName}...`
        );
        const compressed = await compressDataUrlToWebp(occ.dataUrl, {
          maxWidth: occ.isCharacterSection ? 1200 : 900,
          quality: 0.82,
        });
        totalWebpBytes += compressed.bytes.byteLength;

        const uploaded = await githubReleaseMediaService.uploadWebpAsset({
          tag: cleanTag,
          fileName: occ.suggestedFileName,
          base64Data: compressed.base64,
        });
        urlByDataUrl.set(occ.dataUrl, uploaded.downloadUrl);
      }

      setProgressText('Đang cập nhật URL ảnh mới vào từng chương trong Database...');
      const updatedCount = await applyUrlMapToSections(urlByDataUrl);
      await onOptimized();

      onNotify(
        'success',
        `Đã tối ưu ${occurrences.length} ảnh (${formatMb(totalBytes)} → ${formatMb(
          totalWebpBytes
        )} WebP) và cập nhật ${updatedCount} chương!`
      );
      onClose();
    } catch (err) {
      if (err instanceof GitHubReleaseNotConfiguredError) {
        setNotConfiguredHint(err.message);
        onNotify('info', 'Chưa bật Auto-Upload Secret — hãy dùng Cách B (Tải gói ZIP WebP) bên dưới.');
      } else {
        onNotify('error', err instanceof Error ? err.message : 'Lỗi tối ưu & upload ảnh.');
      }
    } finally {
      setBusyMode(null);
      setProgressText(null);
    }
  };

  const handleDownloadWebpZip = async () => {
    if (occurrences.length === 0) return;
    setBusyMode('zip');
    setZipSummary(null);
    try {
      const entries: Array<{ name: string; bytes: Uint8Array }> = [];
      let totalWebpBytes = 0;

      for (let i = 0; i < occurrences.length; i++) {
        const occ = occurrences[i];
        setProgressText(`Đang nén WebP ảnh ${i + 1}/${occurrences.length}...`);
        const compressed = await compressDataUrlToWebp(occ.dataUrl, {
          maxWidth: occ.isCharacterSection ? 1200 : 900,
          quality: 0.82,
        });
        totalWebpBytes += compressed.bytes.byteLength;
        entries.push({
          name: occ.suggestedFileName,
          bytes: compressed.bytes,
        });
      }

      const zipBlob = createStoredZipBlob(entries);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${bookSlug}-webp.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      const summary = `Đã tải ${entries.length} ảnh WebP (${formatMb(totalBytes)} → ${formatMb(
        totalWebpBytes
      )}). Hãy giải nén và kéo các file .webp này vào một GitHub Release rồi dán link vào Bước 2.`;
      setZipSummary(summary);
      onNotify('success', `Đã xuất gói ${bookSlug}-webp.zip (${entries.length} ảnh WebP).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi nén gói WebP ZIP.');
    } finally {
      setBusyMode(null);
      setProgressText(null);
    }
  };

  const handleReplaceFromManualRelease = async () => {
    if (occurrences.length === 0) return;
    const cleanInput = manualReleaseUrl.trim();
    if (!cleanInput) {
      onNotify('error', 'Vui lòng dán link GitHub Release (ví dụ .../releases/tag/robin-hood).');
      return;
    }

    setBusyMode('replace');
    setProgressText('Đang ánh xạ tên file WebP sang URL GitHub Release...');
    try {
      const fileUrlMap = await githubReleaseMediaService.buildGitHubReleaseAssetUrlMap(
        cleanInput,
        occurrences.map((o) => o.suggestedFileName)
      );
      const urlByDataUrl = new Map<string, string>();
      for (const occ of occurrences) {
        const mapped = fileUrlMap.get(occ.suggestedFileName);
        if (mapped) {
          urlByDataUrl.set(occ.dataUrl, mapped);
        }
      }

      const updatedCount = await applyUrlMapToSections(urlByDataUrl);
      await onOptimized();
      onNotify(
        'success',
        `Đã thay thế ${urlByDataUrl.size} ảnh Base64 bằng link WebP trên ${updatedCount} chương!`
      );
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể thay thế URL ảnh.');
    } finally {
      setBusyMode(null);
      setProgressText(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tối ưu ảnh Base64 → WebP nhẹ"
      subtitle={`Sách: ${book.title}`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Scan Summary */}
        {occurrences.length === 0 ? (
          <div className="rounded-2xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)] p-5 flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-[var(--fc-study-success)] shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-bold text-[var(--fc-study-success-ink)]">
                Tuyệt vời! Sách này không còn ảnh Base64 nào chưa tối ưu.
              </h4>
              <p className="text-xs text-[var(--fc-study-success-ink)] mt-1">
                Toàn bộ ảnh minh họa đang dùng link nhẹ ngoài DB, giúp học sinh tải chương tức thì.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)] p-4 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <ImageDown className="w-5 h-5 text-[var(--fc-study-pending)] shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-bold text-[var(--fc-study-pending)]">
                    Phát hiện {occurrences.length} ảnh Base64 (~{formatMb(totalBytes)}) nhúng trong sách
                  </div>
                  <div className="text-xs text-[var(--fc-study-pending)] mt-1">
                    Nén sang <code className="font-mono">.webp</code> (1200px cho giới thiệu nhân vật, 900px cho chương truyện) giúp giảm ~80–90% dung lượng DB và tăng tốc tải trang.
                  </div>
                </div>
              </div>
            </div>

            {progressText && (
              <div className="flex items-center gap-2 rounded-xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] px-3.5 py-2.5 text-xs font-bold text-[var(--fc-study-primary)]">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>{progressText}</span>
              </div>
            )}

            {notConfiguredHint && (
              <div className="rounded-xl border border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)] px-3.5 py-2.5 text-xs text-[var(--fc-study-pending)] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Chưa bật Auto-Upload 1 chạm:</span> {notConfiguredHint}{' '}
                  Bạn có thể cấu hình <code className="font-mono">GITHUB_TOKEN</code> &{' '}
                  <code className="font-mono">GITHUB_MEDIA_REPO</code> trong Supabase Edge Function Secrets, hoặc dùng ngay <strong>Cách B (0 Token)</strong> bên dưới.
                </div>
              </div>
            )}

            {/* Mode A: 1-Click Edge Function Upload */}
            <div className="rounded-2xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/40 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--fc-ui-text)] uppercase tracking-wide">
                  <Rocket className="w-4 h-4 text-[var(--fc-study-primary)]" />
                  <span>Cách A • Tự động 1 chạm (Edge Function → GitHub Release)</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-fc-selected text-[var(--fc-study-primary)] text-[10px] font-bold">
                  Nhanh nhất
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={releaseTag}
                  onChange={(e) => setReleaseTag(e.target.value)}
                  placeholder={`reading-${bookSlug}`}
                  className="flex-1 rounded-xl border border-fc-control bg-white px-3 py-2 text-xs font-mono text-[var(--fc-ui-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                />
                <button
                  type="button"
                  onClick={() => void handleAutoUploadAndReplace()}
                  disabled={busyMode !== null}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-xs font-bold text-white disabled:opacity-50"
                >
                  {busyMode === 'auto' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>Nén WebP & Đẩy lên GitHub Release</span>
                </button>
              </div>
            </div>

            {/* Mode B: Zero-Token ZIP Download + Manual Release Link */}
            <div className="rounded-2xl border border-[var(--fc-ui-divider)] bg-white p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-fc-text uppercase tracking-wide">
                <Download className="w-4 h-4 text-[var(--fc-study-success)]" />
                <span>Cách B • Thủ công 0 Token (Tải ZIP WebP → Dán link Release)</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadWebpZip()}
                  disabled={busyMode !== null}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-success-bg)] hover:bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 text-xs font-bold text-[var(--fc-study-success-ink)] disabled:opacity-50"
                >
                  {busyMode === 'zip' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>1. Nén WebP & Tải gói .zip</span>
                </button>
                <span className="text-[11px] text-fc-muted">
                  Xuất sẵn {occurrences.length} file <code className="font-mono">.webp</code> đặt tên chuẩn.
                </span>
              </div>

              {zipSummary && (
                <div className="rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 px-3 py-2 text-xs text-[var(--fc-study-success-ink)]">
                  {zipSummary}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <div className="relative flex-1">
                  <Link2 className="w-4 h-4 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={manualReleaseUrl}
                    onChange={(e) => setManualReleaseUrl(e.target.value)}
                    placeholder={`https://github.com/owner/repo/releases/tag/reading-${bookSlug}`}
                    className="w-full rounded-xl border border-fc-control pl-9 pr-3 py-2 text-xs text-[var(--fc-ui-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleReplaceFromManualRelease()}
                  disabled={busyMode !== null}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-fc-rail hover:bg-fc-rail-hover text-xs font-bold text-white disabled:opacity-50"
                >
                  {busyMode === 'replace' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : null}
                  <span>2. Thay thế URL ảnh vào sách</span>
                </button>
              </div>
            </div>
          </>
        )}

        <div className="flex justify-end pt-2 border-t border-[var(--fc-ui-divider)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-fc-control text-xs font-bold text-fc-text hover:bg-[var(--fc-study-workspace)]"
          >
            Đóng
          </button>
        </div>
      </div>
    </Modal>
  );
};
