import { useRef, useState } from 'react';
import { ClipboardList, Plus, Trash2 } from 'lucide-react';
import { dataService } from '../../services/dataService';
import type { ReadingBookRecord, WorkspaceSnapshot } from '../../types';
import { canConvertToWorksheet, getWorksheetRoster } from '../../utils/classWorksheet';
import type { ParsedReadingBookDraft } from '../../utils/readingBulkParser';
import { ConfirmModal } from '../ui/ConfirmModal';
import { CopyStudentLinkButton } from './shared/CopyStudentLinkButton';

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
  const lock = useRef(false);
  const books = workspace.readingBooks ?? [];
  const classes = workspace.classes ?? [];
  const available = classes.filter(c => !c.is_archived);
  const roster = getWorksheetRoster(workspace, classId);
  const existing = books.find(book => !book.worksheet_class_id && book.id === sourceId);
  const worksheets = books.filter(b => b.worksheet_class_id &&
    (selectedClassId === 'all' || selectedClassId === b.worksheet_class_id));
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
      {worksheets.map(book => <div key={book.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3">
        <div><h3 className="break-words font-bold">{book.title}</h3>
          <p className="text-sm">{book.status === 'published' ? 'Đã giao' : 'Bản nháp'} · {classes.find(c => c.id === book.worksheet_class_id)?.name ?? 'Lớp không còn hoạt động'} · {book.assigned_student_ids.length} người nhận</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
      </div>)}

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
