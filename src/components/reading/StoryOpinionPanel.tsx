import { useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, Plus } from 'lucide-react';
import type { StoryOpinion } from './storyOpinionModel';

export function StoryOpinionPanel({ opinion, onWrite }: {
  opinion: StoryOpinion;
  onWrite: (value: string) => void;
}) {
  const { patterns, text, instruction, prompt } = opinion;
  const [index, setIndex] = useState(0);
  const [character, setCharacter] = useState('');
  const [comparison, setComparison] = useState('');
  const [word, setWord] = useState('');
  const inputId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const pattern = patterns[index];
  const fields = {
    character: { label: 'Nhân vật', value: character, set: setCharacter },
    comparison: { label: 'So sánh với', value: comparison, set: setComparison },
    word: { label: 'Từ miêu tả', value: word, set: setWord },
  };
  const selected = pattern.map(part => {
    if (typeof part === 'string') return part;
    const field = fields[part.field];
    const choices = part.field === 'comparison' ? part.choices.filter(name => name !== (character || part.choices[0])) : part.choices;
    const value = choices.includes(field.value) ? field.value : choices[0];
    return { field, choices, value };
  });
  const starter = selected.map(s => typeof s === 'string' ? s : s.value).join('');
  const unfinished = Boolean(text.trim() && !opinion.written);

  function addStarter() {
    onWrite((text.trim() ? text.trimEnd() + '\n' : '') + starter);
    input.current?.focus();
    requestAnimationFrame(() => {
      const node = input.current;
      if (node) node.setSelectionRange(node.value.length, node.value.length);
    });
  }

  return <div className="sb-body sb-opinion">
    <div>
      <h3>Em nghĩ gì về các nhân vật?</h3>
      <p className="sb-note">Chọn vài nhân vật và viết cảm nghĩ bằng tiếng Anh. Em có thể dùng mẫu câu hoặc tự viết.</p>
      <details>
        <summary>Đọc đề gốc</summary>
        <p lang="en">{instruction}{'\n\n'}{prompt}</p>
      </details>
    </div>
    <div className="sb-frame">
      <div className="sb-context">
        <div className="sb-group">
          <button type="button" className="sb-arrow" aria-label="Mẫu trước"
            onClick={() => setIndex((index + patterns.length - 1) % patterns.length)}><ArrowLeft size={16} /></button>
          <strong aria-live="polite">Mẫu câu {index + 1}/{patterns.length}</strong>
          <button type="button" className="sb-arrow" aria-label="Mẫu tiếp theo"
            onClick={() => setIndex((index + 1) % patterns.length)}><ArrowRight size={16} /></button>
        </div>
        <button type="button" className="sb-insert" disabled={unfinished} onClick={addStarter}>
          <Plus size={16} aria-hidden />Dùng mẫu
        </button>
      </div>
      <div className="sb-starter" lang="en">
        {selected.map((part, i) => typeof part === 'string' ? part : <span className="sb-select" key={i}>
          {part.value}<ChevronDown size={16} aria-hidden />
          <select aria-label={part.field.label} value={part.value} onChange={e => part.field.set(e.target.value)}>
            {part.choices.map(name => <option key={name}>{name}</option>)}
          </select>
        </span>)}…
      </div>
    </div>
    <div>
      <div className="sb-context">
        <label htmlFor={inputId}>Cảm nghĩ của em</label>
        <span className="sb-help">{text.trim() ? text.trim().split(/\s+/u).length : 0} từ</span>
      </div>
      <textarea id={inputId} ref={input} value={text} rows={4} lang="en"
        placeholder="Write your thoughts here…" onChange={e => onWrite(e.target.value)} />
      <div className="sb-note">{unfinished ? 'Viết tiếp câu vừa thêm bằng ý của em.' : 'Giáo viên sẽ đọc và nhận xét phần này.'}</div>
    </div>
  </div>;
}
