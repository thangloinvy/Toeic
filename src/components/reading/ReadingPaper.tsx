import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { BookOpen, List, ListChecks, X } from 'lucide-react';
import { READING_CATEGORY_LABELS, type ReadingSectionRecord } from '../../types';

export function ReadingPaperHeading({ section }: { section: ReadingSectionRecord }) {
  // Display a chapter number as a kicker only when the source title explicitly has one.
  const numbered = section.title.match(/^(?:chapter|chương)\s+(\d+)\s*[:–—-]\s*(.+)$/iu);
  return (
    <header className="edition-chapter">
      <p>{numbered ? `Chương ${numbered[1].padStart(2, '0')}` : (section.category === 'chapter_check' ? 'Đọc truyện' : READING_CATEGORY_LABELS[section.category].split(' / ')[0])}</p>
      <h2>{numbered?.[2] ?? section.title}</h2>
    </header>
  );
}

export function ReadingPaperDisclosure({ children, label, className, icon, detailsRef, onOpenChange }: {
  children: ReactNode;
  label: string;
  className: string;
  icon?: ReactNode;
  detailsRef?: RefObject<HTMLDetailsElement | null>;
  onOpenChange?: (open: boolean) => void;
}) {
  const internalRef = useRef<HTMLDetailsElement>(null);
  const ref = detailsRef ?? internalRef;
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const disclosure = ref.current;
      if (disclosure?.open && !event.composedPath().includes(disclosure)) disclosure.open = false;
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [ref]);
  return (
    <details className={className} ref={ref} data-escape-disclosure
      onToggle={onOpenChange ? event => onOpenChange(event.currentTarget.open) : undefined}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return;
        event.stopPropagation();
        event.preventDefault();
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}
      onBlur={event => {
        // Safari doesn't always focus a clicked button. A null blur destination may
        // therefore be an item inside the disclosure, not a click outside it.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}>
      <summary>{icon}{label}</summary>
      {children}
    </details>
  );
}

export function ReadingPaperMenu({ children, detailsRef, onOpenChange }: {
  children: ReactNode; detailsRef?: RefObject<HTMLDetailsElement | null>; onOpenChange?: (open: boolean) => void;
}) {
  const internalRef = useRef<HTMLDetailsElement>(null);
  const ref = detailsRef ?? internalRef;
  const closeMenu = () => {
    if (ref.current) {
      ref.current.open = false;
      ref.current.querySelector('summary')?.focus({ preventScroll: true });
    }
  };
  return <ReadingPaperDisclosure className="edition-book-menu" label="Mục lục" icon={<List className="size-4" aria-hidden />}
    detailsRef={ref} onOpenChange={onOpenChange}>
    <div className="edition-toc-backdrop" onClick={closeMenu} aria-hidden="true" />
    <div className="edition-toc-sheet" role="dialog" aria-label="Mục lục sách">
      <div className="edition-toc-sheet-header">
        <strong>Mục lục sách</strong>
        <button type="button" onClick={closeMenu} aria-label="Đóng mục lục">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      {children}
    </div>
  </ReadingPaperDisclosure>;
}

export function ReadingPaperTitle({ title, onBack }: { title: string; onBack?: () => void }) {
  const label = <><BookOpen className="size-6 shrink-0" aria-hidden /><span>{title}</span></>;
  return onBack
    ? <button className="edition-book-title" type="button" onClick={onBack}
        aria-label={`Về tủ sách: ${title}`} title="Về tủ sách">{label}</button>
    : <span className="edition-book-title">{label}</span>;
}

export function ReadingPaperSwitch({ pane, onChange, labels = ['Bài đọc', 'Bài tập'] }: {
  pane: 'story' | 'exercises';
  onChange: (pane: 'story' | 'exercises') => void;
  labels?: [string, string];
}) {
  return (
    <div className="edition-mobile-switch" role="group" aria-label="Khung đọc">
      <button type="button" aria-pressed={pane === 'story'} onClick={() => onChange('story')}><BookOpen size={18} aria-hidden />{labels[0]}</button>
      <button type="button" aria-pressed={pane === 'exercises'} onClick={() => onChange('exercises')}><ListChecks size={18} aria-hidden />{labels[1]}</button>
    </div>
  );
}
