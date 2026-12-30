import { useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { ReadingChapterCitationPane } from './ReadingChapterCitationPane';
import { referenceChapters } from './writingTemplateModel';
import type { ReadingActivityRecord, ReadingSectionRecord } from '../../types/reading';
import './readingWriting.css';

export function ReadingChapterLookup({ activity, sections, title }: {
  activity: ReadingActivityRecord; sections: ReadingSectionRecord[]; title: string;
}) {
  const [id, select] = useState('');
  const chapters = referenceChapters(activity, sections);
  if (!chapters.length) return null;
  const current = chapters.find(c => c.section.id === id)?.section;
  const links = <div className="rw-options">
    <BookOpen size={17} aria-hidden /> Đối chiếu
    {chapters.map(({ n, section }) => <button type="button" key={section.id}
      aria-pressed={id === section.id} onClick={() => select(section.id)}>Chương {n}</button>)}
  </div>;
  return <>
    {links}
    {current && createPortal(<Modal open onClose={() => select('')} title="Đọc lại chương"
      maxWidthClass="max-w-3xl" bodyClassName="flex flex-col h-[72dvh]">
      <div className="px-4 py-2">{links}</div>
      <ReadingChapterCitationPane key={id} bookTitle={title} sectionId={id}
        sectionTitle={current.title} contentMarkdown={current.content_markdown!} />
    </Modal>, document.body)}
  </>;
}
