import { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, GitCompareArrows, Keyboard, Shuffle } from 'lucide-react';
import { parseAlignedSentence, type ParaphraseMapping, type ParaphrasePurposeMode, type TransformationType } from '../../utils/paraphraseAlignmentEngine';
import {
  fetchDueParaphraseMappings, fetchParaphraseMappings, fetchStudentParaphraseSrsMap, pinParaphraseToSrs, unpinParaphraseFromSrs,
  type ParaphraseSrsRow,
} from '../../services/paraphraseService';
import { PARAPHRASE_ACTION, ParaphraseActiveDrillModal } from './ParaphraseActiveDrillModal';

export const TECHNIQUES: Record<TransformationType, string> = {
  synonym: 'Đồng nghĩa', word_form_structure: 'Đổi từ loại / cấu trúc', general_specific: 'Khái quát ⇄ cụ thể',
  antonym_negation: 'Phủ định ngược', indirect_implication: 'Hàm ý gián tiếp', collocation_upgrade: 'Nâng cấp Collocation',
};
const COLOR = [
  'bg-fc-selected text-fc-pressed dark:bg-fc-pressed dark:text-fc-selected',
  'bg-fc-success-bg text-fc-success-ink dark:bg-fc-success-ink dark:text-fc-success-bg',
  'bg-fc-pending-bg text-fc-pending dark:bg-fc-pending dark:text-fc-pending-bg',
  'bg-sky-100 text-sky-950 dark:bg-sky-950 dark:text-sky-100',
];

export default function ParaphraseMatrixLibrary({
  studentId, teacherMode, readOnly, initialDue = false, onDueCount, onEdit, onCreate, version = 0,
}: {
  studentId?: string; teacherMode?: boolean; readOnly?: boolean; initialDue?: boolean;
  onDueCount?: (count: number) => void;
  onEdit?: (card: ParaphraseMapping) => void;
  onCreate?: () => void;
  version?: number;
}) {
  const [records, setRecords] = useState<ParaphraseMapping[]>([]);
  const [srs, setSrs] = useState<Record<string, ParaphraseSrsRow>>({});
  const [track, setTrack] = useState<'all' | 'toeic' | 'ielts'>('all');
  const [purpose, setPurpose] = useState<ParaphrasePurposeMode | ''>('');
  const [technique, setTechnique] = useState<TransformationType | ''>('');
  const [concept, setConcept] = useState('');
  const [keyword, setKeyword] = useState('');
  const [pinFilter, setPinFilter] = useState(initialDue ? 'due' : '');
  const [group, setGroup] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState(0);
  const [pinsBusy, setPinsBusy] = useState<string[]>([]);
  const [highlight, setHighlight] = useState<{ card: string; slot: number }>();
  const [drill, setDrill] = useState<{ mode: 'type' | 'match'; cards: ParaphraseMapping[] }>();
  const autoStarted = useRef(false);
  const personal = !teacherMode && !readOnly && Boolean(studentId);
  const notify = useRef(onDueCount);
  useEffect(() => { notify.current = onDueCount; }, [onDueCount]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setLoadError('');
    const timer = window.setTimeout(() => {
      void Promise.all([
        fetchParaphraseMappings({ track, purpose: purpose || undefined, transformation: technique || undefined,
          conceptGroup: concept.trim() || undefined, keyword, offset: page * 100 }),
        personal && studentId ? fetchStudentParaphraseSrsMap(studentId) : Promise.resolve({ byMappingId: {}, dueCount: 0 }),
        initialDue && personal && studentId && !autoStarted.current ? fetchDueParaphraseMappings(studentId) : Promise.resolve([]),
      ]).then(([rows, state, dueRows]) => {
        if (cancelled) return;
        setRecords(rows); setSrs(state.byMappingId); notify.current?.(state.dueCount);
        if (initialDue && !autoStarted.current) {
          autoStarted.current = true;
          if (dueRows.length) setDrill({ mode: 'type', cards: dueRows });
        }
      }).catch(() => { if (!cancelled) setLoadError('Chưa tải được Bản đồ Paraphrase. Bạn có thể thử lại.'); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 160);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [track, purpose, technique, concept, keyword, page, refresh, version, initialDue, personal, studentId]);

  const due = (card: ParaphraseMapping) => srs[card.id]?.next_review_at <= new Date().toISOString();
  const visible = records.filter(card => pinFilter === 'pinned' ? Boolean(srs[card.id]) : pinFilter === 'due' ? due(card) : true);
  const arranged = group ? [...visible].sort((a, b) => (a.concept_group ?? '').localeCompare(b.concept_group ?? '', 'vi')) : visible;
  const matchSet = [...new Map(visible.map(card => [card.target_phrase.normalize('NFKC').trim().toLowerCase(), card])).values()].slice(0, 5);
  async function toggle(card: ParaphraseMapping) {
    if (!personal || !studentId || pinsBusy.includes(card.id)) return;
    setPinsBusy(previous => [...previous, card.id]); setLoadError('');
    try {
      await (srs[card.id] ? unpinParaphraseFromSrs : pinParaphraseToSrs)(studentId, card.id);
      setRefresh(previous => previous + 1);
    } catch {
      setLoadError('Chưa lưu được thay đổi lịch ôn. Hãy thử lại.');
    } finally {
      setPinsBusy(previous => previous.filter(id => id !== card.id));
    }
  }
  function sentence(card: ParaphraseMapping, side: 'source' | 'target') {
    return parseAlignedSentence(card[`${side}_context_sentence`], card[`${side}_phrase`]).map((segment, i) =>
      segment.slot ? <button key={i} type="button"
        aria-label={`Mảnh tương ứng ${segment.slot}: ${segment.text}`}
        aria-pressed={highlight?.card === card.id && highlight.slot === segment.slot}
        className={`inline rounded px-1 aria-pressed:ring-2 aria-pressed:ring-[var(--fc-study-primary)] ${COLOR[segment.slot - 1]}`}
        onMouseEnter={() => setHighlight({ card: card.id, slot: segment.slot! })}
        onMouseLeave={() => setHighlight(undefined)} onFocus={() => setHighlight({ card: card.id, slot: segment.slot! })}
        onBlur={() => setHighlight(undefined)} onClick={() => setHighlight({ card: card.id, slot: segment.slot! })}>{segment.text}</button>
        : <span key={i}>{segment.text}</span>);
  }
  return <section aria-label="Bản đồ Paraphrase" className="space-y-4 rounded-2xl border border-[var(--fc-ui-divider)] bg-white p-4 text-[var(--fc-ui-text)] sm:p-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-semibold" style={{ fontFamily: 'var(--fc-font-display)' }}><GitCompareArrows size={20} className="text-[var(--fc-study-primary)]" /> Bản đồ Paraphrase</h2>
        <p className="mt-1 text-sm text-[var(--fc-ui-muted)]">Đối chiếu hai cách diễn đạt cùng một ý.</p>
      </div>
      {teacherMode && onCreate && <button type="button" className={PARAPHRASE_ACTION} onClick={onCreate}>Thêm cặp</button>}
    </header>
    <div className="flex flex-wrap gap-2">
      <input aria-label="Tìm cặp Paraphrase" className={PARAPHRASE_ACTION} placeholder="Tìm từ hoặc cụm…" value={keyword} onChange={event => {setKeyword(event.target.value);setPage(0);}} />
      <select aria-label="Mục tiêu học" value={purpose} className={PARAPHRASE_ACTION} onChange={event => {setPurpose(event.target.value as typeof purpose);setPage(0);}}>
        <option value="">Tất cả mục tiêu</option><option value="receptive_decode">Giải mã Đọc &amp; Nghe</option><option value="productive_upgrade">Nâng cấp Viết &amp; Nói</option>
      </select>
      <select aria-label="Hệ bài thi" value={track} className={PARAPHRASE_ACTION} onChange={event => {setTrack(event.target.value as typeof track);setPage(0);}}>
        <option value="all">Tất cả hệ</option><option value="toeic">TOEIC</option><option value="ielts">IELTS</option>
      </select>
      <select aria-label="Kỹ thuật biến đổi" value={technique} className={PARAPHRASE_ACTION} onChange={event => {setTechnique(event.target.value as typeof technique);setPage(0);}}>
        <option value="">Tất cả kỹ thuật</option>{Object.entries(TECHNIQUES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <input aria-label="Nhóm ý niệm" className={PARAPHRASE_ACTION} list="paraphrase-concepts" placeholder="Nhóm ý niệm" value={concept} onChange={event => {setConcept(event.target.value);setPage(0);}} />
      <datalist id="paraphrase-concepts">{[...new Set(records.map(card => card.concept_group).filter(Boolean))].map(value => <option key={value} value={value!} />)}</datalist>
      <button type="button" className={PARAPHRASE_ACTION} aria-pressed={group} onClick={() => setGroup(!group)}>Gom theo nhóm</button>
      {personal && <select aria-label="Lọc theo lịch ôn" className={PARAPHRASE_ACTION} value={pinFilter} onChange={event => setPinFilter(event.target.value)}>
        <option value="">Tất cả cặp</option><option value="pinned">Đã ghim SRS</option><option value="due">Đến hạn ôn</option>
      </select>}
    </div>
    {!teacherMode && <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!visible.length || loading} className={`${PARAPHRASE_ACTION} inline-flex gap-2`} onClick={() => setDrill({mode:'type',cards:visible})}><Keyboard size={17} /> Gõ tái tạo</button>
      <button type="button" disabled={!matchSet.length || loading} className={`${PARAPHRASE_ACTION} inline-flex gap-2`} onClick={() => setDrill({mode:'match',cards:matchSet})}><Shuffle size={17} /> Nối cặp 60 giây</button>
    </div>}
    {loadError && <p role="alert">{loadError} <button type="button" className={PARAPHRASE_ACTION} onClick={() => setRefresh(x => x + 1)}>Thử lại</button></p>}
    {loading ? <p role="status">Đang tải thư viện…</p> : !visible.length ? <p>Không có cặp nào phù hợp với bộ lọc này.</p> :
      <ol className="grid gap-3">{arranged.map((card, i) => <li key={card.id} className="grid gap-2">
        {group && (i === 0 || arranged[i - 1].concept_group !== card.concept_group) && <h3 className="font-bold">{card.concept_group || 'Chưa phân nhóm'}</h3>}
        <article className="grid gap-3 rounded-xl border border-[var(--fc-ui-divider)] p-3 md:grid-cols-3">
          <div><h4 className="text-xs font-bold text-[var(--fc-ui-muted)]">Vế gốc</h4><p className="mt-1 text-sm">{sentence(card,'source')}</p><p className="mt-1 text-xs text-[var(--fc-ui-muted)]">{card.source_exam_ref || card.topic_tag}</p></div>
          <div><h4 className="text-xs font-bold text-[var(--fc-ui-muted)]">Vế biến đổi</h4><p className="mt-1 text-sm">{sentence(card,'target')}</p></div>
          <div className="space-y-2 text-sm"><h4 className="text-xs font-bold text-[var(--fc-study-primary)]">{TECHNIQUES[card.transformation_type]}</h4>
            {card.grammar_frame_note && <p>{card.grammar_frame_note}</p>}
            {card.register_note && <p>{card.register_note}</p>}
            {card.distractor_trap_note && <p className="rounded-md bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 p-2 text-[var(--fc-study-pending)]">{card.distractor_trap_note}</p>}
            {personal && <button type="button" disabled={pinsBusy.includes(card.id)} onClick={() => void toggle(card)} className={`${PARAPHRASE_ACTION} inline-flex gap-1`}>
              <BookmarkPlus size={16} /> {srs[card.id] ? due(card) ? 'Đã ghim · Đến hạn' : 'Đã ghim' : 'Đưa vào SRS'}</button>}
            {teacherMode && onEdit && <button type="button" className={PARAPHRASE_ACTION} onClick={() => onEdit(card)}>Sửa cặp</button>}
          </div>
        </article>
      </li>)}</ol>}
    {(page > 0 || records.length === 100) && <nav aria-label="Trang kết quả" className="flex gap-2">
      <button type="button" className={PARAPHRASE_ACTION} disabled={!page || loading} onClick={() => setPage(p => p - 1)}>Trang trước</button>
      <button type="button" className={PARAPHRASE_ACTION} disabled={records.length < 100 || loading} onClick={() => setPage(p => p + 1)}>Trang sau</button>
    </nav>}
    {drill && <ParaphraseActiveDrillModal mode={drill.mode} cards={drill.cards} studentId={personal ? studentId : undefined}
      onClose={() => setDrill(undefined)} onReview={() => setRefresh(previous => previous + 1)} />}
  </section>;
}
