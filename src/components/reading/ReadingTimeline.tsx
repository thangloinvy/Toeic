import { useInstructionLanguage } from '../shared/ExerciseInstruction';
import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRightLeft, ArrowUp, BookOpen, Check, CheckCheck, GripVertical, ListOrdered, Undo2, X } from 'lucide-react';
import type { OrderingPayload } from '../../types/reading';
import { WorksheetInlineLinks } from '../shared/WorksheetInlineLinks';
import { readingInstructionVi } from './readingInstructions';
import { Points } from './ReadingResults';
import { moveEvent, timelineFeedback, timelineOrder } from './readingTimelineModel';
import './readingTimeline.css';

interface Props {
  items: OrderingPayload['items'];
  value: unknown;
  instruction: string;
  instructionVi?: string;
  review: boolean;
  expected?: string[] | null;
  onChange?: (order: string[]) => void;
}

export function ReadingTimeline({ items, value, instruction, instructionVi, review, expected, onChange }: Props) {
  const { lang, vi, toggle } = useInstructionLanguage();
  const ids = items.map(item => item.id);
  const saved = timelineOrder(ids, value);
  const order = saved ?? ids;
  const key = review ? timelineOrder(ids, expected) : undefined;
  const [alternate, setAlternate] = useState(false);
  const [history, setHistory] = useState<string[][]>([]);
  const [selected, setSelected] = useState<string>();
  const [drag, setDrag] = useState<{ from: number; to: number }>();
  const [notice, setNotice] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const focusIndex = useRef<number | null>(null);
  const editing = !review && !!onChange;
  const showKey = !!key && alternate;
  const reading = !key && alternate;
  const visible = showKey ? key : order;
  const byId = new Map(items.map(item => [item.id, item.text]));
  const places = new Map(key?.map((id, i) => [id, i + 1]));
  const score = saved?.filter((id, i) => key?.[i] === id).length ?? 0;
  const noAnswer = review && !saved;
  const prompt = /^Put sentences a[–-]f in the correct order\.?$/i.test(instruction.trim()) && ids.length === 6
    ? 'Put the six events in the correct order.' : instruction;
  const translation = editing ? instructionVi?.trim() || readingInstructionVi(prompt) : undefined;

  useLayoutEffect(() => {
    const index = focusIndex.current;
    if (index === null) return;
    focusIndex.current = null;
    const row = list.current?.children[index] as HTMLElement | undefined;
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [value]);

  function move(from: number, to: number) {
    if (!editing) return;
    const next = moveEvent(order, from, to);
    if (next === order) return;
    setHistory(previous => [...previous.slice(-49), order]);
    setSelected(order[from]);
    focusIndex.current = to;
    setNotice('Đã chuyển sự kiện từ vị trí ' + (from + 1) + ' đến vị trí ' + (to + 1));
    onChange(next);
  }

  function undo() {
    const previous = history.at(-1);
    if (!previous || !editing) return;
    setHistory(history.slice(0, -1));
    setNotice('Đã hoàn tác lần di chuyển gần nhất.');
    onChange(previous);
  }

  const undoButton = editing && <button type="button" className="timeline-undo" disabled={!history.length}
    onClick={undo}><Undo2 size={17} aria-hidden />Hoàn tác</button>;
  return <section className="reading-timeline" aria-label="Trình tự sự kiện">
    <div className="timeline-title">
      <h4>Trình tự sự kiện</h4>
      {key ? <Points points={{ score, total: key.length }} /> : undoButton}
    </div>
    <p className="timeline-prompt">{showKey ? 'Đây là trình tự các sự kiện trong truyện.'
      : noAnswer ? 'Em chưa xếp các sự kiện trong bài này.'
      : key ? timelineFeedback(order, key) : <>
        {translation ? <span lang={lang}>{vi ? translation : prompt}</span> : <WorksheetInlineLinks text={prompt} />}
        {editing && toggle}
      </>}</p>
    {(!noAnswer || key) && <div className="timeline-tabs" role="group" aria-label="Chế độ xem">
      <button type="button" aria-pressed={!alternate} onClick={() => setAlternate(false)}>
        <ListOrdered size={17} aria-hidden />{review ? 'Bài của em' : 'Sắp xếp'}
      </button>
      <button type="button" aria-pressed={alternate} onClick={() => setAlternate(true)}>
        {key ? <><CheckCheck size={17} aria-hidden />Thứ tự đúng</> : <><BookOpen size={17} aria-hidden />Đọc liền mạch</>}
      </button>
    </div>}
    {editing && <div className="timeline-help">
      <span lang={lang}>{reading
        ? vi ? 'Đọc lại câu chuyện theo thứ tự em vừa xếp.' : 'Read the story in the order you chose.'
        : <><span className="timeline-wide">{vi ? 'Kéo thẻ hoặc dùng mũi tên để đổi vị trí.' : 'Drag the cards or use the arrows to move them.'}</span>
          <span className="timeline-narrow">{vi ? 'Dùng mũi tên để đổi vị trí.' : 'Use the arrows to move the cards.'}</span></>}</span>
      <span className="timeline-wide">{ids.length} sự kiện</span>{undoButton}
    </div>}
    <span className="sr-only" role="status">{notice}</span>
    {reading ? <blockquote lang="en">{order.map((id, i) => <span key={id}>
      {i > 0 && (/\bplaces\b/iu.test(instruction) ? ' → ' : ' ')}
      {selected === id ? <mark>{byId.get(id)}</mark> : byId.get(id)}
    </span>)}</blockquote> : (!noAnswer || showKey) && (
      <ol ref={list} aria-label={showKey ? 'Thứ tự đúng' : 'Các sự kiện'}>
        {visible.map((id, i) => {
          const place = places.get(id);
          const misplaced = !!place && place !== i + 1;
          const state = key ? (misplaced ? 'wrong' : 'correct') : editing && id === selected ? 'selected' : undefined;
          return <li key={id} data-event-id={id} data-state={state} tabIndex={editing ? 0 : undefined}
            data-target={drag?.to === i && drag.from !== i || undefined}
            onKeyDown={e => {
              if (!editing || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
              e.preventDefault();
              move(i, i + (e.key === 'ArrowUp' ? -1 : 1));
            }}
            onDragOver={e => {
              if (!drag) return;
              e.preventDefault();
              if (drag.to !== i) setDrag({ ...drag, to: i });
            }}
            onDrop={e => {
              if (!drag) return;
              e.preventDefault();
              move(drag.from, i);
              setDrag(undefined);
            }}>
            <span className="timeline-number" aria-hidden>{i + 1}</span>
            <div className="timeline-card" draggable={editing}
              onDragStart={e => {
                if (!editing) return;
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', id);
                setSelected(id);
                setDrag({ from: i, to: i });
              }}
              onDragEnd={() => setDrag(undefined)}
              onClick={() => { if (editing) setSelected(id); }}>
              {editing && <GripVertical className="timeline-wide" size={18} aria-hidden />}
              <div className="timeline-copy">
                <span lang="en">{byId.get(id)}</span>
                {misplaced && <span className="timeline-hint">
                  <ArrowRightLeft size={16} aria-hidden />Chuyển đến vị trí {place}
                </span>}
              </div>
              {editing && <div className="timeline-move">
                <button type="button" title="Đẩy lên" aria-label={`Chuyển sự kiện ${i + 1} lên`}
                  disabled={i === 0} onClick={() => move(i, i - 1)}><ArrowUp size={18} aria-hidden /></button>
                <button type="button" title="Đẩy xuống" aria-label={`Chuyển sự kiện ${i + 1} xuống`}
                  disabled={i === order.length - 1} onClick={() => move(i, i + 1)}><ArrowDown size={18} aria-hidden /></button>
              </div>}
              {place && <span className="timeline-result">{misplaced ? <X size={19} aria-hidden /> :
                <><Check size={19} aria-hidden /><span className="sr-only">Đúng vị trí</span></>}</span>}
            </div>
          </li>;
        })}
      </ol>
    )}
    {editing && !saved && <button className="rt-accept" type="button" onClick={() => onChange(order)}>
      <Check size={17} aria-hidden />Giữ thứ tự này</button>}
    {key && !showKey && <p className="timeline-hint"><BookOpen size={17} aria-hidden />Mở “Thứ tự đúng” để đọc lại câu chuyện.</p>}
  </section>;
}
