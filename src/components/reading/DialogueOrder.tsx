import { useLayoutEffect, useRef, useState } from 'react';
import { Check, Lightbulb, MessagesSquare, Plus, RotateCcw, Undo2, X } from 'lucide-react';
import { useInstructionLanguage } from '../shared/ExerciseInstruction';
import { dialogueDraft, dialogueHint, sharedWords, type DialogueTurn } from './dialogueOrderModel';
import { timelineOrder } from './readingTimelineModel';
import './dialogueOrder.css';

interface Props {
  turns: DialogueTurn[];
  value: unknown;
  review: boolean;
  expected?: string[] | null;
  onChange?: (ids: string[]) => void;
}

function markedLine(text: string, before = '', after = '') {
  const repeated = new Set([...sharedWords(text, before), ...sharedWords(text, after)]);
  if (!repeated.size) return text;
  return text.split(/(\p{L}+)/gu).map((part, i) => repeated.has(part.toLowerCase()) ? <mark key={i}>{part}</mark> : part);
}

export function DialogueOrder({ turns, value, review, expected, onChange }: Props) {
  const ids = turns.map(t => t.id);
  const original = dialogueDraft(ids, value);
  const solution = review ? timelineOrder(ids, expected) : undefined;
  const byId = new Map(turns.map(t => [t.id, t]));
  const roles = [...new Set(turns.map(t => t.speaker).filter(Boolean))];
  const [sample, setSample] = useState(false);
  // A retry after submission is local practice. It never writes over the student's answer.
  const [practice, setPractice] = useState<string[]>();
  const [checked, setChecked] = useState(false);
  const [hint, setHint] = useState(false);
  const { lang, vi, toggle } = useInstructionLanguage();
  const panel = useRef<HTMLElement>(null);
  const moveFocus = useRef(false);
  const trying = !!solution && practice !== undefined;
  const picking = trying ? !checked : !review && !!onChange;
  const answer = trying ? practice : original;
  const order = sample && solution ? solution : answer;
  const lines = order.map(id => byId.get(id)!);
  const remaining = turns.filter(t => !order.includes(t.id));
  const firstError = solution && !picking && !sample ? solution.findIndex((id, i) => answer[i] !== id) : -1;
  const correct = Boolean(solution && !picking && !sample && firstError < 0);
  const previous = firstError > 0 ? lines[firstError - 1].text : undefined;
  const next = solution && firstError >= 0 ? byId.get(solution[firstError])?.text : undefined;
  const overlap = sharedWords(previous ?? '', next ?? '');

  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    // Query the bank separately. A combined selector would always choose the
    // toolbar first and scroll back to the beginning of a long conversation.
    const target = panel.current?.querySelector<HTMLButtonElement>('.do-choice, .do-check')
      ?? panel.current?.querySelector<HTMLButtonElement>('.do-turn:last-child .do-remove, .do-tabs button');
    target?.focus({ preventScroll: true });
    (picking && !remaining.length ? panel.current?.querySelector('.do-done') : target)
      ?.scrollIntoView({ block: 'nearest' });
  });

  function change(nextOrder: string[]) {
    setHint(false);
    moveFocus.current = true;
    if (trying) setPractice(nextOrder);
    else onChange?.(nextOrder);
  }

  function showSample(display: boolean) {
    setSample(display);
    setPractice(undefined);
    setChecked(false);
    setHint(false);
  }

  return <section ref={panel} className="dialogue-order" aria-label="Sắp xếp hội thoại">
    <div className="do-toolbar">
      <h4><MessagesSquare size={21} aria-hidden />{trying ? 'Luyện lại' : sample ? 'Hội thoại mẫu' : 'Hội thoại của em'}</h4>
      <span className="do-count" role="status">{order.length}/{ids.length} lượt</span>
      {picking && order.length > 0 && <button type="button" className="do-undo" aria-label="Hoàn tác"
        onClick={() => change(order.slice(0, -1))}><Undo2 size={17} aria-hidden /><span>Hoàn tác</span></button>}
    </div>
    {solution && <div className="do-tabs" role="group" aria-label="Xem hội thoại">
      <button type="button" aria-pressed={!sample && !trying} onClick={() => showSample(false)}>Bài của em</button>
      <button type="button" aria-pressed={sample} onClick={() => showSample(true)}>Đọc mẫu</button>
    </div>}
    {trying && <p className="do-info">Lượt luyện này không thay đổi bài đã nộp và điểm của em.</p>}
    {review && !order.length && !trying && <p className="do-info">Em chưa xếp lời thoại nào.</p>}
    {firstError >= 0 && <div className="do-feedback" role="status">
      <strong>{answer.length === firstError ? 'Còn thiếu từ lượt ' : 'Xem lại lượt '}{firstError + 1}</strong>
      <p>{overlap.size ? <>Tìm câu tiếp nối ý vừa nhắc đến qua từ <b lang="en">“{[...overlap].join('”, “')}”</b>.</>
        : dialogueHint(previous, true)}</p>
      <button type="button" onClick={() => {
        setPractice(answer.slice(0, firstError));
        setChecked(false);
        moveFocus.current = true;
      }}><RotateCcw size={16} aria-hidden />Sửa từ lượt {firstError + 1}</button>
    </div>}
    {correct && <p className="do-done" role="status"><Check size={18} aria-hidden />Em đã xếp đúng cả đoạn hội thoại.</p>}
    {lines.length > 0 && <ol className="do-chat">
      {lines.map(({ id, text, speaker }, i) => {
        const right = speaker && roles.indexOf(speaker) === 1;
        return <li key={id} className="do-turn" data-side={speaker ? right ? 'right' : 'left' : undefined}
          data-error={i === firstError || undefined}>
          {speaker && <span className="do-avatar" aria-hidden>{speaker.slice(0, 1).toUpperCase()}</span>}
          <div className="do-bubble">
            <div className="do-meta">{speaker && <b>{speaker}</b>}<span>Lượt {i + 1}</span></div>
            <span lang="en" className="do-line">{sample || correct
              ? markedLine(text, lines[i - 1]?.text, lines[i + 1]?.text) : text}</span>
          </div>
          {picking && <button type="button" className="do-remove" aria-label={'Gỡ lượt ' + (i+1)}
            onClick={() => change(order.filter(item => item !== id))}><X size={16} aria-hidden /></button>}
        </li>;
      })}
    </ol>}
    {picking && (remaining.length ? <>
      <div className="do-toolbar do-bank">
        <strong>{lines.length ? 'Chọn câu tiếp theo' : 'Chọn câu mở đầu'}</strong>
        <button type="button" aria-expanded={hint} onClick={() => setHint(!hint)}>
          <Lightbulb size={17} aria-hidden />{hint ? 'Ẩn gợi ý' : 'Gợi ý'}
        </button>
      </div>
      {hint && <div className="do-feedback" lang={lang}>{dialogueHint(lines.at(-1)?.text, vi)} {toggle}</div>}
      <div className="do-options">
        {remaining.map(({ id, text, speaker }) => {
          const index = ids.indexOf(id);
          return <button type="button" key={id} className="do-choice" onClick={() => change([...order, id])}>
            <span className="do-letter">{index < 26 ? String.fromCharCode(65 + index) : index + 1}</span>
            <span>{speaker && <b className="do-meta">{speaker}</b>}<span lang="en" className="do-line">{text}</span></span>
            <Plus size={18} aria-hidden />
          </button>;
        })}
      </div>
    </> : trying ? <button type="button" className="do-check" onClick={() => { setChecked(true); moveFocus.current = true; }}>
      Kiểm tra
    </button> : <p className="do-done" role="status"><Check size={18} aria-hidden />Đã xếp đủ {ids.length} lượt. Em có thể đọc lại trước khi nộp.</p>)}
  </section>;
}
