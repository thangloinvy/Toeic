import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardList, KeyRound, Pencil, Plus, Video } from 'lucide-react';
import type { ClassRecord } from '../../../types';
import type { VideoWorksheet, VideoWorksheetInput, VideoWorksheetSummary } from '../../../types/videoWorksheet';
import { videoWorksheetService } from '../../../services/modules/videoWorksheetService';
import { TeacherVideoAnswerKeyModal } from './TeacherVideoAnswerKeyModal';
import { TeacherVideoAssignmentEditor } from './TeacherVideoAssignmentEditor';
import { videoTeacherButton, videoTeacherPrimary } from './TeacherVideoDialog';
import { TeacherVideoPublishedEditor } from './TeacherVideoPublishedEditor';
import { TeacherVideoSubmissions } from './TeacherVideoSubmissions';
import { startTeacherVideoRequest } from './teacherVideoRequest';
import { CopyStudentLinkButton } from '../shared/CopyStudentLinkButton';

type Panel =
  | { type: 'published'; row: VideoWorksheet }
  | { type: 'editor'; row: VideoWorksheet | null }
  | { type: 'answer_keys'; row: VideoWorksheet }
  | { type: 'submissions'; row: VideoWorksheet };

function summarize(row: VideoWorksheet): VideoWorksheetSummary {
  const { id, class_id, title, video_url, status, created_at, updated_at, questions } = row;
  return { id, class_id, title, video_url, status, created_at, updated_at, question_count: questions.length };
}

export function TeacherVideoAssignments({ classes, selectedClassId, onNotify }: {
  classes: readonly ClassRecord[];
  selectedClassId: string;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const activeClasses = useMemo(() => classes.filter(item => !item.is_archived)
    .sort((a, b) => a.name.localeCompare(b.name, 'vi')), [classes]);
  const classNames = useMemo(() => new Map(classes.map(item => [item.id, item.name])), [classes]);
  const [rows, setRows] = useState<VideoWorksheetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const mounted = useRef(false);
  const detailRequest = useRef(false);
  const opener = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    videoWorksheetService.listTeacher()
      .then(items => { if (current) setRows(items); })
      .catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'Không tải được danh sách bài tập video.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [reload]);

  function dismissPanel() {
    setPanel(null);
    requestAnimationFrame(() => opener.current?.focus());
  }

  async function openDetails(type: 'editor' | 'answer_keys' | 'submissions', row: VideoWorksheetSummary, button: HTMLButtonElement) {
    if (detailRequest.current) return;
    detailRequest.current = true;
    opener.current = button;
    setOpening(row.id);
    try {
      const { result } = startTeacherVideoRequest(signal => videoWorksheetService.getTeacher(row.id, signal));
      const detail = await result;
      if (detail.id !== row.id || detail.class_id !== row.class_id) throw new Error('Máy chủ trả về bài video không khớp.');
      if (!mounted.current) return;
      setPanel({ type: type === 'editor' && detail.status === 'published' ? 'published' : type, row: detail });
    } catch (error) {
      if (mounted.current) onNotify(error instanceof Error ? error.message : 'Chưa mở được bài tập video.', 'error');
    } finally {
      detailRequest.current = false;
      if (mounted.current) setOpening(null);
    }
  }

  async function save(input: VideoWorksheetInput) {
    let row: VideoWorksheet;
    try {
      row = await videoWorksheetService.saveTeacher(input);
    } catch (error) {
      // A connection may fail after insert. Reconcile this same key, never start a second insert.
      const existing = input.create_key
        ? await videoWorksheetService.getTeacher(input.create_key).catch(() => null)
        : null;
      if (existing && mounted.current) {
        setRows(items => [summarize(existing), ...items.filter(item => item.id !== existing.id)]);
        throw new Error('Lần lưu trước đã tạo một bài trong danh sách. Đóng biểu mẫu này rồi mở Chỉnh sửa để cập nhật bài đó.');
      }
      throw error;
    }
    if (!mounted.current) return;
    setRows(items => [summarize(row), ...items.filter(item => item.id !== row.id)]);
    dismissPanel();
    const className = classNames.get(row.class_id) ?? 'lớp đã chọn';
    onNotify(row.status === 'draft' ? 'Đã lưu bản nháp video.'
      : `Đã giao bài tập video cho ${className}.`, 'success');
  }

  const scoped = selectedClassId === 'all' ? rows : rows.filter(item => item.class_id === selectedClassId);

  return (
    <section className="rounded-xl border border-[var(--atelier-rule)] bg-white px-4 py-3 sm:px-5"
      aria-labelledby="teacher-video-heading" data-testid="teacher-video-assignments">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="teacher-video-heading" className="flex items-center gap-2 text-base font-bold text-[var(--atelier-ink)]">
            <Video className="size-5 shrink-0" aria-hidden="true" /> Bài tập Video
          </h2>
          <p className="mt-1 text-sm text-[var(--atelier-muted)]">Phiếu học tập theo video, câu trả lời mở và nhận xét của giáo viên.</p>
        </div>
        <button type="button" disabled={loading || Boolean(error) || opening !== null || activeClasses.length === 0}
          className={videoTeacherPrimary} onClick={event => { opener.current = event.currentTarget; setPanel({ type: 'editor', row: null }); }}>
          <Plus className="size-4" aria-hidden="true" /> Tạo bài tập Video
        </button>
      </div>

      {loading ? <p role="status" className="mt-3 text-sm text-[var(--atelier-muted)]">Đang tải bài tập video…</p>
        : error ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-[var(--atelier-danger)]">{error}</p>
            <button type="button" className={videoTeacherButton} onClick={() => setReload(value => value + 1)}>Thử tải lại</button>
          </div>
        ) : scoped.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--atelier-muted)]">
            {activeClasses.length === 0 ? 'Cần có lớp đang hoạt động trước khi tạo bài tập Video.'
              : selectedClassId === 'all' ? 'Chưa có bài tập video.' : 'Lớp đang xem chưa có bài tập video.'}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--atelier-rule)] border-t border-[var(--atelier-rule)]">
            {scoped.map(item => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5" data-testid="teacher-video-row">
                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="break-words text-sm font-bold text-[var(--atelier-ink)] [overflow-wrap:anywhere]">{item.title}</h3>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--atelier-muted)]">
                    <strong className={item.status === 'published' ? 'text-[var(--atelier-success)]' : ''}>
                      {item.status === 'published' ? 'Đã giao' : 'Bản nháp'}
                    </strong>
                    <span>{classNames.get(item.class_id) ?? 'Lớp không còn hiển thị'}</span>
                    <span>{item.question_count} câu trả lời mở</span>
                    {!item.video_url && <span>Chưa có liên kết video</span>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <CopyStudentLinkButton
                    target={{ kind: 'video_worksheet', videoId: item.id }}
                    title={item.title}
                    isDraft={item.status !== 'published'}
                    showZaloInvite
                    variant="compact"
                    testId={`copy-video-link-${item.id}`}
                    onNotify={onNotify}
                  />
                  <button type="button" className={videoTeacherButton} disabled={opening !== null}
                    onClick={event => void openDetails('answer_keys', item, event.currentTarget)}>
                    <KeyRound className="size-4" aria-hidden="true" /> Đáp án
                  </button>
                  <button type="button" className={videoTeacherButton} disabled={opening !== null}
                    onClick={event => void openDetails('editor', item, event.currentTarget)}>
                    <Pencil className="size-4" aria-hidden="true" /> Chỉnh sửa
                  </button>
                  {item.status === 'published' && <>
                    <button type="button" className={videoTeacherButton} disabled={opening !== null}
                      onClick={event => void openDetails('submissions', item, event.currentTarget)}>
                      <ClipboardList className="size-4" aria-hidden="true" /> Bài nộp
                    </button>
                  </>}
                </div>
              </li>
            ))}
          </ul>
        )}
      {opening && <p role="status" className="mt-2 text-sm text-[var(--atelier-muted)]">Đang mở bài tập video…</p>}
      {panel?.type === 'editor' && (
        <TeacherVideoAssignmentEditor assignment={panel.row} classes={activeClasses}
          onDismiss={dismissPanel} onSave={save} />
      )}
      {panel?.type === 'published' && (
        <TeacherVideoPublishedEditor key={panel.row.id} assignment={panel.row} onDismiss={dismissPanel}
          groupName={classNames.get(panel.row.class_id) ?? 'Lớp không còn hiển thị'}
          editable={activeClasses.some(item => item.id === panel.row.class_id)}
          onMetadataSaved={saved => setRows(items => items.map(item => item.id === saved.id ? summarize(saved) : item))} />
      )}
      {panel?.type === 'answer_keys' && (
        <TeacherVideoAnswerKeyModal key={panel.row.id} assignment={panel.row} onDismiss={dismissPanel}
          onSaved={() => onNotify('Đã lưu bộ đáp án bài tập video.', 'success')} />
      )}
      {panel?.type === 'submissions' && (
        <TeacherVideoSubmissions assignment={panel.row} onDismiss={dismissPanel} />
      )}
    </section>
  );
}
