import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Quote, Search, X } from 'lucide-react';
import type { ReadingSourceCitation } from '../../types/reading';
import { parseChapterBlocksForComparison } from '../../utils/readingGradingStudioModel';
import { normalizeReadingImageUrl } from '../../utils/readingSectionImageEditor';
import { makeReadingSourceCitation, readingCitationKey, resolveReadingCitation, MAX_READING_CITATIONS } from '../../utils/readingSourceCitations';

interface Props {
  bookTitle: string;
  sectionTitle: string;
  sectionId: string;
  contentMarkdown: string;
  targetLabel?: string;
  onAddCitations?: (citations: ReadingSourceCitation[]) => boolean | void;
  focusedCitation?: ReadingSourceCitation | null;
}

function matches(text: string, query: string): { start: number; end: number }[] {
  const lower = text.toLocaleLowerCase('vi');
  const needle = query.trim().toLocaleLowerCase('vi');
  if (!needle) return [];
  const out: { start: number; end: number }[] = [];
  let start = lower.indexOf(needle);
  while (start !== -1) {
    out.push({ start, end: start + needle.length });
    start = lower.indexOf(needle, start + Math.max(1, needle.length));
  }
  return out;
}

function renderMarks(text: string, search: string, focused?: { start: number; end: number }): React.ReactNode {
  if (focused) return <>{text.slice(0, focused.start)}<mark data-citation-focus="true" className="rounded-sm bg-[var(--fc-study-pending-bg)] ring-2 ring-[var(--fc-study-pending)] font-semibold text-[var(--fc-ui-text)]">{text.slice(focused.start, focused.end)}</mark>{text.slice(focused.end)}</>;
  const found = matches(text, search);
  if (!found.length) return text;
  let last = 0;
  return <>{found.map((range, index) => {
    const before = text.slice(last, range.start);
    last = range.end;
    return <React.Fragment key={index}>{before}<mark data-reading-search-hit="true" className="rounded-sm bg-[var(--fc-study-pending-bg)] font-semibold text-[var(--fc-ui-text)]">{text.slice(range.start, range.end)}</mark></React.Fragment>;
  })}{text.slice(last)}</>;
}

function selectionBlock(node: Node): HTMLElement | null {
  const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
  return element?.closest<HTMLElement>('[data-citation-block]') ?? null;
}

/** Shared chapter view: exact teacher excerpts and read-only student source links use the same parser and anchor resolver. */
export const ReadingChapterCitationPane: React.FC<Props> = ({ bookTitle, sectionTitle, sectionId, contentMarkdown, targetLabel, onAddCitations, focusedCitation }) => {
  const [search, setSearch] = useState('');
  const [activeHit, setActiveHit] = useState(0);
  const [selected, setSelected] = useState<ReadingSourceCitation[]>([]);
  const [queued, setQueued] = useState<ReadingSourceCitation[]>([]);
  const [notice, setNotice] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const blocks = useMemo(() => parseChapterBlocksForComparison(contentMarkdown, search), [contentMarkdown, search]);
  const totalHits = blocks.reduce((sum, b) => sum + b.matchCount, 0);
  const focus = useMemo(() => focusedCitation ? resolveReadingCitation(sectionId, blocks, focusedCitation) : null, [sectionId, blocks, focusedCitation]);

  useEffect(() => {
    setSearch(''); setActiveHit(0); setQueued([]); setSelected([]); setNotice('');
  }, [sectionId]);
  // Don't carry a selected excerpt into another question accidentally.
  useEffect(() => { setQueued([]); setSelected([]); setNotice(''); }, [targetLabel]);

  useEffect(() => {
    if (!totalHits || focusedCitation) return;
    const frame = requestAnimationFrame(() => {
      const root = scrollRef.current;
      if (!root || !root.clientHeight) return;
      const hits = root.querySelectorAll<HTMLElement>('[data-reading-search-hit]');
      const target = hits[activeHit % hits.length];
      if (!target) return;
      const delta = target.getBoundingClientRect().top - root.getBoundingClientRect().top;
      root.scrollTop += delta - Math.max(12, root.clientHeight / 3);
    });
    return () => cancelAnimationFrame(frame);
  }, [search, activeHit, totalHits, focusedCitation]);

  useEffect(() => {
    if (!focus) return;
    const frame = requestAnimationFrame(() => {
      const root = scrollRef.current;
      const mark = root?.querySelector<HTMLElement>('[data-citation-focus]');
      if (root && mark) root.scrollTop += mark.getBoundingClientRect().top - root.getBoundingClientRect().top - Math.max(12, root.clientHeight / 3);
    });
    return () => cancelAnimationFrame(frame);
  }, [focus]);

  useEffect(() => {
    if (!onAddCitations) return;
    const readSelection = () => {
      const root = scrollRef.current;
      if (!root || !root.clientHeight) return;
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      const first = selectionBlock(range.startContainer);
      const last = selectionBlock(range.endContainer);
      if (!first || !last || !root.contains(first) || !root.contains(last)) return;
      const startIndex = Number(first.dataset.citationBlock);
      const endIndex = Number(last.dataset.citationBlock);
      if (!Number.isInteger(startIndex) || !Number.isInteger(endIndex) || startIndex > endIndex) return;
      const beforeStart = document.createRange(); beforeStart.selectNodeContents(first); beforeStart.setEnd(range.startContainer, range.startOffset);
      const beforeEnd = document.createRange(); beforeEnd.selectNodeContents(last); beforeEnd.setEnd(range.endContainer, range.endOffset);
      const startOffset = beforeStart.toString().length;
      const endOffset = beforeEnd.toString().length;
      const fragments: ReadingSourceCitation[] = [];
      for (let index = startIndex; index <= endIndex; index++) {
        const block = blocks[index];
        if (!block || block.kind === 'image') continue;
        const start = index === startIndex ? startOffset : 0;
        const end = index === endIndex ? endOffset : block.text.length;
        if (!block.text.slice(start, end).trim()) continue;
        const citation = makeReadingSourceCitation(sectionId, blocks, index, start, end);
        if (!citation || fragments.length >= MAX_READING_CITATIONS) { setSelected([]); setNotice('Đoạn chọn quá dài; hãy bôi đen một vài câu ngắn hơn.'); return; }
        fragments.push(citation);
      }
      setSelected(fragments); setNotice('');
    };
    document.addEventListener('selectionchange', readSelection);
    return () => document.removeEventListener('selectionchange', readSelection);
  }, [blocks, sectionId, onAddCitations]);

  const unique = (items: ReadingSourceCitation[]) => Array.from(new Map(items.map(c => [readingCitationKey(c), c])).values());
  const combined = unique([...queued, ...selected]);
  const add = (items: ReadingSourceCitation[]) => {
    if (!onAddCitations || !targetLabel || !items.length) return;
    if (items.length > MAX_READING_CITATIONS) { setNotice('Tối đa 12 dẫn chứng mỗi lần.'); return; }
    if (onAddCitations(items) === false) return;
    setSelected([]); setQueued([]); setNotice(''); window.getSelection()?.removeAllRanges();
  };
  return <aside data-testid="reading-chapter-comparison-pane" aria-label={`Nội dung sách đối chiếu: ${bookTitle} · ${sectionTitle}`} className="flex flex-1 min-h-0 flex-col border-b border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] lg:border-b-0 lg:border-r">
    <div className="shrink-0 space-y-2 border-b border-[var(--fc-ui-divider)] bg-white px-4 py-3">
      <div className="flex items-center gap-2 min-w-0"><BookOpen className="h-4 w-4 shrink-0 text-[var(--fc-study-primary)]" aria-hidden="true"/><div className="min-w-0 flex-1"><p className="truncate text-[11px] font-bold uppercase tracking-wider text-[var(--fc-study-primary)]">{bookTitle}</p><h3 className="truncate text-xs font-bold text-[var(--fc-ui-text)]">{sectionTitle}</h3></div></div>
      {!focusedCitation ? <div className="flex gap-1.5 items-center"><label className="relative block flex-1 min-w-0"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fc-ui-muted)]" aria-hidden="true"/><input type="search" value={search} onChange={e=>{setSearch(e.target.value);setActiveHit(0);}} placeholder="Tìm từ khóa trong chương..." aria-label="Tìm từ khóa trong chương sách" className="h-10 w-full rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/60 pl-8 pr-3 text-sm focus:border-[var(--fc-study-primary)] focus:bg-white focus:outline-none"/></label>{search.trim() && <div className="flex shrink-0 items-center gap-1 text-xs text-[var(--fc-ui-muted)]"><span aria-live="polite" className="tabular-nums">{totalHits ? activeHit % totalHits + 1 : 0}/{totalHits}</span><button type="button" aria-label="Kết quả trước" disabled={!totalHits} onClick={()=>setActiveHit(i=>(i-1+totalHits)%totalHits)} className="fc-button min-h-9 px-1.5"><ChevronUp size={15}/></button><button type="button" aria-label="Kết quả tiếp theo" disabled={!totalHits} onClick={()=>setActiveHit(i=>(i+1)%totalHits)} className="fc-button min-h-9 px-1.5"><ChevronDown size={15}/></button><button type="button" aria-label="Xóa từ khóa tìm kiếm" onClick={()=>{setSearch('');setActiveHit(0);}} className="fc-button min-h-9 px-1.5"><X size={14}/></button></div>}</div> : <div role="status" className="text-xs font-medium text-[var(--fc-ui-muted)]">{focus ? 'Dẫn chứng được tô sáng trong ngữ cảnh của chương.' : 'Không tìm thấy chính xác dẫn chứng trong phiên bản chương hiện tại. Trích dẫn gốc vẫn được giữ trong nhận xét.'}</div>}
      {onAddCitations && <div className="space-y-1.5 text-xs"><p className="text-[var(--fc-ui-muted)]">{targetLabel ? `Đang chèn vào ${targetLabel}. Bôi đen câu cần trích hoặc chọn nhiều đoạn.` : 'Chọn câu hỏi trước khi trích dẫn.'}</p>{combined.length>0 && <div className="flex flex-wrap items-center gap-2"><span aria-live="polite">{combined.length} dẫn chứng đã chọn</span><button type="button" data-testid="reading-add-selected-citations" disabled={!targetLabel} onMouseDown={e=>e.preventDefault()} onClick={()=>add(combined)} className="fc-button min-h-10 text-xs font-bold text-[var(--fc-study-primary)]"><Quote size={14}/> Thêm {combined.length} dẫn chứng vào nhận xét</button><button type="button" aria-label="Bỏ chọn dẫn chứng" onClick={()=>{setQueued([]);setSelected([]);window.getSelection()?.removeAllRanges();}} className="fc-button min-h-10 text-xs">Bỏ chọn</button></div>}{notice && <p role="status" className="text-[var(--fc-study-pending)]">{notice}</p>}</div>}
    </div>
    <div ref={scrollRef} data-testid="reading-citation-scroll" className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3.5 clean-scroll">
      {!blocks.length && <p className="text-xs italic text-[var(--fc-ui-muted)]">Chương này chưa có văn bản để đối chiếu.</p>}
      {blocks.map((block,index)=>{
        if(block.kind==='image'&&block.imageUrl) return <figure key={index} className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-2"><img src={normalizeReadingImageUrl(block.imageUrl)} alt={block.imageAlt||'Minh họa chương sách'} loading="lazy" className="mx-auto max-h-72 max-w-full rounded-lg object-contain"/></figure>;
        const full=makeReadingSourceCitation(sectionId,blocks,index,0,block.text.length);
        const isQueued=Boolean(full&&queued.some(c=>readingCitationKey(c)===readingCitationKey(full)));
        const focused=focus?.blockIndex===index?focus:undefined;
        return <div key={index} className={`rounded-lg px-2.5 py-2 ${focused||block.matchCount>0?'bg-[var(--fc-study-pending-bg)]/50 border border-[var(--fc-study-pending)]/30':isQueued?'bg-[var(--fc-study-selected)]':'hover:bg-white'}`}><p data-citation-block={index} className={`select-text font-serif text-[14.5px] leading-[1.75] text-[var(--fc-study-text)] whitespace-pre-line break-words ${block.kind==='heading'?'font-bold':''}`}>{renderMarks(block.text,search,focused)}</p>{onAddCitations&&block.kind==='paragraph'&&<div className="mt-1.5 flex flex-wrap items-center gap-1.5"><button type="button" disabled={!targetLabel||!full} onClick={()=>full&&add([full])} className="fc-button min-h-9 text-[11px] font-semibold text-[var(--fc-study-primary)]"><Quote size={12}/> Trích dẫn vào nhận xét</button><button type="button" aria-pressed={isQueued} disabled={!targetLabel||!full} onClick={()=>{if(!full)return;setQueued(prev=>isQueued?prev.filter(c=>readingCitationKey(c)!==readingCitationKey(full)):prev.length<MAX_READING_CITATIONS?[...prev,full]:prev);}} className="fc-button min-h-9 text-[11px]">{isQueued?'✓ Đã chọn':'Chọn đoạn'}</button></div>}</div>;
      })}
    </div>
  </aside>;
};
