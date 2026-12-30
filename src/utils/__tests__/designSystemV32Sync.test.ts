import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { examReviewBreakdown } from '../../components/student/examResultReview';
import { normalizeStorySceneLayers } from '../readingCoverHelpers';
import {
  collectImageUrlsFromBookAndSections,
  computeUnreferencedStoragePaths,
} from '../readingStorageCleanup';
import type { StudentSubmissionResult } from '../../types';

type ReviewItem = StudentSubmissionResult['review_items'][number];

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

console.log('Running designSystemV32Sync.test.ts...');

const makeReviewItem = (overrides: Partial<ReviewItem>): ReviewItem => ({
  question_id: 'q-default',
  order_index: 1,
  part: 5,
  source_label: 'Test',
  question_text: 'Sample question',
  options: { A: 'a', B: 'b', C: 'c', D: 'd' },
  selected_option: 'A',
  correct_option: 'A',
  is_correct: true,
  is_lucky_guess: false,
  explanation: '',
  ...overrides,
});

// 1. examReviewBreakdown separates correct, needsFix, and pending manual short-answer items
{
  const items: ReviewItem[] = [
    makeReviewItem({ question_id: 'q1', is_correct: true, selected_option: 'A' }),
    makeReviewItem({ question_id: 'q2', is_correct: true, selected_option: 'B' }),
    makeReviewItem({ question_id: 'q3', is_correct: false, selected_option: 'C' }),
    makeReviewItem({ question_id: 'q4', is_correct: false, selected_option: '' }),
    makeReviewItem({
      question_id: 'q5',
      is_correct: false,
      question_format: 'short_answer',
      text_answer: 'My draft answer waiting for teacher',
      accepted_answers: [],
    }),
  ];
  const breakdown = examReviewBreakdown(items, 5);
  assert.deepEqual(breakdown, { correct: 2, needsFix: 2, pending: 1, total: 5 });
  assert.equal(examReviewBreakdown(items, 4), null);
  console.log('✓ Test 1 passed: examReviewBreakdown isolates pending manual grading items');
}

// 2. Design System v4.x canonical tokens (tokens.css) + shared utilities (surfaces.css)
{
  const tokensCss = read('src/styles/tokens.css');
  for (const token of [
    '--fc-explore-canvas: #071D26',
    '--fc-explore-gold: #FFDA79',
    '--fc-explore-ribbon: #B52745',
    '--fc-study-paper: #FAF9F6',
    '--fc-study-workspace: #F5F6FA',
    '--fc-study-primary: #4F52C8',
    '--fc-study-selected: #EEEDFF',
    '--fc-study-control: #788398',
    '--fc-study-selected-border: #C7D2FE',
    '--fc-study-success: #168260',
    '--fc-study-error: #AF3047',
    '--fc-study-pending: #85520A',
  ]) {
    assert.ok(tokensCss.includes(token), `Missing canonical v4.x token in tokens.css: ${token}`);
  }
  const surfacesCss = read('src/styles/surfaces.css');
  for (const util of [
    '--fc-control-bg: var(--fc-study-primary);',
    'var(--fc-explore-gold)',
    'var(--fc-explore-ribbon)',
    '.fc-reading-prose',
    '.fc-reading-quote',
    '.fc-bookmark-ribbon',
    '.fc-bookmark-ribbon--explore',
    '.fc-kbd',
  ]) {
    assert.ok(surfacesCss.includes(util), `Missing v4.x utility in surfaces.css: ${util}`);
  }
  console.log('✓ Test 2 passed: tokens.css holds canonical v4.x tokens and surfaces.css consumes them');
}

// 3. Button sizes aligned to v4.4 (44px min tap target / 48px lg, 10–12px radius) + explore/accent/caution variants
{
  const buttonSrc = read('src/components/ui/button.tsx');
  assert.ok(buttonSrc.includes('min-h-[var(--fc-tap-min)] h-11 gap-1.5'), 'Button sm must keep 44px min tap target');
  assert.ok(buttonSrc.includes('min-h-[var(--fc-tap-min)] h-11 px-4'), 'Button default must be 44px (h-11)');
  assert.ok(buttonSrc.includes('min-h-12 h-12 rounded-[var(--fc-radius-option)]'), 'Button lg must be 48px with 12px radius');
  assert.ok(buttonSrc.includes('explore:'), 'Button must define explore (#FFDA79) variant');
  assert.ok(buttonSrc.includes('accent:'), 'Button must define accent variant');
  assert.ok(buttonSrc.includes('caution:'), 'Button must define caution variant');
  console.log('✓ Test 3 passed: Button primitive synced to canonical v4.4 tokens');
}

// 4. ExerciseChoice never renders checkmark icon for pre-grading Selected state
{
  const choiceSrc = read('src/components/exam/ExerciseChoice.tsx');
  assert.ok(!choiceSrc.includes('<Check '), 'Pre-grading Selected state must not render a Check icon');
  assert.ok(choiceSrc.includes('Đang chọn'), 'Selected state must show explicit label');
  console.log('✓ Test 4 passed: ExerciseChoice uses radio indicator for Selected state');
}

// 5. ReadingBookCover renders editorial typographic fallback instead of generic icon box
{
  const coverSrc = read('src/components/reading/ReadingBookCover.tsx');
  assert.ok(!coverSrc.includes('<BookOpen'), 'Fallback cover must use editorial typography, not generic BookOpen icon');
  assert.ok(coverSrc.includes('aspect-[2/3]'), 'Book cover must keep 2:3 ratio');
  assert.ok(coverSrc.includes('hasRibbon'), 'Book cover must support bookmark ribbon');
  console.log('✓ Test 5 passed: ReadingBookCover uses v3.2 editorial typographic fallback');
}

// 6. Vocab Flashcard has explicit Front/Back stages & keyboard shortcuts (Space / A / 1-4)
{
  const cardSrc = read('src/components/vocab/ProgressiveFlashcardCard.tsx');
  const portalSrc = read('src/components/student/StudentVocabPortal.tsx');
  assert.ok(cardSrc.includes('Mặt trước · Bước 1/2: Tự nhớ'));
  assert.ok(cardSrc.includes('Mặt sau · Bước 2/2: Đã lật thẻ'));
  assert.ok(cardSrc.includes('Đoạn sách / ngữ cảnh gốc'));
  assert.ok(portalSrc.includes("e.key === 'a' || e.key === 'A'"));
  assert.ok(portalSrc.includes('Buổi ôn hôm nay'));
  console.log('✓ Test 6 passed: Vocab Flashcard Front/Back states and keyboard shortcuts verified');
}

// 7. Design System v4.1–v4.3: StoryScene 3-tier fallback, layered motion, SideRail, SW cache bump & storage protection
{
  const sceneSrc = read('src/components/student/StoryScene.tsx');
  assert.ok(sceneSrc.includes('data-story-scene-mode="layered"'));
  assert.ok(sceneSrc.includes('data-story-scene-mode="teacher-scene"'));
  assert.ok(sceneSrc.includes('data-story-scene-mode="fallback-cover"'));
  assert.ok(sceneSrc.includes('data-story-scene-mode="fallback-title"'));
  assert.ok(sceneSrc.includes('fc-scene-layer--clouds'));
  assert.ok(sceneSrc.includes('fc-scene-layer--midground'));
  assert.ok(sceneSrc.includes('fc-scene-layer--front'));
  assert.ok(sceneSrc.includes('fc-scene-layer--light'));

  const motionCss = read('src/styles/motion-v4.css');
  assert.ok(motionCss.includes('fc-scene-clouds-drift'));
  assert.ok(motionCss.includes('fc-scene-front-rock'));
  assert.ok(motionCss.includes('fc-scene-light-pulse'));
  assert.ok(motionCss.includes('.fc-scene-layer--midground'));
  assert.ok(motionCss.includes('fc-radio-dot-pop'));
  assert.ok(motionCss.includes('html.fc-reduce-motion .fc-scene-layer--clouds'));

  const readingCss = read('src/components/reading/readingPractice.css');
  assert.ok(readingCss.includes('.reading-siderail'));
  assert.ok(readingCss.includes('.reading-shelf-card'));

  const swSrc = read('public/sw.js');
  assert.ok(!swSrc.includes("v2026-12-18-mam-bat-r1"), 'SW cache version must be bumped for v4 design system');

  for (const mode of ['static', 'layered', 'hybrid', 'book3d'] as const) {
    const modeOnly = normalizeStorySceneLayers({ mode });
    assert.equal(modeOnly?.mode, mode);
    assert.deepEqual(normalizeStorySceneLayers(modeOnly), modeOnly);
    assert.equal(normalizeStorySceneLayers({ mode, base_url: '/custom.webp' })?.base_url, '/custom.webp');
  }
  assert.equal(normalizeStorySceneLayers({ mode: 'unknown' as never }), null);
  const sanitized = normalizeStorySceneLayers({
    base_url: 'https://example.com/base.webp',
    midground_url: 'https://example.com/mid.webp',
    clouds_url: 'javascript:alert(1)',
    foreground_url: '',
    light_url: '/local/light.webp',
  });
  assert.deepEqual(sanitized, {
    base_url: 'https://example.com/base.webp',
    midground_url: 'https://example.com/mid.webp',
    clouds_url: null,
    foreground_url: null,
    light_url: '/local/light.webp',
  });
  assert.equal(normalizeStorySceneLayers({ base_url: '', clouds_url: null }), null);

  const prefix = 'https://demo.supabase.co/storage/v1/object/public/reading-media/';
  const protectedUrls = collectImageUrlsFromBookAndSections(
    `${prefix}t1/cover.webp`,
    [],
    `${prefix}t1/scene.webp`,
    {
      base_url: `${prefix}t1/base.webp`,
      midground_url: `${prefix}t1/mid.webp`,
      clouds_url: `${prefix}t1/clouds.webp`,
      foreground_url: `${prefix}t1/front.webp`,
      light_url: `${prefix}t1/light.webp`,
    }
  );
  assert.equal(protectedUrls.length, 7);

  const orphans = computeUnreferencedStoragePaths(
    [
      't1/cover.webp',
      't1/scene.webp',
      't1/base.webp',
      't1/mid.webp',
      't1/clouds.webp',
      't1/front.webp',
      't1/light.webp',
      't1/unused.webp',
    ],
    [
      {
        cover_url: `${prefix}t1/cover.webp`,
        story_scene_url: `${prefix}t1/scene.webp`,
        story_scene_layers: {
          base_url: `${prefix}t1/base.webp`,
          midground_url: `${prefix}t1/mid.webp`,
          clouds_url: `${prefix}t1/clouds.webp`,
          foreground_url: `${prefix}t1/front.webp`,
          light_url: `${prefix}t1/light.webp`,
        },
      },
    ],
    []
  );
  assert.deepEqual(orphans, ['t1/unused.webp']);

  const migrationSql = read('supabase/migrations/077_reading_book_story_scene.sql');
  assert.ok(migrationSql.includes('add column if not exists story_scene_url text'));
  assert.ok(migrationSql.includes('add column if not exists story_scene_layers jsonb'));

  // Design System v4.1–v4.4 compliance checks (dark Explore menu/switches, topbar cleanup, unclipped StoryScene, 56px reading header, exam rail)
  const surfacesCss = read('src/styles/surfaces.css');
  assert.ok(surfacesCss.includes('.fc-account-popover[data-fc-theme="explore"]'));
  assert.ok(surfacesCss.includes('--fc-explore-surface'));

  const hubSrc = ['StudentHub', 'StudentSkillsView', 'StudentTodayView', 'StudentInsightsView', 'StudentVocabView']
    .map(name => read(`src/components/student/${name}.tsx`)).join('\n');
  assert.ok(hubSrc.includes('fc-switch--explore'));
  assert.ok(hubSrc.includes("theme={isDarkExploreUi ? 'explore' : 'light'}"));
  assert.ok(!hubSrc.includes('<StudentFontScaleControl stepperOnly />'));
  assert.ok(hubSrc.includes("activeTab !== 'reading'"));

  const sceneCssSection = motionCss.slice(motionCss.indexOf('.fc-story-scene--scene .fc-scene-layer--base'));
  assert.ok(!sceneCssSection.slice(0, 140).includes('mask-image:'), 'StoryScene flat image must not mask/fade corners');

  assert.ok(readingCss.includes('min-height: 56px;'));

  const exerciseCss = read('src/styles/exercise.css');
  assert.ok(exerciseCss.includes('.exam-siderail'));
  assert.ok(exerciseCss.includes('grid-template-columns: minmax(0, 1fr);'));

  const examPortalSrc = read('src/components/student/StudentExamPortal.tsx');
  assert.ok(examPortalSrc.includes('className="exam-siderail"'));

  // Wave 1 & Wave 2 full Student Portal v4.1–v4.3 token consistency checks
  assert.ok(surfacesCss.includes('--fc-control-press: var(--fc-study-pressed);'));
  assert.ok(surfacesCss.includes('.arcade-explore-card'), 'Vocab Arcade must support Explore surface styling');
  assert.ok(hubSrc.includes("activeTab === 'arcade'"), 'Vocab Arcade lobby must render inside Explore mode');
  assert.ok(hubSrc.includes('today-vocab-count'), 'Today vocab reminder must use Explore-safe contrast class');

  const shelfCardSrc = read('src/components/student/StudentReadingShelfCard.tsx');
  assert.ok(shelfCardSrc.includes('today-book-status') && shelfCardSrc.includes('today-book-meta'));

  const readingTabSrc = read('src/components/reading/StudentReadingShelf.tsx');
  assert.ok(readingTabSrc.includes('reading-shelf-empty') && readingTabSrc.includes('reading-shelf-tile'));

  const speakingSrc = read('src/components/speaking/StudentSpeakingPortal.tsx');
  assert.ok(!speakingSrc.includes('bg-violet-'), 'Speaking must not introduce forbidden 3rd violet palette');

  const speedTabSrc = read('src/components/speed-reading/StudentSpeedReadingTab.tsx');
  assert.ok(!speedTabSrc.includes('bg-indigo-600'), 'SpeedReadingTab must use v4.1 tokens');

  const writingTabSrc = read('src/components/writing/StudentWritingTab.tsx');
  assert.ok(!writingTabSrc.includes('bg-indigo-600'), 'WritingTab must use v4.1 tokens');

  const vocabPortalSrc = read('src/components/student/StudentVocabPortal.tsx');
  assert.ok(!vocabPortalSrc.includes('bg-indigo-600'), 'VocabPortal must use v4.1 tokens');

  // Wave 3 & Wave 4 checks: Listening timeline markers, Insights 3-question synthesis, StudentEntry & Teacher v4.x alignment
  assert.ok(surfacesCss.includes('.fc-exam {'));
  const examSection = surfacesCss.slice(surfacesCss.indexOf('.fc-exam {'), surfacesCss.indexOf('.fc-exam .fc-priority'));
  assert.ok(examSection.includes('background: var(--fc-ui-paper);'), 'Exam uses the shared paper surface');
  assert.ok(examPortalSrc.includes('buildListeningReviewMarkers'), 'Listening review must wire timeline markers');
  assert.ok(hubSrc.includes('student-insights-three-questions'), 'Insights tab must include BP09 3-question strip');
  assert.ok(hubSrc.includes('{/* BP09: 3-question synthesis strip'), 'Insights strip comment must reference BP09 (not BP10)');

  // Page Blueprints v4.4 (Figma 55:2) alignment checks
  const todayCss = read('src/components/student/studentToday.css');
  assert.ok(todayCss.includes('explore-window.svg'), 'Explore uses only the artwork in the Figma image');
  const todayHero = read('src/components/student/DailyGuidedSessionHeroCard.tsx');
  assert.ok(todayHero.indexOf('today-follow-up') > todayHero.indexOf('today-journey-rail'));
  assert.ok(todayHero.indexOf('today-attention-card') > todayHero.indexOf('today-follow-up'));

  assert.ok(read('src/components/reading/StudentReadingHeader.tsx').includes('reading-fullscreen-toggle'), 'BP03 reading workspace must include fullscreen toggle');
  assert.ok(readingCss.includes('max-height: 156px;'), 'BP03 must cap illustration height to 156px on <=760px height viewports');
  assert.ok(readingCss.includes('.reading-edition .edition-single { max-width: 48.75rem; }'), 'BP04 single-column reading must cap at 780px (48.75rem)');
  assert.ok(exerciseCss.includes('max-width: 48.75rem;'), 'BP04 single-column exercise workspace must cap at 780px (48.75rem)');

  const writingRoomSrc = read('src/components/writing/StudentWritingRoom.tsx');
  assert.ok(writingRoomSrc.includes('writing-focus-mode-toggle'), 'BP05 writing room must include Focus mode toggle');
  assert.ok(writingRoomSrc.includes('writing-right-margin'), 'BP05 writing room must include parallel right margin');

  const settingsSrc = read('src/components/student/StudentSettingsModal.tsx');
  assert.ok(settingsSrc.includes('student-settings-workspace'), 'BP12 must render dedicated full settings workspace');
  assert.ok(!settingsSrc.includes('maxWidthClass="max-w-xl"'), 'BP12 must not use narrow 576px modal');
  for (const token of [
    'settings-tab-display',
    'settings-tab-accessibility',
    'settings-tab-goals',
    'settings-live-preview',
    'Áp dụng ngay',
    'settings-reset-confirm-dialog',
    'Khôi phục cài đặt mặc định?',
    'settings-account-section',
    'settings-account-logout-btn',
    'settings-save-btn',
    'Lưu thay đổi',
    'settings-unsaved-confirm-dialog',
    'settings-save-error-banner',
    'settings-retry-save-btn',
    'Thử lưu lại',
  ]) {
    assert.ok(settingsSrc.includes(token), `BP12 settings workspace missing ${token}`);
  }
  const footerStart = settingsSrc.indexOf('data-testid="settings-footer-bar"');
  const footerEnd = settingsSrc.indexOf('</footer>', footerStart);
  assert.ok(footerStart > 0 && footerEnd > footerStart, 'BP12 footer bar must exist');
  const footerSlice = settingsSrc.slice(footerStart, footerEnd);
  assert.ok(!footerSlice.includes('Đăng xuất'), 'BP12 logout must be separated into Account section, not footer bar');

  const designDoc = read('docs/design-system.md');
  assert.ok(designDoc.includes('Design System v4.4 & Page Blueprints'), 'docs/design-system.md must reflect v4.4 / BP01–BP12');

  const entrySrc = read('src/components/student/StudentEntry.tsx');
  assert.ok(!entrySrc.includes('bg-indigo-600'), 'StudentEntry must use v4.1 tokens');

  for (const teacherRel of [
    'src/components/teacher/TeacherShell.tsx',
    'src/components/teacher/AssignmentsTab.tsx',
    'src/components/teacher/TeacherReadingTab.tsx',
    'src/components/teacher/TeacherBookDialogs.tsx',
    'src/components/teacher/TeacherChapterEditor.tsx',
    'src/components/teacher/TeacherChapterList.tsx',
    'src/components/teacher/TeacherExerciseEditor.tsx',
    'src/components/teacher/TeacherReadingReview.tsx',
    'src/components/teacher/TeacherReadingToolbar.tsx',
    'src/components/teacher/TeacherReadingTools.tsx',
    'src/components/teacher/TeacherReadingTracker.tsx',
    'src/components/teacher/TeacherAnalyticsTab.tsx',
  ]) {
    const tSrc = read(teacherRel);
    assert.ok(!tSrc.includes('bg-indigo-600'), `${teacherRel} must not use legacy bg-indigo-600`);
  }
  assert.ok(migrationSql.includes('add column if not exists author text'));
  assert.ok(migrationSql.includes("notify pgrst, 'reload schema';"));

  console.log('✓ Test 7 passed: v4.1–v4.3 StoryScene, layers, motion, SideRail, SW cache & storage safety verified');
}

console.log('ALL designSystemV32Sync TESTS PASSED!');
