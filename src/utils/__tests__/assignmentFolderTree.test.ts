import assert from 'node:assert/strict';
import type { AssignmentFolderRecord } from '../../types';
import {
  canMoveFolderToParent,
  computeFolderMovePatch,
  flattenFolderTree,
  getFolderBreadcrumbTrail,
  getFolderSubtreeIds,
} from '../assignmentFolderTree';

const makeFolder = (
  id: string,
  name: string,
  parentId: string | null = null,
  sortOrder = 1
): AssignmentFolderRecord => ({
  id,
  name,
  parent_id: parentId,
  color: 'blue',
  sort_order: sortOrder,
  created_at: '2026-12-15T00:00:00Z',
});

// 1. Move root folder B inside root folder A -> becomes child of A
const folders1: AssignmentFolderRecord[] = [
  makeFolder('fA', 'Reading', null, 1),
  makeFolder('fB', 'TOEIC Part 5', null, 2),
  makeFolder('fC', 'Existing Child', 'fA', 1),
];

const intoA = computeFolderMovePatch({
  folders: folders1,
  sourceFolderId: 'fB',
  targetFolderId: 'fA',
  zone: 'inside',
});
assert.equal(intoA.ok, true);
if (intoA.ok) {
  assert.equal(intoA.nextParentId, 'fA');
  assert.equal(intoA.movedFolder.parent_id, 'fA');
  assert.equal(intoA.movedFolder.sort_order, 2);
}

// 2. Multi-level (3+ depth) tree flatten, subtree IDs, collapse & breadcrumbs
const deepFolders: AssignmentFolderRecord[] = [
  makeFolder('f1', 'Giai đoạn 1', null, 1),
  makeFolder('f2', 'Tuần 1', 'f1', 1),
  makeFolder('f3', 'Buổi 1', 'f2', 1),
  makeFolder('f4', 'Giai đoạn 2', null, 2),
];

const treeAll = flattenFolderTree(deepFolders);
assert.deepEqual(
  treeAll.visibleNodes.map((n) => [n.folder.id, n.depth, n.hasChildren]),
  [
    ['f1', 0, true],
    ['f2', 1, true],
    ['f3', 2, false],
    ['f4', 0, false],
  ]
);

const treeCollapsed = flattenFolderTree(deepFolders, {
  collapsedIds: new Set(['f1']),
});
assert.deepEqual(
  treeCollapsed.visibleNodes.map((n) => n.folder.id),
  ['f1', 'f4']
);
assert.equal(treeCollapsed.allNodes.length, 4);

assert.deepEqual(
  Array.from(getFolderSubtreeIds(deepFolders, 'f1')).sort(),
  ['f1', 'f2', 'f3']
);
assert.deepEqual(
  getFolderBreadcrumbTrail(deepFolders, 'f3').map((f) => f.name),
  ['Giai đoạn 1', 'Tuần 1', 'Buổi 1']
);

// 3. Cycle & self-drop protection
assert.equal(canMoveFolderToParent(deepFolders, 'f1', 'f1'), false);
assert.equal(canMoveFolderToParent(deepFolders, 'f1', 'f2'), false);
assert.equal(canMoveFolderToParent(deepFolders, 'f1', 'f3'), false);
assert.equal(canMoveFolderToParent(deepFolders, 'f1', 'f4'), true);

const cyclicAttempt = computeFolderMovePatch({
  folders: deepFolders,
  sourceFolderId: 'f1',
  targetFolderId: 'f3',
  zone: 'inside',
});
assert.deepEqual(cyclicAttempt, { ok: false, reason: 'cycle_or_self' });

// 4. Promote child folder back to root (targetFolderId = null)
const promoteRoot = computeFolderMovePatch({
  folders: deepFolders,
  sourceFolderId: 'f3',
  targetFolderId: null,
  zone: 'inside',
});
assert.equal(promoteRoot.ok, true);
if (promoteRoot.ok) {
  assert.equal(promoteRoot.nextParentId, null);
  assert.equal(promoteRoot.movedFolder.parent_id, null);
  assert.equal(promoteRoot.movedFolder.sort_order, 3);
}

// 5. Reorder before/after sibling & cross-level drop
const reorderBefore = computeFolderMovePatch({
  folders: deepFolders,
  sourceFolderId: 'f4',
  targetFolderId: 'f1',
  zone: 'before',
});
assert.equal(reorderBefore.ok, true);
if (reorderBefore.ok) {
  assert.equal(reorderBefore.nextParentId, null);
  const f4Upd = reorderBefore.updates.find((u) => u.id === 'f4');
  const f1Upd = reorderBefore.updates.find((u) => u.id === 'f1');
  assert.equal(f4Upd?.sort_order, 1);
  assert.equal(f1Upd?.sort_order, 2);
}

// 6. Orphan & DB cycle resilience never drops folders
const corruptFolders: AssignmentFolderRecord[] = [
  makeFolder('o1', 'Orphan', 'missing-parent', 1),
  makeFolder('c1', 'Cycle A', 'c2', 2),
  makeFolder('c2', 'Cycle B', 'c1', 3),
];
const resilient = flattenFolderTree(corruptFolders);
assert.equal(resilient.allNodes.length, 3);

console.log('✓ assignmentFolderTree.test.ts: All drag-and-drop, multi-level tree, cycle guard & breadcrumb tests passed!');
