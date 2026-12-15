import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { VideoWorksheetSaveUnconfirmed, videoWorksheetService } from '../../../services/modules/videoWorksheetService';
import {
  isWorksheetHiddenAnswerSet, normalizeVideoWorksheetUrl, VIDEO_WORKSHEET_LIMITS, type VideoWorksheet, type VideoWorksheetRevisionDetail,
} from '../../../types/videoWorksheet';
import { buildWorksheetAuthorLayout, normalizeWorksheetRevisionMarkdown, validateWorksheetRevisionEdit, type InlineAnswerSlot } from '../../../utils/videoWorksheetInlineAnswers';
import { VideoWorksheetMarkdown } from '../../shared/video-worksheet/VideoWorksheetMarkdown';
import { TeacherVideoDialog, videoTeacherButton, videoTeacherInput, videoTeacherPrimary } from './TeacherVideoDialog';
import { startTeacherVideoRequest, TeacherVideoRequestStopped } from './teacherVideoRequest';

const sections = ['metadata', 'content'] as const;
const sectionLabels = { metadata: 'Thông tin & video', content: 'Nội dung bài' };
type Section = typeof sections[number];
type Notice = { kind: 'error' | 'saved'; text: string };
type ContentDraft = { detail: VideoWorksheetRevisionDetail; instructions: string; guidance: string; hiddenIndexes: number[] };
const sectionStyle = 'min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6';
const fieldsetStyle = 'min-w-0 space-y-4';
const uncertainMessage = 'Chưa xác nhận được lần lưu. Máy chủ có thể đã lưu. Để kiểm tra, thử lại đúng bản vừa gửi; thay đổi vẫn được giữ.';
const publisherPreview = 'Khi lưu, bản mới có hiệu lực ngay cho cả lớp. Học viên đang mở phiếu sẽ thấy cập nhật sau vài giây khi có mạng. Bản nháp, bài đã nộp và thứ tự ô trả lời không thay đổi.';

const equalHidden = (left: readonly number[] | undefined, right: readonly number[] | undefined) =>
  (left?.length ?? 0) === (right?.length ?? 0) && (left ?? []).every((index, i) => right?.[i] === index);

function fromRevision(detail: VideoWorksheetRevisionDetail): ContentDraft {
  const hiddenIndexes = detail.hidden_answer_indexes;
  if (hiddenIndexes !== undefined && !isWorksheetHiddenAnswerSet(hiddenIndexes, detail.assignment.questions.length)) {
    throw new Error('Không xác nhận được những câu đang ẩn.');
  }
  return { detail, instructions: detail.editable_source ?? detail.assignment.instructions,
    guidance: detail.teacher_guidance, hiddenIndexes: hiddenIndexes ?? [] };
}

export function TeacherVideoPublishedEditor({ assignment, groupName, editable, onDismiss, onMetadataSaved }: {
  assignment: VideoWorksheet;
  groupName: string;
  editable: boolean;
  onDismiss: () => void;
  onMetadataSaved: (row: VideoWorksheet) => void;
}) {
  const id = useId();
  const [section, setSection] = useState<Section>('metadata');
  const [focusedTab, setFocusedTab] = useState<Section>('metadata');
  const [savedMetadata, setSavedMetadata] = useState(assignment);
  const [title, setTitle] = useState(assignment.title);
  const [video, setVideo] = useState(assignment.video_url ?? '');
  const [content, setContent] = useState<ContentDraft | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [preview, setPreview] = useState(false);
  const [contentView, setContentView] = useState<'markdown' | 'questions' | 'student'>('markdown');
  const [busy, setBusy] = useState<Section | null>(null);
  const [discard, setDiscard] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState<Partial<Record<Section, boolean>>>({});
  const [notices, setNotices] = useState<Partial<Record<Section, Notice>>>({});
  const tabs = useRef<Partial<Record<Section, HTMLButtonElement | null>>>({});
  const titleRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const questionListRef = useRef<HTMLElement>(null);
  const studentPreviewRef = useRef<HTMLElement>(null);
  const questionsTriggerRef = useRef<HTMLButtonElement>(null);
  const markdownRef = useRef<HTMLTextAreaElement>(null);
  const viewFocus = useRef<'questions' | 'student' | 'markdown' | null>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const active = useRef(false);
  const reading = useRef(false);
  const lock = useRef(false);
  const stopSave = useRef<(() => void) | null>(null);
  const stopLoad = useRef<(() => void) | null>(null);
  const lastRequest = useRef<{ revision: number; instructions: string; guidance: string; hiddenIndexes?: number[]; id: string } | null>(null);

  const metadataDirty = title !== savedMetadata.title || video !== (savedMetadata.video_url ?? '');
  const contentDirty = content !== null && (
    content.instructions !== (content.detail.editable_source ?? content.detail.assignment.instructions) ||
    content.guidance !== content.detail.teacher_guidance ||
    !equalHidden(content.hiddenIndexes, content.detail.hidden_answer_indexes)
  );
  const savedSource = content?.detail.editable_source;
  const typedSource = content?.instructions;
  const expectedCount = content?.detail.assignment.questions.length;
  const questionEditing = section === 'content' && contentView === 'questions';
  const markerIssue = useMemo(() => {
    if (!questionEditing || savedSource == null || typedSource == null || typedSource === savedSource || expectedCount === undefined) return null;
    return validateWorksheetRevisionEdit(savedSource, typedSource, expectedCount)
      ?? validateWorksheetRevisionEdit(savedSource, normalizeWorksheetRevisionMarkdown(typedSource), expectedCount);
  }, [questionEditing, savedSource, typedSource, expectedCount]);
  const questionLabels = useMemo(() => {
    if (!questionEditing || savedSource == null || typedSource == null || expectedCount === undefined) return null;
    const result = buildWorksheetAuthorLayout(markerIssue ? savedSource : typedSource);
    return result.kind === 'inline' && result.questions.length === expectedCount ? result.questions : null;
  }, [questionEditing, savedSource, typedSource, markerIssue, expectedCount]);

  // With invalid local markers, the student preview uses the last saved
  // Markdown. It must not imply the invalid draft is the version being shown.
  const previewContent = useMemo(() => {
    if (contentView !== 'student' || !content || savedSource == null || typedSource == null) return content;
    const issue = typedSource === savedSource ? null : (
      validateWorksheetRevisionEdit(savedSource, typedSource, content.detail.assignment.questions.length)
      ?? validateWorksheetRevisionEdit(savedSource, normalizeWorksheetRevisionMarkdown(typedSource), content.detail.assignment.questions.length)
    );
    return issue ? { ...content, instructions: savedSource } : content;
  }, [content, contentView, savedSource, typedSource]);
  const deferredPreview = useDeferredValue(preview && contentView === 'markdown' ? previewContent : null);
  const previewDraft = contentView === 'student' ? previewContent : deferredPreview;
  const layout = useMemo(() => {
    if (!previewDraft || previewDraft.detail.editable_source === null) return null;
    const result = buildWorksheetAuthorLayout(previewDraft.instructions);
    return result.kind === 'inline' && result.layout.count === previewDraft.detail.assignment.questions.length ? result.layout : null;
  }, [previewDraft]);

  useEffect(() => {
    active.current = true;
    tabs.current.metadata?.focus();
    return () => { active.current = false; stopSave.current?.(); stopLoad.current?.(); };
  }, []);
  useEffect(() => { if (discard) keepRef.current?.focus(); }, [discard]);

  useEffect(() => {
    if (section !== 'content' || viewFocus.current !== contentView) return;
    viewFocus.current = null;
    if (contentView === 'questions') {
      const panel = questionListRef.current;
      // Focus inside the newly mounted, compact view itself. Unlike the full
      // worksheet preview, no delayed render or textarea scrolling is needed.
      const target = panel?.querySelector<HTMLButtonElement>('button[data-repair-markers]:enabled')
        ?? panel?.querySelector<HTMLButtonElement>('button[data-question-action]:enabled') ?? panel;
      target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      target?.focus({ preventScroll: true });
    } else if (contentView === 'student') studentPreviewRef.current?.focus();
    else (markdownRef.current ?? questionsTriggerRef.current)?.focus();
  }, [contentView, section]);

  function openContentView(next: 'markdown' | 'questions' | 'student') {
    viewFocus.current = next;
    setContentView(next);
  }

  function announce(area: Section, notice?: Notice) {
    setNotices(previous => ({ ...previous, [area]: notice }));
  }

  async function loadContent() {
    if (reading.current || content) return;
    reading.current = true;
    setContentLoading(true);
    setLoadError('');
    try {
      const request = startTeacherVideoRequest(signal => videoWorksheetService.getTeacherRevision(assignment.id, signal));
      stopLoad.current = request.stop;
      const detail = await request.result;
      if (detail.assignment.id !== assignment.id || detail.assignment.class_id !== assignment.class_id) {
        throw new Error('Máy chủ trả về bài video không khớp.');
      }
      if (active.current) setContent(fromRevision(detail));
    } catch (reason) {
      if (active.current) setLoadError(reason instanceof Error ? reason.message : 'Chưa tải được nội dung bài.');
    } finally {
      reading.current = false;
      stopLoad.current = null;
      if (active.current) setContentLoading(false);
    }
  }

  function choose(next: Section) {
    if (lock.current || discard) return;
    setSection(next);
    if (next === 'content' && !loadError) void loadContent();
  }

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, from: Section) {
    const next = event.key === 'Home' ? 'metadata' : event.key === 'End' ? 'content'
      : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? (from === 'metadata' ? 'content' : 'metadata') : null;
    if (!next || lock.current || discard) return;
    event.preventDefault();
    // The first content panel needs a network read. Move focus without activating it.
    tabs.current[next]?.focus();
  }

  function keepEditing() {
    setDiscard(false);
    requestAnimationFrame(() => {
      const previousFocus = restoreRef.current;
      if (previousFocus?.isConnected && !previousFocus.matches(':disabled')) previousFocus.focus();
      else tabs.current[section]?.focus();
    });
  }

  function close() {
    if (discard) { keepEditing(); return; }
    if (!metadataDirty && !contentDirty) { onDismiss(); return; }
    restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // × / Escape mean close, so stop waiting and proceed to the same explicit
    // discard prompt. The dedicated “Dừng chờ” action stays in the editor.
    stopSave.current?.();
    setDiscard(true);
  }

  async function waitForSave<T>(save: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const request = startTeacherVideoRequest(save);
    stopSave.current = request.stop;
    try {
      return await request.result;
    } finally {
      stopSave.current = null;
    }
  }

  function handleSaveError(area: Section, reason: unknown, fallback: string) {
    const uncertain = reason instanceof VideoWorksheetSaveUnconfirmed || reason instanceof TeacherVideoRequestStopped;
    setUnconfirmed(previous => ({ ...previous, [area]: uncertain }));
    announce(area, { kind: 'error', text: uncertain ? uncertainMessage : reason instanceof Error ? reason.message : fallback });
  }

  async function saveMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (section !== 'metadata' || !metadataDirty || !editable || lock.current || discard) return;
    const nextTitle = title.trim();
    announce('metadata');
    if (!nextTitle) {
      announce('metadata', { kind: 'error', text: 'Nhập tên bài tập.' });
      titleRef.current?.focus();
      return;
    }
    let nextVideo: string | null;
    try {
      nextVideo = normalizeVideoWorksheetUrl(video);
    } catch (reason) {
      announce('metadata', { kind: 'error', text: reason instanceof Error ? reason.message : 'Chỉ dùng liên kết video HTTPS hợp lệ.' });
      urlRef.current?.focus();
      return;
    }

    lock.current = true;
    setBusy('metadata');
    try {
      // The legacy save RPC requires immutable v1 fields. Never pass the versioned
      // Markdown projection, or either draft from the other section, into this call.
      const result = await waitForSave(signal => videoWorksheetService.saveTeacher({
        id: assignment.id, class_id: assignment.class_id, instructions: assignment.instructions,
        questions: assignment.questions, status: 'published', title: nextTitle, video_url: nextVideo,
      }, signal));
      if (result.id !== assignment.id || result.class_id !== assignment.class_id || result.status !== 'published' ||
          result.title !== nextTitle || result.video_url !== nextVideo) {
        throw new VideoWorksheetSaveUnconfirmed();
      }
      if (!active.current) return;
      setUnconfirmed(previous => ({ ...previous, metadata: false }));
      setSavedMetadata(result);
      setTitle(result.title);
      setVideo(result.video_url ?? '');
      onMetadataSaved(result);
      announce('metadata', { kind: 'saved', text: 'Đã lưu thông tin & video. Nội dung bài không thay đổi.' });
    } catch (reason) {
      if (active.current) handleSaveError('metadata', reason, 'Chưa lưu được thông tin. Thay đổi đang sửa vẫn được giữ.');
    } finally {
      lock.current = false;
      if (active.current) {
        setBusy(null);
        requestAnimationFrame(() => { if (document.activeElement === document.body) tabs.current.metadata?.focus(); });
      }
    }
  }

  function toggleQuestion(index: number) {
    if (!content || content.detail.hidden_answer_indexes === undefined || !editable || lock.current || unconfirmed.content) return;
    const hidden = content.hiddenIndexes.includes(index);
    if (!hidden && content.hiddenIndexes.length >= assignment.questions.length - 1) return;
    const hiddenIndexes = hidden ? content.hiddenIndexes.filter(i => i !== index)
      : [...content.hiddenIndexes, index].sort((a, b) => a - b);
    setContent({ ...content, hiddenIndexes });
    announce('content');
  }

  function visibilityControl(index: number, label: string) {
    if (!content || content.detail.hidden_answer_indexes === undefined) return null;
    const hidden = content.hiddenIndexes.includes(index);
    const last = !hidden && content.hiddenIndexes.length >= assignment.questions.length - 1;
    return <span className="inline-flex max-w-full flex-wrap items-center gap-2 p-1" data-testid={`worksheet-slot-visibility-${index}`}>
      {hidden && <span className="rounded bg-[var(--atelier-paper)] px-2 text-xs font-semibold">Đã ẩn trong đề</span>}
      <button type="button" data-question-action className={videoTeacherButton} disabled={Boolean(busy) || discard || !editable || Boolean(unconfirmed.content) || last}
        aria-label={`${hidden ? 'Hiện lại' : 'Ẩn câu khỏi đề'} · Ô ${index + 1}: ${label.slice(0, 160)}`}
        onClick={() => toggleQuestion(index)}>{hidden ? 'Hiện lại' : 'Ẩn câu khỏi đề'}</button>
      {last && <span className="text-xs text-[var(--atelier-muted)]">Giữ ít nhất một câu.</span>}
    </span>;
  }

  function previewSlot(slot: InlineAnswerSlot) {
    return <span className="inline-flex max-w-full items-center rounded border border-[var(--atelier-rule)] p-1 text-xs">
      Ô trả lời {slot.index + 1}
    </span>;
  }

  async function saveContent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (section !== 'content' || !content || !contentDirty || !editable || lock.current || discard) return;
    const { detail } = content;
    // A timeout does not prove that the write failed. Retry the exact request
    // key and snapshot; the version RPC safely returns the already-saved revision.
    const retry = unconfirmed.content ? lastRequest.current : null;
    const { instructions: typedInstructions, guidance } = retry ?? content;
    let instructions = typedInstructions;
    const hiddenIndexes = retry ? retry.hiddenIndexes
      : equalHidden(content.hiddenIndexes, detail.hidden_answer_indexes) ? undefined : content.hiddenIndexes;
    announce('content');
    // Guidance-only edits do not rewrite or revalidate immutable older
    // Markdown. The RPC compares this exact body to the current revision.
    if (detail.editable_source !== null && typedInstructions !== detail.editable_source) {
      const normalized = normalizeWorksheetRevisionMarkdown(typedInstructions);
      const issue = validateWorksheetRevisionEdit(detail.editable_source, typedInstructions, assignment.questions.length)
        ?? (normalized === typedInstructions ? null : validateWorksheetRevisionEdit(detail.editable_source, normalized, assignment.questions.length));
      if (issue) {
        announce('content', { kind: 'error', text: issue });
        return;
      }
      instructions = normalized;
    }

    lock.current = true;
    setBusy('content');
    const previous = lastRequest.current;
    try {
      const requestId = previous?.revision === detail.revision && previous.instructions === instructions && previous.guidance === guidance &&
          (previous.hiddenIndexes === undefined) === (hiddenIndexes === undefined) && equalHidden(previous.hiddenIndexes, hiddenIndexes)
        ? previous.id : crypto.randomUUID();
      lastRequest.current = { revision: detail.revision, instructions, guidance, hiddenIndexes, id: requestId };
      const result = await waitForSave(signal => videoWorksheetService.saveTeacherRevision(assignment.id, detail.revision, requestId, instructions, guidance, signal, hiddenIndexes));
      if (result.assignment.id !== assignment.id || result.assignment.class_id !== assignment.class_id ||
          result.revision !== detail.revision + 1 || result.assignment.instructions !== instructions || result.teacher_guidance !== guidance ||
          (hiddenIndexes !== undefined && (result.hidden_answer_indexes === undefined || !equalHidden(result.hidden_answer_indexes, hiddenIndexes)))) {
        throw new VideoWorksheetSaveUnconfirmed();
      }
      if (!active.current) return;
      setUnconfirmed(previous => ({ ...previous, content: false }));
      setContent(fromRevision(result));
      lastRequest.current = null;
      announce('content', { kind: 'saved', text: hiddenIndexes === undefined
        ? 'Đã lưu nội dung bài cho cả lớp. Thông tin & video không thay đổi.'
        : 'Đã lưu nội dung bài cho cả lớp. Câu trả lời đã có và bài đã nộp vẫn được giữ.' });
    } catch (reason) {
      if (active.current) handleSaveError('content', reason, 'Chưa lưu được nội dung. Các chỉnh sửa đang soạn vẫn được giữ.');
    } finally {
      lock.current = false;
      if (active.current) {
        setBusy(null);
        requestAnimationFrame(() => { if (document.activeElement === document.body) tabs.current.content?.focus(); });
      }
    }
  }

  const dirtyBySection = { metadata: metadataDirty, content: contentDirty };
  const notice = notices[section];
  return (
    <TeacherVideoDialog title="Chỉnh sửa bài tập Video" description={savedMetadata.title} busy={discard} onDismiss={close}>
      <div className="shrink-0 space-y-2 border-b border-[var(--atelier-rule)] px-4 py-3 sm:px-6">
        <div role="tablist" aria-label="Các phần chỉnh sửa bài tập Video" className="grid grid-cols-2 gap-2"
          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocusedTab(section); }}>
          {sections.map(item => (
            <button type="button" role="tab" id={`${id}-${item}-tab`} key={item}
              ref={element => { tabs.current[item] = element; }}
              aria-selected={section === item} aria-controls={`${id}-${item}-panel`}
              aria-describedby={dirtyBySection[item] ? `${id}-${item}-dirty` : undefined}
              disabled={Boolean(busy) || discard} tabIndex={focusedTab === item ? 0 : -1}
              onKeyDown={event => handleTabKey(event, item)} onFocus={() => setFocusedTab(item)} onClick={() => choose(item)}
              className={`${section === item ? videoTeacherPrimary : videoTeacherButton} flex-col gap-0 px-2 text-center`}>
              <span>{sectionLabels[item]}</span>
              {dirtyBySection[item] && <span id={`${id}-${item}-dirty`} aria-hidden="true" className="text-xs font-normal">Chưa lưu</span>}
            </button>
          ))}
        </div>
        <p className="text-xs text-[var(--atelier-muted)]">Hai phần được lưu riêng. Đổi tab không mất nội dung đang sửa.</p>
      </div>

      <section role="tabpanel" id={`${id}-metadata-panel`} aria-labelledby={`${id}-metadata-tab`}
        tabIndex={discard ? -1 : 0} inert={discard} hidden={section !== 'metadata'} className={sectionStyle}>
        <form id={`${id}-metadata-form`} onSubmit={saveMetadata}>
          <fieldset disabled={Boolean(busy) || discard || !editable} className={fieldsetStyle}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <label className="text-sm font-bold" htmlFor={`${id}-title`}>Tên bài tập</label>
                <input ref={titleRef} id={`${id}-title`} value={title} readOnly={Boolean(unconfirmed.metadata)} maxLength={VIDEO_WORKSHEET_LIMITS.title} required
                  onChange={event => { setTitle(event.target.value); announce('metadata'); }} className={videoTeacherInput} />
              </div>
              <div className="min-w-0 space-y-1">
                <label className="text-sm font-bold" htmlFor={`${id}-class`}>Lớp nhận bài</label>
                <input id={`${id}-class`} value={groupName} disabled className={videoTeacherInput} />
                <p className="text-xs text-[var(--atelier-muted)]">Không đổi lớp khi bài đã được giao.</p>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-bold" htmlFor={`${id}-url`}>Liên kết video <span className="font-normal">(không bắt buộc)</span></label>
              <input ref={urlRef} id={`${id}-url`} name="video_url" readOnly={Boolean(unconfirmed.metadata)} inputMode="url" autoComplete="off" spellCheck={false}
                value={video} onChange={event => { setVideo(event.target.value); announce('metadata'); }}
                maxLength={VIDEO_WORKSHEET_LIMITS.videoUrl} placeholder="https://…" aria-describedby={`${id}-url-help`} className={videoTeacherInput} />
              <p id={`${id}-url-help`} className="text-xs text-[var(--atelier-muted)]">
                Dùng liên kết HTTPS của YouTube, Vimeo, Google Drive hoặc link tải file .mp4 trực tiếp từ GitHub Release của kho thangloinvy/toeic-vocabulary-gif.
              </p>
            </div>
          </fieldset>
        </form>
      </section>

      <section role="tabpanel" id={`${id}-content-panel`} aria-labelledby={`${id}-content-tab`}
        tabIndex={discard ? -1 : 0} inert={discard} hidden={section !== 'content'} className={sectionStyle}>
        {contentLoading && <p role="status" className="text-sm text-[var(--atelier-muted)]">Đang tải nội dung bài…</p>}
        {loadError && <div className="space-y-2">
          <p role="alert" className="text-sm text-[var(--atelier-danger)]">{loadError}</p>
          <button type="button" disabled={discard} className={videoTeacherButton} onClick={() => { tabs.current.content?.focus(); void loadContent(); }}>Thử tải lại nội dung</button>
        </div>}
        {content && (
          <form id={`${id}-content-form`} onSubmit={saveContent} className="min-w-0 space-y-4">
            {content.detail.hidden_answer_indexes !== undefined ? (
              <div role="group" aria-label="Cách sửa nội dung bài" className="grid min-w-0 grid-cols-2 gap-2 text-center">
                <button type="button" className={contentView === 'markdown' ? videoTeacherPrimary : videoTeacherButton}
                  aria-pressed={contentView === 'markdown'} disabled={Boolean(busy) || discard}
                  onClick={() => { if (contentView !== 'markdown') openContentView('markdown'); }}>Sửa Markdown</button>
                <button type="button" ref={questionsTriggerRef} aria-controls={`${id}-questions`}
                  disabled={Boolean(busy) || discard}
                  aria-pressed={contentView !== 'markdown'} className={contentView !== 'markdown' ? videoTeacherPrimary : videoTeacherButton}
                  onClick={() => { if (contentView !== 'questions') openContentView('questions'); }}>Ẩn hoặc hiện câu hỏi</button>
              </div>
            ) : <p role="status" className="text-sm">Chưa tải được công cụ ẩn hoặc hiện câu hỏi. Sao chép phần đang soạn trước khi tải lại trang.</p>}
            <div className="space-y-2 rounded-lg bg-[var(--atelier-paper)] p-3 text-sm">
              <p>Phiên bản {content.detail.revision}. {publisherPreview}</p>
            </div>
            <fieldset disabled={Boolean(busy) || discard} hidden={contentView !== 'markdown'} className={fieldsetStyle}>
              {content.detail.editable_source === null
                ? <div className="space-y-2">
                  <p className="text-sm">Phiếu cũ dùng câu hỏi riêng. Cô có thể xem trước phiếu và sửa lời dặn bổ sung; các câu hỏi đã giao không thay đổi.</p>
                  <details className="rounded-lg border border-[var(--atelier-rule)] px-3">
                    <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold focus-visible:outline-2">Câu hỏi đã giao</summary>
                    <ol className="list-decimal space-y-1 pb-3 pl-5 text-sm [overflow-wrap:anywhere]">
                      {assignment.questions.map((question, index) => <li key={index}>{question}</li>)}
                    </ol>
                  </details>
                </div>
                : <label className="block text-sm font-semibold">
                  Nội dung Markdown
                  <textarea ref={markdownRef} className={`${videoTeacherInput} resize-y font-mono`} rows={10} aria-label="Nội dung Markdown"
                    readOnly={!editable || Boolean(unconfirmed.content)} maxLength={VIDEO_WORKSHEET_LIMITS.instructions} value={content.instructions}
                    aria-describedby={`${id}-markers`}
                    onChange={event => { setContent({ ...content, instructions: event.target.value }); announce('content'); }} />
                  <span id={`${id}-markers`} className="mt-1 block text-xs font-normal text-[var(--atelier-muted)]">
                    Có thể sửa câu hỏi, tiêu đề, dòng trống và định dạng. Giữ nguyên từng mã (ví dụ [[answer:1]]) trên dòng câu hỏi, ô bảng hoặc ảnh đang gắn với mã. Nếu cần thêm hướng dẫn mới, dùng ô Lời dặn bổ sung.
                  </span>
                </label>}
              <label className="block text-sm font-semibold">
                Lời dặn bổ sung (Markdown)
                <textarea className={videoTeacherInput} rows={4} aria-label="Lời dặn bổ sung (Markdown)"
                  readOnly={!editable || Boolean(unconfirmed.content)} maxLength={4000} value={content.guidance}
                  onChange={event => { setContent({ ...content, guidance: event.target.value }); announce('content'); }} />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={videoTeacherButton} aria-expanded={preview} aria-controls={`${id}-preview`}
                  onClick={() => setPreview(value => !value)}>{preview ? 'Ẩn xem trước' : 'Xem trước Markdown'}</button>
              </div>
            </fieldset>
            <section id={`${id}-questions`} ref={questionListRef} tabIndex={-1}
              hidden={contentView !== 'questions'} aria-label="Quản lý câu hỏi" className="min-w-0 space-y-3">
              {contentView === 'questions' && <>
                <div className="space-y-2 rounded-lg bg-[var(--atelier-paper)] p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p aria-live="polite"><strong>{content.hiddenIndexes.length} câu ẩn.</strong> Thay đổi chỉ áp dụng sau khi lưu.</p>
                    <button type="button" className={videoTeacherButton} disabled={Boolean(busy) || discard}
                      onClick={() => openContentView('student')}>Xem đề học viên</button>
                  </div>
                  <p>Chọn câu bằng nút bên cạnh, không xóa mã ô trong Markdown. Với bảng, ảnh hoặc câu có nhiều chỗ trống, phần chung và các ô còn lại vẫn hiện.</p>
                  {markerIssue && <div role="alert" className="space-y-2 rounded-lg border border-[var(--atelier-rule)] bg-white p-3">
                    <p><strong>Bản Markdown đang sửa có mã ô chưa hợp lệ.</strong> {markerIssue}</p>
                    <p>Danh sách bên dưới dùng đề đã lưu. Bạn vẫn có thể chọn ẩn hoặc hiện câu; hãy sửa mã trước khi lưu. Phần đang gõ được giữ nguyên.</p>
                    <button type="button" data-repair-markers className={videoTeacherButton} disabled={Boolean(busy) || discard}
                      onClick={() => openContentView('markdown')}>Quay lại sửa mã trong Markdown</button>
                  </div>}
                </div>
                <ol className="space-y-2" aria-label="Câu hỏi và ô trả lời">
                  {assignment.questions.map((question, index) => (
                    <li key={index} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--atelier-rule)] p-3 text-sm [overflow-wrap:anywhere]">
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="text-xs font-semibold text-[var(--atelier-muted)]">Ô trả lời {index + 1}</p>
                        <p>{questionLabels?.[index] || question}</p>
                      </div>
                      {visibilityControl(index, questionLabels?.[index] || question)}
                    </li>
                  ))}
                </ol>
              </>}
            </section>
            <section id={`${id}-preview`} ref={studentPreviewRef} tabIndex={-1}
              hidden={contentView === 'questions' || (contentView === 'markdown' && !preview)}
              className="min-w-0 space-y-4 rounded-xl border border-[var(--atelier-rule)] p-3" aria-label="Xem trước phiên bản">
              {contentView === 'student' && <div className="space-y-2">
                <button type="button" className={videoTeacherButton} disabled={Boolean(busy) || discard}
                  onClick={() => openContentView('questions')}>Quay lại chỉnh câu hỏi</button>
                {previewContent && previewContent.instructions !== content.instructions &&
                  <p className="text-sm">Đang xem bản Markdown đã lưu vì mã ô trong bản đang sửa chưa hợp lệ.</p>}
              </div>}
              {previewDraft && <>
                {previewDraft.guidance.trim() && <VideoWorksheetMarkdown source={previewDraft.guidance} />}
                {previewDraft.detail.editable_source !== null && !layout && <p className="text-sm">Xem trước phần văn bản; vị trí ô trả lời sẽ được kiểm tra khi lưu.</p>}
                <VideoWorksheetMarkdown source={previewDraft.instructions} answers={layout}
                  hiddenAnswerIndexes={contentView === 'student' ? content.hiddenIndexes : undefined} renderAnswer={previewSlot} />
                {!layout && previewDraft.detail.editable_source === null && contentView === 'student' &&
                  <ol className="space-y-2" aria-label="Các câu hỏi tách khỏi Markdown">
                    {assignment.questions.map((question, index) => !content.hiddenIndexes.includes(index) &&
                      <li key={index} className="rounded-lg border border-[var(--atelier-rule)] p-2 text-sm [overflow-wrap:anywhere]">
                        <p>{index + 1}. {question}</p>
                      </li>)}
                  </ol>}
              </>}
            </section>
          </form>
        )}
      </section>

      <footer className="shrink-0 space-y-2 border-t border-[var(--atelier-rule)] bg-[var(--atelier-paper)] px-4 py-3 sm:px-6">
        {discard ? <>
          <p role="status" className="text-sm font-semibold">
            Chưa lưu: {sections.filter(item => dirtyBySection[item]).map(item => sectionLabels[item]).join(', ')}. Bỏ những thay đổi này?
          </p>
          {(unconfirmed.metadata || unconfirmed.content) && <p className="text-sm">Lần lưu chưa xác nhận có thể đã ghi trên máy chủ. Đóng chỉ bỏ bản nháp trong cửa sổ này.</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" ref={keepRef} className={videoTeacherButton} onClick={keepEditing}>Tiếp tục sửa</button>
            <button type="button" className={videoTeacherPrimary} onClick={onDismiss}>Bỏ thay đổi</button>
          </div>
        </> : <>
          {!editable && <p className="text-sm text-[var(--atelier-muted)]">Lớp không còn hoạt động. Không thể lưu thay đổi cho bài này.</p>}
          {notice && <p role={notice.kind === 'error' ? 'alert' : 'status'}
            className={`text-sm font-semibold ${notice.kind === 'error' ? 'text-[var(--atelier-danger)]' : 'text-[var(--atelier-success)]'}`}>{notice.text}</p>}
          {busy && <p role="status" className="text-sm">Đang lưu {sectionLabels[busy].toLocaleLowerCase('vi')}. Dừng chờ không hủy thay đổi đã gửi.</p>}
          {!busy && !notice && editable && (section === 'metadata' || content) && !dirtyBySection[section] &&
            <p className="text-xs text-[var(--atelier-muted)]">Chưa có thay đổi trong phần này để lưu.</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={videoTeacherButton} onClick={busy ? () => stopSave.current?.() : close}>{busy ? 'Dừng chờ' : 'Đóng'}</button>
            <button type="submit" form={`${id}-${section}-form`} className={videoTeacherPrimary}
              disabled={Boolean(busy) || !editable || !dirtyBySection[section]}>
              {busy ? 'Đang lưu…' : unconfirmed[section] ? 'Thử lại lần lưu'
                : section === 'metadata' ? 'Lưu thông tin & video' : 'Lưu nội dung bài'}
            </button>
          </div>
        </>}
      </footer>
    </TeacherVideoDialog>
  );
}
