import { useState } from 'react';
import { ArrowRight, BookOpen, Check, Lock } from 'lucide-react';
import { isManualReadingGradingMode, type ReadingSectionRecord } from '../../types/reading';
import { chapterLabel, type ChapterCheck, type ChapterPlan } from './chapterScope';
import { ReadingChapterCitationPane } from './ReadingChapterCitationPane';
import './chapterCheck.css';

export function CheckProgress({ check }: { check: ChapterCheck }) {
  return <span className="chapter-count">{check.submitted ? 'Đã nộp' : check.answered ? 'Đã làm' : 'Chưa làm'} · {check.answered}/{check.total} câu</span>;
}

export function ChapterGuide({ section, plan, next, open, mark, start, busy, readOnly }: {
  section: ReadingSectionRecord; plan: ChapterPlan; next?: ReadingSectionRecord;
  open: (id: string) => void; mark: (advance?: string) => void; start: () => void;
  busy: boolean; readOnly: boolean;
}) {
  const read = plan.read.has(section.id);
  const host = plan.byHost.get(section.id);
  const links = (plan.bySource.get(section.id) ?? []).filter(c => c.host.id !== section.id);
  const missing = host?.missing.filter(s => s.id !== section.id) ?? [];
  const blocked = host && !host.submitted && (host.invalid || missing.length > 0);
  const title = host?.activities.length === 1 && 'writing_template' in host.activities[0].payload && host.activities[0].payload.writing_template === 'speaker'
    ? 'Who said?' : host?.label;
  const nextChapter = next?.is_unlocked ? next : undefined;
  return <section className="chapter-guide" aria-label="Tiến độ đọc và bài tập">
    <div className="chapter-read">
      <span>{read ? <Check size={17} /> : <BookOpen size={17} />}
        {read ? 'Đã đọc xong ' : ''}{chapterLabel(section)}</span>
      {!read && <button type="button" disabled={busy} onClick={() => mark()}>Đánh dấu đã đọc</button>}
    </div>
    {links.map(check => <div key={check.host.id} className="chapter-next">
      <strong>Bài tập chung · {check.label}</strong>
      <span>{check.total} câu · Sau {chapterLabel(check.host)}{!check.host.is_unlocked && ' · Chưa mở'}</span>
    </div>)}
    {host && <div className="chapter-check-info">
      <div className="chapter-kicker">Chapter Check{title !== host.label && ' · ' + host.label}</div>
      <h2>{title}</h2>
      <p>{host.total} câu{host.activities.every(a => isManualReadingGradingMode(a.grading_mode)) && ' · Giáo viên chấm'}</p>
      <div className="chapter-sources">
        {host.sources.map(c => <button key={c.id} type="button" disabled={!c.is_unlocked || c.id === section.id || busy}
          onClick={() => open(c.id)}>{!c.is_unlocked ? <Lock size={16}/> : plan.read.has(c.id) && <Check size={16}/>}
          {chapterLabel(c)}{!c.is_unlocked ? ' · Chưa mở' : plan.read.has(c.id) ? ' · Đã đọc' : ' · Chưa đọc'}</button>)}
      </div>
      {host.invalid ? <p role="alert">Phạm vi bài tập đã thay đổi. Hãy báo giáo viên kiểm tra lại các chương.</p>
        : missing.length > 0 && <p role="status">Cần đọc xong {missing.map(chapterLabel).join(', ')} trước khi làm bài.</p>}
      {host.answered > 0 && <CheckProgress check={host} />}
    </div>}
    {host && !blocked && <button className="chapter-go" type="button" disabled={busy} onClick={start}>
      {host.submitted ? 'Xem bài đã nộp' : host.missing.length ? 'Đánh dấu đã đọc và bắt đầu làm bài' :
        host.answered ? 'Tiếp tục làm bài' : 'Bắt đầu làm bài'}
      <ArrowRight size={17} /></button>}
    {!host && !readOnly && <button className="chapter-go" type="button" disabled={busy} onClick={start}>
      Làm bài tập chương này<ArrowRight size={17} /></button>}
    {readOnly && nextChapter && <button type="button" className="chapter-go" disabled={busy}
      onClick={() => read ? open(nextChapter.id) : mark(nextChapter.id)}>
      {read ? 'Đọc tiếp ' : 'Đánh dấu đã đọc và đọc tiếp '}{chapterLabel(nextChapter)}<ArrowRight size={17} /></button>}
    {readOnly && next && !nextChapter && <span><Lock size={16}/> {chapterLabel(next)} chưa mở</span>}
  </section>;
}

export function ChapterSources({ check, bookTitle, back }: {
  check: ChapterCheck; bookTitle: string; back?: () => void;
}) {
  const [selected, select] = useState(check.host.id);
  const available = check.sources.filter(s => s.is_unlocked && s.content_markdown?.trim());
  const current = available.find(s => s.id === selected) ?? available[0];
  if (!current || !check.allowReread) return null;
  return <div className="chapter-reader" data-testid="chapter-reader">
    <div className="chapter-toolbar">
      <div className="chapter-sources" role="group" aria-label="Chọn chương đọc lại">
        {available.map(c => <button key={c.id} type="button" aria-pressed={current.id === c.id}
          onClick={() => select(c.id)}>{chapterLabel(c)}</button>)}
      </div>
      {back && <button type="button" className="chapter-back" onClick={back}>Về bài đọc</button>}
    </div>
    <ReadingChapterCitationPane key={current.id} bookTitle={bookTitle} sectionTitle={current.title}
      sectionId={current.id} contentMarkdown={current.content_markdown!} />
  </div>;
}
