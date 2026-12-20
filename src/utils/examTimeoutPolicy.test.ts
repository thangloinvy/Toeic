import assert from 'node:assert/strict';
import {
  getExamTimeoutBannerCopy,
  resolveExamTimeoutStage,
} from './examTimeoutPolicy';

// Unlimited time stays unlocked
{
  const state = resolveExamTimeoutStage({
    limitSec: 0,
    elapsedSec: 9999,
    submitting: false,
    offlineQueued: false,
  });
  assert.deepEqual(state, { stage: 'normal', remainingSec: 0, isLocked: false });
  assert.equal(getExamTimeoutBannerCopy(state.stage), null);
}

// Normal > 2 minutes remaining
{
  const state = resolveExamTimeoutStage({
    limitSec: 600,
    elapsedSec: 200,
    submitting: false,
    offlineQueued: false,
  });
  assert.deepEqual(state, { stage: 'normal', remainingSec: 400, isLocked: false });
  assert.equal(getExamTimeoutBannerCopy(state.stage), null);
}

// Warning <= 2 minutes
{
  const state = resolveExamTimeoutStage({
    limitSec: 600,
    elapsedSec: 480,
    submitting: false,
    offlineQueued: false,
  });
  assert.deepEqual(state, { stage: 'warning_2m', remainingSec: 120, isLocked: false });
  assert.equal(getExamTimeoutBannerCopy(state.stage), null);
}

// Critical <= 1 minute shows calm caution banner, still unlocked
{
  const state = resolveExamTimeoutStage({
    limitSec: 600,
    elapsedSec: 540,
    submitting: false,
    offlineQueued: false,
  });
  assert.deepEqual(state, { stage: 'critical_1m', remainingSec: 60, isLocked: false });
  const copy = getExamTimeoutBannerCopy(state.stage);
  assert.equal(copy?.tone, 'caution');
}

// Expired states lock inputs strictly
{
  const sub = resolveExamTimeoutStage({
    limitSec: 600,
    elapsedSec: 600,
    submitting: true,
    offlineQueued: false,
  });
  assert.deepEqual(sub, { stage: 'expired_submitting', remainingSec: 0, isLocked: true });
  assert.equal(getExamTimeoutBannerCopy(sub.stage)?.tone, 'danger');

  const off = resolveExamTimeoutStage({
    limitSec: 600,
    elapsedSec: 615,
    submitting: false,
    offlineQueued: true,
  });
  assert.deepEqual(off, { stage: 'expired_offline', remainingSec: 0, isLocked: true });
  assert.equal(getExamTimeoutBannerCopy(off.stage)?.tone, 'danger');

  const locked = resolveExamTimeoutStage({
    limitSec: 600,
    elapsedSec: 605,
    submitting: false,
    offlineQueued: false,
  });
  assert.deepEqual(locked, { stage: 'expired_locked', remainingSec: 0, isLocked: true });
  assert.equal(getExamTimeoutBannerCopy(locked.stage)?.tone, 'danger');
}

console.log('PASS examTimeoutPolicy');
