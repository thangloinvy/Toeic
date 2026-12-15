import assert from 'node:assert/strict';
import {
  clearVideoWorksheetDrafts, preferredVideoWorksheetRevision,
  readVideoWorksheetDraft, storeVideoWorksheetDraft,
} from '../studentVideoWorksheetDraft';

const cache = new Map<string, string>();
Object.defineProperty(globalThis, 'sessionStorage', { value: {
  getItem: (key: string) => cache.get(key) ?? null,
  setItem: (key: string, value: string) => cache.set(key, value),
  removeItem: (key: string) => cache.delete(key),
} });
const key = 'toeic:student-video-draft:student:worksheet';
const questions = ['What happened?', 'Why?'];
const answers = ['First answer', 'Second answer'];
cache.set(key, JSON.stringify({ time: Date.now(), questions, answers }));
assert.equal(preferredVideoWorksheetRevision('student', 'worksheet'), 1);
assert.equal(preferredVideoWorksheetRevision('another', 'worksheet'), undefined);
assert.equal(readVideoWorksheetDraft('student', 'worksheet', questions, 2), null);
assert.deepEqual(readVideoWorksheetDraft('student', 'worksheet', questions, 1), answers);
assert.equal(storeVideoWorksheetDraft('student', 'worksheet', questions, answers, 3), true);
assert.equal(preferredVideoWorksheetRevision('student', 'worksheet'), 3);
assert.deepEqual(readVideoWorksheetDraft('student', 'worksheet', questions, 3), answers);
assert.equal(readVideoWorksheetDraft('student', 'worksheet', [...questions].reverse(), 3), null);
assert.equal(preferredVideoWorksheetRevision('student', 'worksheet'), 3);
clearVideoWorksheetDrafts('student', 'worksheet');
assert.equal(preferredVideoWorksheetRevision('student', 'worksheet'), undefined);
