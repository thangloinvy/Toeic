import type {
  ReadingActivityRecord, ReadingChapterScope, ReadingSectionRecord,
  ReadingStudentActivityAnswer, ReadingSubmissionRecord,
} from '../../types/reading';
import { isReadingSubmissionCompletedByStudent } from '../../utils/progressStatusHelpers';
import { buildReadingNavigation } from './readingQuestionNavModel';

type Answers = Record<string, ReadingStudentActivityAnswer>;
type Chapter = ReadingSectionRecord;

// Like the true/false reason keys, this is metadata, never an activity or a scored row.
const READ_KEY = '__fc_read_chapter';
export function markChapterRead(answers: Answers, id: string): Answers {
  return { ...answers, [READ_KEY]: { section_id: id } };
}

export function chapterList(sections: Chapter[], bookId: string) {
  return sections.filter(s => s.book_id === bookId && s.category === 'chapter_check')
    .sort((a, b) => a.sort_order - b.sort_order);
}

export function chapterLabel(section: Chapter) {
  const num = section.title.match(/^(?:chapter|chương)\s+(\d+)\b/iu)?.[1];
  return num ? 'Chương ' + num : section.title;
}

function scopeLabel(chapters: Chapter[], mode: ReadingChapterScope['mode']) {
  if (mode === 'book') return 'Toàn sách';
  const labels = chapters.map(chapterLabel);
  const numbers = labels.map(label => Number(label.match(/^Chương (\d+)$/u)?.[1]));
  if (numbers.length > 1 && numbers.every(Number.isFinite)) {
    return 'Chương ' + (numbers.every((n, i) => n === numbers[0] + i)
      ? numbers[0] + '–' + numbers[numbers.length - 1] : numbers.join(', '));
  }
  return labels.join(' · ');
}

export function resolveScope(scope: ReadingChapterScope, chapters: Chapter[], hostId: string) {
  const ids = new Set(Array.isArray(scope.chapter_ids) ? scope.chapter_ids : []);
  const sources = scope.mode === 'book' ? chapters : chapters.filter(s => ids.has(s.id));
  const last = sources[sources.length - 1];
  const host = chapters.find(s => s.id === hostId);
  const valid = Boolean(last && host && host.sort_order >= last.sort_order &&
    typeof scope.require_read === 'boolean' && typeof scope.allow_reread === 'boolean' &&
    (scope.mode === 'book' || (ids.size === sources.length &&
      ((scope.mode === 'single' && ids.size === 1) || (scope.mode === 'multiple' && ids.size >= 2)))));
  return { sources, last, valid };
}

export interface ChapterCheck {
  host: Chapter;
  sources: Chapter[];
  label: string;
  total: number;
  answered: number;
  submitted: boolean;
  allowReread: boolean;
  invalid: boolean;
  missing: Chapter[];
  activities: ReadingActivityRecord[];
}

// A section has one submission. Its activities share prerequisites and the
// most restrictive rereading setting, including on wide screens with all questions visible.
export function chapterPlan(
  sections: Chapter[], activities: ReadingActivityRecord[], bookId: string,
  submissions: Map<string, ReadingSubmissionRecord>, drafts: Record<string, Answers>,
  retries: Record<string, boolean> = {},
) {
  const chapters = chapterList(sections, bookId);
  const read = new Set<string>();
  const byHost = new Map<string, ChapterCheck>();
  const bySource = new Map<string, ChapterCheck[]>();
  const grouped = new Map<string, ReadingActivityRecord[]>();
  for (const a of activities) {
    const group = grouped.get(a.section_id) ?? [];
    group.push(a);
    grouped.set(a.section_id, group);
  }
  for (const c of chapters) {
    const sub = submissions.get(c.id);
    const flag = drafts[c.id]?.[READ_KEY] ?? sub?.answers?.[READ_KEY];
    if (c.is_unlocked && (isReadingSubmissionCompletedByStudent(sub) ||
      (flag && typeof flag === 'object' && 'section_id' in flag && flag.section_id === c.id))) read.add(c.id);
  }
  for (const host of chapters) {
    const acts = grouped.get(host.id) ?? [];
    const scopes = acts.flatMap(a => a.payload?.chapter_scope ? [a.payload.chapter_scope] : []);
    if (!scopes.length) continue;
    const refs = scopes.map(s => resolveScope(s, chapters, host.id));
    const sources = chapters.filter(c => refs.some(r => r.sources.includes(c)));
    const missing = sources.filter(c => refs.some((r, i) => scopes[i].require_read && r.sources.includes(c)) && !read.has(c.id));
    const sub = submissions.get(host.id);
    const submitted = !retries[host.id] && isReadingSubmissionCompletedByStudent(sub);
    const answers = submitted ? sub?.answers : drafts[host.id] ?? sub?.answers;
    const rows = buildReadingNavigation(acts, answers ?? {}).flatMap(g => g.rows);
    const check: ChapterCheck = {
      host, sources, label: scopeLabel(sources, scopes.some(s => s.mode === 'book') ? 'book' : scopes[0].mode),
      total: rows.length, answered: rows.filter(r => r.answered).length, submitted,
      invalid: refs.some(r => !r.valid), missing,
      allowReread: scopes.every(s => s.allow_reread), activities: acts,
    };
    byHost.set(host.id, check);
    for (const source of sources) {
      const linked = bySource.get(source.id) ?? [];
      linked.push(check);
      bySource.set(source.id, linked);
    }
  }
  return { byHost, bySource, read };
}

export type ChapterPlan = ReturnType<typeof chapterPlan>;
