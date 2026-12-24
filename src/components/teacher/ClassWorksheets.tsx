import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ClipboardList,
  Copy,
  Eye,
  Folder,
  Link2,
  MoreHorizontal,
  Plus,
  Search,
  Send,
  Tag,
  Trash2,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import type {
  ContentDistributionInput,
  ReadingBookRecord,
  WorkspaceSnapshot,
} from '../../types';
import { canConvertToWorksheet, getWorksheetRoster, isWorksheetBook } from '../../utils/classWorksheet';
import { flattenFolderTree, getFolderSubtreeIds } from '../../utils/assignmentFolderTree';
import { formatFolderPath, groupDistributionsBySource, normalizeTagList, parseStructuredTag } from '../../utils/contentLibrary';
import {
  buildStudentAssignmentInviteMessage,
  buildStudentAssignmentLink,
  copyTextToClipboard,
} from '../../utils/studentAssignmentLinks';
import {
  computeWorksheetTrackingCounts,
  formatVietnameseDateTimeShort,
} from '../../utils/worksheetDeliveryModel';
import { normalizeVietnameseText } from '../../services/audioUrlService';
import { ConfirmModal } from '../ui/ConfirmModal';
import { ContentTagsEditorModal } from './library/ContentTagsEditorModal';
import { LibraryTagChips } from './library/LibraryTagChips';
import { WorksheetCreateModal } from './library/WorksheetCreateModal';
import { WorksheetDeliveryDrawer } from './library/WorksheetDeliveryDrawer';

interface Props {
  teacherId: string;
  workspace: WorkspaceSnapshot;
  selectedClassId: string;
  reload: () => Promise<void>;
  open: (id: string) => void;
  onViewDistributions?: (worksheetTitle: string) => void;
  notify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const field = 'w-full mt-1 rounded-lg border border-fc-control bg-white p-2.5 text-sm text-[var(--fc-ui-text)]';
const action = 'inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 hover:bg-[var(--fc-study-hover)]';
const secondary = 'inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-fc-control bg-white px-3.5 py-2 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-fc-selected';

export function ClassWorksheets({
  teacherId,
  workspace,
  selectedClassId,
  reload,
  open,
  onViewDistributions,
  notify,
}: Props) {
  const [convertOpen, setConvertOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [classId, setClassId] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ReadingBookRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [tagTarget, setTagTarget] = useState<ReadingBookRecord | null>(null);
  const [deliveryTarget, setDeliveryTarget] = useState<ReadingBookRecord | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const lock = useRef(false);

  // Close overflow menu on outside click or Escape
  useEffect(() => {
    if (!openMenuId) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        const prevBtn = document.querySelector<HTMLButtonElement>(
          `[data-menu-trigger="${openMenuId}"]`
        );
        setOpenMenuId(null);
        prevBtn?.focus();
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuId]);

  const books = workspace.readingBooks ?? [];
  const folders = workspace.folders ?? [];
  const allFolderNodes = useMemo(() => flattenFolderTree(folders).allNodes, [folders]);
  const distBySource = useMemo(
    () => groupDistributionsBySource(workspace.contentDistributions),
    [workspace.contentDistributions]
  );
  const classes = workspace.classes ?? [];
  const available = classes.filter(c => !c.is_archived);
  const roster = getWorksheetRoster(workspace, classId);
  const existing = books.find(book => !isWorksheetBook(book) && book.id === sourceId);

  const worksheets = useMemo(() => {
    const base = books.filter((b) => {
      if (!isWorksheetBook(b)) return false;
      if (selectedClassId === 'all') return true;
      if (b.worksheet_class_id === selectedClassId) return true;
      const waves = distBySource.get(`worksheet:${b.id}`) ?? [];
      return waves.some((w) => (w.target_class_ids ?? []).includes(selectedClassId));
    });
    const subtree =
      folderFilter !== 'all' && folderFilter !== 'unassigned'
        ? getFolderSubtreeIds(folders, folderFilter)
        : null;
    const normQ = normalizeVietnameseText(searchQuery);
    return base.filter((b) => {
      if (folderFilter === 'unassigned' && b.folder_id) return false;
      if (subtree && (!b.folder_id || !subtree.has(b.folder_id))) return false;
      if (!normQ) return true;
      const clsName = b.worksheet_class_id
        ? classes.find((c) => c.id === b.worksheet_class_id)?.name ?? ''
        : '';
      const fPath = formatFolderPath(folders, b.folder_id);
      const tagStr = normalizeTagList(b.tags)
        .map((t) => parseStructuredTag(t).value)
        .join(' ');
      return normalizeVietnameseText(`${b.title} ${clsName} ${fPath} ${tagStr}`).includes(normQ);
    });
  }, [books, classes, distBySource, folderFilter, folders, searchQuery, selectedClassId]);

  const matches = existing && canConvertToWorksheet(existing, roster);
  const sections = workspace.readingSections?.filter(s => s.book_id === sourceId) ?? [];
  const count = workspace.readingActivities?.filter(a => sections.some(s => s.id === a.section_id)).length ?? 0;

  const commitConvert = async () => {
    if (lock.current || !classId || !roster.length || !existing || !matches || !count) return;
    lock.current = true;
    setError('');
    setBusy(true);
    const target = { classId, studentIds: roster.map(s => s.id) };
    try {
      const saved = await dataService.convertToClassWorksheet(existing, target);
      if (saved.worksheet_class_id !== classId) {
        throw new Error('Chưa xác nhận được lớp nhận phiếu. Hãy tải lại.');
      }
      setConvertOpen(false);
      await reload();
      notify('Đã chuyển sang Phiếu bài tập, giữ nguyên bài làm và trạng thái.', 'success');
      open(saved.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể chuyển phiếu. Hãy kiểm tra lại.');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };

  const confirmDelete = async () => {
    if (lock.current || !deleteTarget) return;
    const target = deleteTarget;
    lock.current = true;
    setBusy(true);
    try {
      await dataService.deleteReadingBook(target.id);
      setDeleteTarget(null);
      await reload();
      notify(`Đã xóa phiếu bài tập "${target.title}".`, 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Không thể xóa phiếu bài tập.', 'error');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };

  const submissionCountFor = (bookId: string) =>
    (workspace.readingSubmissions ?? []).filter(sub => sub.book_id === bookId).length;

  const handleMoveFolder = async (bookId: string, folderId: string | null) => {
    try {
      await dataService.moveReadingBookToFolder(bookId, folderId);
      await reload();
      notify('Đã cập nhật thư mục cho phiếu bài tập.', 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Không thể chuyển thư mục.', 'error');
    }
  };

  const handleSaveTags = async (book: ReadingBookRecord, nextTags: string[]) => {
    await dataService.updateContentTags('worksheet', book.id, nextTags);
    await reload();
    notify(`Đã cập nhật tag cho "${book.title}".`, 'success');
  };

  const handlePublishWave = async (book: ReadingBookRecord, input: ContentDistributionInput) => {
    const saved = await dataService.upsertContentDistribution(teacherId, input, {
      existingDistributions: workspace.contentDistributions ?? [],
      classMembers: workspace.classMembers ?? [],
      readingBook: book,
    });
    await reload();
    return saved;
  };

  const handleCopyWorksheetLink = (book: ReadingBookRecord, mode: 'link' | 'invite') => {
    const target = { kind: 'text_worksheet' as const, worksheetId: book.id };
    const link = buildStudentAssignmentLink(target);
    const payload =
      mode === 'invite'
        ? buildStudentAssignmentInviteMessage({
            target,
            title: book.title,
            link,
          })
        : link;
    void copyTextToClipboard(payload).then((ok) => {
      if (!ok) {
        notify(`Link bài tập: ${link}`, 'info');
        return;
      }
      if (book.status !== 'published') {
        notify('Đã sao chép (Lưu ý: phiếu đang ở Bản nháp — hãy Giao bài trước để học sinh mở được).', 'info');
      } else {
        notify(
          mode === 'invite'
            ? 'Đã sao chép lời mời Zalo kèm link!'
            : 'Đã sao chép link bài tập gửi học sinh!',
          'success'
        );
      }
    });
  };

  return (
    <section
      className="space-y-3 rounded-2xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-workspace)] p-4 text-[var(--fc-study-text)]"
      aria-label="Phiếu bài tập"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-bold">
            <ClipboardList className="size-5 text-[var(--fc-study-primary)]" aria-hidden="true" />
            <span>Phiếu bài tập gốc</span>
          </h2>
          <p className="mt-1 text-sm text-fc-muted">
            Soạn một lần trong kho — giao nhiều đợt cho các lớp và học viên khác nhau mà không nhân bản nội dung.
          </p>
        </div>
        {!convertOpen && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={secondary}
              onClick={() => {
                setClassId(available.some(c => c.id === selectedClassId) ? selectedClassId : '');
                setSourceId('');
                setError('');
                setConvertOpen(true);
              }}
            >
              Chuyển từ Đọc mở rộng
            </button>
            <button
              type="button"
              data-testid="open-worksheet-create-btn"
              className={action}
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Tạo phiếu bài tập</span>
            </button>
          </div>
        )}
      </div>

      {convertOpen && (
        <fieldset disabled={busy} className="min-w-0 space-y-3 rounded-xl border border-fc-selected-border bg-white p-4 text-sm">
          <h3 className="font-bold">Chuyển sang Phiếu bài tập</h3>
          <label className="block font-semibold">Lớp nhận phiếu
            <select className={field} value={classId} onChange={e => { setClassId(e.target.value); setError(''); }}>
              <option value="">Chọn một lớp</option>
              {available.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}
            </select>
          </label>
          {classId && <p>{roster.length ? 'Người nhận (' + roster.length + '): ' + roster.map(s => s.name).join(', ') : 'Chưa có học sinh trong lớp này.'}</p>}
          <label className="block font-semibold">Bài đang ở Đọc mở rộng
            <select className={field} value={sourceId} onChange={e => { setSourceId(e.target.value); setError(''); }}>
              <option value="">Chọn bài cần chuyển</option>
              {books.filter(b => !isWorksheetBook(b)).map(b => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.status === 'published' ? 'Đã xuất bản' : 'Bản nháp'})
                </option>
              ))}
            </select>
          </label>
          {existing && <p>{sections.length} mục · {count} bài tập · Giữ nguyên nội dung, bài làm và trạng thái.</p>}
          {existing && classId && !matches && <p role="alert" className="text-[var(--fc-study-error)]">Người nhận hiện tại không trùng với lớp. Không thể chuyển.</p>}
          {error && <p role="alert" className="break-words text-[var(--fc-study-error)]">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={action} disabled={!roster.length || !matches || !count} onClick={() => void commitConvert()}>
              {busy ? 'Đang xử lý…' : 'Xác nhận chuyển phiếu'}
            </button>
            <button type="button" className={secondary} onClick={() => setConvertOpen(false)}>Hủy</button>
          </div>
        </fieldset>
      )}

      {!convertOpen && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[180px] flex-1">
            <Search className="w-4 h-4 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Tìm phiếu, thư mục, tag..."
              aria-label="Tìm phiếu bài tập"
              className="min-h-[44px] w-full rounded-xl border border-fc-control bg-white pl-9 pr-3 text-sm text-[var(--fc-ui-text)]"
            />
          </label>
          {folders.length > 0 && (
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-fc-control bg-white px-2.5 min-h-[44px] text-xs font-semibold text-[var(--fc-ui-text)]">
              <Folder className="size-3.5 text-[var(--fc-study-primary)]" aria-hidden="true" />
              <select
                aria-label="Lọc phiếu theo thư mục"
                value={folderFilter}
                onChange={e => setFolderFilter(e.target.value)}
                className="bg-transparent text-xs font-semibold focus:outline-none"
              >
                <option value="all">Mọi thư mục</option>
                <option value="unassigned">Chưa phân loại</option>
                {allFolderNodes.map(({ folder, depth }) => (
                  <option key={folder.id} value={folder.id}>
                    {'\u00A0\u00A0'.repeat(depth)}
                    {depth ? '↳ ' : ''}
                    {folder.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {worksheets.length === 0 ? (
        <div className="rounded-xl border border-dashed border-fc-control bg-white/70 px-4 py-8 text-center text-sm text-fc-muted">
          {selectedClassId !== 'all'
            ? 'Lớp đang lọc chưa có phiếu bài tập nào. Chuyển sang "Tất cả lớp" hoặc bấm "Tạo phiếu bài tập".'
            : 'Chưa có phiếu bài tập nào. Bấm "Tạo phiếu bài tập" để bắt đầu.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {worksheets.map(book => {
            const dists = distBySource.get(`worksheet:${book.id}`) ?? [];
            const activeWaves = dists.filter(d => d.status === 'published').length;
            const tags = normalizeTagList(book.tags);
            const tracking = computeWorksheetTrackingCounts(workspace, book, dists);
            const hasBeenDelivered = book.status === 'published' && (tracking.total > 0 || activeWaves > 0);
            const legacyClass = book.worksheet_class_id
              ? classes.find(c => c.id === book.worksheet_class_id)?.name
              : null;
            const isMenuOpen = openMenuId === book.id;

            const statusBadge =
              tracking.scheduled > 0 && tracking.scheduled === tracking.total
                ? { label: 'Đã hẹn giờ', cls: 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]' }
                : hasBeenDelivered
                  ? { label: 'Đã giao', cls: 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]' }
                  : { label: 'Bản nháp', cls: 'bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)]' };

            return (
              <article
                key={book.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--fc-ui-divider)]/70 bg-white p-3.5"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => open(book.id)}
                      className="break-words text-left font-bold text-[var(--fc-ui-text)] hover:text-[var(--fc-study-primary)]"
                    >
                      {book.title}
                    </button>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${statusBadge.cls}`}>
                      {statusBadge.label}
                    </span>
                    {dists.length > 0 && (
                      <span className="rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-primary)] tabular-nums">
                        {activeWaves}/{dists.length} lượt giao
                      </span>
                    )}
                  </div>

                  {/* Concrete recipients, due date & progress summary right under title */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--fc-ui-muted)] tabular-nums">
                    <span>{legacyClass || 'Kho bài gốc'}</span>
                    <span>· {tracking.total} người nhận</span>
                    {tracking.scheduledOpenAt && tracking.scheduled > 0 && (
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--fc-study-primary)]">
                        <Calendar className="size-3" aria-hidden="true" />
                        Mở {formatVietnameseDateTimeShort(tracking.scheduledOpenAt)}
                      </span>
                    )}
                    {tracking.nearestDueAt && (
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--fc-ui-text)]">
                        <Calendar className="size-3 text-[var(--fc-study-primary)]" aria-hidden="true" />
                        Hạn {formatVietnameseDateTimeShort(tracking.nearestDueAt)}
                      </span>
                    )}
                  </div>

                  {tracking.total > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold tabular-nums">
                      {tracking.submitted > 0 && (
                        <span className="rounded-full bg-[var(--fc-study-success-bg)] px-2 py-0.5 text-[var(--fc-study-success-ink)]">
                          Đã nộp {tracking.submitted}
                        </span>
                      )}
                      {tracking.needs_grading > 0 && (
                        <span className="rounded-full bg-[var(--fc-study-pending-bg)] px-2 py-0.5 text-[var(--fc-study-pending)]">
                          Cần chấm {tracking.needs_grading}
                        </span>
                      )}
                      {tracking.opened > 0 && (
                        <span className="rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 text-[var(--fc-study-primary)]">
                          Đã mở {tracking.opened}
                        </span>
                      )}
                      {tracking.assigned_unstarted > 0 && (
                        <span className="rounded-full bg-[var(--fc-ui-workspace)] px-2 py-0.5 text-[var(--fc-ui-muted)]">
                          Chưa làm {tracking.assigned_unstarted}
                        </span>
                      )}
                      {tracking.overdue > 0 && (
                        <span className="rounded-full bg-[var(--fc-study-error-bg)] px-2 py-0.5 text-[var(--fc-study-error)]">
                          Quá hạn {tracking.overdue}
                        </span>
                      )}
                      {tracking.scheduled > 0 && (
                        <span className="rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 text-[var(--fc-study-primary)]">
                          Hẹn giờ {tracking.scheduled}
                        </span>
                      )}
                    </div>
                  )}

                  {(folders.length > 0 || tags.length > 0) && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {folders.length > 0 && (
                        <select
                          aria-label={`Thư mục cho ${book.title}`}
                          value={book.folder_id ?? ''}
                          onChange={e => void handleMoveFolder(book.id, e.target.value || null)}
                          className="min-h-[32px] rounded-lg border border-fc-control bg-[var(--fc-ui-workspace)] px-2 py-1 text-xs font-medium text-[var(--fc-ui-text)]"
                        >
                          <option value="">Chưa phân loại</option>
                          {allFolderNodes.map(({ folder, depth }) => (
                            <option key={folder.id} value={folder.id}>
                              {'\u00A0\u00A0'.repeat(depth)}
                              {depth ? '↳ ' : ''}
                              {folder.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <LibraryTagChips tags={tags} maxVisible={4} />
                    </div>
                  )}
                </div>

                {/* ONLY 2 primary actions + overflow ⋯ menu */}
                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" className={secondary} onClick={() => open(book.id)}>
                    Mở bài
                  </button>
                  <button
                    type="button"
                    data-testid={`deliver-worksheet-${book.id}`}
                    onClick={() => setDeliveryTarget(book)}
                    className={action}
                  >
                    <Send className="size-3.5" aria-hidden="true" />
                    <span>{hasBeenDelivered ? 'Giao thêm' : 'Giao bài'}</span>
                  </button>

                  <div
                    className="relative"
                    ref={isMenuOpen ? menuContainerRef : undefined}
                  >
                    <button
                      type="button"
                      data-menu-trigger={book.id}
                      aria-label={`Thêm thao tác cho ${book.title}`}
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                      onClick={() => setOpenMenuId(prev => (prev === book.id ? null : book.id))}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-fc-control bg-white text-[var(--fc-ui-text)] hover:bg-fc-selected"
                    >
                      <MoreHorizontal className="size-4" aria-hidden="true" />
                    </button>

                    {isMenuOpen && (
                      <div
                        role="menu"
                        aria-label={`Tùy chọn cho ${book.title}`}
                        className="absolute right-0 top-full z-30 mt-1.5 w-52 rounded-xl border border-[var(--fc-ui-divider)] bg-white p-1.5 shadow-lg"
                      >
                        {dists.length > 0 && onViewDistributions && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              onViewDistributions(book.title);
                            }}
                            className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                          >
                            <Eye className="size-4 text-[var(--fc-study-primary)]" aria-hidden="true" />
                            <span>Xem lượt giao ({dists.length})</span>
                          </button>
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            setTagTarget(book);
                          }}
                          className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                        >
                          <Tag className="size-4 text-[var(--fc-ui-muted)]" aria-hidden="true" />
                          <span>Gắn tag</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          data-testid={`copy-worksheet-link-${book.id}`}
                          onClick={() => {
                            setOpenMenuId(null);
                            handleCopyWorksheetLink(book, 'link');
                          }}
                          className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                        >
                          <Link2 className="size-4 text-[var(--fc-ui-muted)]" aria-hidden="true" />
                          <span>Sao chép link</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          data-testid={`copy-worksheet-link-${book.id}-invite`}
                          onClick={() => {
                            setOpenMenuId(null);
                            handleCopyWorksheetLink(book, 'invite');
                          }}
                          className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                        >
                          <Copy className="size-4 text-[var(--fc-ui-muted)]" aria-hidden="true" />
                          <span>Lời mời Zalo</span>
                        </button>
                        <div className="my-1 border-t border-[var(--fc-ui-divider)]" />
                        <button
                          type="button"
                          role="menuitem"
                          disabled={busy}
                          data-testid={`delete-worksheet-${book.id}`}
                          onClick={() => {
                            setOpenMenuId(null);
                            setDeleteTarget(book);
                          }}
                          className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)] disabled:opacity-50"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                          <span>Xóa phiếu</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <WorksheetCreateModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        teacherId={teacherId}
        workspace={workspace}
        defaultFolderId={folderFilter !== 'all' && folderFilter !== 'unassigned' ? folderFilter : null}
        onCreated={async (bookId) => {
          await reload();
          open(bookId);
        }}
        onNotify={notify}
      />

      <ContentTagsEditorModal
        open={Boolean(tagTarget)}
        onClose={() => setTagTarget(null)}
        title={tagTarget?.title ?? ''}
        subtitle="Gắn tag để lọc & tìm kiếm nhanh theo kỹ năng, level, dạng bài, chủ đề."
        initialTags={tagTarget?.tags ?? []}
        onSave={async nextTags => {
          if (tagTarget) await handleSaveTags(tagTarget, nextTags);
        }}
      />

      {deliveryTarget && (
        <WorksheetDeliveryDrawer
          open
          onClose={() => setDeliveryTarget(null)}
          book={deliveryTarget}
          sections={(workspace.readingSections ?? []).filter(s => s.book_id === deliveryTarget.id)}
          activities={(workspace.readingActivities ?? []).filter(a =>
            (workspace.readingSections ?? []).some(s => s.book_id === deliveryTarget.id && s.id === a.section_id)
          )}
          workspace={workspace}
          existingWaves={distBySource.get(`worksheet:${deliveryTarget.id}`) ?? []}
          onPublishWave={input => handlePublishWave(deliveryTarget, input)}
          onOpenTracker={() => open(deliveryTarget.id)}
          onNotify={notify}
        />
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa phiếu bài tập này?"
        message={
          deleteTarget
            ? (() => {
                const subCount = submissionCountFor(deleteTarget.id);
                return subCount > 0
                  ? `Phiếu "${deleteTarget.title}" đang có ${subCount} lượt làm bài. Xóa sẽ xóa vĩnh viễn phiếu cùng toàn bộ phần, câu hỏi và bài nộp liên quan.`
                  : `Xóa vĩnh viễn phiếu "${deleteTarget.title}" cùng toàn bộ phần và câu hỏi liên quan?`;
              })()
            : ''
        }
        confirmLabel={busy ? 'Đang xóa…' : 'Xóa phiếu'}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          if (!busy) setDeleteTarget(null);
        }}
      />
    </section>
  );
}
