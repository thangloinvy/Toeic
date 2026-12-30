import { getQuestionFeedback, getActivityGeneralNote } from '../../utils/readingFeedbackCodec';
import { isActivityExplicitlyGraded } from '../../utils/pendingGradingAuditor';
import { correctionLines } from './readingCarryOver';
import { hasActivityResponse } from './bookActivityProgress';
import type { ReadingContext } from './readingContexts';
import { needsCorrection, validCorrection } from '../../utils/trueFalse';
import type { TrueFalsePayload } from '../../types/reading';
import {
  getTrueFalseReasonAnswerKey,
  isManualReadingGradingMode,
  type ReadingActivityRecord,
  type ReadingManualEvaluationEntry,
  type ReadingTeacherItemNotesMap,
  type ReadingStudentActivityAnswer,
  type ReadingSubmissionGradingStatus,
  type ReadingSubmissionStatus,
} from '../../types/reading';
import {
  evaluateReadingActivity,
  normalizeClozePassageTokens,
} from '../../utils/readingEngine';
import type { SentenceLink } from './sentenceConnectorModel';

export type ReadingReviewStatus = 'correct' | 'needs_fix' | 'pending' | 'neutral';

type Row = {
  activityId: string;
  itemId: string | null;
  label: string;
  answered: boolean;
  standalone?: boolean;
  reviewStatus?: ReadingReviewStatus;
  unscored?: boolean;
  feedbackKey?: string;
  rewrite?: boolean;
};
export type ReadingNavRow = Row;
export type ReadingPoints = { score: number; total: number };
export type ReadingNavGroup = {
  id: string; label: string; rows: Row[]; points?: ReadingPoints;
  manual?: boolean; evaluation?: ReadingManualEvaluationEntry; generalFeedback?: boolean;
};

export function reviewProgress(group: ReadingNavGroup): string {
  if (group.points) return group.points.score + '/' + group.points.total + ' điểm';
  if (group.rows.some(row => row.reviewStatus === 'needs_fix')) return 'Cần sửa';
  if (group.rows.some(row => row.reviewStatus === 'pending')) return 'Chờ nhận xét';
  if (group.rows.some(row => row.reviewStatus === 'correct')) return 'Đã chấm';
  return group.rows.every(row => row.unscored) ? 'Không tính điểm' : 'Đã nộp';
}

export interface ReadingReviewBreakdown {
  correct: number;
  needsFix: number;
  pending: number;
  autoTotal: number;
  total: number;
}

const isText = (x: unknown) => typeof x === 'string' && x.trim().length > 0;
const record = (x: unknown): Record<string, unknown> =>
  x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {};
const ids = (x: unknown): string[] => Array.isArray(x)
  ? [...new Set(x.flatMap(item => typeof item?.id === 'string' && item.id ? [item.id] : []))]
  : [];

export function buildReadingNavigation(
  activities: readonly ReadingActivityRecord[], answers: Record<string, ReadingStudentActivityAnswer>,
  links?: ReadonlyMap<string, SentenceLink>, contexts?: ReadonlyMap<string, ReadingContext>,
): ReadingNavGroup[] {
  return activities.flatMap((activity, index) => {
    const title = activity.title?.trim();
    const explicit = title?.match(/^([A-Z])([1-9]\d*)?(?:$|\s*[.:)·•–—-]|\s+(?=[A-Z]))/);
    const groupLabel = explicit?.[1] ?? (title || `Hoạt động ${index + 1}`);
    const p = record(activity.payload);
    const answer = answers[activity.id];
    const map = record(answer);
    const make = (itemId: string | null, label: string, answered: boolean, standalone?: boolean): Row =>
      ({ activityId: activity.id, itemId, label, answered, standalone });
    let rows: Row[] = [];
    const perItem = (itemIds: string[], isAnswered: (key: string) => boolean, standalone: boolean) => {
      const nums = itemIds.map(i => i.match(/^(?:[A-Z])?([1-9]\d*)$/)?.[1]);
      const numbered = nums.every(Boolean) && new Set(nums).size === nums.length;
      return itemIds.map((id, i) => {
        const printed = explicit?.[1] && id.match(new RegExp('^' + explicit[1] + '[1-9]\\d*$')) ? id : null;
        const n = numbered ? nums[i] : i + 1;
        const label = explicit
          ? (printed ?? (explicit[2] && itemIds.length === 1 ? explicit[1] + explicit[2] : explicit[1] + n))
          : String(n);
        return make(id, label, isAnswered(id), standalone);
      });
    };
    const activityRow = (done: boolean) => [make(null, explicit?.[0].match(/^[A-Z]\d*/)?.[0] || 'Bài', done)];
    switch (activity.activity_type) {
      case 'multiple_choice': {
        const ctx = contexts?.get(activity.id);
        rows = ctx?.kind === 'speakers'
          ? ctx.items.map((item, i) => make(item.id, String(i + 1), isText(map[item.id]), false))
          : perItem(ids(p.items), id => isText(map[id]), true);
        break;
      }
      case 'inline_choice':
        rows = perItem(ids(p.items), id => isText(map[id]), true);
        break;
      case 'true_false': {
        const corrections = needsCorrection(activity) ? record(answers[getTrueFalseReasonAnswerKey(activity.id)]) : null;
        const statements = new Map((activity.payload as TrueFalsePayload).items.map(item => [item.id, item.text]));
        rows = perItem(ids(p.items), id => typeof map[id] === 'boolean' &&
          (!corrections || map[id] || validCorrection(corrections[id], statements.get(id) ?? '')), true);
        break;
      }
      case 'fill_word_bank': {
        const link = links?.get(activity.id);
        if (link) {
          rows = link.rows.map(row => make(row.blankId, row.leftId, Boolean(row.ending) && isText(map[row.blankId])));
          break;
        }
        const cloze = p.variant === 'cloze_passage';
        const blankIds = cloze && typeof p.passage === 'string' ? normalizeClozePassageTokens(p.passage).blankIds : [];
        rows = perItem(cloze ? blankIds : ids(p.items), id => isText(map[id]), !cloze);
        break;
      }
      case 'short_answer': {
        const context = contexts?.get(activity.id);
        if (context?.kind === 'opinion') {
          return [{ id: activity.id, label: context.title, rows: [make(context.questionId, '3', context.written)] }];
        }
        if (context?.kind === 'pictures') {
          rows = context.images.map(({ id },i) => make(id,String(i+1),isText(record(map.responses)[id]),false));
          break;
        }
        if (record(p.choice_prompt).label) rows.push(make(null, 'Lựa chọn', isText(map.choice)));
        rows.push(...perItem(ids(p.questions), id => {
          const value = record(map.responses)[id];
          const ctx = context;
          if (ctx?.kind !== 'corrections') return isText(value) &&
            !(typeof value === 'string' && /(?:^|\n)___ · /u.test(value));
          if (ctx.pending) return false;
          if (!ctx.statements.length) return true;
          const corrections = correctionLines(String(value ?? ''));
          return corrections ? ctx.statements.every(s => isText(corrections.get(s.number))) : isText(value);
        }, true));
        break;
      }
      case 'matching': {
        const left = ids(p.left_items);
        if (left.length) rows = activityRow(left.every(id => isText(map[id])));
        break;
      }
      case 'ordering':
        rows = activityRow(hasActivityResponse(activity, answer));
        break;
      case 'multi_select':
      case 'text_highlight':
        rows = activityRow(Array.isArray(answer) && answer.length > 0);
        break;
      case 'writing_project':
        rows = activityRow(isText(map.text) && (!Array.isArray(map.fields) || map.fields.every(isText)));
        break;
    }
    return rows.length ? [{ id: activity.id, label: groupLabel, rows }] : [];
  });
}

export function readingNavKey(row: Pick<Row, 'activityId' | 'itemId'>): string {
  return JSON.stringify([row.activityId, row.itemId]);
}

export function nextUnanswered(rows: readonly Row[], current: Row | undefined): Row | undefined {
  const index = current ? rows.findIndex(row => readingNavKey(row) === readingNavKey(current)) : -1;
  return rows.slice(index + 1).find(row => !row.answered) ??
    rows.slice(0, index + 1).find(row => !row.answered);
}

export function attachReadingReviewStatuses(
  groups: readonly ReadingNavGroup[],
  activities: readonly ReadingActivityRecord[],
  answers: Record<string, ReadingStudentActivityAnswer>,
  options: {
    showAnswers: boolean;
    submissionStatus?: ReadingSubmissionStatus;
    submissionGradingStatus?: ReadingSubmissionGradingStatus;
    manualEvaluations?: Record<string, ReadingManualEvaluationEntry>;
    teacherNotes?: ReadingTeacherItemNotesMap;
    redoRequired?: boolean;
  }
): ReadingNavGroup[] {
  const activityById = new Map(activities.map((a) => [a.id, a]));
  // A saved teacher draft may already contain scores and comments. Show only published work.
  const published = options.submissionGradingStatus !== 'pending_review' &&
    (options.submissionStatus === 'reviewed' || options.submissionGradingStatus === 'teacher_graded');
  const notes = published ? options.teacherNotes : undefined;
  const hasGrade = (id: string) => {
    const grade = options.manualEvaluations?.[id];
    return grade?.verdict || grade?.graded_at || grade?.score != null || grade?.comment?.trim()
      || isActivityExplicitlyGraded(notes, id) || getActivityGeneralNote(notes, id).trim();
  };
  const hasSpecificGrades = published && groups.some(g => {
    const activity = activityById.get(g.id);
    if (!activity || !isManualReadingGradingMode(activity.grading_mode)) return false;
    return hasGrade(g.id) || g.rows.some(r => {
      const key = activity.activity_type === 'writing_project' ? 'project' : r.itemId;
      return key && (options.manualEvaluations?.[g.id]?.item_verdicts?.[key] || getQuestionFeedback(notes, g.id, key));
    });
  });

  return groups.map((group) => {
    const activity = activityById.get(group.id);
    if (!activity) return group;

    if (isManualReadingGradingMode(activity.grading_mode)) {
      const evaluation = published ? options.manualEvaluations?.[activity.id] : undefined;
      const generalFeedback = !!(getActivityGeneralNote(notes, activity.id).trim() || evaluation?.comment?.trim());
      const graded = published && (!hasSpecificGrades || hasGrade(group.id));
      const rows = group.rows.map((row): Row => {
        const key = activity.activity_type === 'writing_project' ? 'project' : row.itemId;
        const feedback = key ? getQuestionFeedback(notes, group.id, key) : null;
        const feedbackKey = key && feedback ? key : undefined;
        const rewrite = !!(options.redoRequired && feedback && (feedback.redo_required || feedback.corrected_sentence?.trim()
          || feedback.comment?.trim() || feedback.error_chips?.length));
        const itemVerdict = key && evaluation?.item_verdicts?.[key];
        const verdict = itemVerdict || evaluation?.verdict;
        const reviewStatus = rewrite || verdict === 'needs_revision' || verdict === 'partial'
          ? 'needs_fix' : graded || feedbackKey || itemVerdict ? 'correct' : 'pending';
        return { ...row, feedbackKey, rewrite, reviewStatus };
      });
      return { ...group, rows, manual: true, generalFeedback, evaluation };
    }

    if (activity.grading_mode === 'opinion_only') {
      return { ...group, rows: group.rows.map((r) => ({ ...r, reviewStatus: 'neutral', unscored: true })) };
    }

    if (!options.showAnswers) {
      return { ...group, rows: group.rows.map((r) => ({ ...r, reviewStatus: 'neutral' })) };
    }

    const ev = evaluateReadingActivity(activity, answers[activity.id]);
    if (!ev.hasKey) {
      return { ...group, rows: group.rows.map((r) => ({ ...r, reviewStatus: 'neutral', unscored: true })) };
    }

    return {
      ...group,
      points: { score: ev.score, total: ev.total },
      rows: group.rows.map((row) => {
        if (row.itemId !== null) {
          // Prediction prompts can share a list with keyed questions. A keyed blank is still wrong.
          if (!Object.hasOwn(ev.itemCorrectMap, row.itemId)) {
            return { ...row, reviewStatus: 'neutral', unscored: true };
          }
          return {
            ...row,
            reviewStatus: ev.itemCorrectMap[row.itemId] ? 'correct' : 'needs_fix',
          };
        }
        return {
          ...row,
          reviewStatus: ev.total > 0 && ev.score >= ev.total ? 'correct' : 'needs_fix',
        };
      }),
    };
  });
}

export function computeReadingReviewBreakdown(
  rows: readonly ReadingNavRow[]
): ReadingReviewBreakdown {
  let correct = 0;
  let needsFix = 0;
  let pending = 0;
  for (const row of rows) {
    if (row.reviewStatus === 'correct') correct += 1;
    else if (row.reviewStatus === 'needs_fix') needsFix += 1;
    else if (row.reviewStatus === 'pending') pending += 1;
  }
  return {
    correct,
    needsFix,
    pending,
    autoTotal: correct + needsFix,
    total: rows.length,
  };
}

export function nextNeedsFix(rows: readonly Row[], current: Row | undefined): Row | undefined {
  const index = current ? rows.findIndex(row => readingNavKey(row) === readingNavKey(current)) : -1;
  return rows.slice(index + 1).find(row => row.reviewStatus === 'needs_fix') ??
    rows.slice(0, index + 1).find(row => row.reviewStatus === 'needs_fix');
}
