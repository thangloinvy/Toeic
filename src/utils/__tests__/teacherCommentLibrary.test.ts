import assert from 'node:assert/strict';
import {
  DEFAULT_TEACHER_COMMENT_TEMPLATES,
  TEACHER_COMMENT_LIBRARY_STORAGE_KEY,
  addCommentTemplate,
  insertCommentTemplateText,
  loadTeacherCommentLibrary,
  removeCommentTemplate,
  saveTeacherCommentLibrary,
  updateCommentTemplate,
} from '../teacherCommentLibrary';

console.log('Running teacherCommentLibrary.test.ts...');

// 1. Exact 5 default templates
assert.equal(DEFAULT_TEACHER_COMMENT_TEMPLATES.length, 5);
assert.deepEqual(
  DEFAULT_TEACHER_COMMENT_TEMPLATES.map((t) => t.text),
  [
    'Thiếu dẫn chứng từ bài đọc.',
    'Cần diễn đạt lại bằng từ của mình.',
    'Chú ý chia thì động từ.',
    'Ý tưởng tốt nhưng cần phát triển thêm.',
    'Câu trả lời chính xác và đầy đủ.',
  ]
);

// 2. Add, dedupe (case-insensitive), update, remove
const initial = loadTeacherCommentLibrary(null);
assert.equal(initial.length, 5);

const added = addCommentTemplate(initial, '  Chú ý giới từ in/on/at.  ', 'Ngữ pháp');
assert.equal(added.length, 6);
assert.equal(added[0].text, 'Chú ý giới từ in/on/at.');
assert.equal(added[0].isDefault, false);

// Duplicate rejected (both custom and default)
assert.equal(addCommentTemplate(added, 'chú ý giới từ in/on/at.').length, 6);
assert.equal(addCommentTemplate(added, 'thiếu dẫn chứng từ bài đọc.').length, 6);
assert.equal(addCommentTemplate(added, '   ').length, 6);

const updated = updateCommentTemplate(added, added[0].id, 'Chú ý giới từ chỉ thời gian.');
assert.equal(updated[0].text, 'Chú ý giới từ chỉ thời gian.');
// Defaults cannot be edited or removed
assert.equal(
  updateCommentTemplate(updated, DEFAULT_TEACHER_COMMENT_TEMPLATES[0].id, 'Ghi đè').find(
    (t) => t.id === DEFAULT_TEACHER_COMMENT_TEMPLATES[0].id
  )?.text,
  'Thiếu dẫn chứng từ bài đọc.'
);
assert.equal(removeCommentTemplate(updated, DEFAULT_TEACHER_COMMENT_TEMPLATES[0].id).length, 6);
assert.equal(removeCommentTemplate(updated, updated[0].id).length, 5);

// 3. Insert helper
assert.equal(insertCommentTemplateText('', 'Chú ý chia thì động từ.'), 'Chú ý chia thì động từ.');
assert.equal(
  insertCommentTemplateText('Ý tốt.', 'Chú ý chia thì động từ.'),
  'Ý tốt.\nChú ý chia thì động từ.'
);
assert.equal(
  insertCommentTemplateText('• Chú ý chia thì động từ.', 'Chú ý chia thì động từ.'),
  '• Chú ý chia thì động từ.'
);

// 4. Storage round-trip and corrupt storage fallback
const mem = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => {
    mem.set(k, v);
  },
};
saveTeacherCommentLibrary(added, mockStorage);
assert.ok(mem.has(TEACHER_COMMENT_LIBRARY_STORAGE_KEY));
const reloaded = loadTeacherCommentLibrary(mockStorage);
assert.equal(reloaded.length, 6);
assert.equal(reloaded[0].text, 'Chú ý giới từ in/on/at.');

mem.set(TEACHER_COMMENT_LIBRARY_STORAGE_KEY, '{broken json');
assert.equal(loadTeacherCommentLibrary(mockStorage).length, 5);

console.log('ALL teacherCommentLibrary TESTS PASSED!');
