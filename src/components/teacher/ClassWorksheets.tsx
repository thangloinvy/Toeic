import { useMemo, useRef, useState } from 'react';
import { ClipboardList, Folder, Plus, Search, Send, Tag, Trash2 } from 'lucide-react';
import { dataService } from '../../services/dataService';
import type {
  ContentDistributionInput,
  ContentDistributionRecord,
  ReadingBookRecord,
  WorkspaceSnapshot,
} from '../../types';
import { canConvertToWorksheet, getWorksheetRoster } from '../../utils/classWorksheet';
import { flattenFolderTree, getFolderSubtreeIds } from '../../utils/assignmentFolderTree';
import { formatFolderPath, groupDistributionsBySource, normalizeTagList, parseStructuredTag } from '../../utils/contentLibrary';
import { normalizeVietnameseText } from '../../services/audioUrlService';
import type { ParsedReadingBookDraft } from '../../utils/readingBulkParser';
import { ConfirmModal } from '../ui/ConfirmModal';
import { CopyStudentLinkButton } from './shared/CopyStudentLinkButton';
import { ContentTagsEditorModal } from './library/ContentTagsEditorModal';
import { DistributionManagerModal } from './library/DistributionManagerModal';
import { LibraryTagChips } from './library/LibraryTagChips';

interface Props {
  teacherId: string;
  workspace: WorkspaceSnapshot;
  selectedClassId: string;
  reload: () => Promise<void>;
  open: (id: string) => void;
  notify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const field = 'w-full mt-1 rounded-lg border border-fc-control bg-white p-2.5 text-sm text-[var(--fc-ui-text)]';
const action = 'inline-flex min-h-[var(--fc-tap-min)] items-center gap-1.5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50 hover:bg-[var(--fc-study-hover)]';
const secondary = 'rounded-lg border border-fc-control bg-white px-3 py-2 text-sm font-semibold hover:bg-fc-selected';

export function ClassWorksheets({ teacherId, workspace, selectedClassId, reload, open, notify }: Props) {
  const [mode, setMode] = useState<'create' | 'convert' | null>(null);
  const [classId, setClassId] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [source, setSource] = useState('');
  const [draft, setDraft] = useState<ParsedReadingBookDraft | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ReadingBookRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [tagTarget, setTagTarget] = useState<ReadingBookRecord | null>(null);
  const [distTarget, setDistTarget] = useState<ReadingBookRecord | null>(null);
  const lock = useRef(false);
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
  const existing = books.find(book => !book.worksheet_class_id && book.id === sourceId);
  const worksheets = useMemo(() => {
    const base = books.filter(
      b => b.worksheet_class_id && (selectedClassId === 'all' || selectedClassId === b.worksheet_class_id)
    );
    const subtree =
      folderFilter !== 'all' && folderFilter !== 'unassigned'
        ? getFolderSubtreeIds(folders, folderFilter)
        : null;
    const normQ = normalizeVietnameseText(searchQuery);
    return base.filter(b => {
      if (folderFilter === 'unassigned' && b.folder_id) return false;
      if (subtree && (!b.folder_id || !subtree.has(b.folder_id))) return false;
      if (!normQ) return true;
      const clsName = classes.find(c => c.id === b.worksheet_class_id)?.name ?? '';
      const fPath = formatFolderPath(folders, b.folder_id);
      const tagStr = normalizeTagList(b.tags)
        .map(t => parseStructuredTag(t).value)
        .join(' ');
      return normalizeVietnameseText(`${b.title} ${clsName} ${fPath} ${tagStr}`).includes(normQ);
    });
  }, [books, classes, folderFilter, folders, searchQuery, selectedClassId]);
  const matches = existing && canConvertToWorksheet(existing, roster);
  const sections = workspace.readingSections?.filter(s => s.book_id === sourceId) ?? [];
  const count = workspace.readingActivities?.filter(a => sections.some(s => s.id === a.section_id)).length ?? 0;
  const reset = (next: typeof mode) => {
    if (lock.current) return;
    setClassId(available.some(c => c.id === selectedClassId) ? selectedClassId : '');
    setSourceId('');
    setError('');
    setSource('');
    setDraft(null);
    setMode(next);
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

  const handleSaveDistribution = async (book: ReadingBookRecord, input: ContentDistributionInput) => {
    await dataService.upsertContentDistribution(teacherId, input, {
      existingDistributions: workspace.contentDistributions ?? [],
      classMembers: workspace.classMembers ?? [],
      readingBook: book,
    });
    await reload();
    notify('Đã lưu lượt giao bài (không nhân bản nội dung).', 'success');
  };

  const handleDeleteDistribution = async (book: ReadingBookRecord, dist: ContentDistributionRecord) => {
    await dataService.deleteContentDistribution(dist, {
      existingDistributions: workspace.contentDistributions ?? [],
      classMembers: workspace.classMembers ?? [],
      readingBook: book,
    });
    await reload();
    notify(`Đã xóa lượt giao "${dist.label}".`, 'info');
  };

  const commit = async () => {
    if (lock.current || !mode || !classId || !roster.length) return;
    lock.current = true;
    setError('');
    setBusy(true);
    const target = { classId, studentIds: roster.map(s => s.id) };
    try {
      if (mode === 'create' && !draft) {
        const { parseReadingBulkInput } = await import('../../utils/readingBulkParser');
        const parsed = parseReadingBulkInput(source);
        if (!parsed.sections.length || !parsed.sections.some(s => s.activities.length)) {
          throw new Error('Chưa nhận diện được bài tập. Hãy kiểm tra tiêu đề, hướng dẫn và câu hỏi.');
        }
        setDraft(parsed);
        return;
      }
      let saved;
      if (mode === 'convert') {
        if (!existing || !matches || !count) throw new Error('Cần chọn đúng bài và lớp nhận bài.');
        saved = await dataService.convertToClassWorksheet(existing, target);
      } else {
        if (!draft) return;
        const res = await dataService.importReadingBookBulk(teacherId, draft, null, { worksheet: target });
        saved = res.book;
      }
      if (saved.worksheet_class_id !== classId) throw new Error('Chưa xác nhận được lớp nhận phiếu. Hãy tải lại.');
      setMode(null);
      await reload();
      notify(mode === 'convert' ? 'Đã chuyển sang Phiếu bài tập, giữ nguyên bài làm và trạng thái.' : 'Đã tạo phiếu nháp. Kiểm tra đề và đáp án trước khi giao.', 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể lưu phiếu. Hãy kiểm tra lại.');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-workspace)] p-4 text-[var(--fc-study-text)]" aria-label="Phiếu bài tập">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-bold"><ClipboardList className="size-5" />Phiếu bài tập</h2>
          <p className="mt-1 text-sm text-fc-muted">Điền từ, chọn đáp án, đọc hiểu và trả lời ngắn trong cùng một phiếu.</p>
        </div>
        {!mode && <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} onClick={() => reset('convert')}>Chuyển từ Đọc mở rộng</button>
          <button type="button" className={action} onClick={() => reset('create')}><Plus className="size-4" />Tạo phiếu bài tập</button>
        </div>}
      </div>
      {mode && <fieldset disabled={busy} className="min-w-0 space-y-3 rounded-xl border border-fc-selected-border bg-white p-4 text-sm">
        <h3 className="font-bold">{mode === 'convert' ? 'Chuyển sang Phiếu bài tập' : 'Tạo phiếu bài tập'}</h3>
        <label className="block font-semibold">Lớp nhận phiếu
          <select className={field} value={classId} onChange={e => { setClassId(e.target.value); setError(''); }}>
            <option value="">Chọn một lớp</option>
            {available.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}
          </select>
        </label>
        {classId && <p>{roster.length ? 'Người nhận (' + roster.length + '): ' + roster.map(s => s.name).join(', ') : 'Chưa có học sinh trong lớp này.'}</p>}
        {mode === 'convert' ? <>
          <label className="block font-semibold">Bài đang ở Đọc mở rộng
            <select className={field} value={sourceId} onChange={e => { setSourceId(e.target.value); setError(''); }}>
              <option value="">Chọn bài cần chuyển</option>
              {books.filter(b => !b.worksheet_class_id).map(b => <option key={b.id} value={b.id}>{b.title} ({b.status === 'published' ? 'Đã xuất bản' : 'Bản nháp'})</option>)}
            </select>
          </label>
          {existing && <p>{sections.length} mục · {count} bài tập · Giữ nguyên nội dung, bài làm, người nhận và trạng thái. Bài sẽ không còn ở Đọc mở rộng.</p>}
          {existing && classId && !matches && <p role="alert" className="text-[var(--fc-study-error)]">Người nhận hiện tại không trùng với lớp. Không thể chuyển.</p>}
        </> : <>
          <label className="block font-semibold">Nội dung phiếu (Markdown hoặc JSON)
            <textarea className={field + ' min-h-40 font-mono text-xs'} value={source}
              placeholder={'# Tên phiếu\n## Phần 1\n1. Answer the questions.\n1. What is your favourite season?'}
              onChange={e => { setSource(e.target.value); setDraft(null); setError(''); }} />
          </label>
          {draft && <div className="space-y-2">
            <label className="block">Tên phiếu<input className={field} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
            {draft.sections.map(section => <p key={section.tempId}>{section.title}: {section.activities.length} bài tập</p>)}
            <p>Phiếu chỉ được lưu nháp. Mở phiếu để rà soát đề và đáp án trước khi giao.</p>
          </div>}
        </>}
        {error && <p role="alert" className="break-words text-[var(--fc-study-error)]">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={action} disabled={!roster.length ||
            (mode === 'convert' ? !matches || !count : !source.trim() || Boolean(draft && !draft.title.trim()))}
            onClick={() => void commit()}>{busy ? 'Đang xử lý…' : mode === 'convert' ? 'Xác nhận chuyển phiếu' : draft ? 'Lưu phiếu nháp' : 'Phân tích phiếu'}</button>
          <button type="button" className={secondary} onClick={() => reset(null)}>Hủy</button>
        </div>
      </fieldset>}
      {!mode && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[180px] flex-1">
            <Search className="w-4 h-4 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Tìm phiếu, thư mục, tag..."
              className="min-h-[40px] w-full rounded-xl border border-fc-control bg-white pl-9 pr-3 text-sm text-[var(--fc-ui-text)]"
            />
          </label>
          {folders.length > 0 && (
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-fc-control bg-white px-2.5 min-h-[40px] text-xs font-semibold text-[var(--fc-ui-text)]">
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
      {worksheets.map(book => {
        const dists = distBySource.get(`worksheet:${book.id}`) ?? [];
        const activeWaves = dists.filter(d => d.status === 'published').length;
        const tags = normalizeTagList(book.tags);
        return (
        <div key={book.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="break-words font-bold">{book.title}</h3>
            {dists.length > 0 && (
              <span className="rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-primary)] tabular-nums">
                {activeWaves}/{dists.length} đợt giao
              </span>
            )}
          </div>
          <p className="text-sm">
            {book.status === 'published' ? 'Đã giao' : 'Bản nháp'} ·{' '}
            {classes.find(c => c.id === book.worksheet_class_id)?.name ?? 'Lớp không còn hoạt động'} ·{' '}
            {book.assigned_student_ids.length} người nhận
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {folders.length > 0 && (
              <select
                aria-label={`Thư mục cho ${book.title}`}
                value={book.folder_id ?? ''}
                onChange={e => void handleMoveFolder(book.id, e.target.value || null)}
                className="rounded-lg border border-fc-control bg-[var(--fc-ui-workspace)] px-2 py-1 text-xs font-medium text-[var(--fc-ui-text)]"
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
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            title="Gắn tag chủ đề, level, kỹ năng, dạng bài"
            onClick={() => setTagTarget(book)}
            className="inline-flex min-h-[var(--fc-tap-min)] items-center gap-1 rounded-lg border border-fc-control bg-white px-2.5 py-2 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-fc-selected"
          >
            <Tag className="size-3.5" aria-hidden="true" />
            <span>Tag</span>
          </button>
          <button
            type="button"
            title="Quản lý lượt giao cho nhiều lớp / học viên"
            onClick={() => setDistTarget(book)}
            className="inline-flex min-h-[var(--fc-tap-min)] items-center gap-1 rounded-lg border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-2.5 py-2 text-xs font-bold text-[var(--fc-study-primary)]"
          >
            <Send className="size-3.5" aria-hidden="true" />
            <span>Giao đợt</span>
          </button>
          <CopyStudentLinkButton
            target={{ kind: 'text_worksheet', worksheetId: book.id }}
            title={book.title}
            isDraft={book.status !== 'published'}
            showZaloInvite
            variant="compact"
            testId={`copy-worksheet-link-${book.id}`}
            onNotify={notify}
          />
          <button type="button" className={secondary} onClick={() => open(book.id)}>Mở phiếu &amp; chấm bài</button>
          <button
            type="button"
            disabled={busy}
            data-testid={`delete-worksheet-${book.id}`}
            aria-label={`Xóa phiếu ${book.title}`}
            title="Xóa phiếu bài tập"
            onClick={() => setDeleteTarget(book)}
            className="inline-flex min-h-[var(--fc-tap-min)] items-center gap-1 rounded-lg border border-fc-control bg-white px-2.5 py-2 text-sm font-semibold text-fc-muted transition-colors hover:border-[var(--fc-study-error)]/40 hover:bg-[var(--fc-study-error-bg)] hover:text-[var(--fc-study-error)] disabled:opacity-50"
          >
            <Trash2 className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Xóa</span>
          </button>
        </div>
      </div>
      );
      })}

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

      {distTarget && (
        <DistributionManagerModal
          open
          onClose={() => setDistTarget(null)}
          sourceKind="worksheet"
          sourceId={distTarget.id}
          sourceTitle={distTarget.title}
          sourceMeta={classes.find(c => c.id === distTarget.worksheet_class_id)?.name}
          sourceTags={distTarget.tags ?? []}
          folderPath={formatFolderPath(folders, distTarget.folder_id)}
          distributions={distBySource.get(`worksheet:${distTarget.id}`) ?? []}
          classes={classes}
          students={workspace.students}
          onSaveDistribution={input => handleSaveDistribution(distTarget, input)}
          onDeleteDistribution={dist => handleDeleteDistribution(distTarget, dist)}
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
