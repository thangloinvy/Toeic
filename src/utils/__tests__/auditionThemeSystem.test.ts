import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUDITION_DANCER_IDENTITY,
  AUDITION_THEME,
  computeStageLightingProfile,
} from '../auditionThemeTokens';

const root = process.cwd();

// 1. Canonical Palette Tokens & Player vs Rival Identity Differentiation
assert.equal(AUDITION_THEME.bg, '#080B18');
assert.equal(AUDITION_THEME.primary, '#7357FF');
assert.equal(AUDITION_THEME.targetKey, '#30E6FF');
assert.equal(AUDITION_THEME.perfect, '#FFD166');
assert.equal(AUDITION_THEME.error, '#FF5277');
assert.equal(AUDITION_DANCER_IDENTITY.player.hex, '#30E6FF');
assert.equal(AUDITION_DANCER_IDENTITY.rival.hex, '#FF6B9D');
assert.notEqual(
  AUDITION_DANCER_IDENTITY.player.hex,
  AUDITION_DANCER_IDENTITY.rival.hex,
  'Player and rival identity colors must be clearly distinct'
);

// 2. Beat-Reactive Lighting Restraint While Typing
const typingLight = computeStageLightingProfile({
  beatPulse: 0.9,
  stageEnergy: 1.4,
  isFever: false,
  isPlayingHud: true,
  inputFocusState: 'typing',
  lastGrade: null,
  hitBurst: 0,
});
assert.ok(typingLight.pulseScale < 0.5, 'Typing mode must restrain beat pulse');
assert.ok(typingLight.bloomStrength <= 0.12, 'Typing mode must keep bloom low');
assert.ok(typingLight.eqScaleFactor < 0.65, 'Typing mode must calm back LED equalizer');
assert.ok(typingLight.beamOpacityScale < 0.65, 'Typing mode must dim spotlight beams');

const waitLight = computeStageLightingProfile({
  beatPulse: 0.9,
  stageEnergy: 1.4,
  isFever: false,
  isPlayingHud: true,
  inputFocusState: 'wait_yellow',
  lastGrade: null,
  hitBurst: 0,
});
assert.ok(
  waitLight.pulseScale > typingLight.pulseScale && waitLight.bloomStrength > typingLight.bloomStrength,
  'wait_yellow should softly build anticipation above typing calm'
);

const hitLight = computeStageLightingProfile({
  beatPulse: 0.9,
  stageEnergy: 1.4,
  isFever: false,
  isPlayingHud: true,
  inputFocusState: 'hit_space',
  lastGrade: 'PERFECT',
  hitBurst: 0.8,
});
assert.ok(
  hitLight.pulseScale >= 1.0 && hitLight.bloomStrength > waitLight.bloomStrength,
  'hit_space / burst should open up celebratory stage lighting'
);
assert.equal(hitLight.burstColorHex, '#FFD166');

assert.equal(
  computeStageLightingProfile({
    beatPulse: 0.5,
    stageEnergy: 1,
    isFever: false,
    isPlayingHud: true,
    inputFocusState: 'hit_space',
    lastGrade: 'GREAT',
    hitBurst: 0.5,
  }).burstColorHex,
  '#30E6FF'
);
assert.equal(
  computeStageLightingProfile({
    beatPulse: 0.5,
    stageEnergy: 1,
    isFever: false,
    isPlayingHud: true,
    inputFocusState: 'hit_space',
    lastGrade: 'MISS',
    hitBurst: 0.5,
  }).burstColorHex,
  '#FF5277'
);

// 3. Self-hosted Typography, CSS Design System & CSP Safety
const indexCss = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8');
assert.ok(indexCss.includes('@fontsource/be-vietnam-pro'));
assert.ok(indexCss.includes('@fontsource/space-grotesk'));
assert.ok(indexCss.includes('./styles/audition-stage.css'));

const stageCss = fs.readFileSync(path.join(root, 'src/styles/audition-stage.css'), 'utf8');
for (const hex of ['#080B18', '#7357FF', '#30E6FF', '#FFD166', '#FF5277']) {
  assert.ok(stageCss.includes(hex), `audition-stage.css missing ${hex}`);
}
assert.ok(stageCss.includes('.audition-num'));
assert.ok(stageCss.includes('tabular-nums'));

const vercelJson = fs.readFileSync(path.join(root, 'vercel.json'), 'utf8');
assert.ok(
  vercelJson.includes("font-src 'self' data:"),
  'vercel.json must keep strict self-hosted font CSP'
);

// 4. Component Source Guards
const stageSrc = fs.readFileSync(
  path.join(root, 'src/components/vocab/arcade/Audition3DStage.tsx'),
  'utf8'
);
for (const token of [
  'AUDITION_THEME',
  'AUDITION_DANCER_IDENTITY',
  'computeStageLightingProfile',
  'inputFocusState',
  '#080B18',
]) {
  assert.ok(stageSrc.includes(token), `Audition3DStage.tsx missing ${token}`);
}

const gameSrc = fs.readFileSync(
  path.join(root, 'src/components/vocab/arcade/VocabAuditionGame.tsx'),
  'utf8'
);
for (const token of [
  'audition-theme',
  'audition-num',
  'AUDITION_DANCER_IDENTITY',
  'AUDITION_THEME',
  '#080B18',
  '#7357FF',
  '#30E6FF',
  '#FFD166',
  '#FF5277',
  'border-transparent bg-transparent',
]) {
  assert.ok(gameSrc.includes(token), `VocabAuditionGame.tsx missing ${token}`);
}
assert.equal(
  gameSrc.includes('ring-2 ring-inset ring-amber-400/50'),
  false,
  'Competing glowing outer fever ring must be removed'
);

const reportSrc = fs.readFileSync(
  path.join(root, 'src/components/vocab/arcade/AuditionPostDanceReport.tsx'),
  'utf8'
);
assert.ok(reportSrc.includes('audition-theme'));
assert.ok(reportSrc.includes('audition-num'));
assert.ok(reportSrc.includes('#080B18'));
assert.ok(reportSrc.includes('#7357FF'));
assert.ok(reportSrc.includes('#FFD166'));

console.log('✓ auditionThemeSystem.test.ts: Futuristic stage palette, typography, lighting restraint & dancer identity verified.');
