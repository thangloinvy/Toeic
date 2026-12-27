import { resolveListeningScript } from './listeningScriptParser';
import assert from 'node:assert/strict';
import { currentListeningCue, listeningText, parseListeningCues } from './listeningCues';

const raw = '[0:01.250] W: Hello!\r\n[00:03,5] M: Good day.\n\n[01:04] Goodbye.';
const cues = parseListeningCues(raw);
assert.deepEqual(cues.map(c => c.start), [1.25, 3.5, 64]);
assert.equal(listeningText(raw), 'W: Hello!\nM: Good day.\nGoodbye.');
for (const script of ['[A] Example', '[01:60] invalid', '[00:03] one\n[00:03] two',
  '[00:01] hello\nuntimed', '[00:00]  ', '[0:05] later\n[0:02] earlier']) {
  assert.deepEqual(parseListeningCues(script), []);
  assert.equal(listeningText(script), script);
}
assert.equal(currentListeningCue(cues, 0, 70), -1);
assert.equal(currentListeningCue(cues, 1.25, 70), 0);
assert.equal(currentListeningCue(cues, 3.5, 70), 1);
assert.equal(currentListeningCue(cues, 67, 70), 2);
assert.equal(currentListeningCue(cues, 70, 70), -1);

assert.equal(resolveListeningScript({ part: 3, audio_script: raw }).script, listeningText(raw));
assert.equal(resolveListeningScript({ part: 4, group_id: 'g' },
  [{ part: 4, group_id: 'g', audio_script: raw }]).script, listeningText(raw));
