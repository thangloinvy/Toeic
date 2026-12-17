import assert from 'node:assert/strict';
import { getBeforeReadingPassage } from './beforeReadingPassage';

assert.equal(getBeforeReadingPassage({ activity_type:'short_answer',payload:{questions:[{id:'1',prompt:'Read this question'}]} }), undefined);
assert.deepEqual(getBeforeReadingPassage({activity_type:'short_answer',payload:{reading_box:{title:' Source ',text:'Main text\n\nBack cover'}}}), {title:'Source',text:'Main text\n\nBack cover'});
assert.deepEqual(getBeforeReadingPassage({activity_type:'inline_choice',payload:{items:[],passage:'Original passage'}}), {text:'Original passage'});
assert.equal(getBeforeReadingPassage({activity_type:'inline_choice',payload:{items:[{id:'q',template:'This {{is|was}} a question',options:['is','was']}]}}), undefined);
assert.equal(getBeforeReadingPassage({activity_type:'multiple_choice',payload:{items:[],passage:'Here is {{blank}}.'}}), undefined);

const lead = 'Read the story introduction and back cover. Then pick the correct word or phrase in each sentence.';
const carol = {activity_type:'inline_choice' as const,title:'2. Read the story introduction and back cover',
  instruction: `${lead}\r\n\r\nOriginal text.\r\n\r\nBack cover.\r\n`,payload:{items:[]}};
assert.deepEqual(getBeforeReadingPassage(carol),{instruction:lead,text:'Original text.\r\n\r\nBack cover.\r\n'});
assert.equal(getBeforeReadingPassage({...carol,title:'3. Christmas in Britain'}),undefined);
assert.equal(getBeforeReadingPassage({...carol,instruction:'Read the story then choose.\n\nSomething generic.'}),undefined);
assert.deepEqual(getBeforeReadingPassage({...carol,instruction:`${lead}\nOriginal text.`}),{instruction:lead,text:'Original text.'});
