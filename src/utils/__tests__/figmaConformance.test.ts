import assert from 'node:assert/strict';
import fs from 'node:fs';
import { releaseFrame } from '../../components/student/exploreFraming';
import path from 'node:path';
// @ts-expect-error ESM helper script without .d.ts
import { buildTokensCss } from '../../../scripts/sync-design-tokens.mjs';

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
  bars?: {
    headerPx: number;
    mapPx: number;
    footerPx: number;
  };
  frames: {
    BP01: { guideNode: string; bookScenes: {source: string; desktopWidthFraction: [number, number]; fit: string}; referenceNode: string; artworkAsset: string; layout: string; panoramaPx: [number, number]; artworkPx: Record<string, [number, number]> };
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
if (baseline.bars) {
  assert.equal(tokenMap.get('--fc-bar-header'), `${baseline.bars.headerPx}PX`);
  assert.equal(tokenMap.get('--fc-bar-map'), `${baseline.bars.mapPx}PX`);
  assert.equal(tokenMap.get('--fc-bar-footer'), `${baseline.bars.footerPx}PX`);
}
console.log('✓ Test 2 passed: spacing scale, typography, button radius & 44px tap target match Figma baseline');

// 3. Check the entire client, including lazy routes and the entry HTML.
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const file = path.join(dir, e.name);
  if (e.isDirectory()) return files(file);
  return /\.(tsx?|css)$/.test(file) && !file.endsWith('.test.ts') ? [file] : [];
});
const indexCss = read('src/index.css');
const utilities = new Set(Array.from(indexCss.matchAll(/--color-(fc-[\w-]+):/g), m => m[1]));
const definitions = new Set<string>();
const references = new Map<string, string>();
for (const rel of [...files('src'), 'index.html']) {
  const source = read(rel);
  assert.doesNotMatch(source, /--(?:atelier|ux|folio|journey|bank|portal|before)-[\w-]+|\b(?:atelier|lucian)-[a-z]+|ui\/lucian\b/i, 'Retired design system in ' + rel);
  const lower = source.toLowerCase();
  for (const hex of baseline.forbiddenLegacyHexesInCoreCss) {
    assert.ok(!lower.includes(hex.toLowerCase()), 'Retired palette ' + hex + ' in ' + rel);
  }
  for (const m of source.matchAll(/var\((--fc-[\w-]+)/g)) references.set(m[1], rel);
  for (const m of source.matchAll(/\b(?:bg|text|border(?:-[trblxy])?|ring|divide|outline|placeholder|accent|caret)-(fc-[\w-]+)/g)) {
    assert.ok(utilities.has(m[1]), 'Unknown color utility ' + m[0] + ' in ' + rel);
  }
  if (!rel.endsWith('.css')) continue;
  if (rel !== 'src/styles/audition-stage.css') {
    assert.doesNotMatch(source, /\.(?:bg|text|border|ring)-(?:slate|indigo|violet|amber|emerald|rose)-\d+/, 'Palette-specific selector in ' + rel);
  }
  if (['src/index.css', 'src/styles/patterns.css', 'src/styles/surfaces.css', 'src/styles/exercise.css', 'src/styles/question-map.css'].includes(rel)) {
    assert.doesNotMatch(source.replace(/\/\*[\s\S]*?\*\//g, ''), /#[a-f0-9]{3,8}\b|\brgba?\(\s*\d/i, 'Use tokens for shared colors in ' + rel);
  }
  for (const m of source.matchAll(/(--fc-[\w-]+)\s*:\s*([^;{}]+)/g)) {
    const [, name, value] = m;
    assert.ok(!value.includes('var(' + name + ')'), 'Self-reference in ' + rel + ' ' + name);
    if (/^--fc-(study|explore|font|radius|space|tap|text)-/.test(name)) {
      assert.equal(rel, 'src/styles/tokens.css', 'Foundation override in ' + rel + ' ' + name);
      assert.ok(!definitions.has(name), 'Duplicate foundation token ' + name);
    }
    definitions.add(name);
  }
}
for (const [name, file] of references) assert.ok(definitions.has(name), 'Unknown token ' + name + ' in ' + file);
for (const role of ['primary', 'paper', 'workspace', 'text', 'divider', 'surface', 'muted', 'error']) {
  assert.equal(tokenMap.get('--fc-ui-' + role), 'VAR(--FC-STUDY-' + role.toUpperCase() + ')');
}
assert.ok(indexCss.includes('@import "./styles/tokens.css";'), 'index.css must import tokens.css first');
assert.ok(indexCss.includes('--color-primary: var(--fc-study-primary);'));
assert.ok(indexCss.includes('--color-background: var(--fc-study-paper);'));

const buttonSrc = read('src/components/ui/button.tsx');
assert.ok(buttonSrc.includes('bg-[var(--fc-study-primary)]'), 'Button default/accent must use --fc-study-primary');
assert.ok(buttonSrc.includes('bg-[var(--fc-explore-gold)]'), 'Button must expose explore (#FFDA79) variant');
assert.ok(buttonSrc.includes('min-h-[var(--fc-tap-min)]'), 'Button must enforce 44px minimum tap target');
console.log('✓ Test 3 passed: no retired palettes or unbound UI variables and Button uses unified tokens');

// 4. Key blueprint frame metrics match Figma 55:2 baseline
const todayCss = read('src/components/student/studentToday.css');
const today = baseline.frames.BP01;
assert.equal(today.referenceNode, '1:371', 'BP01 follows the approved Explore 2 reference');
assert.equal(today.layout, 'panorama');
assert.equal(today.guideNode, '61:459');
assert.equal(today.bookScenes.source, 'recommended-task');
assert.equal(today.bookScenes.fit, 'contain-visible-layers');
const [artWidth, stageWidth] = today.bookScenes.desktopWidthFraction;
assert.ok(todayCss.includes(`width: calc(${artWidth} / ${stageWidth} * 100%)`));
const release = 'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/story-scene-webp-v1/';
const forest = releaseFrame([release + 'robin-hood-3-base.webp']);
assert.ok(forest && forest.x * 1120 <= 111 && (forest.x + forest.width) * 1120 >= 1036);
assert.ok(forest.y * 630 <= 42 && (forest.y + forest.height) * 630 >= 606);
assert.equal(releaseFrame([release + 'ellis-island-3-base.webp'])?.poster, true);
assert.equal(releaseFrame(['/teacher/robin-hood-3-base.webp']), null);
assert.equal(releaseFrame([release + 'robin-hood-3-base.webp', '/custom/light.webp']), null);
assert.ok(fs.statSync(path.join(root, today.artworkAsset)).size > 0);
assert.ok(read('src/components/student/StoryScene.tsx').includes(path.basename(today.artworkAsset)));
for (const doc of ['docs/design-system.md', 'docs/repo-map.md']) {
  assert.ok(read(doc).includes(`node-id=${today.referenceNode.replace(':', '-')}`), doc);
}
const [sceneWidth, sceneHeight] = today.panoramaPx;
assert.ok(todayCss.includes(`aspect-ratio: ${sceneWidth} / ${sceneHeight};`));
for (const [viewport, [w, h]] of Object.entries(baseline.frames.BP01.artworkPx)) {
  const width = Number(viewport.split('x')[0]);
  assert.ok(w >= width * (width < 1024 ? 0.99 : 0.79) && w <= width, viewport);
  assert.ok(Math.abs(w * sceneHeight / sceneWidth - h) <= 1, viewport);
}

const readingCss = read('src/components/reading/readingPractice.css');
assert.ok(readingCss.includes(`max-height: ${baseline.frames.BP03.maxIllustrationHeightAt720Px}px;`));
assert.ok(readingCss.includes('width: 64px;'));
assert.ok(readingCss.includes('min-height: 56px;'));
assert.ok(readingCss.includes('max-width: 48.75rem;'));
console.log('✓ Test 4 passed: frame dimensions match Explore 1:371 and the reading blueprints');

// 5. tokens.css is strictly generated from tests/design-system/figma-baseline.json
assert.equal(
  tokensCss,
  buildTokensCss(baseline),
  'src/styles/tokens.css drifted from figma-baseline.json — run `pnpm run design:sync`'
);
console.log('✓ Test 5 passed: tokens.css matches sync-design-tokens.mjs output byte-for-byte');

console.log('ALL figmaConformance TESTS PASSED!');
