import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Bookmark, Check, Eye, Plus, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import { useMachine } from '../../machines/core';
import { dialogueMachine } from '../../machines/dialogueMachine';
import { useInstructionLanguage } from '../shared/ExerciseInstruction';
import { moveEvent } from './readingTimelineModel';
import {
  chooseSpeaker, completeTurns, nameFor, removeTurn, withOpening,
  type DialogueAnswer, type DialogueExercise, type DialogueLine,
} from './dialogueExerciseModel';
import hal from './dialogue-hal.svg';
import mercedes from './dialogue-mercedes.svg';
import './dialogueExercise.css';

export interface DialogueExerciseProps {
  exercise: DialogueExercise;
  bookTitle: string;
  sectionTitle: string;
  onChange: (answer: DialogueAnswer) => void;
  onCheck: (answer: DialogueAnswer) => Promise<boolean>;
  review: boolean;
  preview: boolean;
}

function portrait(name: string) {
  const src = name === 'Hal' ? hal : name === 'Mercedes' ? mercedes : null;
  return src ? <img src={src} alt="" draggable={false} /> : <span aria-hidden>{name.slice(0,1)}</span>;
}

export function DialogueExerciseBoard({ exercise, bookTitle, sectionTitle, onChange, onCheck, review, preview }: DialogueExerciseProps) {
  const { lines, first, title } = exercise;
  const { lang, vi, toggle } = useInstructionLanguage();
  const [practice, setPractice] = useState<DialogueAnswer>();
  const locked = review && !practice;
  const answer = practice ?? (preview && exercise.key ? exercise.key : locked
    ? exercise.answer : withOpening(exercise, exercise.answer));
  const placed = answer.order.map(id => lines.find(l => l.id === id)!);
  const remaining = lines.filter(l => !answer.order.includes(l.id));
  const complete = completeTurns(exercise, answer);
  const full = complete === lines.length;
  const [state, send] = useMachine(dialogueMachine, { status: locked || !remaining.length ? 'read' : 'arrange' });
  const [history, setHistory] = useState<DialogueAnswer[]>([]);
  const [pending, setPending] = useState('');
  const [editing, setEditing] = useState('');
  const [marks, setMarks] = useState<string[]>([]);
  const [role, setRole] = useState(1);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const focus = useRef<string | null>(null);
  const markedIndex = useRef(0);
  const reading = state.status !== 'arrange' && state.status !== 'role';
  const roleplay = state.status === 'role';
  const checking = state.status === 'checking';
  const names = lines[0].options.map(option => option.text);
  const wild = names.includes('Hal') && names.includes('Mercedes');
  const chosen = remaining.find(line => line.id === pending);
  const current = roleplay ? placed[index] : placed.at(-1);
  const canEdit = !locked && !checking;
  const solved = locked && !preview ? exercise.solved : state.verdict;
  const missing = placed.find(line => !nameFor(line,answer));

  useLayoutEffect(() => {
    if (!focus.current) return;
    const node = panel.current?.querySelector<HTMLElement>(focus.current);
    focus.current = null;
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: 'nearest' });
  });

  function view(read: boolean) {
    setEditing('');
    setPending('');
    send({ type: read ? 'READ' : 'ARRANGE' });
    focus.current = read ? '.de-transcript' : '.de-scene';
  }

  function save(next: DialogueAnswer, undo = false, target?: string) {
    if (!canEdit) return;
    setHistory(undo ? history.slice(0,-1) : [...history.slice(-39),answer]);
    if (review) setPractice(next);
    else onChange(next);
    view(next.order.length === lines.length || (reading && !!target));
    if (target) focus.current = target;
  }

  function practiceAgain(fresh: boolean) {
    setPractice(withOpening(exercise, fresh ? { order: [], names: {} } : exercise.answer));
    setHistory([]);
    setMarks([]);
    view(!fresh && !remaining.length);
  }

  async function check() {
    if (!full || checking || locked) return;
    send({ type: 'CHECK' });
    try {
      const ok = await onCheck(answer);
      focus.current = '.de-verdict';
      send({ type: 'RESULT', solved: ok });
    } catch {
      focus.current = '.de-verdict';
      send({ type: 'FAILED' });
    }
  }

  function choose(line: DialogueLine, side: number) {
    const next = chooseSpeaker(answer,line,line.options[side].id);
    const at = answer.order.indexOf(line.id);
    save(next,false,at < 0 ? undefined : '.de-placed li:nth-child('+(at+1)+') .de-turn');
  }

  function options(line: DialogueLine) {
    return <div className="de-roles" role="group" aria-label={'Người nói câu '+line.label}>
      {line.options.map(({id,text}, side) => <button type="button" key={id} data-side={side}
        aria-pressed={nameFor(line,answer) === text} aria-label={text+' · Câu '+line.label}
        onClick={() => choose(line,side)}>
        {portrait(text)}{text}{nameFor(line,answer) === text && <Check size={15} aria-hidden />}
      </button>)}
    </div>;
  }

  function mark(line: DialogueLine) {
    if (line.label === first?.label) return null;
    const active = marks.includes(line.id);
    return <button type="button" className="de-mark" aria-pressed={active}
      aria-label={(active?'Bỏ đánh dấu':'Đánh dấu')+' câu '+line.label}
      onClick={() => {
        setMarks(active ? marks.filter(id => line.id !== id) : [...marks,line.id]);
        markedIndex.current = 0;
      }}><Bookmark size={17} fill={active?'currentColor':'none'} aria-hidden /></button>;
  }

  function turn(line: DialogueLine, i: number, stage = false) {
    const name = nameFor(line,answer);
    const given = line.label === first?.label && i === 0 && name === first?.name;
    const hidden = roleplay && i === index && name === names[role] && !revealed;
    const content = <>
      <span className="de-byline"><b>{name ?? 'Chưa chọn người nói'}</b>
        <span>Lượt {i+1}{given ? ' · Câu '+line.label+' cho sẵn' : ''}</span></span>
      {hidden ? <button type="button" onClick={() => setRevealed(true)}><Eye size={16} />Hiện lời thoại</button>
        : <span className="de-line" lang="en">{line.text}</span>}
    </>;
    return <div className="de-row" data-side={name ? names.indexOf(name) : undefined} data-marked={marks.includes(line.id) || undefined}>
      {!stage && name && <div className="de-avatar">{portrait(name)}</div>}
      {!stage && canEdit && !given
        ? <button type="button" className="de-turn" aria-label={'Sửa lượt '+(i+1)+', câu '+line.label+', '+(name ?? 'chưa chọn')+'. '+line.text}
          onClick={() => {setEditing(line.id); focus.current='.de-editor .de-roles button';}}>{content}</button>
        : <div className="de-turn">{content}</div>}
      {(!stage || !roleplay || i === index) && mark(line)}
    </div>;
  }

  function editor(line: DialogueLine, i: number) {
    const close = () => {setEditing('');focus.current='.de-placed li:nth-child('+(i+1)+') .de-turn';};
    return <div className="de-editor">
      <div className="de-bar"><strong>Sửa lượt {i+1} · Câu {line.label}</strong>
        <button type="button" aria-label="Đóng phần sửa" onClick={close}><X size={17}/></button></div>
      <p className="de-line" lang="en">{line.text}</p>
      {options(line)}
      <div className="de-bar">
        <select aria-label={'Vị trí câu '+line.label} value={i} onChange={e => {
          const to = Number(e.target.value);
          save({...answer, order:moveEvent(answer.order,i,to)},false,'.de-placed li:nth-child('+(to+1)+') .de-turn');
        }}>{placed.map((t,j) => <option key={t.id} value={j} disabled={first && j===0}>Lượt {j+1}</option>)}</select>
        <button type="button" aria-label={'Gỡ câu '+line.label} onClick={() => save(removeTurn(answer,line))}>
          <Trash2 size={16}/>Gỡ câu</button>
        <button type="button" onClick={close}>Xong</button>
      </div>
    </div>;
  }

  const undo = canEdit && <button type="button" disabled={!history.length} onClick={() => save(history[history.length-1],true)}>
    <Undo2 size={16} aria-hidden/>Hoàn tác</button>;
  const flagged = placed.filter(line=>marks.includes(line.id));
  const readButton = <button type="button" data-dialogue-return onClick={() => view(true)}><BookOpen size={16}/>Đọc lại</button>;
  const back = !locked && !!remaining.length && <button type="button" data-dialogue-return onClick={() => view(false)}>
    <ArrowLeft size={16}/>Xếp tiếp</button>;
  const play = !!placed.length && !missing && !checking && !editing && <button type="button" className="de-secondary" onClick={() => {
    setIndex(0); setRevealed(false); send({type:'ROLE'}); focus.current='.de-scene';
  }}>Đọc theo vai</button>;
  const move = (step: number) => {setIndex(index+step);setRevealed(false);focus.current='.de-scene';};
  const verdict = state.error ? 'Chưa kiểm tra được. Em có thể thử lại.'
    : solved === true ? 'Em đã xếp đúng cả đoạn và chọn đúng người nói.'
    : solved === false ? 'Hội thoại chưa khớp. Em hãy đọc lại và thử tiếp.' : null;

  return <section ref={panel} className="dialogue-exercise" aria-label={title} data-view={state.status}
    onKeyDown={e => {
      if (e.key !== 'Escape') return;
      if (roleplay || editing) view(true);
      else setPending('');
    }}>
    <header className="de-bar">
      <div><small>{sectionTitle} · Bài {exercise.number}</small><h3>{bookTitle}</h3></div>
      <div className="de-progress" role="status">{complete}/{lines.length} lượt
        <progress value={complete} max={lines.length} aria-label="Số lượt đã xếp và có người nói"/></div>
    </header>
    {roleplay && <div className="de-bar de-casting">
      {readButton}<div className="de-actions">Em đọc vai {names.map((name,i) =>
        <button type="button" key={name} aria-pressed={role===i} onClick={() => {setRole(i);setRevealed(false);}}>{name}</button>)}</div>
    </div>}
    <div className="de-scene" data-wild={wild} data-compact={reading} tabIndex={-1}>
      <div className="de-talk">
        {reading ? <div className="de-caption"><h4>{preview?'Bản xem trước của giáo viên':locked?'Bài đã nộp':practice?'Luyện lại':
          full?'Đọc lại trước khi nộp':'Hội thoại của em'}</h4>
          <small>{locked || practice ? title : full?'Chưa nộp · Có thể sửa':'Đã xếp '+placed.length+' lượt'}</small></div> : <>
          {roleplay && index>0 && current && nameFor(current,answer)===names[role] && turn(placed[index-1],index-1,true)}
          {current ? turn(current,roleplay?index:placed.length-1,true) : <div className="de-caption">Chọn câu mở đầu</div>}
          {!roleplay && !!placed.length && readButton}
        </>}
      </div>
      <div className="de-cast">
        {names.map((name,i)=><button type="button" key={name} data-side={i} disabled={!chosen}
          aria-label={chosen?'Chọn '+name+' cho câu '+chosen.label:name} onClick={()=>chosen && choose(chosen,i)}>
          {portrait(name)}<b>{name}</b></button>)}
      </div>
    </div>
    <div className="de-work">
      {practice && <div className="de-bar"><small>Luyện lại không thay đổi bài đã nộp.</small>
        <button type="button" disabled={checking} onClick={()=>{setPractice(undefined);setHistory([]);setMarks([]);view(true);}}>Bài của em</button></div>}
      {roleplay ? <>
        <div className="de-bar">
          <button type="button" disabled={index===0} onClick={()=>move(-1)}><ArrowLeft size={16}/>Trước</button>
          <span>Lượt {index+1}/{placed.length}</span>
          <button type="button" className="de-primary" onClick={()=>index+1===placed.length?view(true):move(1)}>
            {index+1===placed.length?'Đọc xong':'Tiếp'}<ArrowRight size={16}/></button>
        </div>
        <small>Đến vai {names[role]}, thử nói trước khi mở lời em đã chọn.</small>
      </> : reading ? <>
        <div className="de-transcript" tabIndex={-1}>
          <div className="de-bar">
            <div className="de-actions">{back}
              {!!flagged.length && <button type="button" className="de-flagged" onClick={() => {
                const next=flagged[markedIndex.current++ % flagged.length];
                panel.current?.querySelectorAll<HTMLElement>('.de-placed li')[placed.indexOf(next)]?.scrollIntoView({block:'center'});
              }}><Bookmark size={15}/>{flagged.length} đã đánh dấu</button>}
              {!!history.length && undo}
            </div>{play}
          </div>
          {verdict && <p className="de-verdict" role="status" tabIndex={-1}>{verdict}</p>}
          {canEdit && <small>Chạm vào lời thoại để sửa. Đánh dấu những câu em còn phân vân.</small>}
        </div>
        <ol className="de-placed" aria-label="Hội thoại đã xếp">
          {placed.map((line,i)=><li key={line.id} data-missing-name={!nameFor(line,answer)||undefined}>
            {editing===line.id?editor(line,i):turn(line,i)}
          </li>)}
        </ol>
        {locked && !!remaining.length && <div><h4>Câu chưa xếp</h4>{remaining.map(line=>
          <p className="de-line" lang="en" key={line.id}>{line.text}</p>)}</div>}
        {!preview && <div className="de-bar de-controls">
          {locked ? <>
            <button type="button" onClick={()=>practiceAgain(true)}>Làm từ đầu</button>
            <button type="button" className="de-primary" onClick={()=>practiceAgain(false)}><RotateCcw size={16}/>Luyện lại</button>
          </> : full ? <>
            <button type="button" disabled={checking} onClick={()=>{
              setEditing((flagged[0]??placed[first?1:0]).id);focus.current='.de-editor .de-roles button';
            }}>Chỉnh sửa</button>
            <button type="button" className="de-primary" disabled={checking||!!editing} onClick={check}>
              {checking?'Đang kiểm tra…':state.status==='feedback'?'Thử lại':'Kiểm tra'}</button>
          </> : back}
        </div>}
        {!locked && full && <small>Em có thể kiểm tra không giới hạn. {practice?'':'Nộp bài ở cuối mục khi đã sẵn sàng.'}</small>}
      </> : <>
        <div className="de-bar"><h4>Chọn câu cho lượt {placed.length+1}</h4>{undo}</div>
        <div className="fc-instruction"><span lang={lang}>
          {first && <span className="de-clue">{vi ? first.name+' nói trước (câu '+first.label+'). ' : first.name+' speaks first (line '+first.label+'). '}</span>}
          {vi?'Chạm vào câu, rồi chọn người nói ngay bên dưới.':'Tap a line, then choose its speaker.'}
        </span>{toggle}</div>
        {!first && <p lang="en">{exercise.prompt}</p>}
        <ul className="de-bank" aria-label="Các câu chưa xếp">{remaining.map(line=>
          <li key={line.id} data-selected={chosen===line||undefined}>
            <button type="button" className="de-pick" aria-expanded={chosen===line} onClick={()=>{
              setPending(chosen===line?'':line.id); if(chosen!==line)focus.current='.de-bank .de-roles button';
            }}>
              <span className="de-number">{line.label}</span><span className="de-line" lang="en">{line.text}</span>
              {chosen===line?<X size={17}/>:<Plus size={17}/>}
            </button>
            {chosen===line && options(line)}
          </li>)}</ul>
      </>}
    </div>
  </section>;
}
