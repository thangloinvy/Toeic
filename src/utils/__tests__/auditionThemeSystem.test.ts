import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUDITION_DANCER_IDENTITY,
  AUDITION_THEME,
  computeStageLightingProfile,
  resolveAuditionMotionProfile,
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

// 3. Self-hosted Typography, Design System Tokens (--fc-audition-*), Reduced Motion & CSP Safety
const baseline = JSON.parse(
  fs.readFileSync(path.join(root, 'tests/design-system/figma-baseline.json'), 'utf8')
) as { auditionTokens?: Record<string, string> };
assert.ok(baseline.auditionTokens, 'figma-baseline.json must declare auditionTokens');
assert.equal(baseline.auditionTokens['--fc-audition-bg'], AUDITION_THEME.bg);
assert.equal(baseline.auditionTokens['--fc-audition-primary'], AUDITION_THEME.primary);
assert.equal(baseline.auditionTokens['--fc-audition-key'], AUDITION_THEME.targetKey);
assert.equal(baseline.auditionTokens['--fc-audition-perfect'], AUDITION_THEME.perfect);
assert.equal(baseline.auditionTokens['--fc-audition-error'], AUDITION_THEME.error);
assert.equal(baseline.auditionTokens['--fc-audition-player'], AUDITION_DANCER_IDENTITY.player.hex);
assert.equal(baseline.auditionTokens['--fc-audition-rival'], AUDITION_DANCER_IDENTITY.rival.hex);

const tokensCss = fs.readFileSync(path.join(root, 'src/styles/tokens.css'), 'utf8');
for (const [token, value] of Object.entries(baseline.auditionTokens)) {
  assert.ok(
    tokensCss.includes(`${token}: ${value};`),
    `tokens.css missing synced ${token}: ${value}`
  );
}

const normalMotion = resolveAuditionMotionProfile(false);
assert.equal(normalMotion.freezeCharacterDance, false);
assert.equal(normalMotion.enableParticlesSpin, true);
assert.equal(normalMotion.preserveBeatBarSignal, true);

const reducedMotion = resolveAuditionMotionProfile(true);
assert.equal(reducedMotion.freezeCharacterDance, true);
assert.equal(reducedMotion.enableParticlesSpin, false);
assert.equal(reducedMotion.enableHandTrails, false);
assert.equal(reducedMotion.enableBurstRing, false);
assert.equal(reducedMotion.enableEqAnimation, false);
assert.equal(reducedMotion.preserveBeatBarSignal, true);

const reducedLight = computeStageLightingProfile({
  beatPulse: 1,
  stageEnergy: 1.6,
  isFever: true,
  isPlayingHud: true,
  inputFocusState: 'hit_space',
  lastGrade: 'PERFECT',
  hitBurst: 1,
  reducedMotion: true,
});
assert.equal(reducedLight.bloomStrength, 0, 'Reduced motion must disable bloom');
assert.ok(reducedLight.pulseScale <= 0.1, 'Reduced motion must minimize stage pulse');
assert.ok(reducedLight.eqScaleFactor <= 0.3, 'Reduced motion must calm EQ bars');
assert.ok(reducedLight.beamOpacityScale <= 0.35, 'Reduced motion must dim beams');

const indexCss = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8');
assert.ok(indexCss.includes('@fontsource/be-vietnam-pro'));
assert.ok(indexCss.includes('@fontsource/space-grotesk'));
assert.ok(indexCss.includes('./styles/audition-stage.css'));

const stageCss = fs.readFileSync(path.join(root, 'src/styles/audition-stage.css'), 'utf8');
for (const token of [
  'var(--fc-audition-bg)',
  'var(--fc-audition-primary)',
  'var(--fc-audition-key)',
  'var(--fc-audition-perfect)',
  'var(--fc-audition-error)',
  '.audition-panel',
  '.audition-btn',
  '.audition-visual-beat-cue',
  'data-reduced-motion="true"',
  'fc-reduce-motion',
  'prefers-reduced-motion: reduce',
]) {
  assert.ok(stageCss.includes(token), `audition-stage.css missing ${token}`);
}
assert.equal(
  /#[0-9a-fA-F]{6}\b/.test(stageCss),
  false,
  'audition-stage.css must consume --fc-audition-* tokens instead of raw hex literals'
);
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
  'resolveAuditionMotionProfile',
  'freezeCharacterDance',
  'inputFocusState',
  '#080B18',
]) {
  assert.ok(stageSrc.includes(token), `Audition3DStage.tsx missing ${token}`);
}

const rawHexClassRe = /(?:bg|text|border|from|via|to|accent|ring)-\[#[0-9a-fA-F]+\]/;
const tinyTextRe = /text-\[(?:8\.5|9|9\.5|10|10\.5|11)px\]/;

const gameSrc = fs.readFileSync(
  path.join(root, 'src/components/vocab/arcade/VocabAuditionGame.tsx'),
  'utf8'
);
for (const token of [
  'audition-theme',
  'audition-num',
  'audition-panel',
  'audition-btn',
  'audition-audio-fallback-banner',
  'audition-retry-audio-btn',
  'audition-visual-beat-cue',
  'reducedMotion={reduceMotion}',
  'AUDITION_DANCER_IDENTITY',
  'AUDITION_THEME',
  'var(--fc-audition-bg)',
  'var(--fc-audition-primary)',
  'var(--fc-audition-key)',
  'var(--fc-audition-perfect)',
  'var(--fc-audition-error)',
  'border-transparent bg-transparent',
]) {
  assert.ok(gameSrc.includes(token), `VocabAuditionGame.tsx missing ${token}`);
}
assert.equal(
  rawHexClassRe.test(gameSrc),
  false,
  'VocabAuditionGame.tsx must not contain raw hex Tailwind utility classes'
);
assert.equal(
  tinyTextRe.test(gameSrc),
  false,
  'VocabAuditionGame.tsx must not use tiny 8.5px-11px text utilities'
);
assert.equal(
  gameSrc.includes('ring-2 ring-inset ring-amber-400/50'),
  false,
  'Competing glowing outer fever ring must be removed'
);

const reportSrc = fs.readFileSync(
  path.join(root, 'src/components/vocab/arcade/AuditionPostDanceReport.tsx'),
  'utf8'
);
for (const token of [
  'audition-theme',
  'audition-num',
  'audition-panel',
  'audition-btn',
  'var(--fc-audition-bg)',
  'var(--fc-audition-primary)',
  'var(--fc-audition-perfect)',
]) {
  assert.ok(reportSrc.includes(token), `AuditionPostDanceReport.tsx missing ${token}`);
}
assert.equal(
  rawHexClassRe.test(reportSrc),
  false,
  'AuditionPostDanceReport.tsx must not contain raw hex Tailwind utility classes'
);
assert.equal(
  reportSrc.includes('bg-indigo-600'),
  false,
  'AuditionPostDanceReport.tsx must use unified --fc-audition-* buttons instead of bg-indigo-600'
);
assert.equal(
  tinyTextRe.test(reportSrc),
  false,
  'AuditionPostDanceReport.tsx must not use tiny 8.5px-11px text utilities'
);

console.log('✓ auditionThemeSystem.test.ts: BP10 tokens, readable typography, audio fallback, unified panels & deep reduced motion verified.');
