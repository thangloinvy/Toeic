import assert from 'node:assert/strict';
import type { ReadingActivityRecord } from '../../types/reading';
import { attachReadingReviewStatuses, buildReadingNavigation } from './readingQuestionNavModel';
import { chooseSpeaker, dialogueExercises, dialogueNavigation, nameFor, removeTurn } from './dialogueExerciseModel';

const items = [
  { id: 'x', label: '1', text: 'The bag is too heavy.' },
  { id: 'y', label: '2', text: 'Why?' },
  { id: 'z', label: '3', text: 'Leave the bag here.' },
];
const options = [{ id: 'h', text: 'Hal' }, { id: 'm', text: 'Mercedes' }];
const questions = items.map((l,i) => ({id:'q'+i, prompt:l.text, options})).reverse();
const a: ReadingActivityRecord = {
  id:'a', section_id:'s', sort_order:6, grading_mode:'auto', activity_type:'ordering',
  instruction:'Arrange the conversation. Hal speaks first (number 3).', title:'Activity 4 — Part A',
  payload:{items}, answer_key:['z','y','x'],
};
const b: ReadingActivityRecord = {
  ...a, id:'b', sort_order:7, activity_type:'multiple_choice', title:'Activity 4 — Part B',
  instruction:'Put in the speakers’ names (Hal or Mercedes) for each line.',
  payload:{items:questions}, answer_key:{q0:'h',q1:'m',q2:'h'},
};
const pair = dialogueExercises([a,b], {}, false).get('a')!;
assert.equal(pair.key, undefined);
assert.deepEqual(pair.first, {name:'Hal',label:'3'});
assert.deepEqual(pair.answer, {order:[],names:{}});
const [last, middle, first] = pair.lines;
let draft = chooseSpeaker(pair.answer, first, 'h');
draft = chooseSpeaker(draft, middle, 'h');
draft = chooseSpeaker(draft, middle, 'm');
assert.deepEqual(draft, {order:['z','y'],names:{q2:'h',q1:'m'}});
assert.deepEqual(removeTurn(draft, first), {order:['y'],names:{q1:'m'}});
assert.equal(nameFor(first,draft),'Hal');
assert.equal(dialogueNavigation(buildReadingNavigation([a,b],{}),new Map([['a',pair]]))[0].rows[0].answered,false);
const finished = chooseSpeaker(draft,last,'h');
for (const [order,names,answered,score] of [
  [finished.order,finished.names,true,6],
  [['x','y','z'],finished.names,true,4],
  [finished.order,{q0:'m',q1:'m',q2:'h'},true,5],
  [finished.order,{},false,3],
  [draft.order,finished.names,false,5],
] as const) {
  const answers = {a:[...order],b:{...names}};
  const groups = buildReadingNavigation([a,b],answers);
  for (const showAnswers of [true,false]) {
    const pairs = dialogueExercises([a,b],answers,showAnswers);
    const review = dialogueNavigation(attachReadingReviewStatuses(groups,[a,b],answers,{showAnswers}),pairs);
    assert.equal(review.length,1);
    assert.equal(review[0].rows.length,1);
    assert.equal(review[0].rows[0].answered,answered);
    assert.equal(review[0].points?.score,showAnswers ? score : undefined);
    assert.equal(review[0].rows[0].reviewStatus,!showAnswers ? 'neutral' : score===6 ? 'correct':'needs_fix');
    assert.equal(Boolean(pairs.get('a')?.key),showAnswers);
  }
}
for (const next of [
  {...b,title:'Activity 5'}, {...b,section_id:'other'},
  {...b,payload:{items:questions.slice(1)}},
  {...b,payload:{items:[questions[0],questions[0],questions[1]]}},
  {...b,payload:{items:questions,passage:'Extra text'}},
]) assert.equal(dialogueExercises([a,next],{},false).size,0);
console.log('Combined conversation ordering and speakers use original IDs and one navigation item.');
