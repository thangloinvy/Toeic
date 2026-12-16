import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSmoothSparklinePath } from '../sparkline';

console.log('Running uiDesignSystemCheck.test.ts...');

const rootDir = process.cwd();

// 1. All core shadcn/ui primitives exist
{
  const requiredPrimitives = [
    'avatar.tsx',
    'badge.tsx',
    'button.tsx',
    'card.tsx',
    'dropdown-menu.tsx',
    'input.tsx',
    'label.tsx',
    'progress.tsx',
    'separator.tsx',
    'tabs.tsx',
    'tooltip.tsx',
  ];
  for (const file of requiredPrimitives) {
    const fullPath = path.join(rootDir, 'src/components/ui', file);
    assert.ok(fs.existsSync(fullPath), `Missing shadcn/ui primitive: ${file}`);
  }
  console.log('✓ Test 1 passed: All 11 shadcn/ui primitives present');
}

// 2. All 4 21st.dev Magic primitives & reduced-motion guards exist
{
  const magicFiles = [
    'SpotlightCard.tsx',
    'KpiBentoCard.tsx',
    'StudyStreakCard.tsx',
    'SplitAuthBackdrop.tsx',
    'index.ts',
  ];
  for (const file of magicFiles) {
    const fullPath = path.join(rootDir, 'src/components/ui/magic', file);
    assert.ok(fs.existsSync(fullPath), `Missing Magic UI component: ${file}`);
  }

  const spotlightSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/ui/magic/SpotlightCard.tsx'),
    'utf8'
  );
  assert.ok(spotlightSrc.includes('prefers-reduced-motion'));
  assert.ok(spotlightSrc.includes('motion-reduce:'));

  const kpiSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/ui/magic/KpiBentoCard.tsx'),
    'utf8'
  );
  assert.ok(kpiSrc.includes('prefers-reduced-motion'));

  const streakSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/ui/magic/StudyStreakCard.tsx'),
    'utf8'
  );
  assert.ok(streakSrc.includes('motion-reduce:'));
  console.log('✓ Test 2 passed: All 21st.dev Magic primitives + reduced-motion guards present');
}

// 3. buildSmoothSparklinePath handles edge cases without NaN
{
  const empty = buildSmoothSparklinePath([]);
  assert.equal(empty.linePath, '');
  assert.equal(empty.areaPath, '');

  const single = buildSmoothSparklinePath([450]);
  assert.ok(single.linePath.startsWith('M '));
  assert.ok(single.linePath.includes(' C '));
  assert.ok(!single.linePath.includes('NaN'));

  const flat = buildSmoothSparklinePath([500, 500, 500, 500]);
  assert.ok(flat.linePath.startsWith('M '));
  assert.ok(!flat.linePath.includes('NaN'));

  const multi = buildSmoothSparklinePath([420, 480, 510, 595, 650], 120, 34);
  assert.ok(multi.linePath.startsWith('M '));
  assert.ok(multi.linePath.includes(' C '));
  assert.ok(multi.areaPath.endsWith(' Z'));
  assert.ok(!multi.linePath.includes('NaN') && !multi.areaPath.includes('NaN'));
  console.log('✓ Test 3 passed: buildSmoothSparklinePath validated for 0, 1, flat & multi-point series');
}

// 4. Critical data-testid contracts remain intact across upgraded Student & Teacher components
{
  const expectedTestIds: Array<[string, string[]]> = [
    [
      'src/components/student/DailyGuidedSessionHeroCard.tsx',
      ['daily-guided-session-hero', 'recommended-task', 'start-daily-guided-session-btn'],
    ],
    [
      'src/components/student/CompactJourneyBar.tsx',
      ['compact-journey-bar', 'compact-journey-toggle'],
    ],
    [
      'src/components/student/StudentCockpitSidebar.tsx',
      ['StudyStreakCard', 'student-sidebar-feedback-box', 'collapsed-autograded-toggle'],
    ],
    [
      'src/components/ui/magic/StudyStreakCard.tsx',
      ['study-streak-card'],
    ],
    [
      'src/components/teacher/inbox/UnifiedGradingInbox.tsx',
      [
        'teacher-work-center',
        'inbox-surface-heading',
        'teacher-inbox-scope',
        'teacher-priority-hero',
        'inbox-next-priority',
        'teacher-manual-filter',
        'teacher-review-filter',
        'teacher-queue-preview',
        'teacher-open-queue',
      ],
    ],
  ];

  for (const [relPath, ids] of expectedTestIds) {
    const content = fs.readFileSync(path.join(rootDir, relPath), 'utf8');
    for (const id of ids) {
      assert.ok(
        content.includes(id),
        `Missing critical data-testid "${id}" in ${relPath}`
      );
    }
  }
  console.log('✓ Test 4 passed: All critical Student & Teacher data-testid hooks intact');
}

console.log('ALL uiDesignSystemCheck TESTS PASSED!');
