import type { OrderingPayload, ReadingActivityRecord, ReadingSectionRecord, ReadingStudentActivityAnswer, ReadingSubmissionRecord } from '../../types/reading';
import { timelineOrder } from './readingTimelineModel';
import { isReadingSubmissionCompletedByStudent, type ReadingProgressInput } from '../../utils/progressStatusHelpers';

export type BookActivityState = 'locked' | 'read_only' | 'idle' | 'draft' | 'submitted' | 'reviewed';

export interface BookSectionActivityProgress {
  total: number;
  submitted: number;
  draft: number;
  state: BookActivityState;
}

function hasAnswerContent(value: unknown): boolean {
  if (typeof value === 'string') return Boolean(value.trim());
  if (typeof value === 'boolean') return true;
  if (Array.isArray(value)) return value.some(hasAnswerContent);
  if (!value || typeof value !== 'object') return false;
  return Object.values(value).some(hasAnswerContent);
}

export function hasActivityResponse(activity: ReadingActivityRecord, answer: ReadingStudentActivityAnswer): boolean {
  if (activity.activity_type === 'ordering') {
    const ids = (activity.payload as OrderingPayload).items.map(i => i.id);
    return ids.length > 0 && Boolean(timelineOrder(ids, answer));
  }
  if (activity.activity_type === 'short_answer' && answer && typeof answer === 'object' && !Array.isArray(answer)) {
    // Reviewer/rewrite metadata is not evidence of an answered activity.
    const { choice, responses } = answer as { choice?: unknown; responses?: unknown };
    return hasAnswerContent(choice) || hasAnswerContent(responses);
  }
  if (activity.activity_type === 'writing_project' && answer && typeof answer === 'object' && !Array.isArray(answer)) {
    return hasAnswerContent((answer as { text?: unknown }).text);
  }
  return hasAnswerContent(answer);
}

/** Activity progress from submitted response data, not scores, reading position, or UI completion. */
export function buildBookActivityProgress(
  sections: readonly ReadingSectionRecord[],
  activities: readonly ReadingActivityRecord[],
  submissions: ReadonlyMap<string, Pick<ReadingSubmissionRecord, 'status' | 'answers'> & ReadingProgressInput>,
  drafts: Readonly<Record<string, Record<string, ReadingStudentActivityAnswer>>>,
) {
  const bySection = new Map<string, BookSectionActivityProgress>();
  const grouped = new Map<string, Map<string, ReadingActivityRecord>>();
  for (const act of activities) {
    const section = grouped.get(act.section_id) ?? new Map<string, ReadingActivityRecord>();
    section.set(act.id, act);
    grouped.set(act.section_id, section);
  }
  let total = 0;
  let submitted = 0;
  for (const section of sections) {
    if (bySection.has(section.id)) continue;
    const sectionActivities = [...(grouped.get(section.id)?.values() ?? [])];
    const count = sectionActivities.length;
    total += count;
    if (!section.is_unlocked) {
      bySection.set(section.id, { total: count, submitted: 0, draft: 0, state: 'locked' });
      continue;
    }
    if (!count) {
      bySection.set(section.id, { total: 0, submitted: 0, draft: 0, state: 'read_only' });
      continue;
    }
    const sub = submissions.get(section.id);
    const hasSubmitted = isReadingSubmissionCompletedByStudent(sub);
    const sectionDraft = drafts[section.id] ?? (sub?.status === 'in_progress' ? sub.answers : undefined);
    const answered = (responses: Record<string, ReadingStudentActivityAnswer> | undefined) =>
      sectionActivities.filter(act => hasActivityResponse(act, responses?.[act.id])).length;
    const done = hasSubmitted ? answered(sub?.answers) : 0;
    const draft = hasSubmitted ? 0 : answered(sectionDraft);
    submitted += done;
    bySection.set(section.id, {
      total: count, submitted: done, draft,
      state: hasSubmitted ? sub?.status === 'reviewed' ? 'reviewed' : 'submitted'
        : draft ? 'draft' : 'idle',
    });
  }
  return { total, submitted, bySection };
}

export function describeSectionActivityProgress(progress: BookSectionActivityProgress): string {
  switch (progress.state) {
    case 'locked': return 'Chưa mở';
    case 'read_only': return 'Chỉ đọc';
    case 'idle': return `0/${progress.total} · Chưa làm`;
    case 'draft': return `${progress.draft}/${progress.total} · Bản nháp`;
    case 'reviewed': return `${progress.submitted}/${progress.total} · Đã chấm`;
    case 'submitted': return `${progress.submitted}/${progress.total} · Đã nộp`;
  }
}
