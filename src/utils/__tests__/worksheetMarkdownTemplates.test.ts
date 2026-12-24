import assert from 'node:assert/strict';
import { parseReadingBulkInput } from '../readingBulkParser';
import {
  WORKSHEET_MARKDOWN_TEMPLATES,
  buildParsedDraftDiagnostics,
} from '../worksheetMarkdownTemplates';

console.log('Running worksheetMarkdownTemplates.test.ts...');

// 1. Exact user-requested syntax parses with 100% precision!
const userExample = `## Exercise 1
[type: true_false]

1. Money is important. (T)
2. Money grows on trees. (F)

## Exercise 2
[type: multiple_choice]

1. Where do you save money?
A. Bank
B. Cinema
C. Park
Answer: A`;

const parsed = parseReadingBulkInput(userExample, { contentKind: 'worksheet' });
assert.equal(parsed.sections.length, 2);

const ex1 = parsed.sections[0].activities[0];
assert.equal(ex1.activity_type, 'true_false');
assert.ok(!ex1.instruction.includes('[type:'), 'Must strip [type:] directive from instruction');
assert.deepEqual(ex1.answer_key, { '1': true, '2': false });

const ex2 = parsed.sections[1].activities[0];
assert.equal(ex2.activity_type, 'multiple_choice');
assert.ok(!ex2.instruction.includes('[type:'), 'Must strip [type:] directive from instruction');
assert.deepEqual(ex2.answer_key, { '1': 'a' });

// 2. Diagnostics accurately report types, question counts, answer counts, and missing warnings
const diag = buildParsedDraftDiagnostics(parsed);
assert.equal(diag.totalSections, 2);
assert.equal(diag.totalActivities, 2);
assert.equal(diag.totalQuestions, 3);
assert.equal(diag.totalAnswers, 3);
assert.equal(diag.totalMissingAnswers, 0);

// 3. Smart True/False aliases: True/False, T/F, Đúng/Sai, inline (Đúng)/(Sai), no heading needed
const vnTf = parseReadingBulkInput(
  `## Đúng/Sai\n1. Trời hôm nay nắng. (Đúng)\n2. Cá biết bay. (Sai)`,
  { contentKind: 'worksheet' }
);
assert.equal(vnTf.sections[0].activities[0].activity_type, 'true_false');
assert.deepEqual(vnTf.sections[0].activities[0].answer_key, { '1': true, '2': false });

const tfSlash = parseReadingBulkInput(
  `## T/F\n1. Water boils at 100C. (T)\n2. Ice is hot.`,
  { contentKind: 'worksheet' }
);
assert.equal(tfSlash.sections[0].activities[0].activity_type, 'true_false');
const tfDiag = buildParsedDraftDiagnostics(tfSlash);
assert.equal(tfDiag.totalMissingAnswers, 1);
assert.ok(tfDiag.activities[0].warnings.length >= 1);

const implicitTf = parseReadingBulkInput(
  `1. Cats are animals. (T)\n2. Dogs can drive cars. (F)`,
  { contentKind: 'worksheet' }
);
assert.equal(implicitTf.sections[0].title, 'Part 1');
assert.equal(implicitTf.sections[0].activities[0].activity_type, 'true_false');
assert.deepEqual(implicitTf.sections[0].activities[0].answer_key, { '1': true, '2': false });

// 4. Every template in the Markdown library parses cleanly into its declared type
for (const tpl of WORKSHEET_MARKDOWN_TEMPLATES) {
  const res = parseReadingBulkInput(tpl.snippet, { contentKind: 'worksheet' });
  assert.ok(res.sections.length >= 1, `Template ${tpl.id} must produce a section`);
  const act = res.sections[0].activities[0];
  assert.ok(act, `Template ${tpl.id} must produce an activity`);
  assert.equal(
    act.activity_type,
    tpl.type,
    `Template ${tpl.id} expected type ${tpl.type} but got ${act.activity_type}`
  );
  console.log(`  ✓ ${tpl.id} -> ${act.activity_type} (key: ${JSON.stringify(act.answer_key)})`);
}

console.log('✓ All worksheetMarkdownTemplates tests passed!');
