import { Asterisk, BookOpen, FileCheck2, Headphones, Languages, Pencil, Plus, Quote, Sparkles } from 'lucide-react';
import { TRACK_META, type AssignmentTrack, type ToeicPart } from '../../../types';
import './bookCover.css';

const symbols = { Grammar: Quote, Listening: Headphones, Reading: BookOpen, English: Languages, Practice: Pencil, Review: FileCheck2 };

export function BookCover({ track, parts, mini = false }: {
  track: AssignmentTrack;
  parts: readonly ToeicPart[];
  mini?: boolean;
}) {
  const single = parts.length === 1 ? parts[0] : null;
  const subject = track === 'speed_reading' ? 'Reading'
    : track !== 'toeic' ? 'English'
    : single === 1 ? 'Practice'
    : single === 5 ? 'Grammar'
    : parts.length && parts.every(p => p <= 4) ? 'Listening'
    : parts.length && parts.every(p => p >= 5) ? 'Reading'
    : 'Review';
  const Icon = symbols[subject];
  if (mini) return <span className="book-mini" data-subject={subject} aria-hidden="true"><Icon size={20} /></span>;

  return (
    <div className="book-volume" data-subject={subject} aria-hidden="true">
      <div><b>{TRACK_META[track].shortLabel}</b>{track === 'toeic' && single && <span>PART 0{single}</span>}</div>
      <strong>{subject}</strong>
      <span className="book-motif">
        {Array.from({ length: 6 }, (_, i) => <i key={i} style={{ width: 84 + i * 5.6 }} />)}
        <Icon size={64} />
      </span>
      <div>FLUENCY COACH<i /></div>
    </div>
  );
}

export function BookStack() {
  return (
    <div className="bank-art" aria-hidden="true">
      <div className="book-stack">
        <i /><i /><i />
        <Sparkles size={26} /><Asterisk size={32} /><Plus size={18} />
        <BookCover track="toeic" parts={[3]} />
        <BookCover track="toeic" parts={[7]} />
        <BookCover track="toeic" parts={[5]} />
      </div>
    </div>
  );
}
