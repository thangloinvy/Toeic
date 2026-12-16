import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  VALID_TEACHER_TABS,
  parseStudentHubUrlState,
  parseTeacherUrlState,
} from '../routing';
import {
  generateEnglishLemmaCandidates,
  resolveCanonicalLemma,
} from '../englishLemmatizer';
import {
  buildDemoAiStudentReportSynthesis,
  buildDemoAiVideoWorksheetDraft,
  buildDemoAiWritingDraft,
  sanitizeAiStudentReportSynthesisResponse,
  sanitizeAiVideoWorksheetGradingResponse,
  sanitizeAiWritingGradingResponse,
} from '../aiCoachHelpers';

console.log('Running sprint8UxRoutingModalLemmatizerAndAi.test.ts...');

// 1. URL Deep-Linking parsers (Teacher & StudentHub)
{
  assert.deepEqual(parseTeacherUrlState('?tab=writing&class=cls-101'), {
    tab: 'writing',
    classId: 'cls-101',
  });
  assert.deepEqual(parseTeacherUrlState('?tab=not-a-tab&class=all'), {
    tab: null,
    classId: null,
  });
  assert.deepEqual(parseStudentHubUrlState('?tab=reading&bookId=book-9&room=video'), {
    tab: 'reading',
    room: 'video',
    bookId: 'book-9',
  });
  assert.deepEqual(parseStudentHubUrlState('?tab=bogus&room=unknown'), {
    tab: null,
    room: null,
    bookId: null,
  });
  console.log('✓ Test 1 passed: Teacher & StudentHub URL deep-link parsers');
}

// 2. Teacher Sidebar 4-workspace structure & CI smoke invariant ('Giao bài & Kho đề')
{
  const sidebarSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/teacher/layout/TeacherSidebar.tsx'),
    'utf8'
  );
  const navBlockMatch = sidebarSrc.match(
    /export const SIDEBAR_NAV_GROUPS[\s\S]*?=\s*\[([\s\S]*?)\n\];/
  );
  assert.ok(navBlockMatch, 'SIDEBAR_NAV_GROUPS declaration must exist');
  const navBlock = navBlockMatch[1];
  const groupTitles = Array.from(navBlock.matchAll(/title:\s*'([^']+)'/g)).map((m) => m[1]);
  assert.equal(groupTitles.length, 4, 'Sidebar must be organized into 4 logical workspaces');
  const itemIds = Array.from(navBlock.matchAll(/id:\s*'([^']+)'/g)).map((m) => m[1]);
  assert.equal(new Set(itemIds).size, VALID_TEACHER_TABS.length, 'No duplicate TeacherTab IDs');
  for (const tab of VALID_TEACHER_TABS) {
    assert.ok(itemIds.includes(tab), `Missing TeacherTab "${tab}" in SIDEBAR_NAV_GROUPS`);
  }
  assert.ok(
    /id:\s*'assignments',\s*\n\s*label:\s*'Giao bài & Kho đề'/.test(navBlock),
    'CI Playwright smoke test requires exact label "Giao bài & Kho đề" on assignments'
  );
  console.log('✓ Test 2 passed: 4-workspace Sidebar covers all 10 tabs & preserves CI smoke label');
}

// 3. Zero-cost English Morphological Lemmatizer
{
  assert.ok(generateEnglishLemmaCandidates('proposals').includes('proposal'));
  assert.ok(generateEnglishLemmaCandidates('reimbursed').includes('reimburse'));
  assert.ok(generateEnglishLemmaCandidates('reimbursing').includes('reimburse'));
  assert.ok(generateEnglishLemmaCandidates('studies').includes('study'));
  assert.ok(generateEnglishLemmaCandidates('studied').includes('study'));
  assert.ok(generateEnglishLemmaCandidates('stopped').includes('stop'));
  assert.ok(generateEnglishLemmaCandidates('stopping').includes('stop'));
  assert.ok(generateEnglishLemmaCandidates('went').includes('go'));
  assert.ok(generateEnglishLemmaCandidates('gone').includes('go'));
  assert.ok(generateEnglishLemmaCandidates('wolves').includes('wolf'));
  assert.ok(generateEnglishLemmaCandidates('looked up').includes('look up'));
  assert.equal(resolveCanonicalLemma('reimbursed'), 'reimburse');
  console.log('✓ Test 3 passed: English morphological lemmatizer handles inflections, irregulars & phrases');
}

// 4. Teacher-Only AI Co-Pilot v2 Sanitizers & Demo Adapters
{
  const writingSanitized = sanitizeAiWritingGradingResponse(
    {
      criteria_scores: {
        task_achievement: 7.3,
        coherence_cohesion: 12,
        lexical_resource: -1,
        grammar_accuracy: 6.5,
        overall_band: 6.8,
        scale_10_score: 8.3,
      },
      overall_feedback: '  Bài viết có bố cục rõ ràng.  ',
      sample_upgrade_text: 'Upgraded sentence.',
      suggested_annotations: [
        {
          quote: 'People is happy',
          tag_code: 'grm',
          comment: 'Lỗi hòa hợp chủ vị',
          better_suggestion: 'People are happy',
          must_fix: true,
        },
        {
          quote: 'Invalid tag quote',
          tag_code: 'UNKNOWN_TAG',
          comment: 'Fallback tag check',
          better_suggestion: '',
          must_fix: false,
        },
      ],
    },
    ['GRM', 'LEX']
  );
  assert.equal(writingSanitized.criteria_scores.task_achievement, 7.5);
  assert.equal(writingSanitized.criteria_scores.coherence_cohesion, 9);
  assert.equal(writingSanitized.criteria_scores.lexical_resource, 0);
  assert.equal(writingSanitized.criteria_scores.overall_band, 7);
  assert.equal(writingSanitized.criteria_scores.scale_10_score, 8.25);
  assert.equal(writingSanitized.suggested_annotations[0].tag_code, 'GRM');
  assert.equal(writingSanitized.suggested_annotations[1].tag_code, 'GRM');

  const demoWriting = buildDemoAiWritingDraft({
    taskTitle: 'Task 2',
    taskType: 'ielts_task2',
    track: 'ielts',
    promptText: 'Discuss both views.',
    minWords: 250,
    studentName: 'Minh Anh',
    draftText: 'Technology has transformed education in many ways. Students can learn online easily.',
    availableTagCodes: ['GRM', 'LEX'],
  });
  assert.ok(demoWriting.overall_feedback.includes('Minh Anh'));

  const videoSanitized = sanitizeAiVideoWorksheetGradingResponse(
    {
      overall_feedback: 'Làm tốt phần nghe hiểu.',
      items: [
        { index: 1, status: 'correct', note: 'Đúng trọng tâm' },
        { index: 99, status: 'correct', note: 'Out-of-range index must be dropped' },
        { index: 2, status: 'weird_status', note: 'Invalid status falls back to partial' },
      ],
    },
    new Set([1, 2])
  );
  assert.equal(videoSanitized.items.length, 2);
  assert.equal(videoSanitized.items[0].status, 'correct');
  assert.equal(videoSanitized.items[1].status, 'partial');

  const demoVideo = buildDemoAiVideoWorksheetDraft({
    worksheetTitle: 'TED Talk',
    studentName: 'Lan',
    items: [
      { index: 0, question: 'What is the main idea?', studentAnswer: 'The speaker explains why daily habits matter.' },
    ],
  });
  assert.equal(demoVideo.items.length, 1);

  const reportSanitized = sanitizeAiStudentReportSynthesisResponse(
    '## 1. Tổng quan\nHọc sinh tiến bộ đều.'
  );
  assert.ok(reportSanitized.coaching_markdown.includes('Tổng quan'));
  const demoReport = buildDemoAiStudentReportSynthesis({
    studentName: 'An',
    reportMarkdown: '# Report',
  });
  assert.ok(demoReport.coaching_markdown.includes('An'));
  console.log('✓ Test 4 passed: Teacher AI v2 sanitizers & Demo adapters');
}

// 5. Accessibility & Dark Mode CSS Invariants
{
  const rootDir = process.cwd();
  const modalSrc = fs.readFileSync(path.join(rootDir, 'src/components/ui/Modal.tsx'), 'utf8');
  assert.ok(modalSrc.includes('role="dialog"'), 'Modal must render role="dialog"');
  assert.ok(modalSrc.includes('aria-modal="true"'), 'Modal must render aria-modal="true"');
  assert.ok(modalSrc.includes('activeModalStack'), 'Modal must maintain stack-safe Escape handling');

  const atelierCss = fs.readFileSync(path.join(rootDir, 'src/styles/atelier.css'), 'utf8');
  assert.ok(
    atelierCss.includes('.lucian-rail, .lucian-radial-overlay') &&
      atelierCss.includes('--atelier-focus: var(--atelier-citrus)'),
    'Dark rail/radial menu must use high-contrast Signal Citrus focus ring'
  );
  console.log('✓ Test 5 passed: Modal stack-safe a11y & Atelier dark focus contrast verified');
}

console.log('ALL sprint8UxRoutingModalLemmatizerAndAi TESTS PASSED!');
