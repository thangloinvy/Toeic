import React from 'react';
import { Eye, HardDrive, MoreHorizontal, Plus, RotateCcw, Send, Sparkles, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ReadingBookRecord } from '../../types';
import { buildStudentHubLink } from '../../utils/routing';

interface TeacherReadingToolbarProps {
  worksheetId: string | null | undefined;
  onBackToAssignments: (() => void) | undefined;
  worksheet: ReadingBookRecord | null;
  setWorksheetPreviewOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setWorksheetDeliveryOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSubTab: React.Dispatch<React.SetStateAction<"tracker" | "editor">>;
  subTab: "tracker" | "editor";
  setUnpublishConfirmOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setDeleteBookTarget: React.Dispatch<React.SetStateAction<ReadingBookRecord | null>>;
  setSmartImportInitMode: React.Dispatch<React.SetStateAction<"new_book" | "append_book">>;
  setSmartImportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  openCreateBookModal: () => void;
  selectedBook: ReadingBookRecord | null;
  setStorageCleanupOpen: React.Dispatch<React.SetStateAction<boolean>>;
  hasEllisIsland: boolean;
  seeding: boolean;
  handleSeedEllisIsland: () => Promise<void>;
}

export function TeacherReadingToolbar({ worksheetId, onBackToAssignments, worksheet, setWorksheetPreviewOpen, setWorksheetDeliveryOpen,
  setSubTab, subTab, setUnpublishConfirmOpen, setDeleteBookTarget, setSmartImportInitMode,
  setSmartImportOpen, openCreateBookModal, selectedBook, setStorageCleanupOpen, hasEllisIsland,
  seeding, handleSeedEllisIsland }: TeacherReadingToolbarProps) {
  return (
    <>
      {worksheetId ? (
        <header
          className="sticky top-14 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)]/95 px-1 py-2.5 backdrop-blur-sm"
          data-testid="seamless-worksheet-header"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={onBackToAssignments}
              className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
            >
              ← <span className="hidden sm:inline">Phiếu bài tập</span>
            </button>
            <span className="text-[var(--fc-ui-divider)]" aria-hidden="true">/</span>
            <h1 className="truncate text-base sm:text-lg font-bold text-[var(--fc-ui-text)]">
              {worksheet?.title ?? 'Không tìm thấy phiếu'}
            </h1>
            {worksheet ? (
              <span
                className={`hidden sm:inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  worksheet.status === 'published'
                    ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
                    : 'bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)]'
                }`}
              >
                {worksheet.status === 'published' ? '✓ Đã giao' : 'Bản nháp'}
              </span>
            ) : null}
          </div>

          {worksheet ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="worksheet-preview-btn"
                aria-label="Làm thử như học sinh"
                onClick={() => setWorksheetPreviewOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-3.5 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
              >
                <Eye className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Làm thử như học sinh</span>
              </button>
              <button
                type="button"
                data-testid="worksheet-primary-deliver-btn"
                onClick={() => setWorksheetDeliveryOpen(true)}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] px-5 text-sm font-bold text-white shadow-xs hover:bg-[var(--fc-study-hover)]"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>Giao bài →</span>
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Tùy chọn phiếu bài tập"
                    className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)]"
                  >
                    <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={() => setSubTab(subTab === 'tracker' ? 'editor' : 'tracker')}>
                    <Users className="w-4 h-4" />
                    <span>{subTab === 'tracker' ? 'Chỉnh sửa nội dung' : 'Xem ma trận tiến độ'}</span>
                  </DropdownMenuItem>
                  {worksheet.status === 'published' ? (
                    <DropdownMenuItem onClick={() => setUnpublishConfirmOpen(true)}>
                      <RotateCcw className="w-4 h-4 text-[var(--fc-study-pending)]" />
                      <span>Thu hồi về bản nháp</span>
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => setDeleteBookTarget(worksheet)}
                    className="text-[var(--fc-study-error)] focus:text-[var(--fc-study-error)]"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Xóa phiếu bài tập</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : null}
        </header>
      ) : (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-semibold text-[var(--fc-ui-text)] tracking-tight"
            style={{ fontFamily: 'var(--fc-font-display)' }}
          >
            Đọc mở rộng
          </h1>
          <p className="text-sm text-[var(--fc-ui-muted)] mt-0.5">
            Giao sách đọc phân cấp theo chương, chấm bài nghiên cứu/thảo luận &amp; cài đáp án trực quan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSmartImportInitMode('new_book');
              setSmartImportOpen(true);
            }}
            className="border-[var(--fc-ui-divider)] bg-white text-fc-text hover:bg-[var(--fc-ui-workspace)]"
          >
            <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)]" />
            <span>Nhập hàng loạt</span>
          </Button>

          <Button
            type="button"
            onClick={openCreateBookModal}
            className="bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm sách mới</span>
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Tác vụ khác cho Đọc mở rộng"
                className="border-[var(--fc-ui-divider)] bg-white text-fc-text hover:bg-[var(--fc-ui-workspace)]"
              >
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>Tác vụ nhanh</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {selectedBook ? (
                <DropdownMenuItem
                  onClick={() => {
                    const url = buildStudentHubLink({
                      bookId: selectedBook.id,
                    });
                    window.open(url, '_blank', 'noopener');
                  }}
                >
                  <Eye className="w-4 h-4" />
                  <span>Mở link Học sinh</span>
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onClick={() => setStorageCleanupOpen(true)}>
                <HardDrive className="w-4 h-4 text-[var(--fc-study-error)]" />
                <span>Dọn ảnh Storage</span>
              </DropdownMenuItem>
              {!hasEllisIsland ? (
                <DropdownMenuItem
                  disabled={seeding}
                  onClick={() => void handleSeedEllisIsland()}
                >
                  <Sparkles className="w-4 h-4 text-[var(--fc-study-success)]" />
                  <span>
                    {seeding ? 'Đang nạp 14 mục...' : 'Nạp sách mẫu Ellis Island'}
                  </span>
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      )}
    </>
  );
}
