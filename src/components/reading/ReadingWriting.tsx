import { useRef, useState } from 'react';
import { ArrowLeftRight, Plus, Trash2 } from 'lucide-react';
import type { ShortAnswerPayload, ShortAnswerStudentResponse } from '../../types/reading';
import { countWordsInText } from '../../utils/readingEngine';
import { AutoGrowFeedbackBox } from './AutoGrowFeedbackBox';
import {
  combineSentences, dialogueText, includesConnector, sentencePair, writingOptions, writingTurns,
  type WrittenTurn,
} from './writingTemplateModel';
import './readingWriting.css';

type Field = { id?: string; value: string; placeholder?: string; change: (text: string) => void; manual: boolean };

function WritingStatus({ manual, text }: { manual: boolean; text: string }) {
  return <div className="rw-status">
    {manual && <span>Giáo viên chấm</span>}
    <span className="rw-count" role="status">{text}</span>
  </div>;
}

export function WritingPrompt({ kind, prompt }: { kind: ShortAnswerPayload['writing_template']; prompt: string }) {
  const pair = kind === 'combine' && sentencePair(prompt);
  if (pair) return <span className="rw-pair" lang="en">{pair.map((clause, i) =>
    <span key={i}><b aria-hidden>{i ? 'B' : 'A'}</b><span>{clause}.</span></span>)}</span>;
  return kind === 'speaker' ? <span className="rw-quote" lang="en">{prompt}</span> : prompt;
}

export function WritingBox({ id, value, change, placeholder, letter, compact, manual }: Field & {
  letter?: boolean; compact?: boolean;
}) {
  return <div className={'rw-editor' + (letter ? ' rw-letter' : '')}>
    <AutoGrowFeedbackBox watchWidth id={id} value={value} onChange={change} minHeightPx={compact ? 110 : 224}
      ariaLabel={id ? undefined : 'Bài viết'} placeholder={placeholder ||
        (letter ? 'Dear …\n\n…\n\nBest wishes,\n…' : 'Write your answer here…')} />
    <WritingStatus manual={manual} text={countWordsInText(value) + ' từ'} />
  </div>;
}

function SentenceEditor({ id, pair, choices, value, change, manual }: Field & { pair: string[]; choices: string[] }) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [swapped, swap] = useState(false);
  const match = choices.flatMap(word => [false, true].map(reverse => ({ word, reverse })))
    .find(m => combineSentences(pair, m.word, m.reverse) === value);
  const reverse = match?.reverse ?? swapped;
  const edited = Boolean(value && !match);
  const used = choices.filter(word => includesConnector(value, word));
  function choose(word: string) {
    if (!edited) {
      change(match?.word === word ? '' : combineSentences(pair, word, reverse));
      return;
    }
    // After a free edit, insert at the selection instead of replacing the draft.
    const el = input.current;
    if (!el) return;
    const left = value.slice(0, el.selectionStart);
    const right = value.slice(el.selectionEnd);
    const insert = (left && !/\s$/u.test(left) ? ' ' : '') + word + (right && !/^[\s.,!?]/u.test(right) ? ' ' : '');
    change(left + insert + right);
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(left.length + insert.length, left.length + insert.length));
  }
  return <div className="rw-editor">
    <div className="rw-options">
      {choices.map(word => <button key={word} type="button" lang="en"
        aria-label={word} aria-pressed={used.includes(word)} onClick={() => choose(word)}>{word}</button>)}
      {!edited && <button type="button" aria-label="Đảo hai vế" aria-pressed={reverse} onClick={() => {
        swap(!reverse);
        if (match) change(combineSentences(pair, match.word, !reverse));
      }}><ArrowLeftRight size={16} /> Đảo hai vế</button>}
    </div>
    <AutoGrowFeedbackBox watchWidth id={id} textareaRef={input} value={value} onChange={change}
      placeholder={reverse ? 'B + A' : 'A + B'} />
    <WritingStatus manual={manual} text={used.length ? 'Đã dùng ' + used.join(', ') : 'Chưa dùng từ nối'} />
  </div>;
}

function DialogueWriter({ names, turns, id, change }: {
  names: string[]; turns: WrittenTurn[]; id: string; change: (rows: WrittenTurn[]) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  function patch(i: number, next: Partial<WrittenTurn>) {
    change(turns.map((t, n) => i === n ? { ...t, ...next } : t));
  }
  return <div className="rw-editor" ref={list}>
    {turns.map((turn, i) => <div className="rw-turn" key={i} data-other={turn.speaker !== names[0]}>
      <div className="rw-options">
        <select aria-label={'Người nói lượt ' + (i + 1)} value={turn.speaker}
          onChange={e => patch(i, { speaker: e.target.value })}>
          {names.map(name => <option key={name}>{name}</option>)}
        </select>
        {turns.length > 1 && <button type="button" aria-label={'Xóa lượt ' + (i + 1)}
          onClick={() => {
            change(turns.filter((_, n) => i !== n));
            requestAnimationFrame(() => list.current?.querySelectorAll('textarea')[Math.min(i, turns.length - 2)]?.focus());
          }}><Trash2 size={16}/></button>}
      </div>
      <AutoGrowFeedbackBox watchWidth id={i === 0 ? id : undefined} value={turn.text} ariaLabel={'Lời thoại ' + (i + 1)}
        minHeightPx={64} placeholder="Write a line…" onChange={text => patch(i, { text })} />
    </div>)}
    <div className="rw-options"><button type="button" onClick={() => {
      const speaker = names[(names.indexOf(turns[turns.length - 1].speaker) + 1) % names.length];
      change([...turns, { speaker, text: '' }]);
      requestAnimationFrame(() => list.current?.querySelectorAll('textarea')[turns.length]?.focus());
    }}><Plus size={16} /> Thêm lượt thoại</button>
    <span role="status">{turns.filter(t => t.text.trim()).length} lượt đã viết</span></div>
  </div>;
}

export function ReadingWriting({ id, question, payload, answer, update, manual }: {
  id: string; question: NonNullable<ShortAnswerPayload['questions']>[number]; manual: boolean;
  payload: ShortAnswerPayload; answer: ShortAnswerStudentResponse;
  update: (patch: Partial<ShortAnswerStudentResponse>) => void;
}) {
  const value = answer.responses?.[question.id] ?? '';
  const responses = (text: string) => ({ ...answer.responses, [question.id]: text });
  const change = (text: string) => update({ responses: responses(text) });
  const options = writingOptions(payload);
  const kind = payload.writing_template;
  if (kind === 'speaker') return <div className="rw-editor">
    <input id={id} value={value} placeholder="Tên nhân vật" autoComplete="off" onChange={e => change(e.target.value)} />
    {!!options.length && <details><summary>Gợi ý tên nhân vật</summary>
      <div className="rw-options">{options.map(name => <button key={name} type="button" aria-label={name}
        aria-pressed={value === name} onClick={() => change(value === name ? '' : name)}>{name}</button>)}</div>
    </details>}
    <WritingStatus manual={manual} text={value.trim() ? 'Đã trả lời' : 'Chưa trả lời'} />
  </div>;
  if (kind === 'combine') {
    const pair = sentencePair(question.prompt);
    if (pair && options.length) return <SentenceEditor id={id} pair={pair} choices={options} value={value} change={change} manual={manual} />;
  }
  if (kind === 'dialogue') {
    const turns = writingTurns(options, value, answer.dialogue_drafts?.[question.id]);
    if (turns) return <DialogueWriter names={options} turns={turns} id={id}
      change={next => update({ responses: responses(dialogueText(next)),
        dialogue_drafts: { ...answer.dialogue_drafts, [question.id]: next } })} />;
  }
  return <WritingBox id={id} value={value} change={change} manual={manual} letter={kind === 'letter'} compact={kind === 'opinion'}
    placeholder={question.placeholder === 'Type your answer in English...' ? undefined : question.placeholder} />;
}
