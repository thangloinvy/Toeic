import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  MessageSquareHeart,
  Sparkles,
} from 'lucide-react';
import type { StudentRecord } from '../../types';
import type { StudentDiagnosticContextData } from '../../utils/studentDiagnosticReportBuilder';
import { buildWeeklyShareCard } from '../../utils/weeklyShareCardBuilder';
import {
  copyWeeklyCardImageToClipboard,
  downloadWeeklyCardPng,
  renderWeeklyShareCardToCanvas,
} from '../../utils/weeklyShareCardCanvas';

interface WeeklyProgressSharePanelProps {
  student: StudentRecord;
  contextData: StudentDiagnosticContextData;
  safeFileName: string;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const WeeklyProgressSharePanel: React.FC<WeeklyProgressSharePanelProps> = ({
  student,
  contextData,
  safeFileName,
  onNotify,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copiedImage, setCopiedImage] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);

  const card = useMemo(
    () => buildWeeklyShareCard(student, contextData),
    [student, contextData]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderWeeklyShareCardToCanvas(canvas, card);
  }, [card]);

  const handleDownloadPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas || exportingPng) return;
    setExportingPng(true);
    try {
      await downloadWeeklyCardPng(
        canvas,
        `the-tong-ket-tuan-${safeFileName || 'hoc-vien'}.png`
      );
      onNotify?.('Đã tải ảnh Thẻ Tổng kết Tuần (.PNG)!', 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể xuất ảnh PNG.',
        'error'
      );
    } finally {
      setExportingPng(false);
    }
  };

  const handleCopyImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const status = await copyWeeklyCardImageToClipboard(canvas);
      if (status === 'unsupported') {
        await downloadWeeklyCardPng(
          canvas,
          `the-tong-ket-tuan-${safeFileName || 'hoc-vien'}.png`
        );
        onNotify?.(
          'Trình duyệt chưa hỗ trợ copy ảnh trực tiếp — đã tự động tải ảnh PNG để thầy/cô gửi Zalo!',
          'info'
        );
        return;
      }
      setCopiedImage(true);
      onNotify?.(
        'Đã copy ảnh Thẻ Báo cáo vào Clipboard — nhấn Ctrl+V / Dán thẳng vào Zalo hoặc Messenger!',
        'success'
      );
      window.setTimeout(() => setCopiedImage(false), 2500);
    } catch {
      onNotify?.(
        'Trình duyệt chặn copy ảnh vào Clipboard — vui lòng dùng nút "Tải ảnh Thẻ Báo cáo (.PNG)".',
        'error'
      );
    }
  };

  const handleCopySummaryText = async () => {
    try {
      await navigator.clipboard.writeText(card.summaryMessageText);
      setCopiedText(true);
      onNotify?.('Đã copy Tin nhắn Tóm tắt Tuần — sẵn sàng gửi Zalo/Messenger!', 'success');
      window.setTimeout(() => setCopiedText(false), 2200);
    } catch {
      onNotify?.('Không thể truy cập clipboard trên trình duyệt này.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* 1-Tap Export Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] p-3.5">
        <div className="flex items-center gap-2 text-xs text-[var(--fc-ui-text)] font-semibold">
          <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" />
          <span>
            Thẻ đồ họa &amp; tin nhắn khích lệ 7 ngày qua ({card.periodLabel}) · Dành cho Học viên &amp; Phụ huynh
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyImage()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-extrabold shadow-xs"
          >
            {copiedImage ? (
              <Check className="w-3.5 h-3.5 text-fc-success" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5" />
            )}
            <span>{copiedImage ? 'Đã copy Ảnh!' : 'Copy Ảnh vào Clipboard'}</span>
          </button>

          <button
            type="button"
            disabled={exportingPng}
            onClick={() => void handleDownloadPng()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[var(--fc-study-workspace)] border border-fc-control text-fc-text text-xs font-bold disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
            <span>Tải ảnh Thẻ Báo cáo (.PNG)</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopySummaryText()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)] text-xs font-bold"
          >
            {copiedText ? (
              <Check className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedText ? 'Đã copy Tin nhắn!' : 'Copy Tin nhắn Tóm tắt'}</span>
          </button>
        </div>
      </div>

      {/* Preview Split Grid: Canvas Card + Zalo Plain-Text Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start max-h-[58vh] overflow-y-auto clean-scroll pr-1">
        <div className="lg:col-span-7 bg-fc-workspace rounded-2xl border border-[var(--fc-ui-divider)] p-3 flex justify-center">
          <canvas
            ref={canvasRef}
            className="w-full max-w-[460px] h-auto rounded-2xl shadow-md border border-[var(--fc-ui-divider)]/80 bg-white"
            aria-label={`Thẻ Tổng kết Tuần của ${student.name}`}
          />
        </div>

        <div className="lg:col-span-5 space-y-3">
          <div className="rounded-2xl bg-white border border-[var(--fc-ui-divider)] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--fc-ui-text)]">
                <MessageSquareHeart className="w-4 h-4 text-fc-error" />
                <span>Tin nhắn tóm tắt kèm theo (Zalo / Messenger)</span>
              </div>
              {!card.deltas.hasPriorWeekBaseline ? (
                <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/25 text-[10px] font-bold">
                  Tuần khởi động
                </span>
              ) : null}
            </div>
            <textarea
              readOnly
              rows={15}
              value={card.summaryMessageText}
              className="w-full p-3 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] text-xs text-fc-text leading-relaxed focus:outline-none font-sans"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
