import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeAuditionDuelGauge,
  computeShopShowcaseCameraPlan,
  computeStageFormationPlan,
  resolveChoreographyMovePlan,
  resolveDuoCoordinationMode,
  resolveSongArcPhase,
  stepEnergyTierSmoothly,
} from '../auditionChoreographyDirector';

// 1. resolveSongArcPhase covers all 6 song arcs + Fever override
{
  assert.equal(
    resolveSongArcPhase({
      songProgress: 0.5,
      isIntro: true,
      isOutro: false,
      isFinishMove: false,
      isFever: true,
      combo: 8,
    }),
    'intro'
  );
  assert.equal(
    resolveSongArcPhase({
      songProgress: 0.9,
      isIntro: false,
      isOutro: true,
      isFinishMove: true,
      isFever: true,
      combo: 10,
    }),
    'outro'
  );
  assert.equal(
    resolveSongArcPhase({
      songProgress: 0.1,
      isIntro: false,
      isOutro: false,
      isFinishMove: false,
      isFever: false,
      combo: 0,
    }),
    'verse'
  );
  assert.equal(
    resolveSongArcPhase({
      songProgress: 0.3,
      isIntro: false,
      isOutro: false,
      isFinishMove: false,
      isFever: false,
      combo: 1,
    }),
    'buildup'
  );
  assert.equal(
    resolveSongArcPhase({
      songProgress: 0.45,
      isIntro: false,
      isOutro: false,
      isFinishMove: false,
      isFever: false,
      combo: 1,
    }),
    'chorus'
  );
  assert.equal(
    resolveSongArcPhase({
      songProgress: 0.12,
      isIntro: false,
      isOutro: false,
      isFinishMove: false,
      isFever: true,
      combo: 5,
    }),
    'chorus',
    'Fever overrides verse into chorus energy'
  );
  assert.equal(
    resolveSongArcPhase({
      songProgress: 0.88,
      isIntro: false,
      isOutro: false,
      isFinishMove: false,
      isFever: false,
      combo: 0,
    }),
    'finish_move'
  );
  assert.equal(
    resolveSongArcPhase({
      songProgress: 0.5,
      isIntro: false,
      isOutro: false,
      isFinishMove: true,
      isFever: false,
      combo: 0,
    }),
    'finish_move'
  );
  console.log('✓ Test 1 passed: resolveSongArcPhase covers all 6 arcs and Fever override');
}

// 2. resolveChoreographyMovePlan rotates variants even on consecutive identical grades & beat phrases
{
  const counts = { idle: 1, groove: 3, great: 3, perfect: 3, fever: 3, miss: 1 };

  const t1 = resolveChoreographyMovePlan({
    arcPhase: 'verse',
    playerState: 'perfect',
    rivalState: 'groove',
    turnNumber: 1,
    beatFloat: 2,
    combo: 1,
    isFever: false,
    hasRival: true,
    playerVariantCounts: counts,
    rivalVariantCounts: counts,
  });
  const t2 = resolveChoreographyMovePlan({
    arcPhase: 'verse',
    playerState: 'perfect',
    rivalState: 'groove',
    turnNumber: 2,
    beatFloat: 2,
    combo: 2,
    isFever: false,
    hasRival: true,
    playerVariantCounts: counts,
    rivalVariantCounts: counts,
  });
  const t3 = resolveChoreographyMovePlan({
    arcPhase: 'verse',
    playerState: 'perfect',
    rivalState: 'groove',
    turnNumber: 3,
    beatFloat: 2,
    combo: 3,
    isFever: false,
    hasRival: true,
    playerVariantCounts: counts,
    rivalVariantCounts: counts,
  });
  assert.equal(new Set([t1.playerVariantIdx, t2.playerVariantIdx, t3.playerVariantIdx]).size, 3);

  // Beat phrase advancement inside same turn (0 vs 16 beats)
  const b0 = resolveChoreographyMovePlan({
    arcPhase: 'verse',
    playerState: 'groove',
    rivalState: 'groove',
    turnNumber: 2,
    beatFloat: 0,
    combo: 0,
    isFever: false,
    hasRival: true,
    playerVariantCounts: counts,
    rivalVariantCounts: counts,
  });
  const b16 = resolveChoreographyMovePlan({
    arcPhase: 'verse',
    playerState: 'groove',
    rivalState: 'groove',
    turnNumber: 2,
    beatFloat: 16,
    combo: 0,
    isFever: false,
    hasRival: true,
    playerVariantCounts: counts,
    rivalVariantCounts: counts,
  });
  assert.notEqual(b0.playerVariantIdx, b16.playerVariantIdx, '16 beats must rotate variant');
  assert.notEqual(
    b0.rivalVariantIdx,
    b0.playerVariantIdx,
    'Non-unison duel sharing same slot must offset rival variant'
  );

  // Finish Move escalates perfect -> fever and picks acrobatic index 1 or 2
  const fmEven = resolveChoreographyMovePlan({
    arcPhase: 'finish_move',
    playerState: 'perfect',
    rivalState: 'great',
    turnNumber: 4,
    beatFloat: 10,
    combo: 2,
    isFever: false,
    hasRival: true,
    playerVariantCounts: counts,
    rivalVariantCounts: counts,
  });
  const fmOdd = resolveChoreographyMovePlan({
    arcPhase: 'finish_move',
    playerState: 'perfect',
    rivalState: 'great',
    turnNumber: 5,
    beatFloat: 10,
    combo: 2,
    isFever: false,
    hasRival: true,
    playerVariantCounts: counts,
    rivalVariantCounts: counts,
  });
  assert.equal(fmEven.playerSlot, 'fever');
  assert.equal(fmEven.rivalSlot, 'perfect');
  assert.equal(fmEven.playerVariantIdx, 1);
  assert.equal(fmOdd.playerVariantIdx, 2);

  // Chorus + Fever / combo>=3 locks unison sync
  const unison = resolveChoreographyMovePlan({
    arcPhase: 'chorus',
    playerState: 'perfect',
    rivalState: 'great',
    turnNumber: 6,
    beatFloat: 12,
    combo: 3,
    isFever: false,
    hasRival: true,
    playerVariantCounts: counts,
    rivalVariantCounts: counts,
  });
  assert.equal(unison.unisonSync, true);
  assert.equal(unison.rivalSlot, unison.playerSlot);
  assert.equal(unison.rivalVariantIdx, unison.playerVariantIdx);

  // Outro locks unison sync
  const outro = resolveChoreographyMovePlan({
    arcPhase: 'outro',
    playerState: 'groove',
    rivalState: 'great',
    turnNumber: 8,
    beatFloat: 20,
    combo: 4,
    isFever: false,
    hasRival: true,
    playerVariantCounts: counts,
    rivalVariantCounts: counts,
  });
  assert.equal(outro.unisonSync, true);
  assert.equal(outro.playerSlot, 'fever');
  assert.equal(outro.rivalSlot, 'fever');

  // Miss breaks unison and preserves miss slot
  const missCase = resolveChoreographyMovePlan({
    arcPhase: 'chorus',
    playerState: 'miss',
    rivalState: 'perfect',
    turnNumber: 7,
    beatFloat: 12,
    combo: 5,
    isFever: true,
    hasRival: true,
    playerVariantCounts: counts,
    rivalVariantCounts: counts,
  });
  assert.equal(missCase.unisonSync, false);
  assert.equal(missCase.playerSlot, 'miss');
  assert.notEqual(missCase.rivalSlot, 'miss');

  console.log('✓ Test 2 passed: resolveChoreographyMovePlan rotation, escalation, unison & miss guards');
}

// 3. computeStageFormationPlan handles intro, verse spotlight, chorus unison, solo, HUD lookY & reduced motion
{
  const introEarly = computeStageFormationPlan({
    arcPhase: 'intro',
    hasRival: true,
    unisonSync: false,
    playerState: 'idle',
    rivalState: 'idle',
    playerScore: 0,
    rivalScore: 0,
    isFever: false,
    beatFloat: 1,
    introProgress: 0.2,
    isPlayingHud: true,
    reducedMotion: false,
  });
  assert.ok(introEarly.player.yawOffset > 0 && introEarly.rival.yawOffset < 0);
  assert.equal(introEarly.player.lookAt, 'partner');
  assert.equal(introEarly.rival.lookAt, 'partner');

  const introLate = computeStageFormationPlan({
    arcPhase: 'intro',
    hasRival: true,
    unisonSync: false,
    playerState: 'groove',
    rivalState: 'groove',
    playerScore: 0,
    rivalScore: 0,
    isFever: false,
    beatFloat: 6,
    introProgress: 0.8,
    isPlayingHud: true,
    reducedMotion: false,
  });
  assert.equal(introLate.player.lookAt, 'camera');
  assert.equal(introLate.rival.lookAt, 'camera');

  const verseLead = computeStageFormationPlan({
    arcPhase: 'verse',
    hasRival: true,
    unisonSync: false,
    playerState: 'perfect',
    rivalState: 'groove',
    playerScore: 1200,
    rivalScore: 800,
    isFever: false,
    beatFloat: 4,
    isPlayingHud: true,
    reducedMotion: false,
  });
  assert.equal(verseLead.spotlightOwner, 'player');
  assert.ok(verseLead.player.z > 0.3);
  assert.ok(verseLead.rival.z < 0);
  assert.equal(verseLead.rival.lookAt, 'partner');
  assert.ok(verseLead.leftBeamOpacity > verseLead.rightBeamOpacity);

  const chorusUnison = computeStageFormationPlan({
    arcPhase: 'chorus',
    hasRival: true,
    unisonSync: true,
    playerState: 'fever',
    rivalState: 'fever',
    playerScore: 2000,
    rivalScore: 1900,
    isFever: true,
    beatFloat: 8,
    isPlayingHud: true,
    reducedMotion: false,
  });
  assert.ok(Math.abs(chorusUnison.player.x - chorusUnison.rival.x) < 1.0);
  assert.equal(chorusUnison.player.z, chorusUnison.rival.z);
  assert.equal(chorusUnison.spotlightOwner, 'both');

  const solo = computeStageFormationPlan({
    arcPhase: 'verse',
    hasRival: false,
    unisonSync: false,
    playerState: 'groove',
    rivalState: 'groove',
    playerScore: 500,
    rivalScore: 0,
    isFever: false,
    beatFloat: 4,
    isPlayingHud: true,
    reducedMotion: false,
  });
  assert.equal(solo.player.x, 0);

  const lobby = computeStageFormationPlan({
    arcPhase: 'verse',
    hasRival: true,
    unisonSync: false,
    playerState: 'groove',
    rivalState: 'groove',
    playerScore: 0,
    rivalScore: 0,
    isFever: false,
    beatFloat: 4,
    isPlayingHud: false,
    reducedMotion: false,
  });
  const dockOverlay = computeStageFormationPlan({
    arcPhase: 'verse',
    hasRival: true,
    unisonSync: false,
    playerState: 'perfect',
    rivalState: 'groove',
    playerScore: 1200,
    rivalScore: 800,
    isFever: false,
    beatFloat: 4,
    isPlayingHud: true,
    hasBottomDockOverlay: true,
    reducedMotion: false,
  });
  assert.ok(dockOverlay.camera.lookY < 0.85, 'Overlay bottom dock shifts lookY down');
  assert.ok(Math.abs(verseLead.camera.lookY - 0.9) < 1e-6, 'Unobstructed vertical stage frames full body at lookY = 0.9');
  assert.ok(Math.abs(lobby.camera.lookY - 0.9) < 1e-6, 'Lobby frames full body cleanly at lookY = 0.9');

  const portraitCam = computeStageFormationPlan({
    arcPhase: 'verse',
    hasRival: true,
    unisonSync: false,
    playerState: 'groove',
    rivalState: 'groove',
    playerScore: 0,
    rivalScore: 0,
    isFever: false,
    beatFloat: 4,
    isPlayingHud: true,
    viewportAspect: 0.75,
    reducedMotion: false,
  });
  assert.ok(portraitCam.camera.posZ > verseLead.camera.posZ, 'Portrait aspect pulls camera back so both dancers stay framed');

  const normalCam = computeStageFormationPlan({
    arcPhase: 'finish_move',
    hasRival: true,
    unisonSync: false,
    playerState: 'fever',
    rivalState: 'perfect',
    playerScore: 3000,
    rivalScore: 2500,
    isFever: true,
    beatFloat: 6,
    isPlayingHud: true,
    reducedMotion: false,
  });
  const reducedCam = computeStageFormationPlan({
    arcPhase: 'finish_move',
    hasRival: true,
    unisonSync: false,
    playerState: 'fever',
    rivalState: 'perfect',
    playerScore: 3000,
    rivalScore: 2500,
    isFever: true,
    beatFloat: 6,
    isPlayingHud: true,
    reducedMotion: true,
  });
  assert.ok(
    Math.abs(reducedCam.camera.posX) < Math.abs(normalCam.camera.posX),
    'reducedMotion dampens camera pan'
  );
  assert.ok(
    reducedCam.camera.posZ > normalCam.camera.posZ,
    'reducedMotion dampens finish_move zoom-in'
  );

  // 3D vertical frustum framing check: shoes (0.0m) through crown/halo (1.88m) stay inside fov=35°
  const soloFinishMove = computeStageFormationPlan({
    arcPhase: 'finish_move',
    hasRival: false,
    unisonSync: false,
    playerState: 'fever',
    rivalState: 'groove',
    playerScore: 3000,
    rivalScore: 0,
    isFever: true,
    beatFloat: 6,
    isPlayingHud: true,
    reducedMotion: false,
  });
  const halfTan = Math.tan(((35 / 2) * Math.PI) / 180);
  for (const [label, plan] of [
    ['duel finish_move', normalCam],
    ['solo finish_move', soloFinishMove],
  ] as const) {
    const dist = plan.camera.posZ - plan.player.z;
    const centerAtPlayer =
      plan.camera.posY +
      ((plan.camera.lookY - plan.camera.posY) * dist) / Math.max(0.1, plan.camera.posZ);
    const halfH = dist * halfTan;
    const visibleMinY = centerAtPlayer - halfH;
    const visibleMaxY = centerAtPlayer + halfH;
    assert.ok(
      visibleMinY <= 0,
      `${label} clips shoes: visibleMinY=${visibleMinY.toFixed(3)}m`
    );
    assert.ok(
      visibleMaxY >= 1.88,
      `${label} clips head/crown: visibleMaxY=${visibleMaxY.toFixed(3)}m`
    );
  }

  console.log('✓ Test 3 passed: computeStageFormationPlan handles formations, lookY & reduced motion');
}

// 4. computeAuditionDuelGauge handles tie, leads & [12, 88] clamp
{
  const tie = computeAuditionDuelGauge(0, 0);
  assert.deepEqual(tie, { playerPct: 50, rivalPct: 50, leader: 'tie', leadMargin: 0 });

  const playerLead = computeAuditionDuelGauge(1500, 500);
  assert.equal(playerLead.leader, 'player');
  assert.equal(playerLead.playerPct, 75);
  assert.equal(playerLead.rivalPct, 25);
  assert.equal(playerLead.leadMargin, 1000);

  const rivalLead = computeAuditionDuelGauge(300, 700);
  assert.equal(rivalLead.leader, 'rival');
  assert.equal(rivalLead.playerPct, 30);
  assert.equal(rivalLead.rivalPct, 70);

  const extremeHigh = computeAuditionDuelGauge(10000, 10);
  assert.equal(extremeHigh.playerPct, 88);
  assert.equal(extremeHigh.rivalPct, 12);

  const extremeLow = computeAuditionDuelGauge(0, 5000);
  assert.equal(extremeLow.playerPct, 12);
  assert.equal(extremeLow.rivalPct, 88);

  console.log('✓ Test 4 passed: computeAuditionDuelGauge tie, lead & clamping verified');
}

// 5. Source-guard assertions for Audition3DStage & VocabAuditionGame
{
  const root = process.cwd();
  const stageSrc = fs.readFileSync(
    path.join(root, 'src/components/vocab/arcade/Audition3DStage.tsx'),
    'utf8'
  );
  for (const token of [
    'baseRotationY',
    'lookAtTarget',
    'resolveChoreographyMovePlan',
    'computeStageFormationPlan',
    'activeVariantKey',
  ]) {
    assert.ok(stageSrc.includes(token), `Audition3DStage.tsx missing ${token}`);
  }

  const gameSrc = fs.readFileSync(
    path.join(root, 'src/components/vocab/arcade/VocabAuditionGame.tsx'),
    'utf8'
  );
  for (const token of [
    'computeAuditionDuelGauge',
    'data-audition-settings-popover',
    '[@media(hover:hover)_and_(pointer:fine)]:sr-only',
  ]) {
    assert.ok(gameSrc.includes(token), `VocabAuditionGame.tsx missing ${token}`);
  }

  console.log('✓ Test 5 passed: Source-guard wiring verified');
}

// 6. 3D Shop Dressing Room camera auto-focus, orbit & zoom clamping
{
  const halfTan = Math.tan(((35 / 2) * Math.PI) / 180);

  const headCam = computeShopShowcaseCameraPlan({
    focus: 'head',
    viewportAspect: 1.25,
  });
  assert.ok(Math.abs(headCam.camera.lookY - 1.5) < 1e-6);
  const headHalfH = headCam.radius * halfTan;
  assert.ok(
    headCam.camera.lookY - headHalfH <= 1.15 && headCam.camera.lookY + headHalfH >= 1.85,
    `Head close-up must frame [1.15..1.85m], got [${(headCam.camera.lookY - headHalfH).toFixed(2)}..${(headCam.camera.lookY + headHalfH).toFixed(2)}]`
  );

  const auraCam = computeShopShowcaseCameraPlan({ focus: 'aura' });
  const auraHalfH = auraCam.radius * halfTan;
  assert.ok(auraCam.camera.lookY + auraHalfH >= 2.0, 'Aura focus must frame floating halo above head');

  const backCam = computeShopShowcaseCameraPlan({ focus: 'back' });
  assert.ok(Math.abs(backCam.yaw) > 2.0, 'Back focus must orbit behind character to show wings');

  const fullCam = computeShopShowcaseCameraPlan({ focus: 'full' });
  const fullHalfH = fullCam.radius * halfTan;
  assert.ok(fullCam.camera.lookY - fullHalfH <= 0 && fullCam.camera.lookY + fullHalfH >= 1.85);

  const zoomMin = computeShopShowcaseCameraPlan({ focus: 'head', zoomFactor: 0.2 });
  const zoomMax = computeShopShowcaseCameraPlan({ focus: 'head', zoomFactor: 5.0 });
  assert.ok(zoomMin.radius > headCam.radius * 0.6 && zoomMin.radius < headCam.radius * 0.7);
  assert.ok(zoomMax.radius > headCam.radius * 1.4 && zoomMax.radius < headCam.radius * 1.5);

  const turned = computeShopShowcaseCameraPlan({ focus: 'full', yawOffset: Math.PI / 2 });
  assert.ok(Math.abs(turned.camera.posX - turned.radius) < 1e-4, 'Yaw +90° rotates camera to side');

  console.log('✓ Test 6 passed: computeShopShowcaseCameraPlan auto-focus, orbit & zoom clamping verified');
}

// 7. Logical energy stepping & duo partner coordination
{
  assert.equal(stepEnergyTierSmoothly('groove', 'fever'), 'great', 'Must step up max +1 tier per phrase');
  assert.equal(stepEnergyTierSmoothly('great', 'fever'), 'perfect');
  assert.equal(stepEnergyTierSmoothly('perfect', 'fever'), 'fever');
  assert.equal(stepEnergyTierSmoothly('fever', 'miss'), 'miss', 'Miss transition must be immediate');
  assert.equal(stepEnergyTierSmoothly('miss', 'fever'), 'groove', 'Recovery from miss starts gently on groove');
  assert.equal(stepEnergyTierSmoothly('fever', 'groove'), 'perfect', 'Must step down max -1 tier per phrase');

  assert.equal(
    resolveDuoCoordinationMode({
      hasRival: false,
      arcPhase: 'chorus',
      playerState: 'fever',
      rivalState: 'groove',
      isFever: true,
      combo: 5,
    }),
    'solo'
  );
  assert.equal(
    resolveDuoCoordinationMode({
      hasRival: true,
      arcPhase: 'verse',
      playerState: 'groove',
      rivalState: 'groove',
      isFever: false,
      combo: 0,
    }),
    'mirror'
  );
  assert.equal(
    resolveDuoCoordinationMode({
      hasRival: true,
      arcPhase: 'chorus',
      playerState: 'great',
      rivalState: 'great',
      isFever: false,
      combo: 2,
    }),
    'unison'
  );
  assert.equal(
    resolveDuoCoordinationMode({
      hasRival: true,
      arcPhase: 'finish_move',
      playerState: 'perfect',
      rivalState: 'groove',
      isFever: false,
      combo: 1,
    }),
    'call_response'
  );
  assert.equal(
    resolveDuoCoordinationMode({
      hasRival: true,
      arcPhase: 'chorus',
      playerState: 'miss',
      rivalState: 'great',
      isFever: false,
      combo: 0,
    }),
    'call_response'
  );

  const introMove = resolveChoreographyMovePlan({
    arcPhase: 'intro',
    playerState: 'groove',
    rivalState: 'groove',
    turnNumber: 0,
    beatFloat: 0,
    combo: 0,
    isFever: false,
    hasRival: true,
    playerVariantCounts: { groove: 2 },
    rivalVariantCounts: { groove: 2 },
  });
  assert.equal(introMove.playerSlot, 'groove', 'Intro must dance immediately, never wait in idle');
  assert.equal(introMove.rivalSlot, 'groove');

  console.log('✓ Test 7 passed: stepEnergyTierSmoothly & resolveDuoCoordinationMode verified');
}

console.log('ALL auditionChoreographyDirector TESTS PASSED!');
