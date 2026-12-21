import { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { TrueFalsePayload } from '../../types/reading';
import type { LabeledEvidenceMark } from '../../utils/evidenceHighlightHelper';
import { resolveTrueFalseItemReview } from '../../utils/readingEngine';

type Props = {
  items: TrueFalsePayload['items'];
  answers: Record<string, boolean>;
  answerKey: Record<string, boolean>;
  explanations?: Record<string, string> | null;
  evidence: readonly LabeledEvidenceMark[];
  onFind?: (quote: string) => void;
};

export function ReadingJudgmentReview({ items, answers, answerKey, explanations, evidence, onFind }: Props) {
  const [selected, setSelected] = useState<string>();
  const rows = items.map((item, index) => ({
    ...item, number: index + 1, ...resolveTrueFalseItemReview(answers[item.id], answerKey[item.id]),
  }));
  const current = rows.find(row => row.id === selected) ??
    rows.find(row => row.hasKey && !row.isCorrect) ?? rows[0];
  if (!current) return null;
  const marks = evidence.filter(mark => mark.questionLabel === `Câu ${current.number}`);
  const explanation = explanations?.[current.id];
  return <div className="book-review">
    <nav aria-label="Đối chiếu từng câu">
      {rows.map(row => <button type="button" key={row.id}
        data-status={row.status} aria-pressed={row === current}
        aria-label={`Câu ${row.number}, ${!row.hasKey ? 'chưa có đáp án' : row.isCorrect ? 'đúng' :
          row.status === 'unanswered' ? 'bỏ trống' : 'sai'}`}
        onClick={() => {
          setSelected(row.id);
          // Auto-scroll left reading pane to evidence when student picks a wrong answer (BP07 Reflect)
          if (onFind && row.hasKey && !row.isCorrect) {
            const rowMarks = evidence.filter(mark => mark.questionLabel === `Câu ${row.number}`);
            const targetQuote = rowMarks[0]?.quote ?? explanations?.[row.id];
            if (targetQuote?.trim()) onFind(targetQuote);
          }
        }}>
        {row.number}
        {row.hasKey && (row.isCorrect ? <Check size={14} aria-hidden /> :
          row.status === 'unanswered' ? <span aria-hidden>–</span> : <X size={14} aria-hidden />)}
      </button>)}
    </nav>
    <section aria-live="polite">
      <p className="book-verdict" data-status={current.status}>Câu {current.number}
        {current.hasKey && (current.isCorrect ? ' · Chính xác' : ' · Cần xem lại')}</p>
      <h4>{current.text}</h4>
      <div className="book-answers">
        <span data-status={current.status}>
          {current.hasKey && (current.isCorrect ? <Check size={19} /> : <X size={19} />)}
          {current.studentAnswer === null ? 'Chưa trả lời' : `Em chọn ${current.studentAnswer ? 'True' : 'False'}`}
        </span>
        {current.hasKey && !current.isCorrect && <span data-status="correct">
          <Check size={19} />Đáp án {current.correctAnswer ? 'True' : 'False'}
        </span>}
      </div>
      {marks.map(mark => <blockquote key={mark.id} className="fc-evidence-bar">
        <strong>Dẫn chứng em đã tô sáng</strong>
        <p>“{mark.quote}”</p>
        {onFind && <button type="button" onClick={() => onFind(mark.quote)}>Tìm trong truyện</button>}
      </blockquote>)}
      {explanation && <div className="book-explanation fc-evidence-bar">
        <strong>Giải thích</strong>
        <p>{explanation}</p>
        {onFind && <button type="button" onClick={() => onFind(explanation)}>Tìm trong truyện</button>}
      </div>}
    </section>
  </div>;
}
