import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookOpen, Check, ChevronDown, ChevronUp, Link2, Pencil, Plus } from 'lucide-react';
import { useInstructionLanguage } from '../shared/ExerciseInstruction';
import { moveEvent } from './readingTimelineModel';
import { completeSentence, remainingUses, type SentenceStory, type StoryChange, type StoryRow } from './sentenceStoryModel';
import { wordKey } from './sentenceConnectorModel';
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
type Cue = { en: string; vi: string };
const buckPrompts = new Map<string, { why: Cue; when: Cue }>([
  ['spitz hated buck', {
    why: { en: 'Why did Spitz hate Buck?', vi: 'Vì sao Spitz ghét Buck?' },
    when: { en: 'When did Spitz hate Buck?', vi: 'Spitz ghét Buck khi nào?' },
  }],
  ["after a few minutes, buck bit spitz's left front leg", {
    why: { en: 'Why did Buck bite Spitz’s leg?', vi: 'Vì sao Buck cắn chân Spitz?' },
    when: { en: 'When did Buck bite Spitz’s leg?', vi: 'Buck cắn chân Spitz khi nào?' },
  }],
  ['then one night spitz caught a rabbit', {
    why: { en: 'Why did Spitz catch a rabbit?', vi: 'Vì sao Spitz bắt thỏ?' },
    when: { en: 'When did Spitz catch a rabbit?', vi: 'Spitz bắt thỏ khi nào?' },
  }],
  ['the fight finished', {
    why: { en: 'Why did the fight end?', vi: 'Vì sao trận đấu kết thúc?' },
    when: { en: 'When did the fight end?', vi: 'Trận đấu kết thúc khi nào?' },
  }],
  ['he started to help the other dogs', {
    why: { en: 'Why did Buck help the other dogs?', vi: 'Vì sao Buck giúp những con chó khác?' },
    when: { en: 'When did Buck help the other dogs?', vi: 'Buck giúp những con chó khác khi nào?' },
  }],
  ['buck hated spitz too', {
    why: { en: 'Why did Buck hate Spitz too?', vi: 'Vì sao Buck cũng ghét Spitz?' },
    when: { en: 'When did Buck hate Spitz?', vi: 'Buck ghét Spitz khi nào?' },
  }],
  ['each time buck attacked, spitz moved', {
    why: { en: 'Why did Spitz move?', vi: 'Vì sao Spitz di chuyển?' },
    when: { en: 'When did Spitz move?', vi: 'Spitz di chuyển khi nào?' },
  }],
  ["after that, he broke spitz's right front leg", {
    why: { en: 'Why did Buck do that?', vi: 'Vì sao Buck làm vậy?' },
    when: { en: 'When did that happen?', vi: 'Việc đó xảy ra khi nào?' },
  }],
]);

function cue(word: string, start: string): Cue | undefined {
  const prompts = buckPrompts.get(wordKey(start).replace(/[‘’]/gu, "'").replace(/,$/u, ''));
  switch (wordKey(word)) {
    case 'and': return { en: 'What does the ending add?', vi: 'Vế sau bổ sung điều gì?' };
    case 'and then': return { en: 'What happened next?', vi: 'Việc gì xảy ra tiếp theo?' };
    case 'because': return prompts?.why ?? { en: 'What was the reason?', vi: 'Lý do là gì?' };
    case 'when': return prompts?.when ?? { en: 'When did that happen?', vi: 'Việc đó xảy ra khi nào?' };
    case 'but': return { en: 'How do the two ideas differ?', vi: 'Ý nào trái với vế đầu?' };
    case 'so': return { en: 'What happened as a result?', vi: 'Kết quả là gì?' };
  }
}

function Example({ lang }: { lang: 'en' | 'vi' }) {
  const vi = lang === 'vi';
  return <div className="sb-line sb-model" lang={lang} aria-label={vi ? 'Câu mẫu' : 'Example'}>
    <div><span>{vi ? 'Vế đầu' : 'Beginning'}</span><em lang="en">Mia smiled</em></div>
    <div className="sb-join"><span className="sb-key"><Link2 size={13} aria-hidden />{vi ? 'Từ nối' : 'Link'}</span><em lang="en">when</em></div>
    <div className="sb-end"><span>{vi ? 'Vế sau' : 'Ending'}</span><em lang="en">she saw snow.</em></div>
  </div>;
}

function Sentence({ row }: { row: StoryRow }) {
  return <span lang="en">{row.start} <b>{row.word}</b> {row.ending}</span>;
}

export function SentenceStoryBoard({ story, onChange, bookTitle, sectionTitle }: SentenceStoryProps) {
  const { rows, link, title, buck, number } = story;
  const { choices, template } = link;
  const { lang, vi, toggle } = useInstructionLanguage();
  const board = useRef<HTMLElement>(null);
  const requestedFocus = useRef<string | null>(null);
  const [example, setExample] = useState(() => !rows.some(completeSentence));
  const [expanded, setExpanded] = useState(false);
  const [reading, setReading] = useState(() => Boolean(story.order));
  const [undo, setUndo] = useState<SentenceStory>();
  const [current, setCurrent] = useState<string>();
  const [word, setWord] = useState('');
  const [endingId, setEndingId] = useState<string>();
  const [editing, setEditing] = useState<Slot>();
  const [sequence, setSequence] = useState(() => story.order ?? rows.map(row => row.orderId));
  const [notice, setNotice] = useState('');
  const placed = sequence.flatMap(id => {
    const row = rows.find(r => r.orderId === id);
    return row && completeSentence(row) ? [row] : [];
  });
  const total = rows.length, count = placed.length;
  const active = rows.find(r => r.leftId === current && !completeSentence(r)) ?? rows.find(r => !completeSentence(r));
  const ending = template.endings.find(e => e.id === (endingId ?? active?.endingId));
  const slot = !ending ? 'end' : editing ?? (word ? 'read' : 'word');
  const showList = !active || expanded;
  const displayText = !active && reading && story.order;
  const action = number ? 'Hoàn thành bài ' + number : 'Hoàn thành câu chuyện';

  // The options can be taller than the phone viewport. Bring the active sentence back into view.
  useLayoutEffect(() => {
    const target = requestedFocus.current;
    if (!target || !board.current) return;
    requestedFocus.current = null;
    const node = board.current.querySelector<HTMLElement>(target) ?? board.current;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  });

  function show(next: Slot) {
    if (slot === next) {
      const target = next === 'end' ? '.sb-half' : '.sb-word:not(:disabled)';
      board.current?.querySelector<HTMLButtonElement>(target)?.focus();
      return;
    }
    setEditing(next);
    requestedFocus.current = next === 'read' ? '.sb-sentence' : '.sb-prompt';
  }

  function reset() {
    setCurrent(undefined);
    setWord('');
    setEndingId(undefined);
    setEditing(undefined);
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
    if (!endingId && !word) {
      setCurrent(row.leftId);
      setEditing(undefined);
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
      {example && <Example lang={lang} />}
      {ending ? (
        <div className="sb-sentence" lang="en" tabIndex={-1}>
          {row.start}{' '}
          {word ? <button type="button" className="sb-join" aria-label={'Đổi từ nối ' + word}
            onClick={() => show('word')}>{word}</button> :
            <button type="button" className="sb-join sb-gap" lang="vi" onClick={() => show('word')}>Chọn từ nối</button>}{' '}
          <button type="button" className="sb-end" aria-label={'Đổi vế sau, ' + ending.text} onClick={() => show('end')}>{ending.text}</button>
        </div>
      ) : (
        <div className={'sb-line' + (row.start.length > 20 ? ' sb-long-start' : '')}>
          <div className="sb-start" lang="en">{row.start}</div>
          <span className="sb-slot sb-join sb-wait">Từ nối</span>
          <button type="button" className="sb-slot sb-end" aria-label="Chọn vế sau"
            onClick={() => show('end')}>
            <span>Chọn vế sau</span><ChevronDown size={16} aria-hidden />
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
          <h3 lang={lang}>{vi
            ? <>{word ? 'Đổi ' : 'Chọn '}<span>từ nối</span> giữa hai vế.</>
            : <>{word ? 'Change the ' : 'Choose a '}<span>linking word</span>.</>}</h3>
          {twice && <span className="sb-help" lang={lang}>{vi ? 'Mỗi từ dùng 2 lần' : 'Use each word twice.'}</span>}
        </div>
        <div className="sb-words">
          {choices.map(choice => {
            const left = remainingUses(story, choice.word);
            const meaning = vi && meanings.get(wordKey(choice.word));
            const hint = !left ? 'Đã dùng hết' : [meaning,
              Number.isFinite(left) && (!twice || left < 2) ? 'còn ' + left + ' lượt' : ''].filter(Boolean).join(' · ');
            return <button type="button" className="sb-word" key={choice.word} disabled={!left}
              aria-pressed={word === choice.word} onClick={() => {
                setWord(choice.word);
                setCurrent(row.leftId);
                show('read');
              }}>
              <b lang="en">{choice.word}</b>{hint && <small>{hint}</small>}
            </button>;
          })}
        </div>
        <button type="button" className="sb-link sb-change-end" onClick={() => show('end')}>
          <Pencil size={14} aria-hidden />Đổi vế sau
        </button>
      </div>;
    }
    if (slot === 'end') {
      return <div className="sb-chooser sb-end">
        <div className="sb-context">
          <h3 lang={lang}>{vi
            ? <>{ending ? 'Chọn lại ' : 'Chọn '}<span>vế sau</span>{ending ? '.' : ' trước, rồi điền từ nối.'}</>
            : <>Choose {ending ? 'a different' : 'an'} <span>ending</span>{ending ? '.' : ' first, then a linking word.'}</>}</h3>
        </div>
        <div className="sb-ends">
          {template.endings.filter(e => !placed.some(r => r.endingId === e.id)).map(e => (
            <button type="button" className="sb-half" key={e.id} lang="en" aria-pressed={ending?.id === e.id}
              onClick={() => {
                setCurrent(row.leftId);
                setEndingId(e.id);
                show(word ? 'read' : 'word');
              }}>
              {ending?.id === e.id ? <Check size={16} /> : <Plus size={16} />}<span>{e.text}</span>
            </button>
          ))}
        </div>
      </div>;
    }
    return <div className="sb-actions">
      <div lang={lang}><h3>{vi ? 'Đọc lại cả câu.' : 'Read the whole sentence.'}</h3>
        <div className="sb-note">{cue(word, row.start)?.[lang]} {vi
          ? 'Chạm vào phần có màu để sửa.' : 'Tap a coloured part to change it.'}</div></div>
      <button type="button" className="sb-main" onClick={save}>Thêm vào câu chuyện <ArrowRight size={18} /></button>
    </div>;
  }

  return <section className="sb-card sentence-story" ref={board} aria-label={title} tabIndex={-1}>
    <article>
      <header>
        <div className="sb-titles">
          <div className="sb-series"><BookOpen size={15} aria-hidden />{[bookTitle, sectionTitle].filter(Boolean).join(' · ')}</div>
          <h2>{title}</h2>
          <div lang={lang}>{vi
            ? `Ghép ${total} câu để kể lại ${buck ? 'cuộc đối đầu' : 'câu chuyện'} theo đúng thứ tự.`
            : `Build ${total} sentences, then put them in story order.`}</div>
        </div>
        {buck && <div className="sb-art"><img src={snow} alt="" width="260" height="132" /></div>}
      </header>
      <div className="sb-body">
        <div className="sb-bar">
          <div className="sb-metric">Đã ghép {count}/{total} câu
            <div className="sb-meter" aria-hidden>{rows.map((r,i) =>
              <span key={r.leftId} className={i < count ? 'filled' : i === count ? 'current' : ''} />)}</div>
          </div>
          {toggle}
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
          </div>
        </> : count > 0 && <div className={'sb-collection' + (active ? '' : ' single')} tabIndex={-1}>
          {active ? <button type="button" className="sb-caption" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            <span className="sb-group"><BookOpen size={18} />Câu chuyện của em</span>
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button> : <h3 lang={lang}>{vi ? 'Xếp các câu theo thứ tự trong truyện.' : 'Put the sentences in story order.'}</h3>}
          {!showList ? <div className="sb-tale"><Sentence row={placed[count - 1]} /></div> : <>
            {count > 1 && <div className="sb-note" lang={lang}>{vi
              ? 'Việc gì xảy ra trước? Dùng mũi tên để đưa câu ấy lên trên.'
              : 'What happened first? Use the arrows to move that sentence up.'}</div>}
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
                requestedFocus.current = '.sb-finished';
              }}>{action}<Check size={18} /></button>
            </div>}
          </>}
        </div>}
      </div>
      <div role="status" className="sr-only">{notice}</div>
    </article>
  </section>;
}
