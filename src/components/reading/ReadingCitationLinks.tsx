import React, { useState } from 'react';
import { BookOpen, Quote, X } from 'lucide-react';
import type { ReadingSourceCitation } from '../../types/reading';
import { parseChapterBlocksForComparison } from '../../utils/readingGradingStudioModel';
import { readingCitationKey, resolveReadingCitation } from '../../utils/readingSourceCitations';
import { Modal } from '../ui/Modal';
import { ReadingChapterCitationPane } from './ReadingChapterCitationPane';

interface Props {
  citations: readonly ReadingSourceCitation[];
  source?: { sectionId: string; bookTitle: string; sectionTitle: string; contentMarkdown: string };
  onRemove?: (citation: ReadingSourceCitation) => void;
}

/** Structured, inert text (never raw HTML or external URLs), scoped to the current chapter. */
export const ReadingCitationLinks: React.FC<Props> = ({ citations, source, onRemove }) => {
  const [opened, setOpened] = useState<ReadingSourceCitation | null>(null);
  const blocks = React.useMemo(() => parseChapterBlocksForComparison(source?.contentMarkdown), [source?.contentMarkdown]);
  if (!citations.length) return null;
  return <div data-testid="reading-citation-list" className="space-y-2 min-w-0">
    <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--fc-study-primary)]"><Quote size={14} aria-hidden="true"/> Dẫn chứng từ bài đọc ({citations.length})</p>
    <ul className="space-y-1.5">{citations.map((citation,index)=>{
      const key=readingCitationKey(citation);
      const canOpen=Boolean(source?.sectionId===citation.section_id&&source.contentMarkdown.trim());
      const location = source && resolveReadingCitation(source.sectionId, blocks, citation);
      const paragraph = location && blocks[location.blockIndex]?.kind === 'paragraph'
        ? blocks.slice(0, location.blockIndex + 1).filter(block => block.kind === 'paragraph').length : 0;
      return <li key={key} className="rounded-r-xl border-l-[3px] border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] p-3 min-w-0"><div className="flex gap-2 items-start"><blockquote className="min-w-0 flex-1 font-serif text-base leading-relaxed text-[var(--fc-ui-text)] break-words">“{citation.quote}”</blockquote>{onRemove&&<button type="button" aria-label={`Xóa dẫn chứng ${index+1}`} onClick={()=>{if(opened&&readingCitationKey(opened)===key)setOpened(null);onRemove(citation);}} className="fc-button min-h-11 min-w-9 px-1.5 shrink-0"><X size={14}/></button>}</div>{canOpen?<button type="button" onClick={()=>setOpened(citation)} className="mt-1.5 inline-flex min-h-11 items-center gap-1.5 text-xs font-bold underline underline-offset-2 text-[var(--fc-study-primary)]" aria-label={`Mở nguồn dẫn chứng ${index+1}`}><BookOpen size={14} aria-hidden="true"/> Xem trong bài đọc · {source?.sectionTitle}{paragraph ? ` · Đoạn ${paragraph}` : ''}</button>:<p className="mt-1 text-xs text-[var(--fc-ui-muted)]">Trích dẫn gốc (vị trí nguồn không khả dụng trong chương này).</p>}</li>
    })}</ul>
    {opened&&source?.sectionId===opened.section_id&&<Modal open onClose={()=>setOpened(null)} title="Dẫn chứng trong sách" subtitle={source.sectionTitle} maxWidthClass="max-w-3xl" bodyClassName="p-0 overflow-hidden"><div className="flex flex-col h-[min(65vh,600px)] min-h-0"><ReadingChapterCitationPane bookTitle={source.bookTitle} sectionTitle={source.sectionTitle} sectionId={source.sectionId} contentMarkdown={source.contentMarkdown} focusedCitation={opened}/></div></Modal>}
  </div>;
};
