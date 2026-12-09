import assert from 'node:assert/strict';

// Polyfill minimal in-memory localStorage for Node/jiti execution
if (typeof (globalThis as { localStorage?: unknown }).localStorage === 'undefined') {
  const mem = new Map<string, string>();
  (globalThis as { localStorage: Storage }).localStorage = {
    get length() {
      return mem.size;
    },
    clear() {
      mem.clear();
    },
    getItem(k: string) {
      return mem.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(mem.keys())[i] ?? null;
    },
    removeItem(k: string) {
      mem.delete(k);
    },
    setItem(k: string, v: string) {
      mem.set(k, v);
    },
  };
}

import type {
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
} from '../../types/reading';
import {
  auditBookSectionsForRollback,
  ELLIS_ISLAND_CANONICAL_TITLES,
  selectSafeRollbackSectionIds,
} from '../readingSafeRollback';
import {
  demoSafeDeleteReadingSections,
  demoSafeMoveReadingSectionsToNewBook,
  loadDemoSnapshot,
  saveDemoSnapshot,
} from '../../services/demoStore';

const makeSec = (
  id: string,
  bookId: string,
  title: string,
  sortOrder: number,
  markdown: string | null = null
): ReadingSectionRecord => ({
  id,
  book_id: bookId,
  category: 'chapter_check',
  title,
  sort_order: sortOrder,
  is_unlocked: true,
  content_markdown: markdown,
  word_count: markdown ? 120 : 0,
});

const makeSub = (
  id: string,
  studentId: string,
  bookId: string,
  sectionId: string
): ReadingSubmissionRecord => ({
  id,
  student_id: studentId,
  book_id: bookId,
  section_id: sectionId,
  answers: { a1: { '1': true } },
  auto_score: 5,
  auto_total: 5,
  status: 'reviewed',
  time_spent_seconds: 180,
  teacher_feedback: 'Làm tốt lắm Huy!',
  teacher_item_notes: {},
  submitted_at: '2026-12-05T10:00:00Z',
  reviewed_at: '2026-12-05T11:00:00Z',
  updated_at: '2026-12-05T11:00:00Z',
});

// 1. Audit & safe selection protect Huy's submissions unconditionally
const bookId = 'rb-ellis-test';
const canonicalSections: ReadingSectionRecord[] = ELLIS_ISLAND_CANONICAL_TITLES.map(
  (t, idx) => makeSec(`sec-ellis-${idx + 1}`, bookId, t, idx + 1)
);
// Suppose teacher accidentally imported Robin Hood sections onto Ellis Island:
const extraSections: ReadingSectionRecord[] = [
  makeSec('sec-extra-1', bookId, 'Thông tin đầu sách', 15, 'Copyright Oxford...'),
  makeSec('sec-extra-2', bookId, 'Chapter 1', 16, 'Robin Hood lived in Sherwood...'),
  makeSec('sec-extra-3', bookId, 'Robin Hood Chapter 2', 17, 'Little John met Robin...'),
];
const allSections = [...canonicalSections, ...extraSections];

const huySubs: ReadingSubmissionRecord[] = [
  makeSub('sub-huy-1', 'stu-huy', bookId, 'sec-ellis-1'),
  makeSub('sub-huy-2', 'stu-huy', bookId, 'sec-ellis-2'),
];

const audits = auditBookSectionsForRollback(allSections, huySubs, [
  { id: 'stu-huy', name: 'Huy' },
]);

assert.equal(audits[0].isProtected, true);
assert.deepEqual(audits[0].studentNames, ['Huy']);
assert.equal(audits[1].isProtected, true);
assert.equal(audits[2].isProtected, false);

const extraPick = selectSafeRollbackSectionIds(audits, 'ellis_extras');
assert.deepEqual(
  extraPick,
  ['sec-extra-1', 'sec-extra-2', 'sec-extra-3'],
  'Only foreign/duplicate zero-submission sections should be picked'
);

const mdPick = selectSafeRollbackSectionIds(audits, 'with_markdown');
assert.deepEqual(mdPick, ['sec-extra-1', 'sec-extra-2', 'sec-extra-3']);

// Even if a section with Huy's submission had markdown or non-canonical title, it MUST never be picked
const edgeSections = [
  makeSec('sec-protected-md', bookId, 'Foreign But Has Work', 1, 'Some markdown text'),
  makeSec('sec-safe-md', bookId, 'Foreign Empty', 2, 'New import text'),
];
const edgeAudits = auditBookSectionsForRollback(
  edgeSections,
  [makeSub('sub-edge', 'stu-huy', bookId, 'sec-protected-md')],
  [{ id: 'stu-huy', name: 'Huy' }]
);
assert.deepEqual(selectSafeRollbackSectionIds(edgeAudits, 'ellis_extras'), ['sec-safe-md']);
assert.deepEqual(selectSafeRollbackSectionIds(edgeAudits, 'with_markdown'), ['sec-safe-md']);

// 2. Demo Store hard-guard tests for move & delete
const originalSnap = loadDemoSnapshot();
try {
  const ellisBook: ReadingBookRecord = {
    id: bookId,
    title: 'Ellis Island',
    level: 'Graded Reader • A2 / B1',
    description: null,
    cover_url: null,
    status: 'published',
    assigned_student_ids: [],
    created_at: '2026-12-01T00:00:00Z',
  };

  saveDemoSnapshot({
    ...originalSnap,
    readingBooks: [ellisBook],
    readingSections: allSections,
    readingActivities: [],
    readingSubmissions: huySubs,
  });

  // 2a. Move extras (even if someone maliciously passes sec-ellis-1 in candidate list)
  const moveRes = demoSafeMoveReadingSectionsToNewBook(
    bookId,
    ['sec-ellis-1', 'sec-extra-1', 'sec-extra-2'],
    'Robin Hood (Tách ra)'
  );
  assert.equal(moveRes.movedCount, 2);
  assert.equal(moveRes.skippedProtectedCount, 1, 'Must refuse moving section with Huy submission');
  assert.equal(moveRes.newBook.status, 'draft');

  const snapAfterMove = loadDemoSnapshot();
  assert.equal(
    (snapAfterMove.readingSubmissions ?? []).length,
    2,
    "Huy's submissions must remain 100% intact after moving sections"
  );
  assert.equal(
    (snapAfterMove.readingSections ?? []).filter((s) => s.book_id === bookId).length,
    15
  );
  assert.equal(
    (snapAfterMove.readingSections ?? []).filter((s) => s.book_id === moveRes.newBook.id).length,
    2
  );

  // 2b. Delete remaining extra (again passing sec-ellis-2 to verify DB-layer protection)
  const delRes = demoSafeDeleteReadingSections(bookId, [
    'sec-ellis-2',
    'sec-extra-3',
  ]);
  assert.equal(delRes.deletedCount, 1);
  assert.equal(delRes.skippedProtectedCount, 1, 'Must refuse deleting section with Huy submission');
  assert.equal(delRes.remainingCount, 14);

  const snapAfterDel = loadDemoSnapshot();
  const remainingEllis = (snapAfterDel.readingSections ?? [])
    .filter((s) => s.book_id === bookId)
    .sort((a, b) => a.sort_order - b.sort_order);
  assert.equal(remainingEllis.length, 14);
  assert.deepEqual(
    remainingEllis.map((s) => s.sort_order),
    Array.from({ length: 14 }, (_, i) => i + 1),
    'Remaining Ellis Island sections re-normalized to 1..14'
  );
  assert.equal((snapAfterDel.readingSubmissions ?? []).length, 2);
} finally {
  saveDemoSnapshot(originalSnap);
}

console.log('✓ readingSafeRollback.test.ts: All submission-protection & safe rollback tests passed!');
