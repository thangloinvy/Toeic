import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookOpen, Check, ChevronDown, ChevronUp, Link2, Pencil, Plus } from 'lucide-react';
import { moveEvent } from './readingTimelineModel';
import { completeSentence, remainingUses, type SentenceStory, type StoryChange, type StoryRow } from './sentenceStoryModel';
import { wordKey } from './sentenceConnectorModel';
import { StoryOpinionPanel } from './StoryOpinionPanel';
import snow from './buck-snow.svg';
import './sentenceStory.css';

export type SentenceStoryProps = {
  story: SentenceStory;
  onChange: (change: StoryChange) => void;
  bookTitle?: string;
  sectionTitle?: string;
};

type Slot = 'word' | 'end' | 'read';
const meanings = new Map([
  ['and', 'và'], ['and then', 'rồi sau đó'], ['because', 'bởi vì'], ['when', 'khi'],
  ['but', 'nhưng'], ['so', 'nên'], ['before', 'trước khi'], ['after', 'sau khi'],
]);

// Both prompts are available for each beginning, independently of the answer key.
const buckPrompts = new Map<string, [string, string]>([
  ['spitz hated buck', ['Vì sao Spitz ghét Buck?', 'Spitz ghét Buck khi nào?']],
  ["after a few minutes, buck bit spitz's left front leg", ['Vì sao Buck cắn chân Spitz?', 'Buck cắn chân Spitz khi nào?']],
  ['then one night spitz caught a rabbit', ['Vì sao Spitz bắt thỏ?', 'Spitz bắt thỏ khi nào?']],
  ['the fight finished', ['Vì sao trận đấu kết thúc?', 'Trận đấu kết thúc khi nào?']],
  ['he started to help the other dogs', ['Vì sao Buck giúp những con chó khác?', 'Buck giúp những con chó khác khi nào?']],
  ['buck hated spitz too', ['Vì sao Buck cũng ghét Spitz?', 'Buck ghét Spitz khi nào?']],
  ['each time buck attacked, spitz moved', ['Vì sao Spitz di chuyển?', 'Spitz di chuyển khi nào?']],
  ["after that, he broke spitz's right front leg", ['Vì sao Buck làm vậy?', 'Việc đó xảy ra khi nào?']],
]);

function cue(word: string, start: string) {
  const prompts = buckPrompts.get(wordKey(start).replace(/[‘’]/gu, "'").replace(/,$/u, ''));
  switch (wordKey(word)) {
    case 'and': return 'Vế sau bổ sung điều gì?';
    case 'and then': return 'Việc gì xảy ra tiếp theo?';
    case 'because': return prompts?.[0] ?? 'Lý do là gì?';
    case 'when': return prompts?.[1] ?? 'Việc đó xảy ra khi nào?';
    case 'but': return 'Ý nào trái với vế đầu?';
    case 'so': return 'Kết quả là gì?';
    default: return '';
  }
}

function Example() {
  return <div className="sb-line sb-model" aria-label="Câu mẫu">
    <div><span>Vế đầu</span><em lang="en">Mia smiled</em></div>
    <div className="sb-join"><span className="sb-key"><Link2 size={13} aria-hidden /> Từ nối</span><em lang="en">when</em></div>
    <div className="sb-end"><span>Vế sau</span><em lang="en">she saw snow.</em></div>
  </div>;
}

function Sentence({ row }: { row: StoryRow }) {
  return <span lang="en">{row.start} <b>{row.word}</b> {row.ending}</span>;
}

export function SentenceStoryBoard({ story, onChange, bookTitle, sectionTitle }: SentenceStoryProps) {
  const { rows, link, title, buck, number, opinion } = story;
  const { choices, template } = link;
  const board = useRef<HTMLElement>(null);
  const requestedFocus = useRef<string | null>(null);
  const [example, setExample] = useState(() => !rows.some(completeSentence));
  const [expanded, setExpanded] = useState(false);
  const [reading, setReading] = useState(() => Boolean(story.order));
  const [writing, setWriting] = useState(() => Boolean(opinion && story.order && rows.every(completeSentence)));
  const [undo, setUndo] = useState<SentenceStory>();
  const [current, setCurrent] = useState<string>();
  const [word, setWord] = useState('');
  const [endingId, setEndingId] = useState<string>();
  const [slot, setSlot] = useState<Slot>('word');
  const [sequence, setSequence] = useState(() => story.order ?? rows.map(row => row.orderId));
  const [notice, setNotice] = useState('');
  const placed = sequence.flatMap(id => {
    const row = rows.find(r => r.orderId === id);
    return row && completeSentence(row) ? [row] : [];
  });
  const total = rows.length, count = placed.length;
  const active = rows.find(r => r.leftId === current && !completeSentence(r)) ?? rows.find(r => !completeSentence(r));
  const ending = template.endings.find(e => e.id === (endingId ?? active?.endingId));
  const ready = Boolean(ending && word);
  const showList = !active || expanded;
  const displayText = !active && reading && story.order;
  const action = opinion ? 'Viết cảm nghĩ' : number ? 'Hoàn thành bài ' + number : 'Hoàn thành câu chuyện';

  // The options can be taller than the phone viewport. Bring the active sentence back into view.
  useLayoutEffect(() => {
    const target = requestedFocus.current;
    if (!target || !board.current) return;
    requestedFocus.current = null;
    const node = board.current.querySelector<HTMLElement>(target) ?? board.current;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  });

  function openOpinion() {
    setWriting(true);
    requestedFocus.current = '.sb-steps button:last-child';
  }

  function show(next: Slot) {
    setSlot(next);
    requestedFocus.current = next === 'read' ? '.sb-sentence' : '.sb-prompt';
  }

  function reset() {
    setCurrent(undefined);
    setWord('');
    setEndingId(undefined);
    setSlot('word');
    setUndo(undefined);
    requestedFocus.current = '.sb-prompt';
  }

  function save() {
    if (!active || !ending || !word) return;
    onChange({ type: 'add', leftId: active.leftId, endingId: ending.id, word });
    reset();
    if (!count) setExample(false);
    setExpanded(false);
    setNotice('Đã ghép ' + (count + 1) + ' trên ' + total + ' câu.');
    if (count + 1 === total) requestedFocus.current = '.sb-collection';
  }

  function remove(row: StoryRow) {
    setUndo(story);
    if (!word) {
      setCurrent(row.leftId);
      setEndingId(undefined);
      setSlot('word');
    }
    setExpanded(true);
    setReading(false);
    requestedFocus.current = '.sb-prompt';
    onChange({ type: 'remove', leftId: row.leftId });
  }

  function move(index: number, delta: number) {
    const from = sequence.indexOf(placed[index].orderId);
    const to = sequence.indexOf(placed[index + delta].orderId);
    const next = moveEvent(sequence, from, to);
    setSequence(next);
    setUndo(undefined);
    if (!active) onChange({ type: 'order', ids: next });
    requestedFocus.current = '.sb-row:nth-child(' + (index + delta + 1) + ')';
    setNotice('Đã chuyển câu ' + (index + 1) + ' tới vị trí ' + (index + delta + 1) + '.');
  }

  function prompt(row: StoryRow) {
    return <div className="sb-prompt" tabIndex={-1}>
      {example && <Example />}
      {ready && ending ? (
        <div className="sb-sentence" lang="en" tabIndex={-1}>
          {row.start}{' '}
          <button type="button" className="sb-join" aria-label={'Đổi từ nối ' + word} onClick={() => show('word')}>{word}</button>{' '}
          <button type="button" className="sb-end" aria-label={'Đổi vế sau, ' + ending.text} onClick={() => show('end')}>{ending.text}</button>
        </div>
      ) : (
        <div className={'sb-line' + (row.start.length > 20 ? ' sb-long-start' : '')}>
          <div className="sb-start" lang="en">{row.start}</div>
          <button type="button" className={'sb-slot sb-join ' + (word ? 'chosen' : 'empty') + (slot === 'word' ? ' open' : '')}
            aria-label={word ? 'Đổi từ nối ' + word : 'Chọn từ nối'} onClick={() => show('word')}>
            {word ? <><span lang="en">{word}</span><Pencil size={14} aria-hidden /></> :
              <><span><span className="sb-long">Chọn </span>từ nối</span><ChevronDown size={16} aria-hidden /></>}
          </button>
          <button type="button" disabled={!word} onClick={() => show('end')}
            className={'sb-slot sb-end empty' + (!word ? ' wait' : slot === 'end' ? ' open' : '')}>
            {ending ? <span lang="en">{ending.text}</span> : word ?
              <><span><span className="sb-long">Chọn </span>vế sau</span><ChevronDown size={16} aria-hidden /></> : 'Vế sau'}
          </button>
        </div>
      )}
    </div>;
  }

  function picker(row: StoryRow) {
    if (slot === 'word') {
      const twice = choices.every(choice => choice.limit === 2);
      return <div className="sb-chooser sb-join">
        <div className="sb-context">
          <h3>{word ? 'Chọn lại ' : 'Chọn '}<span>từ nối</span>{word || ending ? '.' : ' trước, rồi chọn vế sau.'}</h3>
          {twice && <span className="sb-help">Mỗi từ dùng 2 lần</span>}
        </div>
        <div className="sb-words">
          {choices.map(choice => {
            const left = remainingUses(story, choice.word);
            const meaning = meanings.get(wordKey(choice.word));
            const hint = !left ? 'Đã dùng hết' : [meaning,
              Number.isFinite(left) && (!twice || left < 2) ? 'còn ' + left + ' lượt' : ''].filter(Boolean).join(' · ');
            return <button type="button" className="sb-word" key={choice.word} disabled={!left}
              aria-pressed={word === choice.word} onClick={() => {
                setWord(choice.word);
                setCurrent(row.leftId);
                show(ending ? 'read' : 'end');
              }}>
              <b lang="en">{choice.word}</b>{hint && <small>{hint}</small>}
            </button>;
          })}
        </div>
      </div>;
    }
    if (slot === 'end') {
      const meaning = meanings.get(wordKey(word));
      return <div className="sb-chooser sb-end">
        <div className="sb-context">
          <h3>Chọn <span>vế sau</span> cho câu này.</h3>
          <button type="button" className="sb-link" onClick={() => show('word')}><Pencil size={14} />Đổi từ nối</button>
        </div>
        <div className="sb-note"><b lang="en">{word}</b>{meaning && ' · ' + meaning}　{cue(word, row.start)}</div>
        <div className="sb-ends">
          {template.endings.filter(e => !placed.some(r => r.endingId === e.id)).map(e => (
            <button type="button" className="sb-half" key={e.id} lang="en" aria-pressed={ending?.id === e.id}
              onClick={() => { setEndingId(e.id); show('read'); }}>
              {ending?.id === e.id ? <Check size={16} /> : <Plus size={16} />}<span>{e.text}</span>
            </button>
          ))}
        </div>
      </div>;
    }
    return <div className="sb-actions">
      <div><h3>Câu này đã đúng ý em chưa?</h3><div className="sb-note">Chạm vào phần có màu để sửa.</div></div>
      <button type="button" className="sb-main" onClick={save}>Thêm vào câu chuyện <ArrowRight size={18} /></button>
    </div>;
  }

  return <section className="sentence-story" ref={board} aria-label={title} tabIndex={-1}>
    <article>
      <header>
        <div className="sb-titles">
          <div className="sb-series"><BookOpen size={15} aria-hidden />{[bookTitle, sectionTitle].filter(Boolean).join(' · ')}</div>
          <h2>{title}</h2>
          {opinion ? <div>{writing ? 'Chọn nhân vật và giải thích cảm nghĩ của em.' : `Ghép và sắp xếp ${total} câu về Buck và Spitz.`}</div>
            : <div>Ghép {total} câu để kể lại {buck ? 'cuộc đối đầu' : 'câu chuyện'} theo đúng thứ tự.</div>}
        </div>
        {buck && <div className="sb-art"><img src={snow} alt="" width="260" height="132" /></div>}
      </header>
      {opinion && <>
        <div className="sb-steps" role="group" aria-label="Các phần của bài">
          <button type="button" aria-pressed={!writing} onClick={() => setWriting(false)}>
            <span>{story.order && !active ? <Check size={15} aria-label="Đã làm" /> : '1'}</span>Kể lại câu chuyện
          </button>
          <button type="button" aria-pressed={writing} onClick={openOpinion}>
            <span>{opinion.written ? <Check size={15} aria-label="Đã làm" /> : '2'}</span>Nêu cảm nghĩ
          </button>
        </div>
        <div hidden={!writing}>
          <StoryOpinionPanel opinion={opinion} onWrite={text => onChange({ type: 'opinion', text })} />
        </div>
      </>}
      <div className="sb-body" hidden={Boolean(opinion && writing)}>
        <div className="sb-bar">
          <div className="sb-metric">Đã ghép {count}/{total} câu
            <div className="sb-meter" aria-hidden>{rows.map((r,i) =>
              <span key={r.leftId} className={i < count ? 'filled' : i === count ? 'current' : ''} />)}</div>
          </div>
          {active && <button type="button" className="sb-link" aria-expanded={example} onClick={() => setExample(!example)}>
            <BookOpen size={16} />{example ? 'Ẩn câu mẫu' : 'Xem câu mẫu'}{example ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>}
        </div>
        {undo && <div className="sb-context">
          <span className="sb-help">Đã gỡ câu và trả lại lượt dùng.</span>
          <button type="button" className="sb-link" onClick={() => {
            onChange({ type: 'undo', previous: undo });
            reset();
            setNotice('Đã khôi phục câu.');
          }}>Hoàn tác</button>
        </div>}
        {active && <>{prompt(active)}{picker(active)}</>}
        {displayText ? <>
          <h3>Câu chuyện của em</h3>
          <div className="sb-finished" lang="en" tabIndex={-1}>
            {placed.map(row => <span key={row.leftId}><Sentence row={row} />{' '}</span>)}
          </div>
          <div className="sb-actions">
            <button type="button" className="sb-link" onClick={() => setReading(false)}><ArrowLeft size={16} />Sửa câu chuyện</button>
            {opinion && <button type="button" className="sb-main" onClick={openOpinion}>{action}<ArrowRight size={18} /></button>}
          </div>
        </> : count > 0 && <div className={'sb-collection' + (active ? '' : ' single')} tabIndex={-1}>
          {active ? <button type="button" className="sb-caption" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            <span className="sb-group"><BookOpen size={18} />Câu chuyện của em</span>
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button> : <h3>Xếp các câu theo thứ tự trong truyện.</h3>}
          {!showList ? <div className="sb-tale"><Sentence row={placed[count - 1]} /></div> : <>
            {count > 1 && <div className="sb-note">Việc gì xảy ra trước? Dùng mũi tên để đưa câu ấy lên trên.</div>}
            <div className="sb-story">
              {placed.map((row,i) => <div className="sb-row" key={row.leftId} tabIndex={-1}
                onKeyDown={event => {
                  if (event.key === 'ArrowUp' && i || event.key === 'ArrowDown' && i + 1 < count) {
                    event.preventDefault();
                    move(i, event.key === 'ArrowUp' ? -1 : 1);
                  }
                }}>
                <span className="sb-pos">{i + 1}</span>
                <div className="sb-tale"><Sentence row={row} /></div>
                <div className="sb-group">
                  {count > 1 && <>
                    <button type="button" className="sb-arrow" aria-label={'Đưa câu ' + (i+1) + ' lên'} disabled={!i} onClick={() => move(i,-1)}><ArrowUp size={16} /></button>
                    <button type="button" className="sb-arrow" aria-label={'Đưa câu ' + (i+1) + ' xuống'} disabled={i===count-1} onClick={() => move(i,1)}><ArrowDown size={16} /></button>
                  </>}
                  <button type="button" className="sb-arrow" aria-label={'Gỡ câu ' + (i+1) + ' để ghép lại'} onClick={() => remove(row)}>Gỡ</button>
                </div>
              </div>)}
            </div>
            {!active && <div className="sb-actions">
              <button type="button" className="sb-main" onClick={() => {
                onChange({ type: 'order', ids: sequence });
                setReading(true);
                if (opinion) openOpinion();
                else requestedFocus.current = '.sb-finished';
              }}>{action}{opinion ? <ArrowRight size={18} /> : <Check size={18} />}</button>
            </div>}
          </>}
        </div>}
      </div>
      <div role="status" className="sr-only">{notice}</div>
    </article>
  </section>;
}
