import { useState } from 'react';
import { BookmarkPlus, Check } from 'lucide-react';
import type { VocabCardRecord } from '../../types';
import './readingWriting.css';

type Term = { word: string; meaning: string };

export function ReadingGlossary({ terms, saved, onSave }: {
  terms: Term[]; saved: VocabCardRecord[]; onSave?: (value: Term & { exampleSentence: string }) => void;
}) {
  const [query, search] = useState('');
  const known = new Set(saved.map(card => card.word.trim().toLowerCase()));
  const matches = terms.filter(t => (t.word + ' ' + t.meaning).toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="rw-glossary" aria-label="Bảng từ vựng">
    <div className="rw-options">
      <input type="search" aria-label="Tìm từ hoặc nghĩa" placeholder="Tìm từ hoặc nghĩa"
        value={query} onChange={e => search(e.target.value)} />
      <span role="status">{matches.length}/{terms.length} từ</span>
    </div>
    <dl>{matches.map((term, i) => <div key={i}>
      <dt lang="en">{term.word}</dt>
      <dd lang="en">{term.meaning}</dd>
      {onSave && <dd className="rw-options">{known.has(term.word.toLowerCase())
        ? <span><Check size={16} aria-hidden />Đã lưu</span>
        : <button type="button" aria-label={'Lưu từ ' + term.word}
          onClick={() => onSave({ ...term, exampleSentence: '' })}><BookmarkPlus size={17} /> Lưu từ</button>}</dd>}
    </div>)}</dl>
  </section>;
}
