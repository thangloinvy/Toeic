import { useEffect, useRef, useState } from 'react';
import { GitCompareArrows, X } from 'lucide-react';
import { createOrUpdateParaphraseMapping, deleteParaphraseMapping } from '../../services/paraphraseService';
import { parseAlignedSentence, stripAlignmentMarkers, type ParaphraseMapping, type TransformationType } from '../../utils/paraphraseAlignmentEngine';
import { PARAPHRASE_ACTION } from './ParaphraseActiveDrillModal';
import { TECHNIQUES } from './ParaphraseMatrixLibrary';

export type ParaphraseEvidence = {
  source?: string; target?: string; distractor?: string; examRef?: string; questionId?: string;
  sourceModule: 'error_bank' | 'submission' | 'extensive_reading' | 'writing' | 'speaking' | 'manual';
  track?: 'toeic' | 'ielts' | 'all';
  privateTerms?: string[];
};

function anonymize(text: string, privateTerms: readonly string[]) {
  let value = text
    .replace(/\b[\w.%+-]+@[\w.-]+\.[A-Z]{2,}\b/gi, '[đã ẩn email]')
    .replace(/\+?\d(?:[ .()-]*\d){8,14}/g, '[đã ẩn số liên hệ]');
  for (const name of privateTerms) {
    if (!name.trim()) continue;
    value = value.replace(new RegExp(name.trim().replace(/[.*+?^$`{}()|[\]\\]/g, '\\$&'), 'gi'), '[đã ẩn tên]');
  }
  return value;
}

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
  const learnerWork = evidence?.sourceModule === 'writing' || evidence?.sourceModule === 'speaking' || evidence?.sourceModule === 'extensive_reading';
  const root = useRef<HTMLDialogElement>(null);
  const a = useRef<HTMLTextAreaElement>(null);
  const b = useRef<HTMLTextAreaElement>(null);
  const [rawSource, setRawSource] = useState(editing?.source_context_sentence ?? anonymize(evidence?.source ?? '', privateTerms));
  const [rawTarget, setRawTarget] = useState(editing?.target_context_sentence ?? anonymize(evidence?.target ?? '', privateTerms));
  const [sourcePhrase, setSourcePhrase] = useState(editing?.source_phrase ?? '');
  const [targetPhrase, setTargetPhrase] = useState(editing?.target_phrase ?? '');
  const [concept, setConcept] = useState(editing?.concept_group ?? '');
  const [examRef, setExamRef] = useState(editing?.source_exam_ref ?? anonymize(evidence?.examRef ?? '', privateTerms));
  const [grammar, setGrammar] = useState(editing?.grammar_frame_note ?? '');
  const [distractor, setDistractor] = useState(editing?.distractor_phrases?.join('\n') ?? '');
  const [trap, setTrap] = useState(editing?.distractor_trap_note ?? '');
  const [technique, setTechnique] = useState<TransformationType>(editing?.transformation_type ?? 'synonym');
  const [purpose, setPurpose] = useState(editing?.purpose_mode ?? (learnerWork ? 'productive_upgrade' : 'receptive_decode'));
  const [track, setTrack] = useState(editing?.track ?? evidence?.track ?? 'all');
  const [includeContext, setIncludeContext] = useState(Boolean(editing) || !learnerWork);
  const [privacyReviewed, setPrivacyReviewed] = useState(!learnerWork);
  const [isDeleting, setIsDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { root.current?.showModal(); }, []);

  function extract(side: 'a' | 'b', slot?: number) {
    const ref = side === 'a' ? a.current : b.current;
    if (!ref) return;
    const start = ref.selectionStart;
    const end = ref.selectionEnd;
    const fragment = ref.value.slice(start, end).trim();
    if (!fragment) { setError('Bôi chọn cụm từ trước khi gán.'); return; }
    setError('');
    if (slot) {
      if (/[\[\]]/.test(fragment)) { setError('Chỉ tô màu cụm chưa có dấu đánh dấu.'); return; }
      const next = ref.value.slice(0,start) + `[${slot}: ${fragment}]` + ref.value.slice(end);
      (side === 'a' ? setRawSource : setRawTarget)(next);
      if (slot !== 1) { ref.focus(); return; }
    }
    (side === 'a' ? setSourcePhrase : setTargetPhrase)(stripAlignmentMarkers(fragment));
    ref.focus();
  }
  async function persist() {
    setError(''); setBusy(true);
    try {
      if (isDeleting && editing) await deleteParaphraseMapping(editing.id);
      else {
        const clean = (value: string) => anonymize(value, privateTerms).trim();
        const renderedA = includeContext ? clean(rawSource) : '';
        const renderedB = includeContext ? clean(rawTarget) : '';
        const leftSlots = parseAlignedSentence(renderedA);
        const rightSlots = parseAlignedSentence(renderedB);
        const alignment_pairs = [1,2,3,4].flatMap(slot => {
          const lhs = leftSlots.find(part => part.slot === slot), rhs = rightSlots.find(part => part.slot === slot);
          return lhs && rhs ? [{ slot, source: lhs.text, target: rhs.text }] : [];
        });
        await createOrUpdateParaphraseMapping({
          id: editing?.id, source_phrase: clean(sourcePhrase), target_phrase: clean(targetPhrase),
          source_context_sentence: renderedA || null, target_context_sentence: renderedB || null,
          alignment_pairs, transformation_type: technique, purpose_mode: purpose, track,
          topic_tag: editing?.topic_tag ?? (clean(concept) || 'Tổng hợp'), concept_group: clean(concept) || null,
          source_module: editing?.source_module ?? evidence?.sourceModule ?? 'manual',
          source_exam_ref: clean(examRef) || null,
          source_question_id: learnerWork ? null : editing?.source_question_id ?? evidence?.questionId ?? null,
          grammar_frame_note: clean(grammar) || null, register_note: editing?.register_note,
          distractor_trap_note: clean(trap) || null, accepted_alternatives: editing?.accepted_alternatives,
          distractor_phrases: clean(distractor).split(/\n/).map(x => x.trim()).filter(Boolean),
        });
      }
      onSaved?.(); onClose();
    } catch {
      setError('Không lưu được thay đổi. Hãy kiểm tra kết nối và quyền sửa cặp này.');
    } finally { setBusy(false); }
  }
  const field = 'block w-full rounded-lg border border-fc-control bg-transparent p-2 dark:border-fc-muted';
  return <dialog ref={root} onCancel={event => {event.preventDefault();onClose();}}
    className="fixed inset-y-0 left-auto right-0 m-0 h-[100dvh] max-h-none w-[min(100vw,520px)] max-w-none overflow-y-auto bg-white p-5 shadow-xl backdrop:bg-fc-rail/40 dark:bg-fc-rail dark:text-fc-on-primary">
    <header className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-lg font-bold">{editing ? 'Sửa cặp Paraphrase' : 'Trích Paraphrase'}</h2>
      <button type="button" className={PARAPHRASE_ACTION} aria-label="Đóng trình trích" onClick={onClose}><X size={17} /></button>
    </header>
    <form className="grid gap-3 text-sm" onSubmit={event => {event.preventDefault();void persist();}}>
      <label>Khung nguồn A<textarea ref={a} rows={4} className={field} value={rawSource} onChange={event => setRawSource(event.target.value)} /></label>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={PARAPHRASE_ACTION} onClick={() => extract('a')}>Gán Vế 1</button>
        {[1,2,3,4].map(slot => <button type="button" key={slot} className={PARAPHRASE_ACTION} onClick={() => extract('a',slot)}>Màu {slot}</button>)}
      </div>
      <label>Khung nguồn B<textarea ref={b} rows={4} className={field} value={rawTarget} onChange={event => setRawTarget(event.target.value)} /></label>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={PARAPHRASE_ACTION} onClick={() => extract('b')}>Gán Vế 2</button>
        {[1,2,3,4].map(slot => <button type="button" key={slot} className={PARAPHRASE_ACTION} onClick={() => extract('b',slot)}>Màu {slot}</button>)}
      </div>
      <label>Vế 1<input className={field} required value={sourcePhrase} onChange={event => setSourcePhrase(event.target.value)} /></label>
      <label>Vế 2<input className={field} required value={targetPhrase} onChange={event => setTargetPhrase(event.target.value)} /></label>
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
      <label><input type="checkbox" checked={includeContext} onChange={event => setIncludeContext(event.target.checked)} /> Lưu cả câu ngữ cảnh trong thư viện</label>
      {learnerWork && <label><input type="checkbox" checked={privacyReviewed} onChange={event => setPrivacyReviewed(event.target.checked)} /> Tôi đã kiểm tra và bỏ chi tiết có thể nhận ra học sinh</label>}
      {error && <p role="alert" className="text-fc-error dark:text-fc-error">{error}</p>}
      {isDeleting && <p role="alert">Xóa cặp này sẽ xóa cả thẻ ôn gắn với nó.</p>}
      <div className="flex flex-wrap gap-2">
        {editing && !isDeleting && <button type="button" className={PARAPHRASE_ACTION} onClick={() => setIsDeleting(true)}>Xóa cặp…</button>}
        {isDeleting && <button type="button" className={PARAPHRASE_ACTION} onClick={() => setIsDeleting(false)}>Giữ lại</button>}
        <button type="submit" className={PARAPHRASE_ACTION} disabled={busy || !privacyReviewed}>{isDeleting ? 'Xác nhận xóa cặp' : 'Lưu vào thư viện'}</button>
      </div>
    </form>
  </dialog>;
}
