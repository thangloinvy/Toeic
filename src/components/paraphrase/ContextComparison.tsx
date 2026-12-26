import { useMemo, useState } from 'react';
import { stripAlignmentMarkers, type ParaphraseMapping } from '../../utils/paraphraseAlignmentEngine';

const normalize = (s: string) => stripAlignmentMarkers(s).normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

// This is an ungraded comparison. Only teacher-authored distractors are eligible.
export function ContextComparison({ card }: { card: ParaphraseMapping }) {
  const [selected, setSelected] = useState('');
  const [checked, setChecked] = useState(false);
  const target = stripAlignmentMarkers(card.target_phrase).trim();
  const options = useMemo(() => {
    const seen = new Set([target, ...(card.accepted_alternatives ?? [])].map(normalize));
    const choices: string[] = [];
    for (const phrase of card.distractor_phrases ?? []) {
      const key = normalize(phrase);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      choices.push(stripAlignmentMarkers(phrase).trim());
      if (choices.length === 3) break;
    }
    if (!choices.length) return [];
    return [...choices, target].sort((a, b) => a.localeCompare(b, 'en'));
  }, [card, target]);
  if (!options.length || !target) return null;

  return (
    <section aria-label="Đối chiếu theo ngữ cảnh" className="grid min-w-0 overflow-hidden rounded-2xl bg-[var(--fc-study-paper)] lg:grid-cols-2">
      <div className="flex min-w-0 flex-col justify-center gap-4 bg-[var(--fc-explore-canvas)] p-5 text-[var(--fc-explore-text)] sm:p-8">
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--fc-explore-gold)]">Câu gốc · {card.topic_tag}</p>
        <p className="text-2xl leading-relaxed [font-family:var(--fc-font-display)] [overflow-wrap:anywhere]">
          {stripAlignmentMarkers(card.source_context_sentence || card.source_phrase)}
        </p>
        <p className="text-sm text-[var(--fc-explore-muted)]">Cụm cần thay thế · {stripAlignmentMarkers(card.source_phrase)}</p>
      </div>
      <div className="grid min-w-0 gap-4 p-4 sm:p-6">
        <fieldset className="min-w-0">
          <legend className="mb-3 font-semibold">Cách diễn đạt nào giữ đúng ý?</legend>
          {options.map(text => (
            <label key={text} className="mb-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-fc-divider bg-[var(--fc-study-surface)] px-3 py-2 has-[:checked]:border-fc-primary has-[:checked]:bg-fc-selected">
              <input type="radio" name="context-comparison" value={text} checked={selected === text}
                onChange={() => { setSelected(text); setChecked(false); }} />
              <span className="[overflow-wrap:anywhere]">{text}</span>
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-fc-muted">Tự luyện · Không tính điểm</span>
          <button type="button" className="fc-button min-h-12 px-4" data-variant="primary"
            disabled={!selected} onClick={() => setChecked(true)}>Đối chiếu</button>
        </div>
        <p role="status" className="text-sm [overflow-wrap:anywhere]">
          {checked && (selected === target
            ? 'Đúng ý. ' + stripAlignmentMarkers(card.target_context_sentence || target)
            : card.distractor_trap_note || 'Chưa đúng ý. Hãy đọc lại câu gốc và thử cách khác.')}
        </p>
      </div>
    </section>
  );
}
