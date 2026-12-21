import { Flag, LayoutGrid, ListChecks } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { StudentQuestionPayload } from '../../types';
import { extractQuestionNumber } from '../../utils/questionGrouping';

interface Props {
  questions: StudentQuestionPayload[];
  answered: number;
  current: number;
  flags: Record<string, boolean>;
  isDone: (question: StudentQuestionPayload) => boolean;
  onJump: (index: number) => void;
  onReview: () => void;
}

export function ExamIndex({ questions, answered, current, flags, isDone, onJump, onReview }: Props) {
  const [expanded, setExpanded] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  // Keep the current number visible in long exams without scrolling the question.
  useEffect(() => {
    const map = mapRef.current;
    const active = map?.querySelector('[aria-current="step"]');
    if (!map || !active || !map.clientHeight) return;
    const bounds = map.getBoundingClientRect();
    const button = active.getBoundingClientRect();
    if (button.top < bounds.top) map.scrollTop += button.top - bounds.top - 4;
    else if (button.bottom > bounds.bottom) map.scrollTop += button.bottom - bounds.bottom + 4;
  }, [current, expanded]);

  const flagged = questions.filter(question => flags[question.id]).length;
  return (
    <aside className="exercise-index" aria-label="Tiến độ làm bài">
      <div data-expanded={expanded}>
        <div className="exercise-progress">
          <button type="button" aria-expanded={expanded} aria-controls="exam-question-map" onClick={() => setExpanded(!expanded)}>
            <LayoutGrid size={18} aria-hidden="true" />
            Danh sách câu
          </button>
          <h2>Tiến độ</h2>
          <strong aria-label={`Đã làm ${answered}/${questions.length} câu`}>
            Đã làm {answered}/{questions.length}
            <span className="exercise-progress-unit"> câu</span>
          </strong>
          <progress value={answered} max={questions.length} aria-label="Số câu đã làm" />
        </div>
        <div ref={mapRef} id="exam-question-map" className="exercise-map">
          {questions.map((q, index) => {
            const number = extractQuestionNumber(q, index + 1);
            const done = isDone(q);
            return (
              <button type="button" key={q.id}
                aria-current={current === index ? 'step' : undefined}
                aria-label={`Câu ${number}, ${done ? 'đã làm' : 'chưa làm'}${flags[q.id] ? ', chưa chắc' : ''}`}
                data-done={done}
                data-flag={!!flags[q.id]}
                onClick={() => {
                  setExpanded(false);
                  onJump(index);
                }}>
                {flags[q.id] && <Flag size={13} aria-hidden="true" />}
                {number}
              </button>
            );
          })}
        </div>
        <div className="exercise-index-tools">
          {flagged > 0 && <p><Flag size={16} aria-hidden="true" />{flagged} câu đã đánh dấu</p>}
          <button type="button" onClick={onReview} aria-label="Kiểm tra trước khi nộp">
            <ListChecks size={19} aria-hidden="true" />
            <span className="exercise-review-long">Kiểm tra trước khi nộp</span>
            <span className="exercise-review-short">Kiểm tra</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
