import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { dataService } from '../../../services/dataService';
import type {
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
} from '../../../types/reading';
import {
  auditBookSectionsForRollback,
  selectSafeRollbackSectionIds,
} from '../../../utils/readingSafeRollback';

interface ReadingSafeRollbackModalProps {
  open: boolean;
  onClose: () => void;
  teacherId: string;
  book: ReadingBookRecord;
  sections: ReadingSectionRecord[];
  submissions: ReadingSubmissionRecord[];
  students: Array<{ id: string; name: string }>;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onCompleted: (nextBookId?: string) => Promise<void>;
}

const ELLIS_ORIGINAL_DESCRIPTION =
  'Sách Đọc mở rộng chuẩn Graded Readers (A2/B1):Think Ahead, Chapter 1–9 Check, Focus on Vocabulary, Focus on Language, Discussion & Project.';

export const ReadingSafeRollbackModal: React.FC<
  ReadingSafeRollbackModalProps
> = ({
  open,
  onClose,
  teacherId,
  book,
  sections,
  submissions,
  students,
  onNotify,
  onCompleted,
}) => {
  const audits = useMemo(
    () => auditBookSectionsForRollback(sections, submissions, students),
    [sections, submissions, students]
  );

  const protectedAudits = useMemo(
    () => audits.filter((a) => a.isProtected),
    [audits]
  );
  const extraIds = useMemo(
    () => selectSafeRollbackSectionIds(audits, 'ellis_extras'),
    [audits]
  );
  const markdownIds = useMemo(
    () => selectSafeRollbackSectionIds(audits, 'with_markdown'),
    [audits]
  );

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [newBookTitle, setNewBookTitle] = useState('Robin Hood (Tách ra)');
  const [busyAction, setBusyAction] = useState<
    'delete' | 'move' | 'restore_meta' | null
  >(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setBusyAction(null);
    setNewBookTitle('Robin Hood (Tách ra)');
    // Pre-select safe non-protected extra sections if detected, else non-protected markdown sections
    const defaultIds = extraIds.length > 0 ? extraIds : markdownIds;
    setSelectedIds(new Set(defaultIds));
  }, [open, book.id, extraIds, markdownIds]);

  const protectedStudentNames = useMemo(() => {
    const names = new Set<string>();
    for (const a of protectedAudits) {
      for (const n of a.studentNames) names.add(n);
    }
    return Array.from(names);
  }, [protectedAudits]);

  const needsEllisMetaRestore =
    book.title.trim().toLowerCase() !== 'ellis island' &&
    protectedAudits.length > 0;

  const safeSelectedIds = useMemo(
    () =>
      audits
        .filter((a) => !a.isProtected && selectedIds.has(a.section.id))
        .map((a) => a.section.id),
    [audits, selectedIds]
  );

  const toggleId = (secId: string, isProtected: boolean) => {
    if (isProtected) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(secId)) next.delete(secId);
      else next.add(secId);
      return next;
    });
  };

  const handleRestoreEllisMetadata = async () => {
    setBusyAction('restore_meta');
    setErrorMsg('');
    try {
      await dataService.upsertReadingBook(teacherId, {
        ...book,
        title: 'Ellis Island',
        level: book.level || 'Graded Reader • A2 / B1',
        description: book.description || ELLIS_ORIGINAL_DESCRIPTION,
        status: 'published',
      });
      await onCompleted(book.id);
      onNotify(
        'Đã khôi phục tên gốc "Ellis Island" & giữ nguyên 100% bài làm học sinh!',
        'success'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể khôi phục thông tin sách.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSafeMoveToNewBook = async () => {
    if (safeSelectedIds.length === 0) return;
    if (!newBookTitle.trim()) {
      setErrorMsg('Vui lòng nhập tên cuốn sách mới để tách các chương đã chọn.');
      return;
    }
    setBusyAction('move');
    setErrorMsg('');
    try {
      const res = await dataService.safeMoveReadingSectionsToNewBook(
        teacherId,
        book.id,
        safeSelectedIds,
        newBookTitle.trim()
      );
      await onCompleted(book.id);
      onNotify(
        `Đã tách an toàn ${res.movedCount} mục sang sách nháp "${res.newBook.title}"! (${protectedAudits.length} mục có bài làm vẫn nguyên vẹn.)`,
        'success'
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể tách các chương đã chọn.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSafeDeleteSelected = async () => {
    if (safeSelectedIds.length === 0) return;
    setBusyAction('delete');
    setErrorMsg('');
    try {
      const res = await dataService.safeDeleteReadingSections(
        book.id,
        safeSelectedIds
      );
      await onCompleted(book.id);
      onNotify(
        `Đã hoàn tác & xóa an toàn ${res.deletedCount} mục (0 bài làm). Còn lại ${res.remainingCount} mục; bài làm của học sinh được giữ nguyên 100%!`,
        'success'
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Lỗi khi hoàn tác các mục đã chọn.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Hoàn tác & Dọn chương nhập nhầm (An toàn 100% bài làm)"
      subtitle={`Đang kiểm tra sách: ${book.title} (${audits.length} mục)`}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Strict Protection Banner */}
        <div className="rounded-2xl border border-[var(--fc-study-success)]/35 bg-[var(--fc-study-success-bg)] p-4 flex items-start gap-3">
          <ShieldCheck className="w-6 h-6 text-[var(--fc-study-success-ink)] shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs text-[var(--fc-study-success-ink)]">
            <div className="text-sm font-extrabold">
              Lá chắn bảo vệ bài làm học sinh đang BẬT ({protectedAudits.length} mục được khóa cứng)
            </div>
            <p className="leading-relaxed">
              {protectedAudits.length > 0 ? (
                <>
                  Hệ thống phát hiện <b>{protectedAudits.length} mục</b> đã có dữ liệu bài làm của{' '}
                  <b>{protectedStudentNames.join(', ')}</b>. Các mục này bị <b>khóa tick</b> trên giao diện và bị{' '}
                  <b>từ chối xóa/chuyển ở tầng Database</b> — bảo đảm tuyệt đối không mất điểm hay bài viết của học sinh.
                </>
              ) : (
                'Cuốn sách này hiện chưa có bài nộp nào. Thầy/cô vẫn có thể rà soát và chọn chính xác các chương muốn tách hoặc xóa.'
              )}
            </p>
          </div>
        </div>

        {/* Optional Restore Book Title Bar */}
        {needsEllisMetaRestore ? (
          <div className="rounded-xl border border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[var(--fc-study-pending)] font-semibold">
              <AlertTriangle className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0" />
              <span>
                Tên sách hiện tại là &ldquo;{book.title}&rdquo; nhưng bên trong chứa bài làm gốc — có thể tên sách vừa bị đổi nhầm.
              </span>
            </div>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleRestoreEllisMetadata()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending)] hover:opacity-90 text-white font-bold disabled:opacity-50"
            >
              {busyAction === 'restore_meta' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5" />
              )}
              <span>Khôi phục tên gốc &ldquo;Ellis Island&rdquo;</span>
            </button>
          </div>
        ) : null}

        {/* Preset Select Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {extraIds.length > 0 ? (
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(extraIds))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--fc-study-error-bg)] hover:bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/35 text-xs font-bold text-[var(--fc-study-error)]"
            >
              <span>
                Chọn các mục ngoài 14 mục Ellis Island gốc ({extraIds.length})
              </span>
            </button>
          ) : null}
          {markdownIds.length > 0 ? (
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(markdownIds))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-primary)]/45 text-xs font-bold text-[var(--fc-ui-text)]"
            >
              <span>
                Chọn các mục có văn bản vừa nhập ({markdownIds.length})
              </span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="px-3 py-1.5 rounded-xl bg-fc-workspace hover:bg-fc-divider text-xs font-bold text-fc-text"
          >
            Bỏ chọn tất cả
          </button>
        </div>

        {errorMsg ? (
          <div className="rounded-xl border border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--fc-study-error)]">
            {errorMsg}
          </div>
        ) : null}

        {/* Section Audit Table */}
        <div className="max-h-[320px] overflow-y-auto rounded-2xl border border-[var(--fc-ui-divider)] clean-scroll">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[var(--fc-study-workspace)] border-b border-[var(--fc-ui-divider)] z-10">
              <tr className="text-fc-muted">
                <th className="px-3 py-2.5 w-10 text-center font-bold">Chọn</th>
                <th className="px-3 py-2.5 w-12 font-bold">#</th>
                <th className="px-3 py-2.5 font-bold">Tên chương / mục</th>
                <th className="px-3 py-2.5 font-bold">Nội dung</th>
                <th className="px-3 py-2.5 font-bold text-right">Trạng thái bài làm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-fc-divider bg-white">
              {audits.map((a) => {
                const checked = !a.isProtected && selectedIds.has(a.section.id);
                return (
                  <tr
                    key={a.section.id}
                    onClick={() => toggleId(a.section.id, a.isProtected)}
                    className={
                      a.isProtected
                        ? 'bg-[var(--fc-study-success-bg)]/40'
                        : checked
                          ? 'bg-[var(--fc-study-error-bg)]/50 cursor-pointer'
                          : 'hover:bg-[var(--fc-study-workspace)] cursor-pointer'
                    }
                  >
                    <td className="px-3 py-2 text-center">
                      {a.isProtected ? (
                        <Lock
                          className="w-4 h-4 text-[var(--fc-study-success-ink)] mx-auto"
                          aria-label="Khóa bảo vệ"
                        />
                      ) : (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            toggleId(a.section.id, a.isProtected)
                          }
                          onClick={(e) => e.stopPropagation()}
                          className="rounded border-fc-control text-[var(--fc-study-error)]"
                        />
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-fc-muted">
                      {a.section.sort_order}
                    </td>
                    <td className="px-3 py-2 font-bold text-[var(--fc-ui-text)]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{a.section.title}</span>
                        {a.isExtraBeyondEllisCanonical && !a.isProtected ? (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] text-[10px] font-bold">
                            Mục thêm mới / lạ
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-fc-muted">
                      {a.hasMarkdownContent ? (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-[10px] font-bold">
                          Có văn bản ({a.section.word_count ?? 0} từ)
                        </span>
                      ) : (
                        <span className="text-[11px] text-fc-muted">
                          Chỉ bài tập
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {a.isProtected ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/35 text-[10px] font-extrabold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>
                            Bảo vệ ({a.studentNames.join(', ')} • {a.submissionCount})
                          </span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-fc-muted font-semibold">
                          0 bài làm (An toàn)
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Recovery Actions */}
        <div className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] p-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="text-xs font-bold text-fc-text">
              Đã chọn <span className="text-[var(--fc-study-error)]">{safeSelectedIds.length}</span> mục chưa có bài làm để xử lý:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newBookTitle}
                onChange={(e) => setNewBookTitle(e.target.value)}
                placeholder="Tên sách mới để tách sang..."
                className="rounded-xl border border-fc-control bg-white px-3 py-1.5 text-xs font-semibold text-[var(--fc-ui-text)] w-52"
              />
              <button
                type="button"
                disabled={safeSelectedIds.length === 0 || busyAction !== null}
                onClick={() => void handleSafeMoveToNewBook()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold disabled:opacity-45"
                title="Giữ nguyên nội dung vừa nhập bằng cách tách sang một cuốn sách Draft mới"
              >
                {busyAction === 'move' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                )}
                <span>Tách {safeSelectedIds.length} mục sang sách mới</span>
              </button>

              <button
                type="button"
                disabled={safeSelectedIds.length === 0 || busyAction !== null}
                onClick={() => void handleSafeDeleteSelected()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-error)] hover:opacity-90 text-white text-xs font-bold disabled:opacity-45"
              >
                {busyAction === 'delete' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Hoàn tác &amp; Xóa {safeSelectedIds.length} mục</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
