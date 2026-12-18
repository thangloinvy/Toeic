import assert from 'node:assert/strict';
import { getReadingJourney, type JourneySection } from './readingJourneyModel';

const section = (id:string, sort_order:number, is_unlocked = true): JourneySection =>
  ({id,title:id,sort_order,is_unlocked,category:'chapter_check'});
const introduction = section('Before Reading',0);
const next = section('Chapter 1',1);
const predictions = section('Predictions',2,false);
const ending = section('Chapter 5',3);
const book = [ending,predictions,introduction,next];
assert.deepEqual(getReadingJourney(book,introduction.id),{current:introduction,next,preview:[predictions,ending],remaining:0});
assert.equal(getReadingJourney(book,next.id)?.next?.id,predictions.id);
assert.equal(getReadingJourney(book,next.id)?.next?.is_unlocked,false);
assert.equal(getReadingJourney(book,ending.id)?.next,undefined);
assert.equal(getReadingJourney(book,'unknown'),undefined);
