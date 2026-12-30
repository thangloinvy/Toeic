import { ExerciseInstruction } from '../shared/ExerciseInstruction';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, Link2, Undo2 } from 'lucide-react';
import { evaluateGapAnswerDetail } from '../../utils/readingEngine';
import { wordKey } from './sentenceConnectorModel';
import type { SentenceFlow } from './useSentenceLinks';
import './sentenceConnectors.css';

type WordAnswers = Record<string, string>;

export function SentenceConnectors({ flow, value, onChange, answerKey }: {
  flow: SentenceFlow;
  value: WordAnswers;
  onChange?: (next: WordAnswers) => void;
  answerKey?: WordAnswers;
}) {
  const { rows, choices, sourceLabel } = flow.link;
  const [active, setActive] = useState<string>();
  const board = useRef<HTMLElement>(null);
  const menu = useId();
  const counts = new Map<string, number>();
  let filled = 0;
  for (const row of rows) {
    if (!row.ending || !value[row.blankId]) continue;
    const key = wordKey(value[row.blankId]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    filled++;
  }
  const twice = choices.every(c => c.limit === 2);
  const unlimited = choices.every(c => c.limit === Infinity);

  useLayoutEffect(() => {
    if (active) {
      board.current?.querySelector('.sc-picker')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }, [active]);

  useLayoutEffect(() => {
    if (!flow.request) return;
    setActive(undefined);
    board.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [flow.request]);

  function close() {
    board.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus({ preventScroll: true });
    setActive(undefined);
  }

  function choose(blankId: string, word: string) {
    const next = { ...value };
    if (word) next[blankId] = word;
    else delete next[blankId];
    onChange?.(next);
    close();
  }

  return (
    <section className="sentence-connectors" ref={board} aria-label="Điền từ nối"
      onKeyDown={event => {
        if (active && event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}>
      <div className="sc-heading">
        <h4>Điền từ nối</h4>
        <span aria-live="polite">Đã điền {filled}/{rows.length}</span>
      </div>
      {onChange && <p><ExerciseInstruction
        en={<>Select a blank in a sentence you matched in {sourceLabel.startsWith('bài ') ? 'exercise ' + sourceLabel.slice(4) : 'the matching exercise'}.{twice && ' Use each linking word twice.'}</>}
        vi={<>Chọn ô trống trong câu em đã ghép ở {sourceLabel}.{twice && ' Mỗi từ nối dùng hai lần.'}</>} /></p>}
      {rows.map(({ leftId, start, ending, blankId }) => {
        const word = value[blankId] ?? '';
        const open = Boolean(ending && active === blankId && onChange);
        const detail = ending && answerKey?.[blankId] ? evaluateGapAnswerDetail(word, answerKey[blankId]) : undefined;
        return (
          <div className="sc-row" key={leftId} data-open={open}
            data-reading-nav-anchor={blankId} tabIndex={-1}>
            <span className="sc-label">{leftId}</span>
            <div className="sc-content">
              <div className="sc-sentence" lang="en">
                {start}{' '}
                {ending ? (
                  <>
                    {onChange ? (
                      <button type="button" className="sc-blank" data-filled={Boolean(word)}
                        aria-label={'Câu ' + leftId + ', ' + (word || 'chọn từ nối')}
                        aria-controls={open ? menu : undefined} aria-expanded={open}
                        onClick={() => setActive(open ? undefined : blankId)}>
                        {word || '____'}<ChevronDown size={16} aria-hidden />
                      </button>
                    ) : <strong>{word || '____'}</strong>}
                    {' '}{ending}
                  </>
                ) : '…'}
              </div>
              {!ending && onChange && (
                <button type="button" className="sc-link" onClick={() => flow.navigate(leftId)}>
                  <Link2 size={16} />Ghép câu này ở {sourceLabel}
                </button>
              )}
              {!ending && !onChange && <span>Chưa ghép câu ở {sourceLabel}.</span>}
              {ending && !onChange && flow.pairResults?.[leftId] === false && (
                <p className="text-fc-error">Hai vế chưa khớp. Xem lại câu {leftId} ở {sourceLabel}.</p>
              )}
              {detail && (
                <span className={detail.isCorrect ? 'text-fc-success-ink' : 'text-fc-error'}>
                  {detail.isCorrect ? 'Đúng từ nối' : 'Từ nối đúng cho vế sau là “' + detail.primaryExpected + '”.'}
                </span>
              )}
            </div>
            {open && (
              <div className="sc-picker" id={menu} role="group" aria-label={'Từ nối câu ' + leftId}>
                <div className="sc-heading">
                  <span>{unlimited ? 'Chọn từ nối' : 'Số lượt còn lại'}</span>
                  <button type="button" onClick={close}>Thu gọn<ChevronUp size={16} /></button>
                </div>
                <div className="sc-options">
                  {choices.map(choice => {
                    const key = wordKey(choice.word);
                    const selected = wordKey(word) === key;
                    const left = Math.max(0, choice.limit - (counts.get(key) ?? 0));
                    return (
                      <button type="button" key={key} disabled={!left && !selected} aria-pressed={selected}
                        onClick={() => choose(blankId, choice.word)}>
                        <span lang="en">{choice.word}</span>
                        {Number.isFinite(left) && <span className="sc-count" aria-label={'Còn ' + left + ' lượt'}>{left}</span>}
                      </button>
                    );
                  })}
                  {word && <button type="button" onClick={() => choose(blankId, '')}><Undo2 size={16} />Xóa từ</button>}
                </div>
              </div>
            )}
          </div>
        );
      })}
      {onChange && (
        <button type="button" className="sc-link" onClick={() => flow.navigate()}>
          <ArrowLeft size={17} />Sửa câu đã ghép ở {sourceLabel}
        </button>
      )}
    </section>
  );
}
