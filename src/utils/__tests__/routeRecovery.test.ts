import assert from 'node:assert/strict';
import { parseCurrentRoute } from '../routing';

const route = (path: string) => {
  Object.defineProperty(globalThis, 'window', {
    value: { location: new URL(path, 'https://fluencycoach.vercel.app') },
    configurable: true,
  });
  return parseCurrentRoute();
};

try {
  assert.equal(route('/missing-example').portal, 'not_found');
  assert.equal(route('/404').portal, 'not_found');
  for (const path of ['/', '/index.html', '/teacher/', '/login', '/video', 'file:///tmp/demo.html']) {
    assert.equal(route(path).portal, 'teacher', path);
  }
  assert.equal(route('/student?room=video&videoId=video-demo').portal, 'student_hub');
  assert.equal(route('/?portal=student_hub').portal, 'student_hub');
  assert.equal(route('/#/student?bookId=abc').bookId, 'abc');
  assert.equal(route('/exam/CLASS%201').assignmentCode, 'CLASS 1');
  assert.equal(route('/exam/').portal, 'student');
  assert.equal(route('/?exam=CLASS').assignmentCode, 'CLASS');
  assert.equal(route('/#/vocab/pupil').studentId, 'pupil');
} finally {
  Reflect.deleteProperty(globalThis, 'window');
}
