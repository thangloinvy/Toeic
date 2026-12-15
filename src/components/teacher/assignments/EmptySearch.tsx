/* Lucian UX/UI Prompt #092 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#092 */
import type { CSSProperties } from 'react';
import './emptySearch.css';

interface Suggestion {
  label: string;
  count: number;
  remove: () => void;
}

export function EmptySearch({ suggestions, focusSearch }: {
  suggestions: Suggestion[];
  focusSearch: () => void;
}) {
  const options = suggestions.filter(s => s.count > 0).sort((a, b) => b.count - a.count).slice(0, 2);
  return (
    <div className="ux u092 mx-auto w-[340px] max-w-full p-4 sm:py-10">
      <div className="u092-none">
        <div className="u092-art" aria-hidden="true"><svg viewBox="0 0 150 92"><path className="u092-shelf" d="M8 30h134M8 56h134M8 82h134"/><g className="u092-lens"><circle cx="34" cy="38" r="20"/><path className="gl" d="M24 30a12 12 0 0 1 8-5"/><path d="M48 52l14 14"/></g></svg></div>
        <p role="status" className="u092-nt">Không tìm thấy đề phù hợp</p>
        <p className="u092-ns">Bỏ bộ lọc để xem lại các đề trong kho.</p>
        <div className="u092-sgs">
          {options.map(({ label, count, remove }, i) => (
            <button key={label} type="button" className="u092-sg" style={{ '--i': i } as CSSProperties}
              aria-label={`Bỏ ${label} để xem ${count} đề`}
              onClick={() => { remove(); focusSearch(); }}>
              <s>{label}</s><span><b>{count} đề</b></span>
              <svg viewBox="0 0 15 15" aria-hidden="true"><path d="M3 7.5h9M8.5 4l3.5 3.5L8.5 11"/></svg>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
