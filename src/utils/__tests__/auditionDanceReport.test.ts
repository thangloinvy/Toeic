import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildAuditionDanceCatalogReport,
} from '../auditionDanceReport';
import type { AuditionAnimationManifestPack } from '../mixamoVrmRetarget';
import type { AuditionDanceClipRecord, AuditionSongRecord } from '../../types';

const root = process.cwd();

// 1. Read real manifest.json and verify all 14 active MoCap dances (6 core + 8 GitHub Release)
const rawManifest = JSON.parse(
  fs.readFileSync(path.join(root, 'public/models/audition/animations/manifest.json'), 'utf8')
) as { clips: Record<string, string>; variants: Record<string, string[]> };

const manifestPack: AuditionAnimationManifestPack = {
  clips: Object.fromEntries(
    Object.entries(rawManifest.clips).map(([k, v]) => [
      k,
      v.startsWith('http') || v.startsWith('/') ? v : `/models/audition/animations/${v}`,
    ])
  ),
  variants: rawManifest.variants,
};

const sampleSongs: AuditionSongRecord[] = [
  {
    id: 'song-1',
    title: 'APT. Class Mix',
    artist: 'Class',
    vibe: 'Pop',
    audio_url: 'https://example.com/apt.mp3',
    bpm: 149,
    accent_hex: '#7357FF',
    secondary_hex: '#30E6FF',
    is_active: true,
    created_at: '2026-12-20T00:00:00.000Z',
  },
];

const report = buildAuditionDanceCatalogReport({
  manifestPack,
  teacherClips: [],
  teacherSongs: sampleSongs,
});

assert.equal(report.totals.totalActiveMoves, 14);
assert.equal(report.totals.builtInCoreCount, 6);
assert.equal(report.totals.githubReleaseCount, 8);
assert.equal(report.totals.teacherCustomCount, 0);
assert.equal(report.totals.coveredSlotCount, 6);
assert.equal(report.totals.overriddenSlotCount, 0);
assert.equal(report.totals.totalSongsCount, 5);
assert.equal(report.totals.teacherSongsCount, 1);
assert.equal(report.totals.builtInSongsCount, 4);

const countBySlot = Object.fromEntries(report.slots.map((s) => [s.slot, s.activeMoves.length]));
assert.deepEqual(countBySlot, {
  idle: 1,
  groove: 3,
  great: 3,
  perfect: 3,
  fever: 3,
  miss: 1,
});

const releaseMoveNames = report.slots
  .flatMap((s) => s.activeMoves)
  .filter((m) => m.source === 'github_release')
  .map((m) => m.name);

for (const expectedName of [
  'Charleston',
  'Lindy Hop',
  'Dance Twist',
  'Macarena',
  'Pirouette',
  'Salsa Spin',
  'Breakdance',
  'Jump Twist',
]) {
  assert.ok(
    releaseMoveNames.includes(expectedName),
    `Expected GitHub Release dance "${expectedName}" in active report`
  );
}

assert.equal(report.arcGuide.length, 6);
const teacherSongRow = report.songUsages.find((r) => r.id === 'teacher:song-1');
assert.ok(teacherSongRow);
assert.equal(teacherSongRow.danceTimeScaleNormal, 1.49);
assert.equal(teacherSongRow.activeMoveCount, 14);

// 2. Teacher override behavior: active overrides shadow built-in, inactive does NOT
const activeOverride: AuditionDanceClipRecord = {
  id: 'dc-1',
  title: 'Custom HipHop',
  slot: 'groove',
  clip_url: 'https://example.com/custom_hiphop.vrma',
  is_active: true,
  created_at: '2026-12-20T00:00:00.000Z',
};
const inactiveOverride: AuditionDanceClipRecord = {
  id: 'dc-2',
  title: 'Disabled Salsa',
  slot: 'perfect',
  clip_url: 'https://example.com/disabled_salsa.vrma',
  is_active: false,
  created_at: '2026-12-20T00:00:00.000Z',
};

const overriddenReport = buildAuditionDanceCatalogReport({
  manifestPack,
  teacherClips: [activeOverride, inactiveOverride],
  teacherSongs: sampleSongs,
});
const grooveSlot = overriddenReport.slots.find((s) => s.slot === 'groove')!;
const perfectSlot = overriddenReport.slots.find((s) => s.slot === 'perfect')!;
assert.equal(grooveSlot.overriddenByTeacher, true);
assert.equal(grooveSlot.activeMoves.length, 1);
assert.equal(grooveSlot.shadowedMoves.length, 3);
assert.equal(grooveSlot.activeMoves[0].source, 'teacher_custom');
assert.equal(perfectSlot.overriddenByTeacher, false);
assert.equal(perfectSlot.activeMoves.length, 3);
assert.equal(overriddenReport.totals.totalActiveMoves, 12);
assert.equal(overriddenReport.totals.teacherCustomCount, 1);
assert.equal(overriddenReport.totals.overriddenSlotCount, 1);

// 3. Static source guards
const reportCompSrc = fs.readFileSync(
  path.join(root, 'src/components/teacher/TeacherAuditionDanceReport.tsx'),
  'utf8'
);
for (const token of [
  'data-audition-dance-report',
  'data-audition-dance-inventory',
  'data-audition-arc-guide',
  'data-audition-song-dance-table',
]) {
  assert.ok(reportCompSrc.includes(token), `TeacherAuditionDanceReport missing ${token}`);
}

const panelSrc = fs.readFileSync(
  path.join(root, 'src/components/teacher/TeacherAuditionSongsPanel.tsx'),
  'utf8'
);
assert.ok(panelSrc.includes('fetchAuditionAnimationManifestPack'));
assert.ok(panelSrc.includes('buildAuditionDanceCatalogReport'));
assert.ok(panelSrc.includes('TeacherAuditionDanceReport'));
assert.equal(
  panelSrc.includes('Đang dùng 6 điệu MoCap'),
  false,
  'Outdated 6-dance empty state text must be replaced'
);

console.log('✓ auditionDanceReport.test.ts: 14 active MoCap dances, overrides, 6 arcs & teacher report wiring verified.');
