import { useRef, useState, type ReactNode } from 'react';
import {
  AArrowDown, AArrowUp, ArrowUp, BookA, BookOpen, CalendarDays, Check, ChevronRight,
  Globe2, NotebookPen, Type, Volume2,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { FcSelectionTooltip } from '../ui/patterns/FcSelectionTooltip';
import { speakEnglishWord } from '../../utils/vocabStudy';
import type { ReferenceTimeline } from './referenceTimelineModel';
import amsterdam from './amsterdam.svg';
import smallAmsterdam from './amsterdam-mobile.svg';
import './referenceTimeline.css';

const sizes = [['sm', 'Nhỏ', AArrowDown], ['md', 'Mặc định', Type], ['lg', 'Lớn', AArrowUp]] as const;
type FontSize = typeof sizes[number][0];

interface Props {
  timeline: ReferenceTimeline;
  book: string;
  contents: ReactNode;
  font: FontSize;
  onFont: (size: FontSize) => void;
  onBack: () => void;
  read: boolean;
  saving: boolean;
  onRead: () => void;
  onNext?: () => void;
  onLookup?: (word: string, example: string) => void;
  toast: string | null;
}

export function ReadingReferenceTimeline({
  timeline, book, contents, font, onFont, onBack, read, saving, onRead, onNext, onLookup, toast,
}: Props) {
  const { years, total, personalLabel, shortTitle, glossary } = timeline;
  const [panel, setPanel] = useState<'words' | 'font' | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const links = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState<string>();
  const jump = (year: string) => {
    const view = viewport.current;
    const group = view?.querySelector<HTMLElement>('[data-year="' + year + '"]');
    if (!view || !group) return;
    setCurrent(year);
    group.focus({ preventScroll: true });
    view.scrollTo({ top: group.getBoundingClientRect().top - view.getBoundingClientRect().top + view.scrollTop });
    links.current?.querySelector<HTMLElement>('[data-link="' + year + '"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const first = years[0].year;
  const close = () => setPanel(null);
  return <div className="ref-timeline" data-font={font} data-testid="reading-reference-timeline">
    <header className="ref-toolbar">
      <button type="button" className="ref-back" aria-label={onLookup ? 'Quay về Tủ sách Đọc mở rộng' : 'Đóng xem trước'}
        data-testid="reading-back-to-shelf-btn" onClick={onBack}>
        <BookOpen aria-hidden /><span>Đọc mở rộng</span>
      </button>
      <ChevronRight size={16} aria-hidden className="ref-wide" />
      <div className="ref-book"><span className="ref-wide">{book}</span>
        <span className="ref-small">{shortTitle || book}</span></div>
      {contents}
      <button type="button" className="ref-lookup" aria-label="Tra từ" onClick={() => setPanel('words')}>
        <BookA size={20} aria-hidden /><span className="ref-wide">Tra từ</span>
      </button>
      <span className="ref-divider" />
      <button type="button" aria-label="Cỡ chữ" onClick={() => setPanel('font')}>
        <Type size={20} aria-hidden /><span className="ref-wide">Cỡ chữ</span>
      </button>
    </header>
    <div className="ref-banner">
      <div>
        <strong>Đọc tham khảo</strong>
        <h1 tabIndex={-1}>Dòng thời gian</h1>
        <p>{first} – {years[years.length - 1].year}
          <span className="ref-wide">　·　{years.length} năm có sự kiện</span>　·　{total} sự kiện</p>
      </div>
      {personalLabel && <picture>
        <source media="(max-width: 799px)" srcSet={smallAmsterdam} />
        <img alt="" src={amsterdam} />
      </picture>}
    </div>
    <div className="ref-layout">
      <nav aria-label="Chọn năm">
        <div className="ref-caption"><CalendarDays className="ref-wide" size={19} aria-hidden />
          Chọn năm <span className="ref-small">Vuốt ngang để xem thêm năm</span>
        </div>
        <div className="ref-links" ref={links}>
          {years.map(({year}) => <button key={year} type="button" data-link={year}
            aria-current={current === year ? 'location' : undefined} onClick={() => jump(year)}>{year}</button>)}
        </div>
        <div className="ref-tip ref-wide">
          <p><BookA size={17} aria-hidden />Tra từ khi đọc</p>
          Chọn một từ tiếng Anh để xem nghĩa ngay trong bài.
        </div>
      </nav>
      <div className="ref-reader">
        <div className="ref-legend">
          {personalLabel && <span><NotebookPen size={17} aria-hidden />{personalLabel}</span>}
          <span className="ref-history"><Globe2 size={17} aria-hidden />{personalLabel ? 'Lịch sử thế giới' : 'Sự kiện'}</span>
          <span className="ref-wide">Theo trình tự trong sách</span>
        </div>
        <div ref={viewport} role="region" aria-label="Bài đọc: Timeline" tabIndex={0}
          className="ref-scroll" onScrollEnd={() => {
            if (!current || !viewport.current) return;
            const view = viewport.current;
            const target = view.querySelector<HTMLElement>('[data-year="' + current + '"]');
            if (target && (target.getBoundingClientRect().bottom <= view.getBoundingClientRect().top ||
              target.getBoundingClientRect().top >= view.getBoundingClientRect().bottom)) setCurrent(undefined);
          }}>
          <FcSelectionTooltip toastMessage={toast} actions={onLookup ? [
            { id: 'lookup', label: 'Tra & Lưu SRS', icon: BookA, onSelect: ctx => onLookup(ctx.selectedText, ctx.contextSentence) },
            { id: 'speak', label: 'Đọc to', icon: Volume2, onSelect: ctx => void speakEnglishWord(ctx.selectedText) },
          ] : []} enabled={!!onLookup}>
            {years.map(({year, events}) => <section key={year} className="ref-year" data-year={year}
              tabIndex={-1} aria-label={year}>
              <div className="ref-year-heading"><h2>{year}</h2><span />{events.length} sự kiện</div>
              <ol>
                {events.map(({date, text, personal}, index) => {
                  const Icon = personal ? NotebookPen : Globe2;
                  return <li key={index} className={personal ? 'ref-personal' : 'ref-history'}>
                    <span className="ref-marker"><Icon aria-hidden /></span>
                    <div>
                      <span className="sr-only">{personal ? personalLabel : personalLabel ? 'Lịch sử thế giới' : 'Sự kiện'}</span>
                      <span className="ref-date" lang="en">{date}</span>
                      <p lang="en">{glossary.some(item => item.example === text)
                        ? <button type="button" onClick={() => {
                            if (!window.getSelection()?.toString().trim()) setPanel('words');
                          }}>{text}</button> : text}</p>
                    </div>
                  </li>;
                })}
              </ol>
            </section>)}
          </FcSelectionTooltip>
          <footer>
            <button type="button" onClick={() => jump(first)}>
              <ArrowUp size={17} aria-hidden /><span className="ref-wide">Về đầu dòng thời gian</span>
              <span className="ref-small">Lên đầu</span>
            </button>
            <div aria-live="polite">
              {read ? <><span><Check size={16} aria-hidden />Đã đọc xong</span>
                {onNext && <button type="button" className="ref-done" onClick={onNext}>Tiếp tục</button>}</>
                : <button type="button" className="ref-done" disabled={saving} onClick={onRead}>
                  {saving ? 'Đang lưu…' : 'Đánh dấu đã đọc'}
                </button>}
            </div>
          </footer>
        </div>
      </div>
    </div>
    <Modal open={!!panel} title={panel === 'font' ? 'Cỡ chữ khi đọc' : 'Từ vựng trong bài'}
      onClose={close} maxWidthClass="max-w-[346px]" bodyClassName="ref-options">
      {panel === 'font' ? sizes.map(([key, label, Icon]) =>
        <button type="button" key={key} aria-pressed={key === font} onClick={() => { onFont(key); close(); }}>
          <Icon size={21} aria-hidden />{label}{key === font ? <Check size={18} /> : <ChevronRight size={16} />}
        </button>) : <>
          {glossary.map(item => <div key={item.term}>
            <p><strong lang="en">{item.term}</strong>{item.meaning}</p>
            <p lang="en">{item.example}</p>
          </div>)}
          {onLookup && <p>Bôi đen một từ trong bài rồi chọn “Tra &amp; Lưu SRS” để xem nghĩa và lưu từ.</p>}
        </>}
    </Modal>
  </div>;
}

// Keep preview interactions local to this modal, including the read receipt and font.
export function ReferenceTimelinePreview({ timeline, book, onBack }: Pick<Props, 'timeline' | 'book' | 'onBack'>) {
  const [font, setFont] = useState<FontSize>('md');
  const [read, setRead] = useState(false);
  return <ReadingReferenceTimeline timeline={timeline} book={book} onBack={onBack}
    contents={null} toast={null} font={font} onFont={setFont}
    read={read} saving={false} onRead={() => setRead(true)} />;
}
