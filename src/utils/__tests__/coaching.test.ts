import type { ErrorBankRecord, StudentRecord, StudentTagAttemptRecord, StudentWeaknessPartStat, VocabCardRecord } from '../../types';
import { readAllPages, WorkspaceCache } from '../../services/pagedQuery';
import { practiceLevel, recommendTask, retentionSummary, retests, sevenDayWindow } from '../coaching';
import { buildDailyGuidedSessionPlan, markDailySessionFinished, recordDailySessionItemDone, startDailySession } from '../dailySessionPlanner';
import { buildExamDraftKey, createExamDraftStore, type PersistedExamDraft } from '../examDraftStore';
import type { UnifiedStudentTask } from '../studentUnifiedTasks';
import { buildWeeklyShareCard } from '../weeklyShareCardBuilder';

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error('Expected ' + JSON.stringify(expected) + ', received ' + JSON.stringify(actual));
  }
}

const nowIso = '2026-12-14T09:00:00Z';
const now = Date.parse(nowIso);
const student = { id: 'A', name: 'An', target_score: 700 } as StudentRecord;
const old = Array.from({ length: 3 }, (_, i) => ({
  id: String(i), student_id: 'A', status: 'resolved', part: 5, resolved_at: '2026-09-10T12:00:00Z',
  updated_at: nowIso, primary_tag: 'p5_word_form', question_id: 'old',
} as ErrorBankRecord));
equal(new Date(sevenDayWindow(now)).toISOString(), '2026-12-07T17:00:00.000Z');
for (const reviewed of [false, true]) {
  const card = buildWeeklyShareCard(student, {
    errorBank: old,
    vocabCards: reviewed ? [{ student_id:'A', last_reviewed_at: nowIso, status:'approved' } as VocabCardRecord] : [],
  }, { nowIso });
  equal(card.deltas.resolvedAndMasteredCount, 0);
  equal(card.volume.activeDaysCount, Number(reviewed));
  equal(card.highlights[0].includes('Đã sửa 0 câu'), true);
  equal(card.summaryMessageText.includes(card.highlights[0]), true);
}

const corrected = { ...old[0], resolved_at: '2026-12-09T09:00:00Z' };
const unseen = { tag_id: corrected.primary_tag, student_id: 'A', question_id: 'new',
  is_unseen: true, created_at: '2026-12-12T09:00:00Z', is_correct: true, is_lucky_guess: false, cbt_passed: true } as StudentTagAttemptRecord;
const earlier = { ...unseen, created_at: '2026-12-10T09:00:00Z' };
const invalid = [{...earlier, student_id: 'B'}, {...earlier, question_id: 'old'}, {...earlier, is_unseen:false}];
const evaluate = (...attempts: StudentTagAttemptRecord[]) => retests('A', [corrected], [...invalid, ...attempts], now);
equal(evaluate()[0].outcome, 'waiting');
equal(evaluate(unseen, { ...earlier, is_lucky_guess:true })[0].outcome, 'retry');
equal(evaluate({ ...earlier, cbt_passed:false }, unseen)[0].outcome, 'retry');
equal(retentionSummary(evaluate(unseen)), { passed:1, tested:1, total:1, pending:0, meanDays:3 });
equal(retests('A', [corrected], [{...unseen, created_at:'2026-12-16T09:00:01Z'}], now + 3 * 86400000)[0].outcome, 'missed');
const questionOrder = new Map([['first', { order_index: 1 }], ['new', { order_index: 2 }]]);
const missedFirst = { ...unseen, question_id: 'first', is_correct: false };
for (const attempts of [[unseen, missedFirst], [missedFirst, unseen]]) {
  equal(retests('A', [corrected], attempts, now, -Infinity, questionOrder)[0].outcome, 'retry');
}
const weekly = buildWeeklyShareCard(student, { errorBank: [...old, corrected], studentTagAttempts:[unseen] }, { nowIso });
equal(weekly.deltas.resolvedCount, 1);
equal(weekly.summaryMessageText.includes('Đạt 1/1'), true);

const base = { part:5, correct_count:9, total_answered:10, avg_time_seconds:25, lucky_guess_count:0 } as StudentWeaknessPartStat;
equal(practiceLevel([base]), 'stretch');
equal(practiceLevel([{ ...base, part:7, avg_time_seconds: 85 }]), 'stretch');
equal(practiceLevel([{ ...base, part:7, avg_time_seconds: 86 }]), 'standard');
equal(practiceLevel([{ ...base, avg_time_seconds:46 }]), 'standard');
equal(practiceLevel([{ ...base, lucky_guess_count:3 }]), 'guided');
const tasks = [
  { status: 'not_started', examCode: 'late', dueAt:'2026-12-13T13:00:00Z' },
  { status: 'not_started', examCode: 'fit', estimatedMinutes:5 },
  { status: 'needs_redo', examCode:'redo', dueAt: '2026-12-14T16:59:59Z' },
  { status: 'not_started', examCode:'resume', dueAt: '2026-12-14T17:00:00Z' },
] as UnifiedStudentTask[];
equal(recommendTask(tasks, 5, code => code === 'resume', 5, now).task.examCode, 'resume');
equal(recommendTask(tasks, 5, () => false, 5, now).task.examCode, 'redo');
equal(recommendTask(tasks, 5, () => false, 5, now).due, 1);
equal(recommendTask(tasks.slice(0,2), 5, () => false, 5, now).task.examCode, 'late');

const data = new Map<string,string>();
let full = false;
const localStorage = {
  getItem: (key:string) => data.get(key) ?? null,
  setItem: (key:string, value:string) => { if (full) throw new Error('quota'); data.set(key,value); },
  removeItem: (key:string) => data.delete(key), key:(index:number) => [...data.keys()][index] ?? null,
  get length() { return data.size; },
};
Object.defineProperty(globalThis, 'window', { configurable:true, value:{ localStorage } });
const vocabCards = Array.from({length:16}, (_,i) => ({
  student_id:'A', id: String(i), next_review_at:'2026-12-01', mastery_level:0,
} as VocabCardRecord));
const plan = () => buildDailyGuidedSessionPlan({ studentId:'A', vocabCards, nowMs:now });
equal(buildDailyGuidedSessionPlan({ studentId:'A', vocabCards, budget:5, nowMs:now }).remainingTodayTotal,4);
const start = plan();
equal(start.remainingTodayTotal,10);
startDailySession(start);
vocabCards.reverse();
start.stage1.items.forEach(({card}, i) => {
  recordDailySessionItemDone('A', start.dateKey, { vocabCardId:card.id });
  if (i === 2) equal(plan().remainingTodayTotal, 7);
});
markDailySessionFinished('A', start.dateKey);
equal(plan().remainingTodayTotal,0);
equal(plan().completedTodayTotal,10);
equal(plan().stage1.totalDueCount,6);

async function checkPersistenceAndPages() {
  const draft: PersistedExamDraft = {
    draftKey:buildExamDraftKey('A','EX'), studentId:'A', assignmentCode:'EX', pin:'000000',
    clientAttemptId:'attempt-1', startedAt: nowIso, updatedAt:now, status:'in_progress',
    elapsedTotal:20, remainingSeconds:90,currentIndex:0,answers:{one:'A'},textAnswers:{},
    multiAnswers:{},initialOptions:{},luckyGuesses:{},timeSpentByQ:{},answerChanges:{},
    audioReplays:{},tabSwitchCount:0,timeLogByPart:{},
  };
  const store = createExamDraftStore({ now:() => now });
  full = true;
  const unsaved = await store.markExamDraftPendingSync({ draft });
  equal(unsaved.durable,false);
  equal((await store.loadExamDraft(draft))?.clientAttemptId, draft.clientAttemptId);
  equal(await createExamDraftStore().loadExamDraft(draft), null);
  full = false;
  equal((await store.markExamDraftPendingSync({ draft:unsaved })).durable, true);
  const reopened = createExamDraftStore({ now:() => now + 15 * 86400000 });
  await reopened.pruneExpiredExamDrafts();
  equal((await reopened.loadExamDraft(draft))?.clientAttemptId, draft.clientAttemptId);
  full = true;
  const indexed = createExamDraftStore({ driver:{
    get:async () => draft, getAll: async () => [draft], put:async () => 'indexeddb', delete:async () => {},
  }});
  equal((await indexed.saveExamDraft(draft)).durable,true);

  const rows = Array.from({length:1001}, (_,id) => id);
  const paged = await readAllPages({ range:async (from,to) => ({
    data:rows.slice(from,Math.min(to+1,from+250)), error:null, count:rows.length,
  }) });
  equal(paged.data,rows);
  const failed = await readAllPages({ range:async from => ({
    data: from ? null : [1], count:2, error:from ? 'failed' : null,
  }) });
  equal(failed.data,null);
  equal(failed.error,'failed');
  const cache = new WorkspaceCache();
  let reads = 0;
  const load = () => cache.read('answers', async () => ++reads);
  equal(await Promise.all([load(),load()]),[1,1]);
  cache.invalidate(['reading']);
  equal(await load(),1);
  cache.invalidate(['answers']);
  equal(await load(),2);

  let secReads = 0;
  const loadSecInbox = () => cache.read('reading_sections:inbox', async () => ++secReads);
  equal(await loadSecInbox(), 1);
  equal(await loadSecInbox(), 1);
  cache.invalidate(['reading_sections']);
  equal(await loadSecInbox(), 2);

  cache.invalidate();
  equal(await load(), 3);
  equal(await loadSecInbox(), 3);
}
void checkPersistenceAndPages().then(() => console.log('Coaching, weekly totals, persistence and pagination passed.'));
