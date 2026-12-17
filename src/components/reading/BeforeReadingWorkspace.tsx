import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { ReadingPaperSwitch } from './ReadingPaper';
import './beforeReadingWorkspace.css';

interface Step {
  id: string;
  title: string;
  answered: boolean;
}

export function BeforeReadingWorkspace({ title, steps, position, onSelect, passage, question, review, footer }: {
  title: string;
  steps: Step[];
  position: number;
  onSelect: (index: number) => void;
  passage?: ReactNode;
  question: ReactNode;
  review: boolean;
  footer: ReactNode;
}) {
  const [pane, setPane] = useState<'story' | 'exercises'>('story');
  const heading = useRef<HTMLHeadingElement>(null);
  const focusAfterMove = useRef(false);
  useEffect(() => {
    if (focusAfterMove.current) {
      focusAfterMove.current = false;
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [position]);
  const select = (index: number) => {
    if (index === position) return;
    focusAfterMove.current = true;
    setPane('story');
    onSelect(index);
  };
  return <section className="before-reading-workspace" data-testid="before-reading-workspace">
    <header className="before-reading-header">
      <div>
        <p>Đọc mở rộng</p>
        <h2 ref={heading} tabIndex={-1}>{title}</h2>
      </div>
      <nav className="before-reading-steps" aria-label="Hoạt động Before Reading">
        {steps.map(({ id, title: name, answered }, index) => (
          <button key={id} type="button" aria-current={position === index ? 'step' : undefined}
            data-answered={answered || undefined} onClick={() => select(index)}
            aria-label={`${name} · ${answered ? 'Có câu trả lời' : 'Chưa trả lời'}`} title={name}>{index + 1}</button>
        ))}
        <button type="button" className="before-reading-review" aria-current={position === steps.length ? 'step' : undefined}
          onClick={() => select(steps.length)}>Xem lại</button>
      </nav>
    </header>
    {position === steps.length ? <>
      <div className="before-reading-review-body">
        <h3>{review ? 'Kết quả các hoạt động' : 'Xem lại trước khi nộp'}</h3>
        <ol>{steps.map((step, index) => <li key={step.id}>
          <button type="button" onClick={() => select(index)}>
            <span>{step.title}</span><small>{step.answered ? 'Có câu trả lời' : 'Chưa trả lời'}</small>
          </button>
        </li>)}</ol>
      </div>
      {footer}
    </> : <>
      {passage ? <>
        <ReadingPaperSwitch pane={pane} onChange={setPane} labels={['Đoạn đọc', 'Câu hỏi']} />
        <div className="edition-spread before-reading-spread" data-mobile-pane={pane} data-testid="before-reading-split">
          <div data-reader-pane="story" className="before-reading-passage" tabIndex={0} aria-label="Đoạn đọc">{passage}</div>
          <div data-reader-pane="exercises" className="before-reading-questions" tabIndex={0} aria-label="Câu hỏi">{question}</div>
        </div>
      </> : <div className="before-reading-single" data-testid="before-reading-single">{question}</div>}
      <div className="before-reading-paging">
        <button type="button" disabled={position === 0} onClick={() => select(position - 1)}><ArrowLeft size={17} aria-hidden />Quay lại</button>
        <span aria-label="Vị trí hoạt động">{position + 1}/{steps.length}</span>
        <button type="button" onClick={() => select(position + 1)}>{position + 1 === steps.length ? 'Xem lại' : 'Tiếp theo'}<ArrowRight size={17} aria-hidden /></button>
      </div>
    </>}
  </section>;
}
