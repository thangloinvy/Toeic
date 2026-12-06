import {
  extractCleanPedagogicalExplanation,
  parsePart1Script,
  parsePart2Script,
  resolveListeningScript,
  splitPipeTeacherNote,
} from '../listeningScriptParser';
import { analyzeListeningError } from '../listeningErrorAnalyzer';
import {
  getPartTagGroups,
  getTagsForPart,
  normalizeAndMigrateLegacyTags,
} from '../../constants/errorTaxonomy';

const assert = {
  equal<T>(actual: T, expected: T, message?: string) {
    if (actual !== expected) {
      throw new Error(
        message ||
          `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
      );
    }
  },
  ok(condition: unknown, message?: string) {
    if (!condition) {
      throw new Error(message || 'Expected truthy assertion value');
    }
  },
};

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

const EXACT_USER_SAMPLE = [
  'Would you like to sign up for the company retreat?',
  "(A) Sure, I'll write my name down.",
  '(B) Twenty people, maximum.',
  '(C) Can I replace the sign?',
  "→ (A) Sure, I'll write my name down. | Bẫy (C) lặp từ 'sign'.",
].join('\n');

runTest('1. Exact user sample with arrow footer & (C) inside Vietnamese note', () => {
  const parsed = parsePart2Script(EXACT_USER_SAMPLE);

  assert.equal(
    parsed.promptText,
    'Would you like to sign up for the company retreat?'
  );
  assert.equal(parsed.responses.A, "Sure, I'll write my name down.");
  assert.equal(parsed.responses.B, 'Twenty people, maximum.');
  assert.equal(parsed.responses.C, 'Can I replace the sign?');
  assert.equal(parsed.scriptCompleteness, 'full');

  // MUST NOT leak `→` into (C) or `↳ Bẫy` under (A)
  assert.equal(parsed.responses.C?.includes('→'), false);
  assert.equal(parsed.optionNotes?.A, undefined);
  assert.equal(parsed.optionNotes?.B, undefined);
  assert.equal(parsed.optionNotes?.C, "Bẫy (C) lặp từ 'sign'.");
  assert.equal(parsed.generalNote, "Bẫy (C) lặp từ 'sign'.");
  assert.equal(parsed.scriptTeacherNote, "Bẫy (C) lặp từ 'sign'.");
});

runTest('2. Inline concatenated arrow `(C) ... → (A) ... | Bẫy (C)...`', () => {
  const inlineArrowSample = [
    'Would you like to sign up for the company retreat?',
    "(A) Sure, I'll write my name down.",
    '(B) Twenty people, maximum.',
    "(C) Can I replace the sign? → (A) Sure, I'll write my name down. | Bẫy (C) lặp từ 'sign'.",
  ].join('\n');

  const parsed = parsePart2Script(inlineArrowSample);
  assert.equal(parsed.responses.C, 'Can I replace the sign?');
  assert.equal(parsed.responses.A, "Sure, I'll write my name down.");
  assert.equal(parsed.optionNotes?.A, undefined);
  assert.equal(parsed.optionNotes?.C, "Bẫy (C) lặp từ 'sign'.");
  assert.equal(parsed.scriptTeacherNote, "Bẫy (C) lặp từ 'sign'.");
});

runTest('3. Single-line script with commentary note after pipe', () => {
  const oneLine =
    "Would you like coffee or tea? (A) Yes, please. (B) The tea is hot. (C) I'm trying to avoid sugar. | Câu hỏi lựa chọn trả lời gián tiếp từ chối cả hai.";
  const parsed = parsePart2Script(oneLine);

  assert.equal(parsed.promptText, 'Would you like coffee or tea?');
  assert.equal(parsed.promptType, 'choice');
  assert.equal(parsed.responses.A, 'Yes, please.');
  assert.equal(parsed.responses.B, 'The tea is hot.');
  assert.equal(parsed.responses.C, "I'm trying to avoid sugar.");
  assert.equal(
    parsed.scriptTeacherNote,
    'Câu hỏi lựa chọn trả lời gián tiếp từ chối cả hai.'
  );
  assert.equal(parsed.scriptCompleteness, 'full');
});

runTest('4. Protect (A)(B)(C) mentions inside Vietnamese notes after | and //', () => {
  const noteWithRefs =
    "(C) Can I replace the sign? // Loại (A) nếu nhầm sang yêu cầu, Bẫy (C) lặp từ 'sign', tránh (B).";
  const split = splitPipeTeacherNote(noteWithRefs);
  assert.equal(split.englishText, '(C) Can I replace the sign?');
  assert.equal(
    split.teacherNote,
    "Loại (A) nếu nhầm sang yêu cầu, Bẫy (C) lặp từ 'sign', tránh (B)."
  );

  // Preserve URL slashes intact
  const urlLine = 'Listen at https://cdn.example.com/audio.mp3 | Bẫy (C) đồng âm';
  const splitUrl = splitPipeTeacherNote(urlLine);
  assert.equal(splitUrl.englishText, 'Listen at https://cdn.example.com/audio.mp3');
  assert.equal(splitUrl.teacherNote, 'Bẫy (C) đồng âm');
});

runTest('5. Deduplicate raw `Script: ...` inside Giải thích / Ghi chú box', () => {
  const rawExp = `Script: ${EXACT_USER_SAMPLE}`;
  const parsedPart2 = parsePart2Script(EXACT_USER_SAMPLE);
  const cleaned = extractCleanPedagogicalExplanation({
    explanation: rawExp,
    resolvedScript: EXACT_USER_SAMPLE,
    part: 2,
    parsedPart2,
  });

  assert.equal(cleaned, "Bẫy (C) lặp từ 'sign'.");
  assert.equal(cleaned.includes('Would you like to sign up'), false);
  assert.equal(cleaned.includes('(A) Bẫy'), false);
});

runTest('6. Phrasal Verb vs Noun Echo Trap (`sign up` vs `the sign`) + Remediation Tip when sel=C', () => {
  const diag = analyzeListeningError({
    part: 2,
    audio_script: EXACT_USER_SAMPLE,
    correct_option: 'A',
    selected_option: 'C',
  });

  assert.equal(diag.primary_tag, 'p2_key_vocab_phrasal');
  assert.ok(
    diag.error_tags.includes('trap_lexical_echo'),
    `Expected trap_lexical_echo in error_tags, got ${JSON.stringify(diag.error_tags)}`
  );
  assert.equal(diag.diagnostic_evidence.script_mode, 'full');
  assert.equal(diag.diagnostic_evidence.selected_option, 'C');
  assert.equal(diag.diagnostic_evidence.correct_option, 'A');

  const spans = diag.diagnostic_evidence.script_highlights;
  assert.ok(
    spans.some((s) => s.turnIndex === 'Q' && s.quote.toLowerCase() === 'sign up' && s.kind === 'trap'),
    'Expected full phrasal verb "sign up" highlighted on Q'
  );
  assert.ok(
    spans.some((s) => s.turnIndex === 'C' && s.quote.toLowerCase() === 'sign' && s.kind === 'trap'),
    'Expected trap word "sign" highlighted on C'
  );
  assert.ok(
    spans.some((s) => s.turnIndex === 'A' && s.quote.toLowerCase().includes('write my name down') && s.kind === 'answer'),
    'Expected paraphrase "write my name down" highlighted on A'
  );

  assert.ok(
    diag.auto_tag_reason.includes('sign up') && diag.auto_tag_reason.includes('the sign'),
    `Expected phrasal-verb contrast in auto_tag_reason, got: ${diag.auto_tag_reason}`
  );

  const tip = diag.diagnostic_evidence.remediation_tip_vi ?? '';
  assert.equal(
    tip.includes('nghe hết cả 3 lựa chọn'),
    false,
    'Must NOT mechanically tell student to listen through all 3 choices when they already picked C!'
  );
  assert.ok(
    tip.includes('cụm động từ') || tip.includes('diễn đạt lại'),
    `Expected targeted echo/paraphrase advice, got: ${tip}`
  );
});

runTest('7. Part 1 script with arrow summary and (B) trap note', () => {
  const p1Script = [
    '(A) She is signing a document.',
    '(B) A sign is hanging above the entrance. | Bẫy (B) lặp từ sign.',
    '(C) They are walking out the door.',
    '(D) A desk is being moved.',
    '→ (A) She is signing a document. | Đáp án đúng mô tả hành động đang ký.',
  ].join('\n');

  const statements = parsePart1Script(p1Script);
  assert.equal(statements.length, 4);
  assert.equal(statements[0].text, 'She is signing a document.');
  assert.equal(statements[1].text, 'A sign is hanging above the entrance.');
  assert.equal(statements[1].teacherNote, 'Bẫy (B) lặp từ sign.');
  assert.equal(statements[3].text, 'A desk is being moved.');
  assert.equal(statements[3].text.includes('→'), false);
});

runTest('8. Resolve script preserves partial + fallback merge cleanly', () => {
  const res = resolveListeningScript({
    part: 2,
    audio_script: '',
    explanation: `Script:\n${EXACT_USER_SAMPLE}`,
  });
  assert.equal(res.source, 'explanation_fallback');
  const parsed = parsePart2Script(res.script);
  assert.equal(parsed.promptText, 'Would you like to sign up for the company retreat?');
  assert.equal(parsed.responses.C, 'Can I replace the sign?');
  assert.equal(parsed.optionNotes?.C, "Bẫy (C) lặp từ 'sign'.");
});

runTest('9. Double-trap Part 2 emits 1 root_cause primary + multi distractor_traps cleanly', () => {
  const doubleScript = [
    'Would you like ice cream or cake for dessert?',
    '(A) Just a slice of chocolate cake, please.',
    '(B) Yes, I liked it very much.',
    '(C) In the freezer section.',
  ].join('\n');
  const diag = analyzeListeningError({
    part: 2,
    audio_script: doubleScript,
    correct_option: 'A',
    selected_option: 'B',
  });

  assert.equal(diag.primary_tag, 'p2_complex_stem_type');
  assert.ok(diag.error_tags.includes('p2_complex_stem_type'));
  assert.ok(diag.error_tags.includes('trap_inappropriate_yes_no'));
  assert.ok(diag.error_tags.includes('trap_lexical_echo'));
  assert.ok(diag.error_tags.includes('trap_tense_pronoun_shift'));
});

runTest('10. Legacy migration splits double-trap & strips reading speed tags from Listening', () => {
  const migrated = normalizeAndMigrateLegacyTags(
    ['lc_p2_double_trap_tense_echo', 'beh_slow_processing', 'beh_rushed_or_blank'],
    { part: 2, questionText: 'Would you like tea or coffee?' }
  );

  assert.ok(migrated.includes('p2_complex_stem_type'));
  assert.ok(migrated.includes('trap_inappropriate_yes_no'));
  assert.ok(migrated.includes('trap_lexical_echo'));
  assert.ok(migrated.includes('trap_tense_pronoun_shift'));
  assert.equal(migrated.includes('beh_slow_processing'), false);
  assert.equal(migrated.includes('beh_rushed_reading'), false);

  const splitNeg = normalizeAndMigrateLegacyTags(['lc_p2_topic_or_polarity'], {
    part: 2,
    questionText: "Didn't the supplier send the invoice?",
  });
  assert.equal(splitNeg[0], 'p2_complex_stem_type');
});

runTest('11. Strict Part isolation: Part 2 groups contain ZERO timing or cross-Part tags', () => {
  const groups = getPartTagGroups(2);
  assert.equal(groups.rootCauses.length, 5);
  assert.equal(groups.distractorTraps.length, 6);
  const allP2 = getTagsForPart(2);
  assert.equal(allP2.length, 11);
  assert.equal(
    allP2.some((m) => m.dimension === 'behavior_signal' || !m.applicableParts.includes(2)),
    false
  );
});

console.log('\nALL 11 MECE TAXONOMY & LISTENING ANALYZER TESTS PASSED!');
