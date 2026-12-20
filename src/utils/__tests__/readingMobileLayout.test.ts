import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

// 1. Fixed invalid CSS keyframe percentage in bookshelfFirefly.css
{
  const css = read('src/components/reading/bookshelfFirefly.css');
  assert.ok(!css.includes('10.18.08%'), 'Invalid keyframe percentage 10.18.08% must be removed');
  assert.ok(css.includes('10.18%'), 'Expected corrected 10.18% keyframe stop');
}

// 2. Single-row horizontally scrollable LucianElasticTabs + width-driven thumb
{
  const tsx = read('src/components/ui/lucian/LucianElasticTabs.tsx');
  assert.ok(tsx.includes('flex-nowrap overflow-x-auto'), 'LucianElasticTabs must stay on 1 scrollable row');
  assert.ok(!tsx.includes('flex-wrap sm:flex-nowrap'), 'LucianElasticTabs must not wrap onto 2 rows on mobile');
  assert.ok(tsx.includes("'--w'"), 'LucianElasticTabs thumb must track explicit width (--w)');

  const tokens = read('src/styles/lucian-tokens.css');
  assert.ok(tokens.includes('width: var(--w, 0px)'), 'lucian-elastic-thumb must use width: var(--w)');
}

// 3. LucianSlidingPillTabs prevents clipping mid-word on sm scrollable strips
{
  const tsx = read('src/components/ui/lucian/LucianSlidingPillTabs.tsx');
  assert.ok(tsx.includes('w-max max-w-none'), 'sm sliding pill track must size to max-content inside overflow wrapper');
}

// 4. StudentWorkspaceNavBar hides duplicate mobile back & quickLinks
{
  const tsx = read('src/components/student/StudentWorkspaceNavBar.tsx');
  assert.ok(tsx.includes('hidden md:inline-flex'), 'Back-home button must hide on mobile (<md)');
  assert.ok(tsx.includes('hidden md:flex'), 'quickLinks row must hide on mobile (<md)');
}

// 5. readingPractice.css mobile sticky header, no max-width:40% title clamp, no 54dvh trap, sticky footer & sheets
{
  const css = read('src/components/reading/readingPractice.css');
  assert.ok(css.includes('max-width: none;'), 'Mobile .edition-book-title must clear desktop max-width: 40%');
  assert.ok(!css.includes('max-height: 54dvh'), 'Mobile exercise scroll trap (54dvh) must be removed');
  assert.ok(css.includes('.edition-toc-sheet'), 'Expected TOC Bottom Sheet styling');
  assert.ok(css.includes('.edition-tools-sheet'), 'Expected Aa Utility Sheet styling');
  assert.ok(css.includes('position: sticky;') && css.includes('bottom: 0;'), 'Expected sticky mobile footer bar');
  assert.ok(css.includes('white-space: normal;'), 'Mobile .book-missing must allow wrapping so it does not collide with Lưu nháp');
}

// 6. readingEdition.css removes 64dvh mobile trap & split top: calc(100% + 2.8rem) overlap
{
  const css = read('src/components/reading/readingEdition.css');
  assert.ok(!css.includes('max-height: 64dvh'), 'Mobile story scroll trap (64dvh) must be removed');
  assert.ok(!css.includes('calc(100% + 2.8rem)'), 'Fragile split TOC offset must be removed');
}

// 7. readingQuestionNavigator.css uses :focus-visible instead of bare :focus
{
  const css = read('src/components/reading/readingQuestionNavigator.css');
  assert.ok(
    css.includes('[data-reading-nav-anchor]:focus-visible'),
    'readingQuestionNavigator.css must use :focus-visible for nav anchors'
  );
  assert.ok(
    !css.includes('[data-reading-nav-anchor]:focus,'),
    'Bare :focus outline on nav anchors must be replaced with :focus-visible'
  );
}

console.log('✓ readingMobileLayout.test.ts: All mobile Extensive Reading layout invariants passed!');
