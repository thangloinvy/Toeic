import { anonymize, correctedPhrases, paraphraseDraft, wordKey } from '../../utils/studyCapture';
import { cleanSelectedWord } from '../../utils/vocabSelection';
import { CaptureDialog, captureField as field, capturePrimary, captureSecondary } from '../vocab/CaptureDialog';
import { useTeacherCapture } from '../vocab/TeacherCapture';
import { useRef, useState } from 'react';
import { GitCompareArrows, Trash2 } from 'lucide-react';
import { createOrUpdateParaphraseMapping, deleteParaphraseMapping } from '../../services/paraphraseService';
import { parseAlignedSentence, stripAlignmentMarkers, type ParaphraseMapping, type TransformationType } from '../../utils/paraphraseAlignmentEngine';
import { PARAPHRASE_ACTION } from './ParaphraseActiveDrillModal';
import { TECHNIQUES } from './ParaphraseMatrixLibrary';

export type ParaphraseEvidence = {
  selectedText?: string; studentId?: string;
  source?: string; target?: string; distractor?: string; examRef?: string; questionId?: string;
  sourceModule: 'error_bank' | 'submission' | 'extensive_reading' | 'writing' | 'speaking' | 'video' | 'manual';
  track?: 'toeic' | 'ielts' | 'all';
  privateTerms?: string[];
};

export function QuickParaphraseButton({ evidence, onSaved }: { evidence: ParaphraseEvidence; onSaved?: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={`${PARAPHRASE_ACTION} inline-flex items-center gap-1`} onClick={() => setOpen(true)}>
      <GitCompareArrows size={16} /> Trích Paraphrase
    </button>
    {open && <QuickParaphraseExtractorDrawer evidence={evidence} onClose={() => setOpen(false)} onSaved={onSaved} />}
  </>;
}

export function QuickParaphraseExtractorDrawer({
  evidence, editing, onClose, onSaved, conceptGroups = [],
}: {
  evidence?: ParaphraseEvidence; editing?: ParaphraseMapping; onClose: () => void; onSaved?: () => void;
  conceptGroups?: string[];
}) {
  const privateTerms = evidence?.privateTerms ?? [];
  const capture = useTeacherCapture();
  const module = editing?.source_module ?? evidence?.sourceModule ?? 'manual';
  const learnerWork = ['writing', 'speaking', 'extensive_reading', 'video'].includes(module);
  const [prepareCard, setPrepareCard] = useState(false);
  const [marking, setMarking] = useState(false);
  const a = useRef<HTMLTextAreaElement>(null);
  const b = useRef<HTMLTextAreaElement>(null);
  const [rawSource, setRawSource] = useState(editing?.source_context_sentence ?? anonymize(evidence?.source ?? '', privateTerms));
  const [rawTarget, setRawTarget] = useState(editing?.target_context_sentence ?? anonymize(evidence?.target ?? '', privateTerms));
  const [suggestion] = useState(() => correctedPhrases(rawSource, learnerWork ? rawTarget : '', anonymize(evidence?.selectedText ?? '', privateTerms)));
  const [sourcePhrase, setSourcePhrase] = useState(editing?.source_phrase ?? suggestion.source);
  const [targetPhrase, setTargetPhrase] = useState(editing?.target_phrase ?? suggestion.target);
  const [concept, setConcept] = useState(editing?.concept_group ?? '');
  const [examRef, setExamRef] = useState(editing?.source_exam_ref ?? anonymize(evidence?.examRef ?? '', privateTerms));
  const [grammar, setGrammar] = useState(editing?.grammar_frame_note ?? '');
  const [distractor, setDistractor] = useState(editing?.distractor_phrases?.join('\n') ?? '');
  const [trap, setTrap] = useState(editing?.distractor_trap_note ?? '');
  const [technique, setTechnique] = useState<TransformationType>(editing?.transformation_type ?? 'synonym');
  const [purpose, setPurpose] = useState(editing?.purpose_mode ?? (learnerWork ? 'productive_upgrade' : 'receptive_decode'));
  const [track, setTrack] = useState(editing?.track ?? evidence?.track ?? 'all');
  const [includeContext, setIncludeContext] = useState(!learnerWork || Boolean(editing?.source_context_sentence || editing?.target_context_sentence));
  const [privacyReviewed, setPrivacyReviewed] = useState(!learnerWork);
  const [isDeleting, setIsDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const clean = (value: string) => anonymize(value, privateTerms).trim();
  const left = stripAlignmentMarkers(clean(sourcePhrase));
  const right = stripAlignmentMarkers(clean(targetPhrase));
  const same = Boolean(left && wordKey(left) === wordKey(right));

  function extract(side: 'a' | 'b', slot?: number) {
    const ref = side === 'a' ? a.current : b.current;
    if (!ref) return;
    const start = ref.selectionStart;
    const end = ref.selectionEnd;
    const fragment = ref.value.slice(start, end).trim();
    if (!fragment) { if (slot) setError('Bôi chọn cụm từ trước khi gán.'); return; }
    setError('');
    if (slot) {
      if (/[\[\]]/.test(fragment) || ref.value.lastIndexOf('[',start) > ref.value.lastIndexOf(']',start)) { setError('Chỉ tô màu cụm chưa có dấu đánh dấu.'); return; }
      const next = ref.value.slice(0,start) + ref.value.slice(start,end).replace(fragment, () => `[${slot}: ${fragment}]`) + ref.value.slice(end);
      (side === 'a' ? setRawSource : setRawTarget)(next);
      if (slot !== 1) { ref.focus(); return; }
    }
    (side === 'a' ? setSourcePhrase : setTargetPhrase)(cleanSelectedWord(stripAlignmentMarkers(fragment)));
  }
  async function persist() {
    if (busy || (!isDeleting && (!left || !right || same || !privacyReviewed))) return;
    setError(''); setBusy(true);
    try {
      if (isDeleting && editing) await deleteParaphraseMapping(editing.id);
      else {
        const renderedA = includeContext ? clean(rawSource) : '';
        const renderedB = includeContext ? clean(rawTarget) : '';
        const leftSlots = parseAlignedSentence(renderedA, left);
        const rightSlots = parseAlignedSentence(renderedB, right);
        const alignment_pairs = [1,2,3,4].flatMap(slot => {
          const lhs = leftSlots.find(part => part.slot === slot), rhs = rightSlots.find(part => part.slot === slot);
          return lhs && rhs ? [{ slot, source: lhs.text, target: rhs.text }] : [];
        });
        const saved = await createOrUpdateParaphraseMapping({
          id: editing?.id, source_phrase: left, target_phrase: right,
          source_context_sentence: renderedA || null, target_context_sentence: renderedB || null,
          alignment_pairs, transformation_type: technique, purpose_mode: purpose, track,
          topic_tag: editing?.topic_tag ?? (clean(concept) || 'Tổng hợp'), concept_group: clean(concept) || null,
          source_module: module,
          source_exam_ref: clean(examRef) || null,
          source_question_id: learnerWork ? null : editing?.source_question_id ?? evidence?.questionId ?? null,
          grammar_frame_note: clean(grammar) || null, register_note: editing?.register_note,
          distractor_trap_note: clean(trap) || null, accepted_alternatives: editing?.accepted_alternatives,
          distractor_phrases: clean(distractor).split(/\n/).map(x => x.trim()).filter(Boolean),
        });
        if (prepareCard) capture?.requestCard({ ...paraphraseDraft(saved), pairSaved: true }, evidence?.studentId);
      }
      if (!prepareCard || isDeleting) capture?.notify(isDeleting ? 'Đã xóa cặp Paraphrase.' : 'Đã lưu cặp vào thư viện Paraphrase.');
      onSaved?.(); onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa lưu được thay đổi. Kiểm tra kết nối và quyền sửa cặp này.');
    } finally { setBusy(false); }
  }

  function context(side: 'a' | 'b') {
    const source = side === 'a';
    return <div className="min-w-0">
      <label>{source ? 'Ngữ cảnh gốc' : 'Câu diễn đạt lại'}
        <textarea ref={source ? a : b} rows={4} className={field}
          placeholder={source ? 'Dán câu gốc…' : 'Dán câu sửa hoặc đáp án…'}
          value={source ? rawSource : rawTarget}
          onSelect={() => { if (!marking || !includeContext) extract(side); }}
          onChange={e => (source ? setRawSource : setRawTarget)(e.target.value)} />
      </label>
      {marking && includeContext && <div className="flex gap-1">
        {[1,2,3,4].map(slot => <button type="button" key={slot} className={PARAPHRASE_ACTION}
          aria-label={`Đánh dấu cặp ${slot} trong câu ${source ? 'gốc' : 'diễn đạt lại'}`}
          onClick={() => extract(side, slot)}>{slot}</button>)}
      </div>}
    </div>;
  }
  return <CaptureDialog title={editing ? 'Sửa cặp Paraphrase' : 'Trích Paraphrase'} icon={<GitCompareArrows size={20} />}
    subtitle="Nhập hai cách diễn đạt cùng ý hoặc bôi đen trong từng câu để điền nhanh."
    busy={busy} error={error} onClose={onClose} onSubmit={() => { if (!isDeleting) void persist(); }}
    footer={isDeleting ? <>
      <p role="alert">Xóa cặp này sẽ xóa cả thẻ ôn Paraphrase gắn với nó.</p>
      <div className="flex justify-end gap-2">
        <button type="button" disabled={busy} className={captureSecondary} onClick={() => setIsDeleting(false)}>Giữ lại</button>
        <button type="button" disabled={busy} className={capturePrimary + ' bg-fc-error'} onClick={persist}>Xác nhận xóa cặp</button>
      </div>
    </> : <>
      {capture && <label className="flex min-h-10 items-center gap-2 text-sm">
        <input type="checkbox" disabled={busy} checked={prepareCard} onChange={e => setPrepareCard(e.target.checked)} />
        Soạn thẻ từ vựng SRS sau khi lưu cặp
      </label>}
      <div className="flex items-center justify-end gap-1">
        {editing && <button type="button" aria-label="Xóa cặp" className={captureSecondary + ' mr-auto text-fc-error'} disabled={busy} onClick={() => setIsDeleting(true)}><Trash2 size={16} /></button>}
        <button type="button" className={captureSecondary} onClick={onClose} disabled={busy}>Hủy</button>
        <button type="submit" className={capturePrimary} disabled={busy || !privacyReviewed || !left || !right || same}>
          {busy ? 'Đang lưu…' : prepareCard ? 'Lưu cặp và soạn thẻ' : 'Lưu vào thư viện'}
        </button>
      </div>
    </>}>
    <div className="grid min-w-0 gap-3 rounded-xl bg-fc-workspace p-3 dark:bg-fc-rail sm:grid-cols-2">
      <label className="min-w-0">Cụm gốc
        <input className={field} required data-initial-focus={!sourcePhrase || undefined} placeholder="put off" value={sourcePhrase} onChange={e => setSourcePhrase(e.target.value)} />
      </label>
      <label className="min-w-0">Cụm tương đương
        <input className={field} required data-initial-focus={Boolean(sourcePhrase) || undefined} placeholder="postpone" value={targetPhrase} onChange={e => setTargetPhrase(e.target.value)} />
      </label>
      {same && <p role="alert" className="text-fc-error sm:col-span-2">Hai cụm đang giống nhau. Hãy chọn cách diễn đạt khác.</p>}
    </div>
    <details open={Boolean(evidence?.source || evidence?.target || editing?.source_context_sentence || editing?.target_context_sentence)}>
      <summary className="cursor-pointer py-2 font-bold">Trích từ ngữ cảnh</summary>
      <div className="grid gap-3 sm:grid-cols-2">{context('a')}{context('b')}</div>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={includeContext} onChange={e => setIncludeContext(e.target.checked)} />
        Lưu cả ngữ cảnh vào thư viện chung
      </label>
      {includeContext && <label className="flex min-h-10 items-center gap-2 text-xs">
        <input type="checkbox" checked={marking} onChange={e => setMarking(e.target.checked)} />
        {marking ? 'Bôi đen rồi chọn cùng số ở hai câu. Số 1 là cặp chính.' : 'Đánh dấu nhiều cặp trong hai câu'}
      </label>}
    </details>
    <details className="min-w-0">
      <summary className="cursor-pointer py-2 font-bold">Phân loại, nguồn và phương án nhiễu</summary>
      <div className="grid min-w-0 gap-3">
      <div className="grid grid-cols-2 gap-2">
        <label>Mục đích<select className={field} value={purpose} onChange={event => setPurpose(event.target.value as typeof purpose)}>
          <option value="receptive_decode">Đọc &amp; Nghe</option><option value="productive_upgrade">Viết &amp; Nói</option>
        </select></label>
        <label>Hệ<select className={field} value={track} onChange={event => setTrack(event.target.value as typeof track)}>
          <option value="all">Dùng chung</option><option value="toeic">TOEIC</option><option value="ielts">IELTS</option>
        </select></label>
      </div>
      <label>Kỹ thuật<select className={field} value={technique} onChange={event => setTechnique(event.target.value as typeof technique)}>
        {Object.entries(TECHNIQUES).map(([value,label]) => <option value={value} key={value}>{label}</option>)}
      </select></label>
      <label>Nhóm ý niệm<input className={field} list="extractor-concepts" value={concept} onChange={event => setConcept(event.target.value)} /></label>
      <datalist id="extractor-concepts">{conceptGroups.map(value => <option value={value} key={value} />)}</datalist>
      <label>Nguồn đề<input className={field} value={examRef} onChange={event => setExamRef(event.target.value)} /></label>
      <label>Khung cấu trúc<textarea className={field} value={grammar} onChange={event => setGrammar(event.target.value)} /></label>
      {evidence?.distractor && <button type="button" className={PARAPHRASE_ACTION} onClick={() => {
        setDistractor(anonymize(evidence.distractor!, privateTerms));
        setTrap('Phương án đã chọn không tương đương trong ngữ cảnh này.');
      }}>Đưa phương án sai làm bẫy đối chiếu</button>}
      <label>Phương án nhiễu (mỗi dòng một cụm)<textarea className={field} value={distractor} onChange={event => setDistractor(event.target.value)} /></label>
      <label>Giải thích bẫy<textarea className={field} value={trap} onChange={event => setTrap(event.target.value)} /></label>
      </div>
    </details>
    {learnerWork && <label className="flex min-h-11 items-center gap-2 rounded-xl bg-fc-pending-bg px-3 py-2 text-fc-pending">
      <input type="checkbox" checked={privacyReviewed} onChange={e => setPrivacyReviewed(e.target.checked)} />
      Tôi đã bỏ thông tin nhận diện học sinh trước khi chia sẻ vào thư viện chung.
    </label>}
  </CaptureDialog>;
}
