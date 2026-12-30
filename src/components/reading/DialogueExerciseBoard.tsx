import { useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Lightbulb, RotateCcw, Undo2, X } from 'lucide-react';
import { useInstructionLanguage } from '../shared/ExerciseInstruction';
import { moveEvent } from './readingTimelineModel';
import {
  chooseSpeaker, completeTurns, nameFor, removeTurn,
  type DialogueAnswer, type DialogueExercise, type DialogueLine,
} from './dialogueExerciseModel';
import './dialogueExercise.css';

export interface DialogueExerciseProps {
  exercise: DialogueExercise;
  onChange: (answer: DialogueAnswer) => void;
  review: boolean;
  preview: boolean;
}

export function DialogueExerciseBoard({ exercise, onChange, review, preview }: DialogueExerciseProps) {
  const { lines, first, key, title } = exercise;
  const { lang, vi, toggle } = useInstructionLanguage();
  const [mode, setMode] = useState<'submitted' | 'sample' | 'practice' | 'checked'>(preview ? 'sample' : 'submitted');
  const [trial, setTrial] = useState<DialogueAnswer>();
  const [history, setHistory] = useState<DialogueAnswer[]>([]);
  const panel = useRef<HTMLElement>(null);
  const focus = useRef<string | null>(null);
  const editing = !review || mode === 'practice';
  const sample = mode === 'sample' && key;
  const answer = sample || trial || exercise.answer;
  const placed = answer.order.map(id => lines.find(l => l.id === id)!);
  const remaining = lines.filter(l => !answer.order.includes(l.id));
  const missing = placed.findIndex(line => !nameFor(line, answer));
  // The book explicitly gives the opening line. Keep its printed number
  // and leave both the selection and the credit to the learner.
  if (!placed.length && first) {
    const start = remaining.findIndex(line => line.label === first.label);
    if (start > 0) remaining.unshift(...remaining.splice(start, 1));
  }
  const complete = completeTurns(exercise, answer);
  const graded = !editing && !sample && key;
  const positionScore = graded && key.order.filter((id, index) => id === answer.order[index]).length;
  const nameScore = graded && lines.filter(l => nameFor(l, answer) === nameFor(l, key)).length;

  useLayoutEffect(() => {
    if (!focus.current) return;
    const target = panel.current?.querySelector<HTMLElement>(focus.current);
    focus.current = null;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  });

  function commit(next: DialogueAnswer, target?: string, undo = false) {
    setHistory(undo ? history.slice(0, -1) : [...history.slice(-39), answer]);
    focus.current = target ?? (next.order.length < lines.length ? '.de-bank button' : '.de-placed li:last-child button');
    if (review) setTrial(next);
    else onChange(next);
  }

  function switchView(view: typeof mode) {
    setMode(view);
    setHistory([]);
    setTrial(view === 'practice' ? exercise.answer : undefined);
  }

  function buttons(line: DialogueLine, index?: number) {
    const selected = nameFor(line, answer);
    return <div className="de-roles" role="group" aria-label={'Người nói câu ' + line.label}>
      {line.options.map(({ id, text }) => <button type="button" key={id} aria-pressed={selected === text}
        aria-label={text + ' · Câu ' + line.label} onClick={() => {
          const next = chooseSpeaker(answer, line, id);
          if (index !== undefined && selected === text) return;
          commit(next, index === undefined ? undefined : '.de-placed li:nth-child(' + (index+1) + ') [aria-pressed=true]');
        }}>
        {selected === text && <Check size={15} aria-hidden />}{text}
      </button>)}
    </div>;
  }

  return <section ref={panel} className="dialogue-exercise" aria-label={title}>
    <header>
      <h3>{title}</h3>
      {editing && <button className="de-undo" disabled={!history.length} type="button" onClick={() =>
        commit(history[history.length - 1], undefined, true)}><Undo2 size={16} aria-hidden />Hoàn tác</button>}
    </header>
    {editing && <>
      <div className="fc-instruction"><span lang={lang}>
        {vi ? 'Chạm vào tên người nói trên thẻ để thêm câu đó vào lượt tiếp theo. Đổi số lượt để di chuyển câu.'
          : 'Choose a speaker on a card to add that line next. Change the turn number to move a line.'}
      </span>{toggle}</div>
      {first ? <p className="de-clue" lang={lang}><Lightbulb size={17} aria-hidden />
        {vi ? first.name + ' nói trước (câu ' + first.label + ').' : first.name + ' speaks first (line ' + first.label + ').'}
      </p> : <p lang="en" className="de-source">{exercise.prompt}</p>}
      <div className="de-progress" role="status">
        <span>{complete}/{lines.length} lượt đủ tên</span>
        <progress value={complete} max={lines.length} aria-label="Số lượt đã xếp và có người nói" />
      </div>
    </>}
    {review && key && !preview && <div className="de-tabs">
      <button type="button" aria-pressed={mode === 'submitted'} onClick={() => switchView('submitted')}>Bài của em</button>
      <button type="button" aria-pressed={!!sample} onClick={() => switchView('sample')}>Đọc mẫu</button>
      <button type="button" aria-pressed={!!trial} onClick={() => switchView('practice')}>Luyện lại</button>
    </div>}
    {trial && <p className="de-source">Luyện lại không thay đổi bài đã nộp hay điểm của em.</p>}
    {graded && <div className="de-score" role="status">
      <span>Thứ tự <b>{positionScore}/{lines.length}</b></span>
      <span>Người nói <b>{nameScore}/{lines.length}</b></span>
    </div>}
    {placed.length > 0 && <ol className="de-placed" aria-label="Hội thoại đã xếp">
      {placed.map((line, index) => {
        const speaker = nameFor(line, answer);
        const wrongPosition = graded && key.order[index] !== line.id;
        const wrongName = graded && nameFor(line, key) !== speaker;
        return <li key={line.id} data-missing-name={!speaker || undefined}>
          <div className="de-tools">
            {editing ? <label className="de-position">
              Lượt {index + 1}<ChevronDown size={16} aria-hidden />
              <select aria-label={'Vị trí câu ' + line.label} value={index} onChange={e => {
                const to = Number(e.target.value);
                commit({ ...answer, order: moveEvent(answer.order, index, to) }, '.de-placed li:nth-child(' + (to+1) + ') select');
              }}>{placed.map((_, j) => <option key={j} value={j}>Lượt {j+1}</option>)}</select>
            </label> : <strong>Lượt {index+1}</strong>}
            <span>Câu {line.label}</span>
            {editing && <button type="button" aria-label={'Gỡ câu ' + line.label}
              onClick={() => commit(removeTurn(answer, line))}><X size={17} aria-hidden /></button>}
          </div>
          <p lang="en">{line.text}</p>
          {editing ? buttons(line, index) : <b className="de-name">{speaker || 'Chưa chọn người nói'}</b>}
          {wrongPosition && <span className="de-miss">Đúng ở lượt {key.order.indexOf(line.id)+1}</span>}
          {wrongName && <span className="de-miss">Người nói đúng là {nameFor(line, key)}</span>}
        </li>;
      })}
    </ol>}
    {remaining.length > 0 && <div className="de-bank">
      <h4>{editing ? 'Chọn người nói cho lượt ' + (placed.length + 1) : 'Câu chưa xếp'}</h4>
      <ul>{remaining.map(line => <li key={line.id}>
        <span className="de-number" aria-label={'Câu ' + line.label}>{line.label}</span>
        <p lang="en">{line.text}</p>
        {editing ? buttons(line) : <b className="de-name">{nameFor(line, answer) || 'Chưa chọn người nói'}</b>}
      </li>)}</ul>
    </div>}
    {editing && !remaining.length && (missing !== -1
      ? <button type="button" className="de-next" onClick={() => {
          panel.current?.querySelector<HTMLButtonElement>('.de-placed li:nth-child(' + (missing+1) + ') .de-roles button')?.focus();
        }}>Điền tên cho lượt {missing + 1}</button>
      : trial ? <button type="button" className="de-next" onClick={() => { setMode('checked'); focus.current = '.de-tabs button'; }}>Kiểm tra</button>
      : <p className="de-done"><Check size={18} aria-hidden />Đã xếp và điền tên cho cả {lines.length} lượt.</p>)}
    {mode === 'checked' && <button type="button" className="de-next" onClick={() => setMode('practice')}>
      <RotateCcw size={17} aria-hidden />Sửa tiếp</button>}
  </section>;
}
