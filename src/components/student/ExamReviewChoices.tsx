import { CheckCircle2, XCircle } from 'lucide-react';
import type { StudentSubmissionResult } from '../../types';
import { reviewChoices } from './examResultReview';

type Item = StudentSubmissionResult['review_items'][number];

export function ExamReviewChoices({ item }: { item: Item }) {
  const options = reviewChoices(item);
  if (!options.length) return null;
  return (
    <div className="exercise-options" data-columns={item.part === 5 ? 2 : 1}>
      {options.map(({ key, isSel, isCorr }) => {
        const outcome = isCorr ? 'correct' : isSel ? 'wrong' : 'neutral';
        const label = isCorr ? (isSel ? 'Em chọn · Đáp án đúng' : 'Đáp án đúng') : isSel ? 'Em đã chọn (Sai)' : '';
        const Icon = isCorr ? CheckCircle2 : XCircle;
        return (
          <div key={key} className="exercise-choice" data-outcome={outcome}>
            <span className="exercise-letter">{key}</span>
            <span className="min-w-0 flex-1">{item.options?.[key]}</span>
            {label && <span className="inline-flex items-center gap-1 text-xs font-semibold">
              <Icon size={17} aria-hidden="true" />{label}
            </span>}
          </div>
        );
      })}
    </div>
  );
}
