import { readAuditionGameSource } from './auditionGameSource';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

console.log('Running designSystemCrossCutting.test.ts...');

// 1. Canonical desktop bar heights (56px / 48px / 64px)
const tokensCss = read('src/styles/tokens.css');
assert.ok(tokensCss.includes('--fc-bar-header: 56px;'), 'tokens.css must define --fc-bar-header: 56px');
assert.ok(tokensCss.includes('--fc-bar-map: 48px;'), 'tokens.css must define --fc-bar-map: 48px');
assert.ok(tokensCss.includes('--fc-bar-footer: 64px;'), 'tokens.css must define --fc-bar-footer: 64px');

assert.ok(read('src/styles/exercise.css').includes('var(--fc-bar-header)'), 'exercise.css must consume --fc-bar-header');
assert.ok(read('src/styles/exercise.css').includes('var(--fc-bar-map)'), 'exercise.css must consume --fc-bar-map');
assert.ok(read('src/styles/exercise.css').includes('var(--fc-bar-footer)'), 'exercise.css must consume --fc-bar-footer');
assert.ok(read('src/components/reading/readingPractice.css').includes('var(--fc-bar-header)'), 'readingPractice.css must consume --fc-bar-header');
assert.ok(read('src/components/reading/readingPractice.css').includes('var(--fc-bar-footer)'), 'readingPractice.css must consume --fc-bar-footer');
assert.ok(read('src/components/reading/readingQuestionNavigator.css').includes('var(--fc-bar-map)'), 'readingQuestionNavigator.css must consume --fc-bar-map');
assert.ok(read('src/components/reading/readingQuestionNavigator.css').includes('var(--fc-bar-footer)'), 'readingQuestionNavigator.css must consume --fc-bar-footer');
assert.ok(read('src/components/student/studentToday.css').includes('var(--fc-bar-header)'), 'studentToday.css must consume --fc-bar-header');
assert.ok(read('src/components/student/StudentSettingsModal.tsx').includes('var(--fc-bar-header)'), 'StudentSettingsModal must consume --fc-bar-header');
assert.ok(read('src/components/student/StudentSettingsModal.tsx').includes('var(--fc-bar-footer)'), 'StudentSettingsModal must consume --fc-bar-footer');
console.log('✓ Test 1 passed: desktop bar heights (56px / 48px / 64px) unified via tokens');

// 2. Shared FcErrorAlert component with recovery action
const alertSrc = read('src/components/ui/FcErrorAlert.tsx');
assert.ok(alertSrc.includes('role="alert"'), 'FcErrorAlert must declare role="alert"');
assert.ok(alertSrc.includes('AlertCircle'), 'FcErrorAlert must pair color with AlertCircle icon');
assert.ok(alertSrc.includes('min-h-[var(--fc-tap-min)]'), 'FcErrorAlert action button must be >= 44px');

for (const consumer of [
  'src/components/student/StudentSettingsModal.tsx',
  'src/components/writing/StudentWritingRoom.tsx',
  'src/components/student/StudentExamPortal.tsx',
  'src/components/student/StudentEntry.tsx',
]) {
  const src = read(consumer);
  assert.ok(src.includes('FcErrorAlert'), `${consumer} must reuse shared FcErrorAlert`);
}
console.log('✓ Test 2 passed: shared FcErrorAlert reused across settings, writing, exam and entry');

// 3. Unified QuestionMap component across Practice, Review & Exam
const qmSrc = read('src/components/ui/QuestionMap.tsx');
for (const token of ["'practice'", "'review'", "'exam'", 'Check', 'Clock', 'Flag', 'X', 'data-fc-question-tile']) {
  assert.ok(qmSrc.includes(token), `QuestionMap.tsx missing ${token}`);
}
const qmCss = read('src/styles/question-map.css');
assert.ok(qmCss.includes('min-width: var(--fc-tap-min);'), 'QuestionMap tiles must be >= 44px wide');
assert.ok(qmCss.includes('min-height: var(--fc-tap-min);'), 'QuestionMap tiles must be >= 44px tall');
assert.ok(read('src/index.css').includes('./styles/question-map.css'), 'index.css must import question-map.css');

const readingNavSrc = read('src/components/reading/ReadingQuestionNavigator.tsx');
assert.ok(readingNavSrc.includes('QuestionMapTile'), 'ReadingQuestionNavigator must reuse QuestionMapTile');
assert.ok(readingNavSrc.includes("reviewMode ? 'review' : 'practice'"), 'ReadingQuestionNavigator must use practice/review variants');

const examIndexSrc = read('src/components/exam/ExamIndex.tsx');
assert.ok(examIndexSrc.includes('QuestionMapTile'), 'ExamIndex must reuse QuestionMapTile');
assert.ok(examIndexSrc.includes('variant="exam"'), 'ExamIndex must use exam variant');
console.log('✓ Test 3 passed: unified QuestionMap shared across practice, review and exam');

// 4. Typography floor: zero <12px arbitrary text classes across 11 core student workspaces
const tinyTextRe = /\btext-\[(?:[0-9]|10|11)(?:\.\d+)?px\]/;
for (const rel of [
  'src/components/student/StudentEntry.tsx',
  'src/components/student/StudentHub.tsx',
  'src/components/student/StudentTodayView.tsx',
  'src/components/student/StudentSkillsView.tsx',
  'src/components/student/StudentInsightsView.tsx',
  'src/components/student/StudentVocabView.tsx',
  'src/components/student/useStudentFeedbackTimeline.tsx',
  'src/components/student/StudentExamPortal.tsx',
  'src/components/writing/StudentWritingRoom.tsx',
  'src/components/reading/StudentReadingTab.tsx',
  'src/components/reading/StudentReadingShelf.tsx',
  'src/components/reading/StudentReadingHeader.tsx',
  'src/components/reading/buildReadingActions.tsx',
  'src/components/reading/buildReadingExercises.tsx',
  'src/components/reading/buildReadingReview.tsx',
  'src/components/reading/buildReadingPanels.tsx',
  'src/components/reading/ReadingChapterStoryPanel.tsx',
  'src/components/reading/ReadingActivityRenderer.tsx',
  'src/components/student/StudentVocabPortal.tsx',
  'src/components/student/StudentSettingsModal.tsx',
  'src/components/vocab/arcade/VocabAuditionGame.tsx',
  'src/components/vocab/arcade/AuditionPostDanceReport.tsx',
]) {
  const source = rel.endsWith('/VocabAuditionGame.tsx') ? readAuditionGameSource() : read(rel);
  const match = source.match(tinyTextRe);
  assert.equal(match, null, `${rel} still contains tiny <12px text class: ${match?.[0]}`);
}
console.log('✓ Test 4 passed: zero <12px arbitrary font utilities across 11 core student files');

// 5. Touch target >=44px across Button & core navigation bars
const buttonSrc = read('src/components/ui/button.tsx');
assert.ok(!buttonSrc.includes('h-7 '), 'Button xs variant must not drop below 44px');
assert.ok(!buttonSrc.includes('size-7 '), 'Button icon-xs variant must not drop below 44px');
assert.ok(!read('src/components/reading/readingPractice.css').includes('min-height: 36px;'), 'readingPractice.css error action must be >= 44px');
assert.ok(!read('src/components/reading/readingQuestionNavigator.css').includes('min-height: 38px;'), 'readingQuestionNavigator.css buttons must be >= 44px');
assert.ok(!read('src/styles/exercise.css').includes('min-height: 32px;'), 'exercise.css details summary must be >= 44px');
assert.ok(!read('src/styles/exercise.css').includes('min-height: 38px;'), 'exercise.css map buttons must be >= 44px');
assert.ok(!read('src/components/writing/StudentWritingRoom.tsx').includes('min-h-[36px]'), 'StudentWritingRoom retry button must be >= 44px');
console.log('✓ Test 5 passed: >=44px tap targets enforced across Button and core bars');

// 6. Consistent Vietnamese UI terminology
assert.ok(!read('src/components/student/StudentSettingsModal.tsx').includes('Tắt (Instant)'), 'Use Vietnamese "Tắt (Tức thì)"');
assert.ok(!read('src/components/writing/StudentWritingRoom.tsx').includes('(Draft 1)'), 'Use Vietnamese "(Bản nháp 1)"');
assert.ok(!readAuditionGameSource().includes('>Full<'), 'Use Vietnamese "Toàn màn"');
console.log('✓ Test 6 passed: Vietnamese UI terminology unified');

// 7. Motion Spec v4.3 tokens & 100% reduced-motion coverage across every CSS file with @keyframes
const motionCss = read('src/styles/motion-v4.css');
for (const [token, maxMs] of [
  ['--fc-motion-press', 100],
  ['--fc-motion-tint', 150],
  ['--fc-motion-release', 220],
  ['--fc-motion-select', 240],
  ['--fc-motion-switch', 260],
  ['--fc-motion-reveal', 220],
  ['--fc-motion-enter', 250],
  ['--fc-motion-exit', 180],
  ['--fc-motion-route', 320],
  ['--fc-motion-evidence', 320],
] as const) {
  const m = motionCss.match(new RegExp(`${token}:\\s*(\\d+)ms;`));
  assert.ok(m, `motion-v4.css missing ${token}`);
  const ms = Number(m[1]);
  assert.ok(ms > 0 && ms <= maxMs, `${token} (${ms}ms) exceeds Motion Spec cap (${maxMs}ms)`);
}

const walkCss = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walkCss(full);
    return full.endsWith('.css') ? [full] : [];
  });
const cssWithKeyframes = walkCss(path.join(root, 'src')).filter((file) =>
  read(path.relative(root, file)).includes('@keyframes')
);
assert.ok(cssWithKeyframes.length > 0, 'Expected at least one CSS file with @keyframes');
for (const absFile of cssWithKeyframes) {
  const rel = path.relative(root, absFile);
  const css = read(rel);
  assert.ok(
    css.includes('prefers-reduced-motion') || css.includes('fc-reduce-motion'),
    `${rel} defines @keyframes without a reduced-motion guard`
  );
}
console.log(`✓ Test 7 passed: Motion Spec tokens valid & ${cssWithKeyframes.length}/${cssWithKeyframes.length} @keyframes CSS files guard reduced motion`);

// 8. Flat hierarchy helper, single primary heading & single primary CTA in footer
assert.ok(read('src/styles/surfaces.css').includes('.fc-flat-section'), 'surfaces.css must provide .fc-flat-section hairline separator');
assert.equal(
  (read('src/components/student/StudentUnifiedProgressPanel.tsx').match(/<h1\b/g) ?? []).length,
  1,
  'StudentUnifiedProgressPanel must have exactly 1 <h1>'
);
assert.equal(
  (read('src/components/student/StudentEntry.tsx').match(/<h1\b/g) ?? []).length,
  1,
  'StudentEntry must have exactly 1 <h1>'
);
const settingsSrc = read('src/components/student/StudentSettingsModal.tsx');
const footerSlice = settingsSrc.slice(settingsSrc.indexOf('data-testid="settings-footer-bar"'), settingsSrc.indexOf('</footer>'));
assert.equal(
  (footerSlice.match(/bg-\[var\(--fc-study-primary\)\]/g) ?? []).length,
  1,
  'Settings footer must contain exactly 1 primary CTA'
);
console.log('✓ Test 8 passed: flat separation helper, single <h1> and single primary footer action verified');

console.log('ALL designSystemCrossCutting TESTS PASSED!');
