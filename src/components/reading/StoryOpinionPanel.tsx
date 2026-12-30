import { Check, ChevronDown } from 'lucide-react';
import { useInstructionLanguage } from '../shared/ExerciseInstruction';
import { opinionAnswer, opinionSentence, opinionStarted, type StoryOpinion } from './storyOpinionModel';
import type { OpinionSentenceFields, ShortAnswerStudentResponse } from '../../types/reading';

export function StoryOpinionPanel({ opinion, onChange }: {
  opinion: StoryOpinion;
  onChange: (answer: ShortAnswerStudentResponse) => void;
}) {
  const { patterns, draft, instruction, prompt } = opinion;
  const { lang, vi, toggle } = useInstructionLanguage();
  const labels = { character: 'Nhân vật', comparison: 'So sánh với', word: 'Từ miêu tả' };

  function changeRow(index: number, fields: OpinionSentenceFields) {
    const rows = draft.rows.map((row, i) => i === index ? fields : row);
    onChange(opinionAnswer(opinion, { ...draft, rows }));
  }

  return <div className="sb-body sb-opinion">
    <div>
      <div className="sb-context">
        <h3 lang={lang}>{vi ? 'Em nghĩ gì về các nhân vật?' : 'What do you think of the characters?'}</h3>
        {toggle}
      </div>
      <p className="sb-note" lang={lang}>{vi
        ? 'Chọn vài câu để làm. Chọn nhân vật và từ phù hợp trong danh sách, rồi điền phần còn thiếu bằng tiếng Anh.'
        : 'Choose some sentences. Pick the characters and words from the lists, then fill in the blanks.'}</p>
      <details>
        <summary>Đọc đề gốc</summary>
        <p lang="en">{instruction}{'\n\n'}{prompt}</p>
      </details>
    </div>
    <ol className="sb-opinion-list">
      {patterns.map((pattern, i) => {
        const fields = draft.rows[i];
        const started = opinionStarted(fields);
        const complete = Boolean(opinionSentence(pattern, fields));
        const number = i + 1;
        return <li key={i} className="sb-opinion-row" aria-label={`Câu ${number}`}>
          <span className="sb-pos" data-complete={complete}>{number}</span>
          <div className="sb-opinion-line" lang="en">
            {pattern.map((part, j) => {
              if (typeof part === 'string') return part.trim() && <span key={j}>{part.trim()}</span>;
              const value = fields[part.field] ?? '';
              const other = part.field === 'comparison' ? fields.character
                : part.field === 'character' ? fields.comparison : undefined;
              const placeholder = part.field === 'word'
                ? (vi ? 'Chọn từ' : 'Word') : (vi ? 'Nhân vật' : 'Character');
              return <span className="sb-select" key={j} data-empty={!value}>
                <span aria-hidden>{value || placeholder}</span><ChevronDown size={15} aria-hidden />
                <select aria-label={`${labels[part.field]} câu ${number}`}
                  value={value} onChange={e => changeRow(i, { ...fields, [part.field]: e.target.value })}>
                  <option value="">{placeholder}</option>
                  {part.choices.map(choice => <option key={choice} disabled={choice === other}>{choice}</option>)}
                </select>
              </span>;
            })}
            <span className="sb-ending">
              <input aria-label={`Điền vào chỗ trống câu ${number}`} autoCapitalize="none"
                value={fields.ending ?? ''} onChange={e => changeRow(i, { ...fields, ending: e.target.value })} />
              {!/[.!?…]$/u.test(fields.ending?.trim() ?? '') && '.'}
            </span>
          </div>
          {started && <div className="sb-context sb-opinion-status">
            <span lang={lang} role="status">{complete
              ? <><Check size={15} aria-hidden />{vi ? 'Đã điền đủ' : 'Complete'}</>
              : vi ? 'Điền nốt hoặc bỏ qua câu này.' : 'Finish this sentence or skip it.'}</span>
            <button type="button" className="sb-link" aria-label={`Xóa câu ${number}`}
              onClick={() => changeRow(i, {})}>{vi ? 'Xóa câu' : 'Clear'}</button>
          </div>}
        </li>;
      })}
    </ol>
    {draft.previous !== undefined && <label className="sb-previous">
      Phần em đã viết trước đó
      <textarea lang="en" rows={2} value={draft.previous}
        onChange={e => onChange(opinionAnswer(opinion, { ...draft, previous: e.target.value }))} />
    </label>}
    <p className="sb-note" lang={lang}>{vi
      ? 'Giáo viên sẽ đọc và nhận xét những câu em đã hoàn thành.'
      : 'Your teacher will read the sentences you complete and give you feedback.'}</p>
  </div>;
}
