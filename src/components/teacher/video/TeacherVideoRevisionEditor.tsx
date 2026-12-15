import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { videoWorksheetService } from '../../../services/modules/videoWorksheetService';
import type { VideoWorksheetRevisionDetail } from '../../../types/videoWorksheet';
import { buildWorksheetAuthorLayout } from '../../../utils/videoWorksheetInlineAnswers';
import { VideoWorksheetMarkdown } from '../../shared/video-worksheet/VideoWorksheetMarkdown';
import { TeacherVideoDialog, videoTeacherButton, videoTeacherInput, videoTeacherPrimary } from './TeacherVideoDialog';

export function TeacherVideoRevisionEditor({ detail, onDismiss, onSaved }: {
  detail: VideoWorksheetRevisionDetail;
  onDismiss: () => void;
  onSaved: (detail: VideoWorksheetRevisionDetail) => void;
}) {
  const original = detail.editable_source ?? detail.assignment.instructions;
  const [instructions, setInstructions] = useState(original);
  const [guidance, setGuidance] = useState(detail.teacher_guidance);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const lastRequest = useRef<{ instructions: string; guidance: string; id: string } | null>(null);
  const layout = useMemo(() => {
    if (!preview || detail.editable_source === null) return null;
    const result = buildWorksheetAuthorLayout(instructions);
    return result.kind === 'inline' && result.layout.count === detail.assignment.questions.length ? result.layout : null;
  }, [detail, instructions, preview]);
  const dirty = instructions !== original || guidance !== detail.teacher_guidance;

  useEffect(() => { if (discard) keepEditing.current?.focus(); }, [discard]);

  function close() {
    if (lock.current) return;
    if (dirty) setDiscard(true);
    else onDismiss();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || lock.current || discard) return;
    if (detail.editable_source !== null) {
      const authored = buildWorksheetAuthorLayout(instructions);
      if (authored.kind !== 'inline' || authored.layout.count !== detail.assignment.questions.length) {
        setError('Giữ nguyên vị trí và số ô trả lời của phiếu.');
        return;
      }
    }
    lock.current = true;
    setBusy(true);
    setError('');
    const previous = lastRequest.current;
    const id = previous && previous.instructions === instructions && previous.guidance === guidance ? previous.id : crypto.randomUUID();
    lastRequest.current = { instructions, guidance, id };
    try {
      const result = await videoWorksheetService.saveTeacherRevision(detail.assignment.id, detail.revision, id, instructions, guidance);
      if (result.assignment.id !== detail.assignment.id || result.assignment.class_id !== detail.assignment.class_id ||
          result.revision !== detail.revision + 1 || result.assignment.instructions !== instructions || result.teacher_guidance !== guidance) throw new Error('Máy chủ chưa xác nhận đúng bản sửa. Hãy kiểm tra lại bài đã giao.');
      onSaved(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Chưa lưu được phiên bản này. Nội dung đang sửa vẫn được giữ.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <TeacherVideoDialog title="Sửa Markdown bài đã giao" description={detail.assignment.title} busy={busy} onDismiss={close}>
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
        <p className="rounded-lg bg-[var(--atelier-paper)] p-3 text-sm">
          Phiên bản {detail.revision}. Khi lưu, bản mới có hiệu lực ngay cho cả lớp. Học viên đang mở phiếu sẽ thấy cập nhật sau vài giây khi có mạng. Bản nháp, bài đã nộp và thứ tự ô trả lời không thay đổi.
        </p>
        <fieldset disabled={busy || discard} className="min-w-0 space-y-3">
          <legend className="font-semibold">Nội dung phiếu</legend>
          {detail.editable_source === null
            ? <p className="text-sm">Phiếu này chưa xác định được vị trí ô trả lời. Để giữ nguyên các câu hỏi, cô chỉ có thể sửa lời dặn bổ sung.</p>
            : <label className="block text-sm font-semibold">
              Nội dung Markdown
              <textarea className={videoTeacherInput} rows={12} aria-label="Nội dung Markdown" maxLength={700000} value={instructions}
                aria-describedby="teacher-video-revision-markers"
                onChange={event => setInstructions(event.target.value)} />
              <span id="teacher-video-revision-markers" className="mt-1 block text-xs font-normal text-[var(--atelier-muted)]">
                Có thể chỉnh lời văn, nhưng giữ nguyên số dòng, cấu trúc bảng, ảnh, mã và vị trí ô trả lời. Máy chủ sẽ kiểm tra trước khi lưu.
              </span>
            </label>}
          <label className="block text-sm font-semibold">
            Lời dặn bổ sung (Markdown)
            <textarea className={videoTeacherInput} rows={5} aria-label="Lời dặn bổ sung (Markdown)" maxLength={4000} value={guidance}
              onChange={event => setGuidance(event.target.value)} />
          </label>
          <button type="button" className={videoTeacherButton} aria-expanded={preview} onClick={() => setPreview(value => !value)}>
            {preview ? 'Ẩn xem trước' : 'Xem trước Markdown'}
          </button>
        </fieldset>
        {preview && <section className="min-w-0 space-y-4 rounded-xl border border-[var(--atelier-rule)] p-3" aria-label="Xem trước phiên bản">
          {guidance.trim() && <VideoWorksheetMarkdown source={guidance} />}
          {detail.editable_source !== null && !layout && <p className="text-sm">Xem trước phần văn bản; vị trí ô trả lời sẽ được kiểm tra khi lưu.</p>}
          <VideoWorksheetMarkdown source={instructions} answers={layout} renderAnswer={slot => (
            <span className="inline-block rounded border border-[var(--atelier-rule)] px-2 text-xs">Ô trả lời {slot.index + 1}</span>
          )} />
        </section>}
        {error && <p role="alert" className="text-sm text-[var(--atelier-danger)]">{error}</p>}
      </div>
      <footer className="shrink-0 space-y-2 border-t border-[var(--atelier-rule)] px-4 py-3 sm:px-6">
        {discard && <p role="status" className="text-sm">Các thay đổi chưa được lưu. Bỏ phần đang sửa?</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {discard ? <>
            <button type="button" ref={keepEditing} className={videoTeacherButton} onClick={() => setDiscard(false)}>Tiếp tục sửa</button>
            <button type="button" className={videoTeacherPrimary} onClick={onDismiss}>Bỏ thay đổi</button>
          </> : <>
            <button type="button" className={videoTeacherButton} disabled={busy} onClick={close}>Đóng</button>
            <button type="submit" className={videoTeacherPrimary} disabled={busy || !dirty}>{busy ? 'Đang lưu…' : 'Lưu phiên bản mới'}</button>
          </>}
        </div>
      </footer>
    </form>
  </TeacherVideoDialog>;
}
