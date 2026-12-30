import { useInstructionLanguage } from '../shared/ExerciseInstruction';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Keyboard, Shuffle, X } from 'lucide-react';
import { buildContextualClozePrompt, buildFirstLetterHint, evaluateParaphraseTyping, type ParaphraseMapping } from '../../utils/paraphraseAlignmentEngine';
import { submitParaphraseSrsReview, type ParaphraseDirection, type ParaphraseReviewGrade } from '../../services/paraphraseService';

export const PARAPHRASE_ACTION = 'min-h-11 rounded-xl border border-fc-control px-3 py-2 text-sm font-semibold text-fc-text enabled:hover:bg-fc-selected disabled:opacity-50 dark:border-fc-muted dark:text-fc-on-primary dark:enabled:hover:bg-fc-muted';

function shuffle<T>(input: readonly T[]): T[] {
  const copy = [...input];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalizeChoice(text: string) {
  return text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function ParaphraseActiveDrillModal({
  cards, mode, studentId, onClose, onReview,
}: {
  cards: ParaphraseMapping[];
  mode: 'type' | 'match';
  studentId?: string;
  onClose: () => void;
  onReview: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useRef(true);
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const { lang, vi, toggle } = useInstructionLanguage();
  const [deck] = useState(cards);
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<ParaphraseDirection>('source_to_target');
  const [typed, setTyped] = useState('');
  const [hints, setHints] = useState(0);
  const [phase, setPhase] = useState<'typing' | 'reveal' | 'redo' | 'correct'>('typing');
  const [diff, setDiff] = useState<ReturnType<typeof evaluateParaphraseTyping>['wordDiffs']>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [proposedChoice, setProposedChoice] = useState<string>();
  const [matched, setMatched] = useState<string[]>([]);
  const [remaining, setRemaining] = useState(60);
  const [trap, setTrap] = useState('');
  const [needsAgain, setNeedsAgain] = useState<string[]>([]);
  const matchCardById = useMemo(() => new Map(deck.slice(0, 5).map(card => [card.id, card])), [deck]);
  const choices = useMemo(() => {
    const rows = [...matchCardById.values()];
    const targets = new Set(rows.map(card => normalizeChoice(card.target_phrase)));
    const distractors: string[] = [];
    for (const text of rows.flatMap(card => card.distractor_phrases ?? [])) {
      const key = normalizeChoice(text);
      if (!key || targets.has(key) || distractors.some(item => normalizeChoice(item) === key)) continue;
      distractors.push(text);
      if (distractors.length === 2) break;
    }
    return shuffle([...rows.map(card => ({ id: card.id, text: card.target_phrase, trap: false })),
      ...distractors.map((text, i) => ({ id: `trap-${i}`, text, trap: true }))]);
  }, [matchCardById]);
  const current = deck[index];
  const flipped = direction === 'target_to_source' && current?.purpose_mode === 'receptive_decode';
  const prompt = current ? buildContextualClozePrompt(flipped ? current.source_context_sentence : current.target_context_sentence,
    flipped ? current.source_phrase : current.target_phrase) : null;

  useEffect(() => {
    mounted.current = true;
    dialog.current?.showModal();
    return () => {
      mounted.current = false;
      if (timer.current !== undefined) window.clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (mode !== 'match' || matched.length === matchCardById.size) return;
    const deadline = Date.now() + remaining * 1000;
    const timer = window.setInterval(() => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 250);
    return () => window.clearInterval(timer);
    // The countdown pauses only when finished, not between matches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, matched.length === matchCardById.size]);

  async function save(cardId: string, grade: ParaphraseReviewGrade, hintsUsed: number, route: ParaphraseDirection) {
    if (!studentId) return true;
    if (busy.current) return false;
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      await submitParaphraseSrsReview(studentId, cardId, grade, hintsUsed, route);
      if (mounted.current) onReview();
      return true;
    } catch {
      if (mounted.current) setError('Chưa lưu được lượt ôn. Hãy thử lại, không cần thoát bài.');
      return false;
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  async function check() {
    if (!current || !prompt || !typed.trim() || busy.current || phase === 'reveal' || phase === 'correct') return;
    const studentDirection = flipped ? 'target_to_source' : 'source_to_target';
    const result = evaluateParaphraseTyping(typed, prompt.answerInContext, flipped ? [] : current.accepted_alternatives);
    if (result.isCorrect) {
      if (!await save(current.id, phase === 'redo' ? 'again' : 'good', hints, studentDirection) || !mounted.current) return;
      setPhase('correct');
      return;
    }
    setDiff(result.wordDiffs);
    setPhase('reveal');
    timer.current = window.setTimeout(() => {
      setTyped('');
      setDiff([]);
      setPhase('redo');
      requestAnimationFrame(() => input.current?.focus());
    }, 3000);
  }

  async function choose(choice: typeof choices[number]) {
    const card = selected ? matchCardById.get(selected) : undefined;
    if (!card || remaining <= 0 || busy.current) return;
    if (choice.trap) {
      setTrap(card.distractor_trap_note || 'Cụm này gần mặt chữ nhưng không diễn đạt cùng ý trong ngữ cảnh.');
      if (!needsAgain.includes(card.id) && await save(card.id, 'again', 0, 'source_to_target') && mounted.current) {
        setNeedsAgain(previous => [...previous, card.id]);
      }
      return;
    }
    if (normalizeChoice(choice.text) !== normalizeChoice(card.target_phrase)) {
      setTrap('Hai vế chưa cùng nghĩa trong ngữ cảnh này.');
      return;
    }
    if (!needsAgain.includes(card.id) && !await save(card.id, 'good', 0, 'source_to_target')) return;
    if (!mounted.current) return;
    setTrap('');
    setMatched(previous => [...previous, card.id]);
    setSelected(undefined);
    setProposedChoice(undefined);
  }

  const done = mode === 'type' ? !current : remaining <= 0 || matched.length === matchCardById.size;
  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); onClose(); }}
    className={`mx-auto my-auto max-h-[90dvh] ${mode === 'match' ? 'w-[min(94vw,70rem)]' : 'w-[min(94vw,48rem)]'} overflow-y-auto rounded-2xl border border-fc-divider bg-white p-5 text-fc-text shadow-xl backdrop:bg-fc-rail/50 dark:border-fc-muted dark:bg-fc-rail dark:text-fc-on-primary`}>
    <header className="mb-5 flex items-center justify-between gap-4">
      <h2 className="flex items-center gap-2 text-lg font-bold">{mode === 'type' ? <><Keyboard size={19} /> Gõ tái tạo trong ngữ cảnh</> : <><Shuffle size={19} /> Nối cặp chống bẫy</>}</h2>
      <button type="button" aria-label="Đóng luyện tập" onClick={onClose} className={PARAPHRASE_ACTION}><X size={18} /></button>
    </header>
    {done ? <div className="grid gap-4">
      <p className="flex items-center gap-2"><CheckCircle2 size={18} /> {mode === 'type' ? 'Hoàn tất phiên gõ.' : `Bạn nối đúng ${matched.length}/${matchCardById.size} cặp.`}</p>
      <button type="button" onClick={onClose} className={PARAPHRASE_ACTION}>Về Bản đồ Paraphrase</button>
    </div> : mode === 'type' && current && prompt ? <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p>Cặp {index + 1}/{deck.length} · <span lang={lang}>{vi ? 'Gõ cụm từ còn thiếu.' : 'Type the missing phrase.'}</span></p>
        {toggle}
      </div>
      <p className="rounded-lg bg-sky-50 p-3 dark:bg-fc-rail">{flipped ? current.target_context_sentence?.replace(/\[(\d+):\s*([^\]]+)\]/g, '$2') || current.target_phrase : current.source_context_sentence?.replace(/\[(\d+):\s*([^\]]+)\]/g, '$2') || current.source_phrase}</p>
      <form className="grid gap-3" onSubmit={event => { event.preventDefault(); void check(); }}>
        <label className="leading-loose">
          {prompt.beforeBlank}<input aria-label="Nhập cụm từ còn thiếu" ref={input} value={typed} maxLength={400} autoComplete="off" spellCheck={false}
            onChange={event => setTyped(event.target.value)} disabled={phase === 'reveal' || phase === 'correct' || saving}
            className="mx-1 inline-block max-w-full rounded-lg border border-sky-400 bg-transparent px-2 py-1" />{prompt.afterBlank}
        </label>
        {phase === 'reveal' && <div role="status" className="rounded-lg border border-fc-error/30 p-3">
          <span lang={lang}>{vi ? 'Hãy nhìn lại cụm đúng. Đáp án sẽ ẩn sau 3 giây.' : 'Read the correct phrase. It will disappear in three seconds.'}</span>
          <div className="mt-1 flex flex-wrap gap-1">{diff.map((part, i) => <span key={i} className={part.status === 'match' ? '' : 'font-bold text-fc-error dark:text-fc-error'}>{part.word}</span>)}</div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-fc-divider"><span className="block h-full bg-fc-error origin-left motion-safe:animate-[paraphrase-countdown_3s_linear_forwards]" /></div>
        </div>}
        {phase === 'redo' && <p role="status" className="text-sm" lang={lang}>{vi
          ? 'Đáp án đã ẩn. Gõ lại cả cụm từ trí nhớ để qua câu.' : 'Type the whole phrase from memory to continue.'}</p>}
        {phase === 'correct' ? <button type="button" className={PARAPHRASE_ACTION} onClick={() => {
          setIndex(index + 1); setPhase('typing'); setTyped(''); setHints(0); setDirection('source_to_target'); setError('');
        }}>Cặp tiếp theo</button> : <div className="flex flex-wrap gap-2">
          <button type="submit" className={PARAPHRASE_ACTION} disabled={!typed.trim() || phase === 'reveal' || saving}>Kiểm tra</button>
          <button type="button" disabled={phase !== 'typing' || saving || hints >= 2} onClick={() => setHints(hints + 1)} className={PARAPHRASE_ACTION}>Gợi ý {Math.min(hints + 1, 2)}</button>
          {current.purpose_mode === 'receptive_decode' && <button type="button" disabled={phase !== 'typing' || saving || hints > 0}
            onClick={() => { setDirection(flipped ? 'source_to_target' : 'target_to_source'); setTyped(''); }} className={PARAPHRASE_ACTION}>Đảo chiều</button>}
        </div>}
      </form>
      {hints > 0 && phase === 'typing' && <p>{current.grammar_frame_note || current.transformation_type}</p>}
      {hints === 2 && phase === 'typing' && <p>{buildFirstLetterHint(prompt.answerInContext)}</p>}
    </div> : <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold tabular-nums">Còn {remaining} giây</p>
        {toggle}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="grid content-start gap-2 rounded-2xl bg-[var(--fc-explore-canvas)] p-4 text-[var(--fc-explore-text)]"><h3 className="text-sm font-bold text-[var(--fc-explore-gold)]"><span lang={lang}>{vi ? 'Chọn một vế gốc' : 'Choose a phrase'}</span> · Đã nối {matched.length}/{matchCardById.size}</h3>{[...matchCardById.values()].map(card => <button key={card.id} type="button"
          aria-pressed={selected === card.id} disabled={matched.includes(card.id) || saving}
          onClick={() => { setSelected(card.id); setProposedChoice(undefined); setTrap(''); }} className="min-h-11 rounded-xl border border-[var(--fc-explore-divider)] px-3 py-2 text-sm text-left font-semibold enabled:hover:bg-[var(--fc-explore-surface)] aria-pressed:bg-[var(--fc-explore-gold)] aria-pressed:text-[var(--fc-explore-on-gold)] disabled:opacity-50">{card.source_phrase}</button>)}</div>
        <div className="grid content-start gap-2 rounded-2xl border border-fc-divider p-4">
          <h3 className="text-sm font-bold" lang={lang}>{vi ? 'Cách nào giữ đúng ý?' : 'Which phrase has the same meaning?'}</h3>
          {selected && <p className="rounded-lg bg-[var(--fc-study-workspace)] p-3 text-sm text-[var(--fc-study-text)]">{matchCardById.get(selected)?.source_context_sentence?.replace(/\[(\d+):\s*([^\]]+)\]/g, '$2') || matchCardById.get(selected)?.source_phrase}</p>}
          {choices.map(choice => <button key={choice.id} type="button" aria-pressed={proposedChoice===choice.id}
            disabled={!selected || saving || matched.includes(choice.id)} onClick={() => {setProposedChoice(choice.id);setTrap('');}} className={`${PARAPHRASE_ACTION} text-left aria-pressed:bg-[var(--fc-study-selected)] aria-pressed:ring-2 aria-pressed:ring-[var(--fc-study-primary)]`}>{choice.text}</button>)}
          <button type="button" className="fc-button min-h-12 px-4 justify-self-end" data-variant="primary" disabled={!selected || !proposedChoice || saving || remaining<=0} onClick={()=>{const choice=choices.find(c=>c.id===proposedChoice);if(choice) void choose(choice);}}>Đối chiếu</button>
        </div>
      </div>
      {trap && <p role="status" className="flex items-start gap-2 rounded-lg bg-fc-pending-bg p-3 text-fc-pending"><AlertTriangle size={18} /> {trap}</p>}
    </div>}
    {error && <p role="alert" className="mt-3 text-sm text-fc-error dark:text-fc-error">{error}</p>}
  </dialog>;
}
