import assert from 'node:assert/strict';
import type { ReadingActivityRecord, ReadingStudentActivityAnswer } from '../../types/reading';
import { evaluateReadingActivity } from '../../utils/readingEngine';
import { buildReadingNavigation, attachReadingReviewStatuses } from './readingQuestionNavModel';
import { resolveLinkedQuestionAnswers, linkedAnswerValues, updateLinkedAnswer, linkedActivityPresentation, linkReadingNavigation } from './readingLinkedQuestionAnswers';

const configs = [
  ['ae96cc6a-d8b5-4970-9114-e4176857a767','8076fd0d-a575-4a08-8e79-037cbd73db18','inline_choice',7,'q'],
  ['29a35086-6948-4f24-bad1-12d942a5c573','28f65084-c108-43a6-af10-3afd06149978','fill_word_bank',6,''],
  ['5ed2ca69-8151-4084-b252-6c95a6920eaf','1014ce31-f94b-422a-92ad-6f62ec81f8fc','fill_word_bank',8,''],
] as const;

for (const [choiceId,answerId,type,count,prefix] of configs) {
  const base = {section_id:'s',sort_order:1,title:'Chapter 2 — Part A',instruction:'Choose the correct question word.',grading_mode:'auto' as const};
  const ids = Array.from({length:count},(_,i)=>String(i+1));
  const choice:ReadingActivityRecord = {...base,id:choiceId,activity_type:type,
    payload:type==='inline_choice'?{items:ids.map(id=>({id,template:'{{How|What}} did she do?',options:['How','What'] as [string,string]}))}:
      {variant:'sentence_list',word_bank:['Who','What'],reusable:true,items:ids.map(id=>({id,text:'_____ did she do?'}))},
    answer_key:Object.fromEntries(ids.map(id=>[id,'What']))};
  const response:ReadingActivityRecord = {...base,id:answerId,sort_order:2,title:'Part B',activity_type:'short_answer',grading_mode:'teacher_review',
    payload:{questions:ids.map(id=>({id:prefix+id,prompt:'What did she do?',sample_answer:'Teacher sample'})),reference_note:'Teacher-only explanation'},answer_key:null};
  // The pair must survive reordering but never match unrelated adjacency.
  const activities = [response,choice];
  const link = resolveLinkedQuestionAnswers(activities);
  assert.ok(link);
  assert.equal(resolveLinkedQuestionAnswers([{...response,id:'unrelated'},choice]),null);
  assert.equal(resolveLinkedQuestionAnswers([{...response,section_id:'wrong'},choice]),null);
  assert.equal(resolveLinkedQuestionAnswers([{...response,payload:{questions:[{id:'bad',prompt:'missing'}]}},choice]),null);
  assert.equal(resolveLinkedQuestionAnswers([{...response,payload:{...response.payload,reading_box:{text:'Essential passage'}}},choice]),null);
  const oldAnswer = {responses:{[prefix+'2']:'Existing answer'},redo_rewrites:{[prefix+'3']:'Old rewrite'}};
  const changed = updateLinkedAnswer(link,oldAnswer,'1','My own answer');
  assert.equal(changed.responses?.[prefix+'1'],'My own answer');
  assert.equal(changed.responses?.[prefix+'2'],'Existing answer');
  assert.equal(changed.redo_rewrites?.[prefix+'3'],'Old rewrite');
  assert.equal(oldAnswer.responses[prefix+'1'],undefined);
  assert.equal(linkedAnswerValues(link,changed)['1'],'My own answer');
  assert.deepEqual(updateLinkedAnswer(link,changed,'missing','ignored'),changed);
  assert.equal(linkedActivityPresentation(choice,link).instruction,'Choose the correct question word.\nThen answer each question in the box below it.');
  assert.equal(linkedActivityPresentation(response,link),response);
  const draft:Record<string,ReadingStudentActivityAnswer> = {[choiceId]:{'1':'Wrong','2':'What'},[answerId]:changed};
  const both = buildReadingNavigation([choice,response],draft);
  const linked = linkReadingNavigation(both,link);
  assert.equal(linked.length,1);
  assert.equal(linked[0].rows.length,count);
  assert.equal(linked[0].rows[0].answered,true,'Completion checks presence, not correctness');
  assert.equal(linked[0].rows[1].answered,true);
  assert.equal(linked[0].rows[2].answered,false);
  const missing = linkReadingNavigation(buildReadingNavigation([choice,response],{[choiceId]:{'1':'What'}}),link);
  assert.equal(missing[0].rows[0].answered,false,'Do not count incomplete text response as complete');
  const withoutChoice = linkReadingNavigation(buildReadingNavigation([choice,response],{[answerId]:changed}),link);
  assert.equal(withoutChoice[0].rows[0].answered,false);
  assert.deepEqual(linkReadingNavigation(both,null),both);
  assert.deepEqual(JSON.parse(JSON.stringify(draft)),draft,'Existing submission formats unchanged');
  const ev = evaluateReadingActivity(choice,draft[choiceId]);
  assert.equal(ev.total,count);
  assert.equal(ev.score,1);
  const review = attachReadingReviewStatuses(both,[choice,response],draft,{showAnswers:true,submissionStatus:'submitted',submissionGradingStatus:'pending_review'});
  assert.equal(review.length,2,'Reviews retain separate original activities');
  assert.equal(review.find(g=>g.id===answerId)?.rows[0].reviewStatus,'pending');
}
console.log('All three linked question/answer pairs preserve identity, independent scoring, draft mapping and navigation.');
