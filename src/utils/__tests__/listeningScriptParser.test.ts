import {
  extractCleanPedagogicalExplanation,
  extractExplicitAnswerKeyFromScript,
  parsePart1Script,
  parsePart2Script,
  previewParsedListeningScript,
  resolveListeningScript,
  splitPipeTeacherNote,
} from '../listeningScriptParser';
import {
  detectAndExtractMultiQuestionScript,
  extractCanonicalQuestionCode,
  parseBulkListeningScriptsByQuestionNumber,
} from '../questionAudioResolver';
import {
  analyzeListeningError,
  detectSuspiciousKeyConflict,
} from '../listeningErrorAnalyzer';
import {
  getMaxConsecutiveOptionRun,
  matchAnswerKeysToQuestions,
  parseAnswerKeyString,
} from '../answerKeyMatcher';
import { parseAssignmentBulkText } from '../bulkParser';
import { parseToeicBulkSmart } from '../toeicBulkParser';
import {
  getPartTagGroups,
  getTagsForPart,
  normalizeAndMigrateLegacyTags,
} from '../../constants/errorTaxonomy';
import {
  buildUnifiedInboxItems,
  isNeedsTeacherAction,
} from '../inboxClassifier';
import {
  pickNewBoosterQuestionsFromBank,
  shuffleReadingOptionsForRedo,
} from '../boosterQuestionPicker';
import {
  auditReadingSubmissionPendingParts,
  makeExplicitGradedActivityKey,
} from '../pendingGradingAuditor';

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

runTest('12. Part 2 statement ending in period or exclamation parses without "?"', () => {
  const script = [
    "The quarterly budget report isn't finished yet.",
    '(A) Yes, it was very expensive.',
    "(B) I'll send it to you by five!",
    '(C) The budget committee met yesterday.',
  ].join('\n');

  const parsed = parsePart2Script(script);
  assert.equal(parsed.promptText, "The quarterly budget report isn't finished yet.");
  assert.equal(parsed.responses.A, 'Yes, it was very expensive.');
  assert.equal(parsed.responses.B, "I'll send it to you by five!");
  assert.equal(parsed.responses.C, 'The budget committee met yesterday.');
});

runTest('13. Strips [2022-T1-Q7], "2022-T1-Q7 -", "07. W:" prefixes and quotes from stem', () => {
  const formats = [
    '[2022-T1-Q7] Where is the new printer?',
    '2022-T1-Q7 - Where is the new printer?',
    '07. W: "Where is the new printer?"',
    'Question 7: Man: Where is the new printer?',
  ];

  for (const stem of formats) {
    const raw = `${stem}\n(A) In the supply closet.\n(B) Next Tuesday.\n(C) Yes, please print two.`;
    const parsed = parsePart2Script(raw);
    assert.equal(
      parsed.promptText,
      'Where is the new printer?',
      `Failed stem normalization for: ${stem} -> got "${parsed.promptText}"`
    );
    assert.equal(parsed.responses.A, 'In the supply closet.');
  }
});

runTest('14. Parses full-width （A）, A -, [A], and single-line inline Part 2 options', () => {
  const raw =
    'Q7: Who is leading the workshop? （A）Ms. Park from HR [B] In conference room B. C - Probably tomorrow morning.';
  const parsed = parsePart2Script(raw);
  assert.equal(parsed.promptText, 'Who is leading the workshop?');
  assert.equal(parsed.responses.A, 'Ms. Park from HR');
  assert.equal(parsed.responses.B, 'In conference room B.');
  assert.equal(parsed.responses.C, 'Probably tomorrow morning.');
});

runTest('15. Options-only block without stem still extracts all (A)(B)(C) cleanly', () => {
  const raw = [
    '(A) On the second shelf.',
    '(B) About forty dollars.',
    '(C) No, I already ordered it.',
  ].join('\n');
  const parsed = parsePart2Script(raw);
  assert.equal(parsed.promptText, '');
  assert.equal(parsed.responses.A, 'On the second shelf.');
  assert.equal(parsed.responses.B, 'About forty dollars.');
  assert.equal(parsed.responses.C, 'No, I already ordered it.');

  const preview = previewParsedListeningScript(2, raw);
  assert.equal(preview.parsedOptions.length, 3);
  assert.equal(preview.hasStem, false);
  assert.equal(preview.isComplete, false);
});

runTest('16. previewParsedListeningScript reports ready/complete/empty accurately', () => {
  assert.equal(previewParsedListeningScript(2, '').isEmpty, true);
  const ready = previewParsedListeningScript(
    2,
    "The projector bulb needs to be replaced.\n(A) I'll call maintenance.\n(B) On the screen.\n(C) Yes, two hours ago."
  );
  assert.equal(ready.isComplete, true);
  assert.equal(ready.stemPreview, 'The projector bulb needs to be replaced.');
  assert.equal(ready.parsedOptions.length, 3);
  assert.equal(ready.missingOptions.length, 0);
});

runTest('17. Canonical code normalization matches 2022-T1-Q7 == 2022-T1-Q07 == ETS 2022 Test 1 Câu 7', () => {
  const a = extractCanonicalQuestionCode('2022-T1-Q7');
  const b = extractCanonicalQuestionCode('ETS 2022 - Test 1 - Câu 07');
  const c = extractCanonicalQuestionCode('', '[Listening Part 2] 2022_T1_Q07');
  assert.ok(a && b && c);
  assert.equal(a?.year, b?.year);
  assert.equal(a?.testNum, b?.testNum);
  assert.equal(b?.qKey, c?.qKey);
  assert.equal(a?.qKey, '7');
});

runTest('18. Multi-question block detects & extracts Q7 cleanly + bulk parses all items', () => {
  const multi = [
    'Question 6:',
    'When will the package arrive?',
    '(A) By five o’clock.',
    '(B) At the post office.',
    '(C) Yes, I packed it.',
    '',
    '2022-T1-Q7 - Have you reviewed the client proposal?',
    "(A) Yes, I'll send feedback today.",
    '(B) In the lobby.',
    '(C) Five pages long.',
    '',
    '8. Where should we store the extra chairs?',
    '(A) In the basement.',
    '(B) No, thank you.',
    '(C) Around twenty people.',
  ].join('\n');

  const bulk = parseBulkListeningScriptsByQuestionNumber(multi);
  assert.equal(bulk.length, 3);
  assert.equal(bulk[1].qKey, '7');
  assert.equal(bulk[1].canonicalCode, '2022-T1-Q7');

  const detected = detectAndExtractMultiQuestionScript(multi, 7);
  assert.equal(detected.isMultiQuestion, true);
  assert.equal(detected.entries.length, 3);
  assert.ok(detected.matchedEntry);
  const q7Parsed = parsePart2Script(detected.matchedEntry!.script);
  assert.equal(q7Parsed.promptText, 'Have you reviewed the client proposal?');
  assert.equal(q7Parsed.responses.A, "Yes, I'll send feedback today.");
});

runTest('19. Explanation cleaner strips redundant (A) option echo and 💡 emoji', () => {
  const parsedPart2 = parsePart2Script(EXACT_USER_SAMPLE);
  const cleaned = extractCleanPedagogicalExplanation({
    explanation:
      "💡 (A) Sure, I'll write my name down. • Bẫy (C) lặp từ 'sign'.",
    resolvedScript: EXACT_USER_SAMPLE,
    part: 2,
    parsedPart2,
    options: {
      A: "Sure, I'll write my name down.",
      B: 'Twenty people, maximum.',
      C: 'Can I replace the sign?',
    },
    correctOption: 'A',
  });

  assert.equal(cleaned, "Bẫy (C) lặp từ 'sign'.");
  assert.equal(cleaned.includes('💡'), false);
  assert.equal(cleaned.includes("Sure, I'll write my name down"), false);
});

runTest('20. Critical bug 2022-T1-Q7: Why...? + (A) Room 206 key + (B) Because... HS pick triggers RED key conflict & zero student blame', () => {
  const q7Script = [
    "Why was this afternoon's meeting canceled?",
    '(A) Room 206, I think.',
    '(B) Because the manager is out of the office.',
    '(C) Yes, until tomorrow morning.',
  ].join('\n');

  const conflict = detectSuspiciousKeyConflict({
    part: 2,
    promptText: "Why was this afternoon's meeting canceled?",
    responses: {
      A: 'Room 206, I think.',
      B: 'Because the manager is out of the office.',
      C: 'Yes, until tomorrow morning.',
    },
    currentKey: 'A',
    selectedOption: 'B',
  });

  assert.ok(conflict);
  assert.equal(conflict?.currentKey, 'A');
  assert.equal(conflict?.suggestedOption, 'B');
  assert.equal(conflict?.studentPickedSuggested, true);

  const diag = analyzeListeningError({
    part: 2,
    audio_script: q7Script,
    correct_option: 'A',
    selected_option: 'B',
  });
  assert.equal(diag.primary_tag, null);
  assert.equal(diag.error_tags.length, 0);
  assert.equal(diag.diagnostic_evidence.suspicious_key_conflict?.suggestedOption, 'B');
  assert.equal(diag.diagnostic_evidence.hypotheses?.length ?? 0, 0);
});

runTest('21. extractExplicitAnswerKeyFromScript picks arrow/key line and ignores Bẫy (C)', () => {
  const s1 = "Why?\n(A) Room 206.\n(B) Because he's away.\n(C) Next week.\n→ (B) Because he's away. | Bẫy (C) lệch thì";
  assert.equal(extractExplicitAnswerKeyFromScript(s1), 'B');
  assert.equal(parsePart2Script(s1).explicitAnswerKey, 'B');

  const trapOnly = "When?\n(A) At 2 PM.\n(B) By train.\n(C) Yes, next door.\nBẫy (C) chọn nhầm Yes/No.";
  assert.equal(extractExplicitAnswerKeyFromScript(trapOnly), null);
});

runTest('22. Key matcher maps 1.A ... 7.B ... 22.C strictly by exact question number (NOT array index)', () => {
  const questions = [
    { part: 2, source_label: '2022-T1-Q7', question_text: 'Question 7' },
    { part: 2, source_label: 'ETS 2022 - Test 1 - Q22', question_text: 'Question 22' },
  ];
  const parsed = parseAnswerKeyString('1.A 2.D 7.B 22.C');
  assert.equal(parsed.mode, 'numbered');
  const res = matchAnswerKeysToQuestions(questions, parsed);
  assert.equal(res.matchedIndices.get(0), 'B');
  assert.equal(res.matchedIndices.get(1), 'C');
});

runTest('23. Bulk parsers NEVER default missing answer key to A & warn on >=4 consecutive A', () => {
  const md = [
    '## Part 2',
    '7. Why did the flight get delayed?',
    '(A) Terminal 3.',
    '(B) Due to heavy fog.',
    '(C) Yes, at 9 AM.',
  ].join('\n');
  const toeicRes = parseToeicBulkSmart(md);
  assert.equal(toeicRes.questions.length, 1);
  assert.equal(toeicRes.questions[0].correct_option, '');
  assert.equal(toeicRes.questions[0].correct_option_missing, true);

  const naturalText = [
    '7. Who signed the memo?',
    '(A) Ms. Lee did.',
    '(B) Yesterday.',
    '(C) On the desk.',
  ].join('\n\n');
  const bulkRes = parseAssignmentBulkText(naturalText);
  assert.equal(bulkRes.valid[0].correct_option, '');
  assert.equal(bulkRes.valid[0].correct_option_missing, true);

  const fourA = [
    { correct_option: 'A' },
    { correct_option: 'A' },
    { correct_option: 'A' },
    { correct_option: 'A' },
  ];
  assert.equal(getMaxConsecutiveOptionRun(fourA, 'A'), 4);
});

runTest('24. Inbox classifier isolates manual grading from auto-graded MCQ/Listening Redo', () => {
  const baseWorkspace = {
    students: [
      { id: 'stu-1', name: 'Huy', target_score: 600, access_pin: '1111', created_at: '2026-01-01T00:00:00Z' },
    ],
    classes: [],
    classMembers: [],
    assignments: [
      {
        id: 'asg-mcq',
        code: 'MCQ-01',
        title: 'Part 5 Practice',
        type: 'homework',
        time_limit_minutes: 15,
        show_result_immediately: true,
        student_id: null,
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'asg-conflict',
        code: 'L-KEY-BAD',
        title: 'Part 2 Key Conflict',
        type: 'homework',
        time_limit_minutes: 10,
        show_result_immediately: true,
        student_id: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
    questions: [
      {
        id: 'q-p5',
        assignment_id: 'asg-mcq',
        order_index: 1,
        part: 5,
        source_label: 'Q101',
        question_text: 'The report ____ tomorrow.',
        options: { A: 'arrives', B: 'arriving', C: 'arrival', D: 'arrived' },
        correct_option: 'A',
        explanation: '',
      },
      {
        id: 'q-p2-bad',
        assignment_id: 'asg-conflict',
        order_index: 7,
        part: 2,
        source_label: '2022-T1-Q7',
        question_text: 'Why was the meeting canceled?',
        audio_script: "Why was the meeting canceled?\n(A) Room 206.\n(B) Because the manager is out.\n(C) Yes, please.",
        options: { A: 'Room 206.', B: 'Because the manager is out.', C: 'Yes, please.', D: '' },
        correct_option: 'A',
        explanation: '',
      },
    ],
    submissions: [
      {
        id: 'sub-mcq',
        assignment_id: 'asg-mcq',
        student_id: 'stu-1',
        started_at: '2026-01-02T00:00:00Z',
        submitted_at: '2026-01-02T00:10:00Z',
        total_seconds: 600,
        score_correct: 0,
        score_total: 1,
        tab_switch_count: 0,
        time_log_by_part: {},
        status: 'submitted',
      },
      {
        id: 'sub-conflict',
        assignment_id: 'asg-conflict',
        student_id: 'stu-1',
        started_at: '2026-01-02T01:00:00Z',
        submitted_at: '2026-01-02T01:05:00Z',
        total_seconds: 300,
        score_correct: 0,
        score_total: 1,
        tab_switch_count: 0,
        time_log_by_part: {},
        status: 'submitted',
      },
    ],
    submissionAnswers: [
      {
        id: 'sa-1',
        submission_id: 'sub-mcq',
        question_id: 'q-p5',
        selected_option: 'B',
        initial_option: 'B',
        is_correct: false,
        is_lucky_guess: false,
        time_spent_seconds: 20,
        answer_change_count: 0,
        audio_replay_count: 0,
      },
      {
        id: 'sa-2',
        submission_id: 'sub-conflict',
        question_id: 'q-p2-bad',
        selected_option: 'B',
        initial_option: 'B',
        is_correct: false,
        is_lucky_guess: false,
        time_spent_seconds: 0,
        answer_change_count: 0,
        audio_replay_count: 0,
      },
    ],
    errorBank: [],
    vocabCards: [],
    vocabLibrary: [],
    checkpoints: [],
    readingBooks: [],
    readingSections: [],
    readingActivities: [],
    readingSubmissions: [],
  } as any;

  const items = buildUnifiedInboxItems({
    workspace: baseWorkspace,
    writingTasks: [
      {
        id: 'wt-1',
        teacher_id: 't1',
        title: 'Task 2 Essay',
        prompt_text: 'Discuss both views.',
        task_type: 'task2',
        track: 'ielts',
        band_target: '6.5',
        status: 'published',
        target_class_ids: [],
        assigned_student_ids: [],
        created_at: '2026-01-01T00:00:00Z',
      } as any,
    ],
    writingSubs: [
      {
        id: 'ws-1',
        task_id: 'wt-1',
        student_id: 'stu-1',
        workflow_status: 'submitted_pending',
        draft1_text: 'Sample essay paragraph here.',
        draft1_word_count: 25,
        draft1_submitted_at: '2026-01-02T02:00:00Z',
        updated_at: '2026-01-02T02:00:00Z',
      } as any,
    ],
    clinics: [],
    clinicSubs: [],
    speakingTasks: [],
    speakingSubs: [],
    speedTasks: [],
    speedAttempts: [],
    listeningRedos: [],
    localReviewedMap: {},
  });

  const mcqItem = items.find((i) => i.rawSubmissionId === 'sub-mcq');
  const conflictItem = items.find((i) => i.rawSubmissionId === 'sub-conflict');
  const writingItem = items.find((i) => i.rawSubmissionId === 'ws-1');

  assert.equal(mcqItem?.reviewState, 'needs_homework_review');
  assert.equal(isNeedsTeacherAction(mcqItem!.reviewState), true);
  assert.equal(conflictItem?.reviewState, 'needs_manual_grading');
  assert.equal(isNeedsTeacherAction(conflictItem!.reviewState), true);
  assert.equal(writingItem?.reviewState, 'needs_manual_grading');
  assert.equal(items.filter((i) => isNeedsTeacherAction(i.reviewState)).length, 3);

  // Marking reviewed transitions homework out of pending immediately
  const reviewedItems = buildUnifiedInboxItems({
    workspace: baseWorkspace,
    writingTasks: [
      {
        id: 'wt-1',
        teacher_id: 't1',
        title: 'Task 2 Essay',
        prompt_text: 'Discuss both views.',
        task_type: 'task2',
        track: 'ielts',
        band_target: '6.5',
        status: 'published',
        target_class_ids: [],
        assigned_student_ids: [],
        created_at: '2026-01-01T00:00:00Z',
      } as any,
    ],
    writingSubs: [],
    clinics: [],
    clinicSubs: [],
    speakingTasks: [],
    speakingSubs: [],
    speedTasks: [],
    speedAttempts: [],
    listeningRedos: [],
    localReviewedMap: { 'exam:sub-mcq': '2026-01-03T00:00:00Z' },
  });
  assert.equal(
    reviewedItems.find((i) => i.rawSubmissionId === 'sub-mcq')?.reviewState,
    'reviewed_completed'
  );
});

runTest('25. shuffleReadingOptionsForRedo preserves exact correct option text at new key', () => {
  const shuffled = shuffleReadingOptionsForRedo(
    {
      part: 5,
      source_label: 'Q105',
      question_text: 'The new director will ____ the budget next week.',
      options: {
        A: 'review',
        B: 'reviews',
        C: 'reviewing',
        D: 'reviewer',
      },
      correct_option: 'A',
      explanation: 'Modal will + V_inf',
    },
    1,
    true
  );

  assert.equal(shuffled.options[shuffled.correct_option], 'review');
  assert.ok(shuffled.correct_option !== 'A', 'Shuffled key should move off original slot A');
});

runTest('26. pickNewBoosterQuestionsFromBank strictly excludes previously attempted questions', () => {
  const allQuestions: any[] = [
    {
      id: 'q-old-id',
      assignment_id: 'a1',
      order_index: 1,
      part: 5,
      source_label: '2022-T1-Q101',
      question_text: 'Old question the student already answered.',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      correct_option: 'A',
      explanation: '',
    },
    {
      id: 'q-dup-stem',
      assignment_id: 'a2',
      order_index: 2,
      part: 5,
      source_label: 'Other-Source',
      question_text: 'Old question the student already answered.',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      correct_option: 'A',
      explanation: '',
    },
    {
      id: 'q-fresh-1',
      assignment_id: 'a2',
      order_index: 3,
      part: 5,
      source_label: '2022-T2-Q105',
      question_text: 'Brand new Part 5 suffix question about adjective placement.',
      options: { A: 'effective', B: 'effectively', C: 'effect', D: 'effectiveness' },
      correct_option: 'B',
      explanation: 'Need adverb to modify verb',
    },
  ];

  const picked = pickNewBoosterQuestionsFromBank({
    studentId: 'stu-1',
    targetPart: 5,
    targetTag: 'word_form',
    allQuestions,
    studentSubmissions: [{ id: 'sub-1', student_id: 'stu-1' } as any],
    studentSubmissionAnswers: [{ id: 'sa-1', submission_id: 'sub-1', question_id: 'q-old-id' } as any],
    studentErrorBank: [],
    limit: 5,
  });

  assert.equal(picked.matched.length, 1);
  assert.equal(picked.matched[0].id, 'q-fresh-1');
});

runTest('27. Deep reading auditor catches Exercise 3 RESEARCH even when status=reviewed and Ex 2 graded', () => {
  const sectionActs: any[] = [
    {
      id: 'ra-ellis-01-1',
      section_id: 'rs-ellis-01',
      sort_order: 1,
      title: 'Exercise 1',
      activity_type: 'multi_select',
      grading_mode: 'auto',
    },
    {
      id: 'ra-ellis-01-2',
      section_id: 'rs-ellis-01',
      sort_order: 2,
      title: 'Exercise 2',
      activity_type: 'short_answer',
      grading_mode: 'teacher_review',
    },
    {
      id: 'ra-ellis-01-3',
      section_id: 'rs-ellis-01',
      sort_order: 3,
      title: 'Exercise 3 (RESEARCH)',
      activity_type: 'short_answer',
      grading_mode: 'teacher_review',
    },
  ];

  const huyPartialSub: any = {
    id: 'rsub-huy-01',
    status: 'reviewed',
    answers: {
      'ra-ellis-01-1': ['1', '3', '4'],
      'ra-ellis-01-2': { responses: { '1': 'I will miss my family very much.' } },
      'ra-ellis-01-3': { responses: { '1': 'Ellis Island is located in New York Harbor.' } },
    },
    teacher_feedback: null,
    teacher_item_notes: {
      'ra-ellis-01-2': 'Huy viết tốt ở Exercise 2!',
    },
  };

  const partialAudit = auditReadingSubmissionPendingParts(huyPartialSub, sectionActs);
  assert.equal(partialAudit.isPending, true);
  assert.equal(partialAudit.state, 'partially_graded');
  assert.equal(partialAudit.gradedOpenCount, 1);
  assert.equal(partialAudit.ungradedOpenCount, 1);
  assert.equal(partialAudit.ungradedPartTitles[0], 'Exercise 3 (RESEARCH)');

  // Marking Exercise 3 explicitly graded flips submission to fully_graded
  const completedAudit = auditReadingSubmissionPendingParts(
    {
      ...huyPartialSub,
      teacher_item_notes: {
        ...huyPartialSub.teacher_item_notes,
        [makeExplicitGradedActivityKey('ra-ellis-01-3')]: true,
      },
    },
    sectionActs
  );
  assert.equal(completedAudit.isPending, false);
  assert.equal(completedAudit.state, 'fully_graded');
});

runTest('28. Reading Layer 2 catches untyped free-text responses & avoids false positive on auto inline_choice', () => {
  // Missing activity schema -> Layer 2 catches >=2-word response even with status=in_progress
  const schemaMissingAudit = auditReadingSubmissionPendingParts(
    {
      status: 'in_progress',
      answers: {
        'unknown-ex-1': { responses: { '1': 'They traveled by ship across the Atlantic Ocean.' } },
      },
      teacher_feedback: null,
      teacher_item_notes: {},
      submitted_at: null,
      reviewed_at: null,
    },
    []
  );
  assert.equal(schemaMissingAudit.isPending, true);
  assert.equal(schemaMissingAudit.state, 'ungraded_open');

  // Auto-only inline_choice with 2-word option ("Ellis Island") -> classified unreviewed_section, NOT open-ended
  const autoOnlyAudit = auditReadingSubmissionPendingParts(
    {
      status: 'submitted',
      answers: {
        'ra-inline-1': { '1': 'Ellis Island' },
      },
      teacher_feedback: null,
      teacher_item_notes: {},
      submitted_at: '2026-01-01T00:00:00Z',
      reviewed_at: null,
    },
    [
      {
        id: 'ra-inline-1',
        section_id: 'rs-2',
        sort_order: 1,
        title: 'Chapter 1 Choice',
        activity_type: 'inline_choice',
        grading_mode: 'auto',
      } as any,
    ]
  );
  assert.equal(autoOnlyAudit.isPending, true);
  assert.equal(autoOnlyAudit.state, 'unreviewed_section');
  assert.equal(autoOnlyAudit.answeredOpenCount, 0);
});

console.log('\nALL 28 GRADING, AUDIT, BELL & BOOSTER TESTS PASSED!');
