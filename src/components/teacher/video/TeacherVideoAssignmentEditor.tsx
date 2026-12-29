import { trueFalseTemplates, type TrueFalseType } from '../../../utils/trueFalse';
import { formatVideoPrompt, videoPrompt } from '../../../utils/videoTrueFalse';
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Eye, FileUp, Plus, Trash2 } from 'lucide-react';
import type { ClassRecord } from '../../../types';
import type { VideoWorksheet, VideoWorksheetInput } from '../../../types/videoWorksheet';
import { normalizeVideoWorksheetUrl, validateVideoWorksheetInstructions, VIDEO_WORKSHEET_LIMITS } from '../../../types/videoWorksheet';
import {
  buildWorksheetAuthorLayout, resolveWorksheetInlineAnswers, VIDEO_WORKSHEET_ANSWER_MARKER, type InlineAnswerLayout,
} from '../../../utils/videoWorksheetInlineAnswers';
import { generateClientAttemptId } from '../../../utils/examDraftStore';
import { VideoWorksheetMarkdown } from '../../shared/video-worksheet/VideoWorksheetMarkdown';
import { TeacherVideoDialog, videoTeacherButton, videoTeacherInput, videoTeacherPrimary } from './TeacherVideoDialog';

interface Props {
  assignment: VideoWorksheet | null;
  classes: readonly ClassRecord[];
  onDismiss: () => void;
  onSave: (input: VideoWorksheetInput) => Promise<void>;
}

export function TeacherVideoAssignmentEditor({ assignment, classes, onDismiss, onSave }: Props) {
  const prefix = useId();
  const [createKey] = useState(() => assignment ? undefined : generateClientAttemptId());
  const [title, setTitle] = useState(assignment?.title ?? '');
  const [classId, setClassId] = useState(assignment?.class_id ?? '');
  const [video, setVideo] = useState(assignment?.video_url ?? '');
  const [instructions, setInstructions] = useState(assignment?.instructions ?? '');
  const [questions, setQuestions] = useState(() => (assignment?.questions ?? ['']).map((text, key) => ({ key, text })));
  const nextQuestionKey = useRef(questions.length);
  const [preview, setPreview] = useState(false);
  const [publishedLayout, setPublishedLayout] = useState<InlineAnswerLayout | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const [readingFile, setReadingFile] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState('');
  const [confirmedMarkerReplacement, setConfirmedMarkerReplacement] = useState<string | null>(null);
  const markerReplacementRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [bulkPrompts, setBulkPrompts] = useState('');
  const [bulkType, setBulkType] = useState<TrueFalseType>();
  const [bulkStatus, setBulkStatus] = useState('');
  const [pendingImport, setPendingImport] = useState<{ source: string; name: string } | null>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const imminentPromptFocus = useRef<number | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const classRef = useRef<HTMLSelectElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const instructionsRef = useRef<HTMLTextAreaElement>(null);
  const questionRefs = useRef(new Map<number, HTMLTextAreaElement>());
  const published = assignment?.status === 'published';
  const selectedClass = classes.find(item => item.id === classId);
  const authoredLayout = useMemo(() => buildWorksheetAuthorLayout(instructions), [instructions]);
  const previewLayout = published ? publishedLayout : authoredLayout.kind === 'inline' ? authoredLayout.layout : null;
  const manualPrompts = questions.map(question => question.text.trim());
  const promptTexts = published ? assignment.questions : authoredLayout.kind === 'inline'
    ? authoredLayout.questions : manualPrompts;
  const markerReplacement = !published && authoredLayout.kind === 'inline' &&
    (Boolean(bulkPrompts.trim()) || (manualPrompts.some(Boolean) && JSON.stringify(manualPrompts) !== JSON.stringify(promptTexts)))
    ? JSON.stringify([manualPrompts, bulkPrompts, promptTexts]) : null;
  const dirty = Boolean(bulkPrompts.trim() || pendingImport) || title !== (assignment?.title ?? '') || classId !== (assignment?.class_id ?? '') ||
    video !== (assignment?.video_url ?? '') || instructions !== (assignment?.instructions ?? '') ||
    JSON.stringify(questions.map(question => question.text)) !== JSON.stringify(assignment?.questions ?? ['']);

  useEffect(() => {
    if (assignment?.status !== 'published') return;
    let current = true;
    void resolveWorksheetInlineAnswers(assignment.instructions, assignment.questions).then(result => {
      if (current) setPublishedLayout(result);
    });
    return () => { current = false; };
  }, [assignment]);

  useEffect(() => {
    // Focus after React enables the fields, before the user moves to another input.
    (discard ? keepRef.current : titleRef.current)?.focus();
  }, [discard]);
  useEffect(() => {
    const key = imminentPromptFocus.current;
    if (key !== null) {
      questionRefs.current.get(key)?.focus();
      imminentPromptFocus.current = null;
    }
  }, [questions.length]);

  function applyImport(source: string, name: string) {
    setInstructions(source);
    setFileName(name);
    setPendingImport(null);
  }

  function closeEditor() {
    if (operation.current || readingFile) return;
    if (dirty) setDiscard(true);
    else onDismiss();
  }

  async function importMarkdown(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || operation.current || readingFile || published) return;
    if (!/\.(md|markdown)$/i.test(file.name)) {
      setError('Chọn một tệp .md hoặc .markdown.');
      return;
    }
    if (file.size > VIDEO_WORKSHEET_LIMITS.instructions * 4) {
      setError('Tệp quá lớn. Nội dung Markdown tối đa 700.000 ký tự, kể cả ảnh nhúng.');
      return;
    }
    setError('');
    setReadingFile(true);
    try {
      const source = await file.text();
      const issue = validateVideoWorksheetInstructions(source);
      if (issue) { setError(issue); return; }
      if (instructions && source !== instructions) setPendingImport({ source, name: file.name });
      else applyImport(source, file.name);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không đọc được tệp Markdown. Nội dung cũ vẫn được giữ.');
    } finally {
      setReadingFile(false);
    }
  }

  function addInlineMarker() {
    const field = instructionsRef.current;
    if (!field || published || operation.current) return;
    const at = field.selectionStart;
    const before = instructions.slice(0, at);
    const tail = instructions.slice(at);
    const marker = (before && !/\s$/.test(before) ? ' ' : '') + VIDEO_WORKSHEET_ANSWER_MARKER;
    const padding = tail && !/^[\s|]/.test(tail) ? ' ' : '';
    if (instructions.length + marker.length + padding.length > VIDEO_WORKSHEET_LIMITS.instructions) {
      setError('Không thể chèn thêm: phiếu đã đạt giới hạn kích thước.');
      return;
    }
    setInstructions(before + marker + padding + tail);
    setError('');
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(at + marker.length, at + marker.length);
    });
  }

  function appendPrompts() {
    const incoming = bulkPrompts.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
      .map(line => bulkType ? formatVideoPrompt(bulkType, videoPrompt(line).statement) : line);
    const existing = questions.length === 1 && !questions[0].text ? [] : questions;
    if (!incoming.length) return;
    if (incoming.length + existing.length > VIDEO_WORKSHEET_LIMITS.questions) {
      setBulkStatus(`Chỉ hỗ trợ tối đa ${VIDEO_WORKSHEET_LIMITS.questions} câu hỏi.`);
      return;
    }
    if (incoming.some(line => line.length > VIDEO_WORKSHEET_LIMITS.question)) {
      setBulkStatus(`Mỗi câu hỏi tối đa ${VIDEO_WORKSHEET_LIMITS.question.toLocaleString('vi-VN')} ký tự.`);
      return;
    }
    const appended = incoming.map(text => ({ key: nextQuestionKey.current++, text }));
    setQuestions([...existing, ...appended]);
    setBulkPrompts('');
    setBulkStatus(`Đã thêm ${incoming.length} câu hỏi. Có thể chỉnh từng câu bên dưới.`);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (operation.current || readingFile || discard || pendingImport) return;
    const action = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const status: VideoWorksheetInput['status'] = published || action?.value === 'published' ? 'published' : 'draft';
    setError('');
    if (!title.trim()) { setError('Nhập tên bài tập.'); titleRef.current?.focus(); return; }
    if (!selectedClass) { setError('Chọn chính xác một lớp để giao bài.'); classRef.current?.focus(); return; }

    let videoUrl: string | null;
    try {
      videoUrl = normalizeVideoWorksheetUrl(video);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Chỉ dùng liên kết video HTTPS hợp lệ.');
      urlRef.current?.focus();
      return;
    }
    const instructionIssue = validateVideoWorksheetInstructions(instructions);
    if (instructionIssue || !instructions.trim()) {
      setError(instructionIssue ?? 'Nhập nội dung Markdown cho phiếu.');
      instructionsRef.current?.focus();
      return;
    }
    if (!published && authoredLayout.kind === 'invalid') {
      setError(authoredLayout.error);
      instructionsRef.current?.focus();
      return;
    }
    if (markerReplacement && confirmedMarkerReplacement !== markerReplacement) {
      setError('Xác nhận có dùng ô trong phiếu thay cho câu hỏi bổ sung đang soạn.');
      markerReplacementRef.current?.focus();
      return;
    }
    if (promptTexts.some(q => q.length > VIDEO_WORKSHEET_LIMITS.question)) {
      setError('Câu hỏi quá dài. Hãy rút ngắn nội dung trước khi lưu.');
      return;
    }
    const firstBlank = promptTexts.findIndex(question => !videoPrompt(question).statement.trim());
    if (firstBlank !== -1) {
      setError('Điền nội dung từng câu hỏi hoặc xóa ô không dùng.');
      const target = authoredLayout.kind === 'inline' ? instructionsRef.current : questionRefs.current.get(questions[firstBlank].key);
      const section = target?.closest('details');
      if (section) section.open = true;
      target?.focus();
      return;
    }

    operation.current = true;
    setBusy(true);
    try {
      await onSave({
        ...(assignment ? { id: assignment.id } : { create_key: createKey }),
        class_id: selectedClass.id,
        title: title.trim(),
        video_url: videoUrl,
        instructions,
        questions: promptTexts,
        status,
      });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Chưa lưu được. Các chỉnh sửa vẫn còn trong biểu mẫu.');
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  return (
    <TeacherVideoDialog title={assignment ? 'Chỉnh sửa bài tập Video' : 'Tạo bài tập Video'}
      description="Soạn phiếu và đặt ô trả lời ngay trong nội dung học sinh sẽ đọc."
      onDismiss={closeEditor} busy={busy || readingFile}>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
          <fieldset disabled={busy || readingFile || discard} className="min-w-0 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <label className="text-sm font-bold" htmlFor={`${prefix}-title`}>Tên bài tập</label>
                <input ref={titleRef} autoFocus id={`${prefix}-title`} value={title} maxLength={VIDEO_WORKSHEET_LIMITS.title} required
                  onChange={event => setTitle(event.target.value)} className={videoTeacherInput} />
              </div>
              <div className="min-w-0 space-y-1">
                <label className="text-sm font-bold" htmlFor={`${prefix}-class`}>Lớp nhận bài</label>
                <select ref={classRef} required disabled={published} id={`${prefix}-class`} value={classId}
                  onChange={event => setClassId(event.target.value)} className={videoTeacherInput}>
                  <option value="">Chọn một lớp</option>
                  {classes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  {classId && !selectedClass && <option disabled value={classId}>Lớp không còn khả dụng</option>}
                </select>
                <p className="text-xs text-[var(--fc-ui-muted)]">
                  {published ? 'Không đổi lớp khi bài đã được giao.' : 'Chỉ học viên của lớp đã chọn mới nhận được bài.'}
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-sm font-bold" htmlFor={`${prefix}-url`}>Liên kết video <span className="font-normal">(không bắt buộc)</span></label>
              <input ref={urlRef} id={`${prefix}-url`} name="video_url" inputMode="url" autoComplete="off" spellCheck={false}
                value={video} onChange={event => setVideo(event.target.value)} maxLength={VIDEO_WORKSHEET_LIMITS.videoUrl} placeholder="https://…"
                aria-describedby={`${prefix}-url-help`} className={videoTeacherInput} />
              <p id={`${prefix}-url-help`} className="text-xs text-[var(--fc-ui-muted)]">
                Có thể bổ sung sau. Dùng liên kết HTTPS của YouTube, Vimeo, Google Drive hoặc link tải file .mp4 trực tiếp từ GitHub Release của kho thangloinvy/toeic-vocabulary-gif.
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-bold" htmlFor={`${prefix}-instructions`}>Nội dung Markdown</label>
                <div className="flex flex-wrap gap-2">
                  {!published && <label className={`${videoTeacherButton} relative cursor-pointer focus-within:outline-2 focus-within:outline-offset-2`}>
                    <FileUp className="size-4" aria-hidden="true" />
                    Chọn tệp Markdown
                    <input type="file" accept=".md,.markdown,text/markdown" onChange={event => { void importMarkdown(event); }}
                      className="absolute inset-0 box-border w-full cursor-pointer opacity-0" />
                  </label>}
                  {!published && (
                    <button type="button" onClick={addInlineMarker} className={videoTeacherButton}>
                      <Plus className="size-4" aria-hidden="true" /> Chèn ô trả lời
                    </button>
                  )}
                  <button type="button" className={videoTeacherButton} onClick={() => setPreview(open => !open)}
                    aria-expanded={preview} aria-controls={`${prefix}-preview`}>
                    <Eye className="size-4" aria-hidden="true" />{preview ? 'Ẩn bản xem trước' : 'Xem trước'}
                  </button>
                </div>
              </div>
              <textarea ref={instructionsRef} id={`${prefix}-instructions`} rows={6} required readOnly={published} maxLength={VIDEO_WORKSHEET_LIMITS.instructions} value={instructions}
                onChange={event => { setInstructions(event.target.value); setFileName(''); }}
                className={`${videoTeacherInput} resize-y font-mono`} aria-describedby={`${prefix}-markdown-help`}
                placeholder="# Tiêu đề&#10;&#10;## Trước khi xem" />
              <p id={`${prefix}-markdown-help`} className="text-xs text-[var(--fc-ui-muted)]">
                {published ? 'Không đổi nội dung đã giao, để giữ nguyên ngữ cảnh trả lời.'
                  : 'Nội dung được giữ nguyên khi lưu. Hỗ trợ tiêu đề, bảng và tối đa 5 ảnh PNG, JPEG hoặc WebP nhúng trong Markdown.'}
              </p>
              {!published && <p className="text-xs text-[var(--fc-ui-muted)]">
                Đặt con trỏ ở cuối câu hoặc cuối ô bảng (trước dấu |), rồi bấm <strong>Chèn ô trả lời</strong>.
                Dấu <code>[[answer]]</code> tạo một ô ngay tại đó, theo thứ tự đọc của phiếu.
              </p>}
              {!published && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {trueFalseTemplates.map(({ type, label }) => (
                    <button key={type} type="button" className={videoTeacherButton}
                      onClick={() => {
                        const snippet = formatVideoPrompt(type, 'Mia lives in London. [[answer]]');
                        setInstructions(prev => [prev.trimEnd(), snippet].filter(Boolean).join('\n\n'));
                        requestAnimationFrame(() => instructionsRef.current?.focus());
                      }}>+ {label}</button>
                  ))}
                  <span>Đặt đáp án True hoặc False riêng trong phần Đáp án.</span>
                </div>
              )}
              {pendingImport && (
                <div className="space-y-2 rounded-lg border border-[var(--fc-ui-divider)] p-2">
                  <p role="status" className="text-sm">Thay nội dung đang soạn bằng tệp <strong className="break-all">{pendingImport.name}</strong>?</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={videoTeacherButton} onClick={() => setPendingImport(null)}>Giữ nội dung hiện tại</button>
                    <button type="button" className={videoTeacherPrimary}
                      onClick={() => applyImport(pendingImport.source, pendingImport.name)}>Dùng nội dung từ tệp</button>
                  </div>
                </div>
              )}
              {fileName && <p role="status" className="break-all text-xs text-[var(--fc-study-success)]">Đã nạp: {fileName}</p>}
              {readingFile && <p role="status" className="text-xs text-[var(--fc-ui-muted)]">Đang đọc tệp Markdown…</p>}
              <div id={`${prefix}-preview`} hidden={!preview} className="min-w-0 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] p-3">
                {preview && (instructions.trim() ? <VideoWorksheetMarkdown source={instructions} answers={previewLayout}
                  renderAnswer={slot => (
                    <span className="mx-1 my-1 inline-flex min-h-9 items-center rounded-lg border border-[var(--fc-ui-divider)] px-2 text-sm"
                      data-testid="teacher-inline-answer-preview">Ô trả lời {slot.index + 1}</span>
                  )} /> : <p className="text-sm">Chưa có nội dung để xem trước.</p>)}
              </div>
            </div>

            {previewLayout || (!published && authoredLayout.kind === 'inline') ? (
              <div className="space-y-2">
                <p role="status" className="text-sm font-semibold text-[var(--fc-ui-text)]">
                  {promptTexts.length} ô trả lời ngay trong phiếu. Không cần nhập lại câu hỏi.
                </p>
                {markerReplacement && (
                  <label className="flex min-h-11 items-start gap-2 rounded-lg border border-[var(--fc-ui-divider)] p-2 text-sm">
                    <input type="checkbox" ref={markerReplacementRef}
                      checked={confirmedMarkerReplacement === markerReplacement}
                      onChange={event => setConfirmedMarkerReplacement(event.target.checked ? markerReplacement : null)} />
                    <span>Dùng ô trong phiếu thay cho câu hỏi bổ sung đang soạn. Các câu hỏi bổ sung sẽ không được lưu.</span>
                  </label>
                )}
              </div>
            ) : !published && authoredLayout.kind === 'invalid' ? (
              <p className="text-sm text-[var(--fc-study-error)]">{authoredLayout.error}</p>
            ) : published && publishedLayout === undefined ? (
              <p role="status" className="text-sm text-[var(--fc-ui-muted)]">Đang đối chiếu vị trí ô trả lời…</p>
            ) : (
            <details className="rounded-lg border border-[var(--fc-ui-divider)] px-3">
              <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold focus-visible:outline-2">
                Câu hỏi bổ sung ngoài phiếu
              </summary>
            <div className="space-y-2 pb-3" role="group" aria-labelledby={`${prefix}-questions`}>
              <h3 id={`${prefix}-questions`} className="text-sm font-bold">Câu hỏi và dạng trả lời</h3>
              <p className="text-xs text-[var(--fc-ui-muted)]">
                {published ? 'Không đổi câu hỏi đã giao, để giữ nguyên bài nộp của học viên.' : 'Mỗi câu hỏi có một ô trả lời riêng. Học viên không bị giới hạn thời gian.'}
              </p>
              {!published && (
                <details className="rounded-lg border border-[var(--fc-ui-divider)] px-2.5">
                  <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold focus-visible:outline-2">
                    Dán nhiều câu hỏi
                  </summary>
                  <div className="space-y-2 pb-2">
                    <select className={videoTeacherInput} aria-label="Dạng câu hỏi khi dán nhiều dòng" value={bulkType ?? ''}
                      onChange={e => setBulkType(e.target.value as TrueFalseType || undefined)}>
                      <option value="">Trả lời mở</option>
                      {trueFalseTemplates.map(({ type, label }) => <option key={type} value={type}>{label}</option>)}
                    </select>
                    <label htmlFor={`${prefix}-bulk-prompts`} className="text-xs font-semibold">Mỗi dòng một câu hỏi</label>
                    <textarea id={`${prefix}-bulk-prompts`} rows={3} className={videoTeacherInput} value={bulkPrompts}
                      maxLength={(VIDEO_WORKSHEET_LIMITS.question + 1) * VIDEO_WORKSHEET_LIMITS.questions}
                      onChange={event => { setBulkPrompts(event.target.value); setBulkStatus(''); }} />
                    <button type="button" disabled={!bulkPrompts.trim()} className={videoTeacherButton}
                      onClick={appendPrompts}>Thêm các dòng vào danh sách</button>
                    {bulkStatus && <p role="status" className="text-xs text-[var(--fc-ui-muted)]">{bulkStatus}</p>}
                  </div>
                </details>
              )}
              {questions.map((question, index) => (
                <div key={question.key} className="space-y-1">
                  <label htmlFor={`${prefix}-q-${question.key}`} className="text-xs font-bold">Câu hỏi {index + 1}</label>
                  <select className={videoTeacherInput} aria-label={`Dạng câu hỏi ${index + 1}`}
                    disabled={published} value={videoPrompt(question.text).type ?? ''}
                    onChange={event => setQuestions(list => list.map(item => item.key === question.key
                      ? { ...item, text: formatVideoPrompt(event.target.value as TrueFalseType || undefined, videoPrompt(item.text).statement) }
                      : item))}>
                    <option value="">Trả lời mở</option>
                    {trueFalseTemplates.map(({ type, label }) => <option key={type} value={type}>{label}</option>)}
                  </select>
                  <div className="flex items-start gap-2">
                    <textarea id={`${prefix}-q-${question.key}`} rows={2} readOnly={published}
                      ref={element => { if (element) questionRefs.current.set(question.key, element); else questionRefs.current.delete(question.key); }}
                      maxLength={VIDEO_WORKSHEET_LIMITS.question} className={`${videoTeacherInput} min-w-0 resize-y`} value={videoPrompt(question.text).statement}
                      onChange={event => setQuestions(list => list.map(item => item.key === question.key ? { ...item, text: formatVideoPrompt(videoPrompt(item.text).type, event.target.value) } : item))} />
                    {!published && questions.length > 1 && (
                      <button type="button" aria-label={`Xóa câu hỏi ${index + 1}`} className={`${videoTeacherButton} min-w-11 px-2`}
                        onClick={() => {
                          imminentPromptFocus.current = (questions[index + 1] ?? questions[index - 1])?.key ?? null;
                          setQuestions(list => list.filter(item => item.key !== question.key));
                        }}>
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {!published && (
                <button type="button" className={videoTeacherButton} disabled={questions.length >= VIDEO_WORKSHEET_LIMITS.questions}
                  onClick={() => {
                    const key = nextQuestionKey.current++;
                    imminentPromptFocus.current = key;
                    setQuestions(list => [...list, { key, text: '' }]);
                  }}>
                  <Plus className="size-4" aria-hidden="true" /> Thêm câu hỏi
                </button>
              )}
            </div>
            </details>
            )}
          </fieldset>
        </div>
        <footer className="shrink-0 space-y-2 border-t border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] px-4 py-3 sm:px-6">
          {error && <p role="alert" className="text-sm font-semibold text-[var(--fc-study-error)]">{error}</p>}
          {discard ? (
            <div className="space-y-2">
              <p role="status" className="text-sm font-semibold">Có thay đổi chưa lưu. Bỏ các thay đổi này?</p>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" ref={keepRef} className={videoTeacherButton} onClick={() => setDiscard(false)}>Tiếp tục soạn</button>
                <button type="button" className={videoTeacherPrimary} onClick={onDismiss}>Bỏ thay đổi</button>
              </div>
            </div>
          ) : (
            <>
              {!published && selectedClass && (
                <p className="text-xs text-[var(--fc-ui-muted)]">
                  Giao bài sẽ hiển thị phiếu này cho lớp <strong>{selectedClass.name}</strong>.
                  {!video.trim() && ' Bài chưa có liên kết video.'}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" disabled={busy || readingFile} className={videoTeacherButton} onClick={closeEditor}>Đóng</button>
                <button type="submit" name="intent" value="draft" disabled={busy || readingFile || pendingImport !== null}
                  className={published ? videoTeacherPrimary : videoTeacherButton}>
                  {busy ? 'Đang lưu…' : published ? 'Lưu cập nhật' : 'Lưu nháp'}
                </button>
                {!published && (
                  <button type="submit" name="intent" value="published" disabled={busy || readingFile || pendingImport !== null} className={videoTeacherPrimary}>Giao cho lớp</button>
                )}
              </div>
            </>
          )}
        </footer>
      </form>
    </TeacherVideoDialog>
  );
}
