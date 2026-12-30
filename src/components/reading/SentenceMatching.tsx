import { useInstructionLanguage } from '../shared/ExerciseInstruction';
import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Link2, ListChecks, PawPrint, Pencil, Undo2 } from 'lucide-react';
import { commitMatchingPair, findNextUnpairedLeftId, normalizeMatchingAnswerMap } from '../../utils/matchingBoardHelper';
import type { SentenceTemplate } from './sentenceMatchModel';
import type { SentenceFlow } from './useSentenceLinks';
import snow from './buck-snow.svg';
import './sentenceMatching.css';

type AnswerMap = Record<string, string>;
type View = 'choose' | 'read' | 'list';

const label = (id: string) => id.replace(/^[lr](\d+)$/iu, '$1');

function Sentence({ start, ending }: {
  start: string;
  ending?: SentenceTemplate['endings'][number];
}) {
  return (
    <span lang="en" className="sm-sentence">
      {start}
      {(!ending || ending.gap) && <span className="sm-gap" aria-label="Chỗ trống"> ___ </span>}
      {ending && <>{!ending.gap && !/^[,.;:!?]/u.test(ending.text) && ' '}<strong>{ending.text}</strong></>}
    </span>
  );
}

export function SentenceMatching({ template, value, onChange, flow }: {
  template: SentenceTemplate;
  flow?: SentenceFlow;
  value: AnswerMap;
  onChange?: (answer: AnswerMap) => void;
}) {
  const { lang, vi, toggle } = useInstructionLanguage();
  const { starts, endings, partB, buck } = template;
  // The teacher's student preview has no persistence callback.
  const [preview, setPreview] = useState(value);
  const raw = normalizeMatchingAnswerMap(onChange ? value : preview, starts, endings);
  const byId = new Map(endings.map(item => [item.id, item]));
  const pairs = Object.fromEntries(starts.filter(s => byId.has(raw[s.id])).map(s => [s.id, raw[s.id]]));
  const count = Object.keys(pairs).length;
  const [current, setCurrent] = useState(() => findNextUnpairedLeftId(starts, pairs) ?? starts[0].id);
  const [view, setView] = useState<View>(() => count === starts.length ? 'list' : 'choose');
  const active = starts.find(item => item.id === current) ?? starts[0];
  const selected = byId.get(pairs[active.id]);
  const reading = view === 'read' && selected;
  const next = findNextUnpairedLeftId(starts, pairs, active.id);
  const board = useRef<HTMLElement>(null);
  const focusRequested = useRef(false);
  const request = flow?.request;

  useLayoutEffect(() => {
    if (!request) return;
    if (request.leftId) setCurrent(request.leftId);
    setView(request.leftId ? 'choose' : 'list');
    focusRequested.current = true;
  }, [request]);

  useLayoutEffect(() => {
    if (!focusRequested.current || !board.current) return;
    focusRequested.current = false;
    const node = board.current;
    node.focus({ preventScroll: true });
    // The choices may extend below the fold. Always bring the new start into view.
    node.scrollIntoView({ block: 'start', behavior: 'instant' });
  });

  function show(screen: View, id = active.id) {
    focusRequested.current = true;
    setCurrent(id);
    setView(screen);
  }

  function choose(id: string, owner?: string) {
    const remove = id === selected?.id;
    const answer = commitMatchingPair(pairs, active.id, remove ? '' : id, starts, endings);
    // An explicit swap keeps a completed exercise editable without losing another pair.
    if (owner && selected && !remove) answer[owner] = selected.id;
    if (onChange) onChange(answer);
    else setPreview(answer);
    show(remove ? 'choose' : 'read');
  }

  const title = view === 'list' ? 'Xem lại câu đã nối' : reading ? 'Câu em vừa ghép' : 'Nối hai vế câu';
  const Mark = buck ? PawPrint : BookOpen;
  return (
    <section ref={board} tabIndex={-1} aria-label={title} className="sentence-match" data-view={view}>
      <div className="sm-line">
        <h4 lang={view === 'choose' && !selected ? lang : 'vi'}>{!vi && view === 'choose' && !selected ? 'Match the sentence halves' : title}</h4>
        {toggle}
        {view === 'list' || !reading
          ? <span className="sm-progress">Đã nối {count}/{starts.length}</span>
          : <button type="button" onClick={() => show('list')}><ListChecks size={19} />Xem lại</button>}
      </div>
      {view === 'list' ? (
        <>
          <p lang={lang}>{vi ? 'Chọn một câu để sửa hoặc nối tiếp.' : 'Choose a sentence to edit or finish.'}</p>
          <div className="sm-list">
            {starts.map(s => (
              <button type="button" key={s.id} onClick={() => show('choose', s.id)}>
                <span className="sm-code">{label(s.id)}</span>
                <Sentence start={s.start} ending={byId.get(pairs[s.id])} />
                <Pencil size={17} aria-hidden />
              </button>
            ))}
          </div>
          <div className="sm-line sm-footer">
            <button type="button" className="sm-action" onClick={() => show('choose', next ?? active.id)}>
              <ArrowLeft size={18} />Quay lại bài làm
            </button>
            {flow && (
              <button type="button" className="sm-action sm-next" onClick={() => flow.navigate()}>
                Sang {flow.link.targetLabel}<ArrowRight size={17} />
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          {!reading && (
            <div className="sm-line">
              <div className="sm-steps" role="group" aria-label="Chọn câu">
                {starts.map(s => (
                  <button key={s.id} type="button" aria-current={s.id === active.id ? 'step' : undefined}
                    aria-label={'Câu ' + label(s.id) + (pairs[s.id] ? ', đã nối' : ', chưa nối')}
                    data-paired={Boolean(pairs[s.id])} onClick={() => show('choose', s.id)}>
                    {label(s.id)}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => show('list')}><ListChecks size={19} />Xem lại</button>
            </div>
          )}
          <div className="sm-focus" aria-live="polite" aria-atomic="true">
            <div className="sm-wording">
              <span className="sm-number"><Mark size={17} aria-hidden />Câu {label(active.id)}</span>
              <Sentence start={active.start} ending={selected} />
            </div>
            {partB && (selected?.gap ?? endings.some(e => e.gap)) &&
              <p className="sm-note" lang={lang}>{vi ? 'Điền từ nối ở phần B.' : 'Add the linking word in Part B.'}</p>}
            {buck && <img src={snow} alt="" width="260" height="132" />}
          </div>
          {reading ? (
            <div className="sm-group">
              <h5>Hai vế đã chọn</h5>
              <div className="sm-parts">
                <div className="sm-part">
                  <span className="sm-code">{label(active.id)}</span><span lang="en">{active.text}</span>
                </div>
                <Link2 size={22} aria-hidden />
                <div className="sm-part">
                  <span className="sm-code">{label(selected.id)}</span><span lang="en">{selected.text}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="sm-group">
              <div className="sm-line">
                <h5 lang={lang}>{vi ? 'Chọn vế sau' : 'Choose an ending'}</h5>
                <span lang={lang}>{vi ? 'Mỗi vế dùng một lần' : 'Use each ending once.'}</span>
              </div>
              <div className="sm-options">
                {endings.map(item => {
                  const chosen = selected?.id === item.id;
                  const owner = starts.find(s => s.id !== active.id && pairs[s.id] === item.id);
                  return (
                    <button key={item.id} type="button" aria-pressed={chosen}
                      disabled={Boolean(owner && !selected)} data-used={Boolean(owner)}
                      onClick={() => choose(item.id, owner?.id)}>
                      <span className="sm-code">{label(item.id)}</span>
                      <span lang="en">{item.text}</span>
                      {chosen && <CheckCircle2 size={19} aria-hidden />}
                      {owner && <small>{selected ? 'Đổi với câu ' : 'Câu '}{label(owner.id)}</small>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="sm-line sm-footer">
            {reading
              ? <button type="button" className="sm-action" onClick={() => show('choose')}><Undo2 size={17} />Đổi vế sau</button>
              : selected
                ? <button type="button" onClick={() => choose(selected.id)}><Undo2 size={17} />Gỡ vế đã chọn</button>
                : <span lang={lang}>{vi ? 'Chọn một vế để đọc câu vừa ghép.' : 'Choose an ending to read the full sentence.'}</span>}
            <button type="button" className="sm-action sm-next" onClick={() => next ? show('choose', next) : show('list')}>
              {next ? 'Câu tiếp theo' : 'Xem lại bài'}<ArrowRight size={17} />
            </button>
          </div>
        </>
      )}
    </section>
  );
}
