import assert from 'node:assert/strict';
import { dataService } from '../../services/dataService';
import {
  demoDeleteReadingActivity,
  demoUpsertReadingActivity,
  demoUpsertReadingBook,
  demoUpsertReadingSection,
  loadDemoSnapshot,
} from '../../services/demoStore';
import type { MultiSelectPayload } from '../../types/reading';

function setupMemoryStorage(): void {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(idx: number) {
      return Array.from(store.keys())[idx] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, val: string) {
      store.set(key, val);
    },
  };
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: mockStorage },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
  });
}

function testDraftBookSectionActivityEditing(): void {
  setupMemoryStorage();

  // Verify facade exposes activity CRUD methods
  assert.equal(typeof dataService.upsertReadingActivity, 'function');
  assert.equal(typeof dataService.deleteReadingActivity, 'function');

  // 1. Create a Draft book
  const draftBook = demoUpsertReadingBook({
    title: 'Draft Reader 1',
    level: 'A2',
    description: 'Initial desc',
    cover_url: null,
    status: 'draft',
    show_answers_after_submit: true,
    assigned_student_ids: [],
  });
  assert.equal(draftBook.status, 'draft');

  // 2. Edit Draft book metadata
  const editedBook = demoUpsertReadingBook({
    ...draftBook,
    title: 'Draft Reader 1 (Updated)',
    description: 'Updated description',
    show_answers_after_submit: false,
  });
  assert.equal(editedBook.title, 'Draft Reader 1 (Updated)');
  assert.equal(editedBook.show_answers_after_submit, false);

  // 3. Create & edit Section inside Draft book
  const sec = demoUpsertReadingSection({
    book_id: editedBook.id,
    category: 'chapter_check',
    title: 'Chapter 1 Draft',
    sort_order: 1,
    is_unlocked: true,
  });
  const updatedSec = demoUpsertReadingSection({
    ...sec,
    title: 'Chapter 1 (Edited)',
    category: 'vocabulary',
  });
  assert.equal(updatedSec.title, 'Chapter 1 (Edited)');
  assert.equal(updatedSec.category, 'vocabulary');

  // 4. Add & edit Activity inside Draft section (including Multi-Select passage & remediation)
  const act = demoUpsertReadingActivity({
    section_id: updatedSec.id,
    sort_order: 1,
    title: 'Exercise 1',
    instruction: 'Original prompt',
    activity_type: 'multi_select',
    grading_mode: 'auto',
    payload: {
      max_select: 2,
      passage: 'Original passage.',
      items: [
        { id: '1', text: 'Choice A' },
        { id: '2', text: 'Choice B' },
      ],
    },
    answer_key: ['1'],
  });
  assert.equal(act.instruction, 'Original prompt');

  const editedAct = demoUpsertReadingActivity({
    ...act,
    instruction: 'Updated instruction check 2 sentences',
    payload: {
      max_select: 2,
      passage: 'Updated passage text here.',
      items: [
        { id: '1', text: 'Updated Choice A', evidence: 'Updated passage' },
        {
          id: '2',
          text: 'Wrong Choice B',
          correction: 'Fix B',
          evidence: 'Updated passage',
          keywords: ['Updated'],
        },
      ],
    },
  });
  assert.equal(editedAct.instruction, 'Updated instruction check 2 sentences');
  assert.equal(
    (editedAct.payload as MultiSelectPayload).items[1].correction,
    'Fix B'
  );

  // 5. Delete Activity cleans it up cleanly
  demoDeleteReadingActivity(editedAct.id);
  const snap = loadDemoSnapshot();
  assert.equal(
    (snap.readingActivities ?? []).some((a) => a.id === editedAct.id),
    false
  );
}

testDraftBookSectionActivityEditing();
console.log('✓ readingCrudEditor.test.ts passed all assertions');
