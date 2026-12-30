import { ExerciseInstruction } from '../shared/ExerciseInstruction';
import { useState } from 'react';
import { BookOpen, Check, ChevronDown, PencilLine, Undo2 } from 'lucide-react';
import type { MatchingPayload, ShortAnswerPayload } from '../../types/reading';
import { highlightedWords, selectDialogueLine, type ReadingContext } from './readingContexts';
import './readingTemplates.css';

type Words = Record<string, string>;
type Context<K extends ReadingContext['kind']> = Extract<ReadingContext, { kind: K }>;

export function InlineWord({ original, value, words, unavailable, change, label, focus }: {
  original?: string; value: string; words: readonly string[];
  focus?: () => void; unavailable?: Set<string>; change: (word: string) => void; label: string;
}) {
  return (
    <span className="rt-word" data-picked={Boolean(value)}>
      <span aria-hidden="true">{value || original}<ChevronDown size={16} /></span>
      <select onFocus={focus} aria-label={label + (original ? ' · ' + original : '')} value={value} onChange={e => change(e.target.value)}>
        <option value="">{original ? 'Từ gốc · ' + original : 'Chọn lại'}</option>
        {words.map(w => <option key={w} value={w}
          disabled={w !== value && unavailable?.has(w.toLowerCase())}>{w}</option>)}
      </select>
    </span>
  );
}

export function DecodeMeanings({ context, payload, value, onChange }: {
  context: Context<'decode'>; payload: MatchingPayload; value: Words; onChange: (answer: Words) => void;
}) {
  const tokens = highlightedWords(context.passage, context.selected);
  const matched = payload.right_items.filter(r => Object.values(value).includes(r.id)).length;
  return (
    <section className="rt-decode">
      <div className="rt-head"><h4>Đọc lại đoạn văn</h4><span>Đã nối {matched}/{payload.right_items.length}</span></div>
      <p>{tokens.some(t => t.marked)
        ? <ExerciseInstruction en="The words you underlined in the last exercise are highlighted." vi="Các từ em gạch chân ở bài trước được tô màu." />
        : <ExerciseInstruction en="You didn’t underline any words in the last exercise." vi="Em chưa gạch chân từ nào ở bài trước." />}</p>
      <blockquote lang="en">{tokens.map(t => <span key={t.index}>{t.leadingPunct}
        {t.marked ? <mark>{t.wordCore}</mark> : t.wordCore}{t.trailingPunct}{' '}</span>)}</blockquote>
      {payload.right_items.map(right => {
        const current = payload.left_items.find(left => value[left.id] === right.id)?.id ?? '';
        return (
          <label key={right.id} className="rt-meaning">
            <span lang="en">{right.text}</span>
            <select value={current} onChange={event => {
              const next = { ...value };
              if (current) delete next[current];
              if (event.target.value) next[event.target.value] = right.id;
              onChange(next);
            }}>
              <option value="">Chọn nghĩa</option>
              {payload.left_items.map(left => <option key={left.id} value={left.id}
                disabled={Boolean(value[left.id]) && left.id !== current}>{left.text}</option>)}
            </select>
          </label>
        );
      })}
    </section>
  );
}

export function Dialogue({ lines, ids = [], responses = {}, change }: {
  lines: NonNullable<ShortAnswerPayload['dialogue_lines']>; ids?: string[];
  responses?: Words; change?: (next: Words) => void;
}) {
  const first = lines[0]?.speaker;
  const filled = ids.filter(id => responses[id]?.trim()).length;
  const full = filled === ids.length;
  return (
    <div className="rt-dialogue">
      {change && <>
        <div className="rt-head"><h4>Chọn lời thoại</h4><span aria-live="polite">Đã điền {filled}/{ids.length}</span></div>
        <p>{full
          ? <ExerciseInstruction en="Tap a line again to remove it, or edit your answer below." vi="Chọn lại một lời thoại để gỡ hoặc sửa câu trả lời bên dưới." />
          : <ExerciseInstruction en="Tap a line to fill the next blank." vi="Bấm vào lời thoại để điền vào ô trống tiếp theo." />}</p>
      </>}
      {lines.map(({ speaker, text }, i) => {
        const active = ids.findIndex(id => responses[id] === text);
        const content = <><b>{speaker}</b><span lang="en">{text}</span>{active >= 0 && <em><Check size={14} />{active + 1}</em>}</>;
        return change ? <button type="button" className="rt-line" data-side={speaker !== first} key={i}
          aria-pressed={active >= 0} disabled={full && active < 0}
          onClick={() => change(selectDialogueLine(ids, responses, text))}>{content}</button>
          : <div key={i} className="rt-line" data-side={speaker !== first}>{content}</div>;
      })}
    </div>
  );
}

export function ResearchNotes({ notes }: Context<'research'>) {
  return (
    <details open className="rt-notes">
      <summary>Ghi chú của em · {notes.filter(n => n.answer).length}/{notes.length}</summary>
      <dl>{notes.map(n => <div key={n.id}><dt>{n.prompt}</dt>
        <dd>{n.answer || <i>Chưa trả lời</i>}</dd></div>)}</dl>
    </details>
  );
}

export function StorySequence({ entries, children, confirm, dialogue, letter }: {
  entries: string[]; dialogue?: boolean; letter?: string; children: React.ReactNode; confirm?: () => void;
}) {
  const [reading, setReading] = useState(false);
  return (
    <section className="rt-sequence">
      <div className="rt-head"><h4>{dialogue ? 'Thứ tự lời thoại' : letter ? 'Sắp xếp lá thư' : 'Trình tự sự kiện'}</h4>
        <button type="button" onClick={() => setReading(!reading)} aria-expanded={reading}>
          {reading ? <><PencilLine size={16} />Sắp xếp lại</> : <><BookOpen size={16} />Đọc liền mạch</>}
        </button>
      </div>
      {reading ? <blockquote lang="en" className="rt-lines">{letter && letter + '\n'}{entries.join(dialogue ? '\n\n' : ' ')}</blockquote> : <div className="rt-events">{children}</div>}
      {confirm && <button type="button" className="rt-accept" onClick={confirm}><Check size={17} />Giữ thứ tự này</button>}
    </section>
  );
}

export function OriginalPhrase({ text, reset }: { text: string; reset?: () => void }) {
  return <div className="rt-original">Cụm gốc · {text}
    {reset && <button type="button" onClick={reset}><Undo2 size={15} />Khôi phục</button>}</div>;
}
