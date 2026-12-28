import assert from 'node:assert/strict';
import type { ReadingActivityRecord } from '../../types/reading';
import { buildReadingContexts } from './readingContexts';
import { resolveQuestionPairs } from './readingLinkedQuestionAnswers';
import { buildReadingNavigation } from './readingQuestionNavModel';
import { wordLimits } from './sentenceConnectorModel';

const row = (id: string, activity_type: ReadingActivityRecord['activity_type'], instruction: string,
  payload: ReadingActivityRecord['payload']): ReadingActivityRecord => ({
  id, activity_type, instruction, payload, section_id: 'chapter', sort_order: 1,
  grading_mode: activity_type === 'short_answer' ? 'manual' : 'auto', answer_key: null,
});
const match = row('a','matching','Join the parts of sentences.', {
  left_items: [{id:'l1', text:'Mia went home . . .'}],right_items:[{id:'r1',text:'___ it was late.'}],
});
const bank = row('b','fill_word_bank','Join the halves.', {
  variant:'sentence_list', items:[{id:'gap', text:'___ it was late.'}], word_bank:['because'], reusable:true,
});
const order = row('c','ordering','Order the sentences.', {items:[{id:'first',text:'Mia went home'}]});
const sentence = buildReadingContexts([match,bank,order],{a:{l1:'r1'},b:{gap:'because'}}).get('c');
assert.ok(sentence?.kind === 'sentences');
assert.deepEqual(sentence.items,[{id:'first',text:'Mia went home because it was late.'}]);
const empty = buildReadingContexts([match,bank,order],{b:{gap:'because'}}).get('c');
assert.ok(empty?.kind === 'sentences' && empty.missing === 1 && empty.items[0].text === 'Mia went home ___');
const lines = row('lines','ordering','Order the dialogue.',{items:[{id:'a',text:'First?'},{id:'b',text:'Second?'}]});
const options = ['Who','Where','Why'].map(text => ({ id:text[0]+text.slice(-1),text }));
const roles = row('roles','multiple_choice','Choose the speakers.',{items:[
  {id:'r1',prompt:'First?',options}, {id:'r2',prompt:'Second?',options},
]});
const ctx = buildReadingContexts([lines,roles],{lines:['b','a']});
const speakers = ctx.get('roles');
assert.ok(speakers?.kind === 'speakers' && speakers.items[0].id === 'r2');
assert.deepEqual(buildReadingNavigation([roles],{roles:{r2:'a'}},undefined,ctx)[0].rows.map(r=>[r.itemId,r.answered]),
  [['r2',true],['r1',false]]);
assert.equal(buildReadingContexts([lines,{...roles,section_id:'other'}],{}).size,0);
const ask = row('ask','multiple_choice','Choose the question word.',{items:[{id:'a',prompt:'___ did she go?',options}]});
const answer = row('answer','short_answer','Answer.',{questions:[{id:'q',prompt:'Where did she go?'}]});
assert.deepEqual(resolveQuestionPairs([ask,answer]).get('ask')?.responseIdByChoiceId,{a:'q'});
const tf = row('tf','true_false','True or false?',{items:[{id:'x',text:'One'},{id:'y',text:'Two'}]});
const correct = {...answer,instruction:'Rewrite the false sentences.'};
const selected = buildReadingContexts([tf,correct],{tf:{x:true,y:false}});
const correction = selected.get('answer');
assert.ok(correction?.kind === 'corrections' && correction.statements[0].number === 2);
assert.equal(buildReadingNavigation([correct],{answer:{responses:{q:'1. Old'}}},undefined,selected)[0].rows[0].answered,false);
assert.deepEqual(wordLimits({variant:'cloze_passage',word_bank:['so','but'],reusable:true,blank_ids:['1','2','3']},
  'Use each occurrence once: so / so / but.').map(o=>o.limit),[2,1]);
