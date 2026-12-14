import type { ErrorBankRecord, QuestionRecord, StudentTagAttemptRecord, StudentWeaknessPartStat } from '../types';
import type { UnifiedStudentTask } from './studentUnifiedTasks';
import { evaluateCbtThreshold, getAttemptDateKey } from './transferMasteryEngine';

const DAY = 86400000;
export type StudyBudget = 5 | 10 | 15;
export type Challenge = 'guided' | 'standard' | 'stretch';

export function practiceLevel(stats: readonly StudentWeaknessPartStat[]): Challenge {
  const total = stats.reduce((s,p) => s + p.total_answered, 0);
  if (total < 5) return 'standard';
  const correct = stats.reduce((s,p) => s + p.correct_count, 0);
  const guesses = stats.reduce((s,p) => s + p.lucky_guess_count, 0);
  const slow = stats.some(p => p.total_answered >= 3 && p.part >= 5 &&
    !evaluateCbtThreshold({ part: p.part, is_correct: true, time_spent_seconds: p.avg_time_seconds }).passed);
  if (correct / total < .6 || guesses / total >= .3) return 'guided';
  return correct / total >= .85 && guesses / total < .1 && !slow ? 'stretch' : 'standard';
}

export function recommendTask(tasks: readonly UnifiedStudentTask[], budget: number,
  hasDraft: (code:string) => boolean, weakPart?: number, now = Date.now()) {
  const todo = tasks.filter(t => t.status === 'needs_redo' || t.status === 'not_started');
  const today = getAttemptDateKey(new Date(now).toISOString());
  const due = todo.filter(t => t.dueAt && Number.isFinite(Date.parse(t.dueAt)) && getAttemptDateKey(t.dueAt) === today);
  const resume = todo.find(t => t.examCode && hasDraft(t.examCode));
  const redo = todo.find(t => t.status === 'needs_redo');
  const urgent = todo.filter(t => t.dueAt && Date.parse(t.dueAt) <= now + 86400000)
    .sort((a,b) => Date.parse(a.dueAt!) - Date.parse(b.dueAt!))[0];
  const fits = todo.filter(t => (t.estimatedMinutes ?? t.timeLimitMinutes ?? Infinity) <= budget);
  const targeted = weakPart && fits.find(t => t.assignmentType === 'weakness_drill' &&
    (t.title + ' ' + t.subtitle).toLowerCase().includes('part ' + weakPart));
  const task = resume || redo || urgent || targeted || fits[0] || todo[0];
  const reason = resume ? 'Tiếp tục bài đang làm' : redo ? 'Thầy cô yêu cầu sửa lại' :
    urgent ? urgent.isOverdue ? 'Đã quá hạn' : 'Sắp đến hạn' :
    targeted ? 'Củng cố Part ' + weakPart : fits.length ? 'Phù hợp thời gian của em' : 'Bài tiếp theo';
  return { task, reason, due: due.length, resume: !!resume };
}

export interface Retest {
  tag: string;
  source: ErrorBankRecord;
  corrected: number;
  deadline: number;
  attempt?: StudentTagAttemptRecord;
  outcome: 'passed' | 'retry' | 'waiting' | 'missed';
}

// Latest dated correction per skill. Only the first different, unseen question
// in the following seven days counts, even if a later attempt is correct.
export function retests(studentId:string, errors:readonly ErrorBankRecord[],
  attempts: readonly StudentTagAttemptRecord[], now = Date.now(), since = -Infinity,
  questions?: ReadonlyMap<string, Pick<QuestionRecord, 'order_index'>>): Retest[] {
  const latest = new Map<string,Retest>();
  for (const source of errors) {
    // Behavior flags do not correspond to skill attempts in the grading RPC.
    const tag = [source.primary_tag, ...(source.error_tags ?? [])].find(t => t && !t.startsWith('beh_'));
    const corrected = Date.parse(source.resolved_at ?? '');
    if (source.student_id !== studentId || !tag || !Number.isFinite(corrected) ||
        corrected > now || corrected < since || (latest.get(tag)?.corrected ?? -Infinity) >= corrected) continue;
    const deadline = corrected + 7 * DAY;
    latest.set(tag,{tag,source,corrected,deadline,outcome: now > deadline ? 'missed' : 'waiting'});
  }
  for (const attempt of attempts) {
    const check = latest.get(attempt.tag_id);
    const ts = Date.parse(attempt.created_at);
    if (!check || attempt.student_id !== studentId || !attempt.is_unseen || !attempt.question_id ||
      attempt.question_id === check.source.question_id || !Number.isFinite(ts) ||
      ts <= check.corrected || ts > Math.min(now,check.deadline)) continue;
    if (check.attempt) {
      const firstTime = Date.parse(check.attempt.created_at);
      if (firstTime < ts) continue;
      if (firstTime === ts) {
        // A submission commits all its answers at once. Resolve ties by item
        // order, never by score or the database's physical row order.
        const firstOrder = questions?.get(check.attempt.question_id ?? '')?.order_index ?? Infinity;
        const order = questions?.get(attempt.question_id)?.order_index ?? Infinity;
        if (order > firstOrder || (order === firstOrder && attempt.id >= check.attempt.id)) continue;
      }
    }
    check.attempt = attempt;
    check.outcome = attempt.is_correct && !attempt.is_lucky_guess && attempt.cbt_passed ? 'passed' : 'retry';
  }
  return [...latest.values()].sort((a,b) => a.deadline-b.deadline);
}

export function retentionSummary(rows:readonly Retest[]) {
  const tested = rows.filter(r => r.attempt);
  const passed = tested.filter(r => r.outcome === 'passed').length;
  const days = tested.reduce((s,r)=>s+(Date.parse(r.attempt!.created_at)-r.corrected)/DAY,0);
  return { passed, tested:tested.length, total:rows.length, pending:rows.length-tested.length,
    meanDays: tested.length ? Math.round(10*days/tested.length)/10 : null };
}

export function sevenDayWindow(now: number) {
  return Date.parse(getAttemptDateKey(new Date(now).toISOString())+'T00:00:00+07:00') - 6*DAY;
}
