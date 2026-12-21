import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { StudentQuestionPayload } from '../../types';
import {
  buildExamIndexSummary,
  formatExamPartLabel,
} from '../../components/exam/examIndexModel';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

function makeQuestion(
  id: string,
  part: StudentQuestionPayload['part'],
  order: number
): StudentQuestionPayload {
  return {
    id,
    assignment_id: 'assign-test',
    part,
    order_index: order,
    source_label: `Q${order}`,
    question_text: `Question ${order}`,
    options: { A: 'a', B: 'b', C: 'c', D: 'd' },
  };
}

function testMultiPartGroupingAndFiltering(): void {
  const questions: StudentQuestionPayload[] = [
    makeQuestion('q1', 1, 1),
    makeQuestion('q2', 2, 2),
    makeQuestion('q3', 3, 3),
    makeQuestion('q4', 4, 4),
    makeQuestion('q5', 5, 5),
    makeQuestion('q6', 5, 6),
    makeQuestion('q7', 6, 7),
    makeQuestion('q8', 7, 8),
  ];

  const answeredIds = new Set(['q1', 'q5']);
  const flags: Record<string, boolean> = { q1: true, q7: true };
  const isDone = (q: StudentQuestionPayload) => answeredIds.has(q.id);

  // All filter
  const all = buildExamIndexSummary(questions, {
    current: 0,
    flags,
    isDone,
    filter: 'all',
    track: 'toeic',
  });
  assert.deepEqual(
    all.partGroups.map((g) => g.part),
    [1, 2, 3, 4, 5, 6, 7]
  );
  assert.equal(all.partGroups[0].label, 'Part 1 · Mô tả tranh');
  assert.equal(all.partGroups[0].sectionKind, 'listening');
  assert.equal(all.partGroups[4].label, 'Part 5 · Hoàn thành câu');
  assert.equal(all.partGroups[4].sectionKind, 'reading');
  assert.equal(all.partGroups[4].totalCount, 2);
  assert.equal(all.partGroups[4].answeredCount, 1);
  assert.equal(all.partGroups[4].unansweredCount, 1);
  assert.equal(all.partGroups[6].label, 'Part 7 · Đọc hiểu');
  assert.deepEqual(all.counts, { total: 8, answered: 2, unanswered: 6, flagged: 2 });

  // Unanswered filter omits Part 1 (answered) while preserving Part 5 true totals
  const unanswered = buildExamIndexSummary(questions, {
    current: 0,
    flags,
    isDone,
    filter: 'unanswered',
    track: 'toeic',
  });
  assert.deepEqual(
    unanswered.filteredPartGroups.map((g) => g.part),
    [2, 3, 4, 5, 6, 7]
  );
  const p5 = unanswered.filteredPartGroups.find((g) => g.part === 5)!;
  assert.equal(p5.items.length, 1);
  assert.equal(p5.items[0].question.id, 'q6');
  assert.equal(p5.totalCount, 2);
  assert.equal(p5.answeredCount, 1);

  // Flagged filter shows only Part 1 (q1) and Part 6 (q7)
  const flagged = buildExamIndexSummary(questions, {
    current: 0,
    flags,
    isDone,
    filter: 'flagged',
    track: 'toeic',
  });
  assert.deepEqual(
    flagged.filteredPartGroups.map((g) => g.part),
    [1, 6]
  );
  assert.deepEqual(
    flagged.filteredItems.map((i) => i.question.id),
    ['q1', 'q7']
  );

  // Non-TOEIC fallback labels
  assert.deepEqual(formatExamPartLabel(1, 'ielts'), {
    label: 'Part 1',
    shortLabel: 'Part 1',
    sectionKind: 'general',
  });
}

function testExamPortalSourceGuards(): void {
  const portal = read('src/components/student/StudentExamPortal.tsx');
  const toolsStart = portal.indexOf('id="exam-tools"');
  assert.ok(toolsStart >= 0, 'Missing #exam-tools panel');
  const toolsEnd = portal.indexOf('</div>', toolsStart);
  const toolsSlice = portal.slice(toolsStart, toolsEnd);

  const fontControlMatches = toolsSlice.match(/<StudentFontScaleControl\b/g) ?? [];
  assert.equal(
    fontControlMatches.length,
    1,
    `Expected exactly 1 StudentFontScaleControl in #exam-tools, found ${fontControlMatches.length}`
  );
  assert.ok(
    !toolsSlice.includes('stepperOnly'),
    '#exam-tools must not render duplicate stepperOnly StudentFontScaleControl'
  );
  assert.ok(
    portal.includes('data-testid="exam-topbar-part"'),
    'Top bar must render current Part badge unconditionally'
  );
  assert.ok(
    !portal.includes('className="exercise-title"'),
    'Large .exercise-title block must be removed in active exam mode'
  );
  assert.ok(
    !portal.includes('readingArt'),
    'Decorative readingArt illustration must be removed in active exam mode'
  );
}

testMultiPartGroupingAndFiltering();
testExamPortalSourceGuards();
console.log('examIndexModel.test.ts passed');
