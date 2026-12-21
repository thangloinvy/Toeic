import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

interface FigmaBaseline {
  tokens: Record<string, string>;
  spacingScalePx: number[];
  typography: {
    uiFontIncludes: string;
    uiSizeRangePx: [number, number];
    readingFontIncludes: string;
    readingSizeRangePx: [number, number];
  };
  components: {
    buttonRadiusRangePx: [number, number];
    minTapTargetPx: number;
    studyPrimaryButtonBg: string;
    explorePrimaryButtonBg: string;
    readingSurfaceBg: string;
    questionSurfaceBg: string;
  };
  frames: {
    BP01: { desktop1440ColumnsPx: [number, number]; laptop1280ColumnsPx: [number, number] };
    BP03: { defaultSplitPct: number; railWidthPx: number; headerMinHeightPx: number; maxIllustrationHeightAt720Px: number };
    BP04: { singleColumnMaxWidthPx: number };
  };
  forbiddenLegacyHexesInCoreCss: string[];
}

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const baseline = JSON.parse(read('tests/design-system/figma-baseline.json')) as FigmaBaseline;

console.log('Running figmaConformance.test.ts...');

// 1. Canonical tokens.css matches live Figma Student Web v4.1 snapshot 1:1
const tokensCss = read('src/styles/tokens.css');
const tokenMap = new Map<string, string>();
for (const m of tokensCss.matchAll(/(--fc-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
  tokenMap.set(m[1], m[2].trim().toUpperCase());
}

for (const [name, expected] of Object.entries(baseline.tokens)) {
  const actual = tokenMap.get(name);
  assert.equal(actual, expected.toUpperCase(), `Token mismatch for ${name}: got ${actual}, expected Figma ${expected}`);
}
console.log(`✓ Test 1 passed: all ${Object.keys(baseline.tokens).length} Figma Student Web v4.1 tokens match tokens.css`);

// 2. Spacing scale, typography, radius, and tap-target tokens
const expectedSpacingVars: Array<[string, number]> = [
  ['--fc-space-1', 4],
  ['--fc-space-2', 8],
  ['--fc-space-3', 12],
  ['--fc-space-4', 16],
  ['--fc-space-6', 24],
  ['--fc-space-8', 32],
  ['--fc-space-12', 48],
];
for (const [varName, px] of expectedSpacingVars) {
  assert.equal(tokenMap.get(varName), `${px}PX`, `Spacing ${varName} must be ${px}px`);
}
assert.ok(tokensCss.includes(`"${baseline.typography.uiFontIncludes}"`), 'UI font must include Be Vietnam Pro');
assert.ok(tokensCss.includes(`"${baseline.typography.readingFontIncludes}`), 'Reading font must include Lora');
assert.equal(tokenMap.get('--fc-text-reading-laptop'), `${baseline.typography.readingSizeRangePx[0]}PX`);
assert.equal(tokenMap.get('--fc-text-reading-desktop'), `${baseline.typography.readingSizeRangePx[1]}PX`);
assert.equal(tokenMap.get('--fc-text-ui-sm'), `${baseline.typography.uiSizeRangePx[0]}PX`);
assert.equal(tokenMap.get('--fc-text-ui-lg'), `${baseline.typography.uiSizeRangePx[1]}PX`);
assert.equal(tokenMap.get('--fc-radius-button'), `${baseline.components.buttonRadiusRangePx[0]}PX`);
assert.equal(tokenMap.get('--fc-radius-option'), `${baseline.components.buttonRadiusRangePx[1]}PX`);
assert.equal(tokenMap.get('--fc-tap-min'), `${baseline.components.minTapTargetPx}PX`);
console.log('✓ Test 2 passed: spacing scale, typography, button radius & 44px tap target match Figma baseline');

// 3. Core CSS layers are pure aliases with zero stale legacy hex overrides
const coreCssFiles = [
  'src/styles/atelier.css',
  'src/styles/lucian-tokens.css',
  'src/components/reading/readingEdition.css',
  'src/components/teacher/assignments/assignmentBank.css',
];
for (const rel of coreCssFiles) {
  const lower = read(rel).toLowerCase();
  for (const hex of baseline.forbiddenLegacyHexesInCoreCss) {
    assert.ok(!lower.includes(hex.toLowerCase()), `Forbidden legacy hex ${hex} found in ${rel}`);
  }
}
const atelierCss = read('src/styles/atelier.css');
assert.ok(atelierCss.includes('--atelier-action: var(--fc-study-primary);'));
assert.ok(atelierCss.includes('--ux-accent: var(--fc-study-primary);'));
assert.ok(atelierCss.includes('--atelier-paper: var(--fc-study-paper);'));
assert.ok(atelierCss.includes('--atelier-inset: var(--fc-study-workspace);'));

const indexCss = read('src/index.css');
assert.ok(indexCss.includes('@import "./styles/tokens.css";'), 'index.css must import tokens.css first');
assert.ok(indexCss.includes('--color-primary: var(--fc-study-primary);'));
assert.ok(indexCss.includes('--color-background: var(--fc-study-paper);'));

const buttonSrc = read('src/components/ui/button.tsx');
assert.ok(buttonSrc.includes('bg-[var(--fc-study-primary)]'), 'Button default/accent must use --fc-study-primary');
assert.ok(buttonSrc.includes('bg-[var(--fc-explore-gold)]'), 'Button must expose explore (#FFDA79) variant');
assert.ok(buttonSrc.includes('min-h-[var(--fc-tap-min)]'), 'Button must enforce 44px minimum tap target');
console.log('✓ Test 3 passed: legacy CSS layers are pure aliases and Button uses unified tokens');

// 4. Key blueprint frame metrics match Figma 55:2 baseline
const todayCss = read('src/components/student/studentToday.css');
assert.ok(todayCss.includes(`${baseline.frames.BP01.desktop1440ColumnsPx[0]}px minmax(0, 1fr) ${baseline.frames.BP01.desktop1440ColumnsPx[1]}px`));
assert.ok(todayCss.includes(`${baseline.frames.BP01.laptop1280ColumnsPx[0]}px minmax(0, 1fr) ${baseline.frames.BP01.laptop1280ColumnsPx[1]}px`));

const readingCss = read('src/components/reading/readingPractice.css');
assert.ok(readingCss.includes(`max-height: ${baseline.frames.BP03.maxIllustrationHeightAt720Px}px;`));
assert.ok(readingCss.includes('width: 64px;'));
assert.ok(readingCss.includes('min-height: 56px;'));
assert.ok(readingCss.includes('max-width: 48.75rem;'));
console.log('✓ Test 4 passed: blueprint frame dimensions match Figma 55:2 baseline');

console.log('ALL figmaConformance TESTS PASSED!');
