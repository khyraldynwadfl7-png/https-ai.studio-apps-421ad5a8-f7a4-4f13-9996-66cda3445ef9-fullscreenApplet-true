import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOOD_OVERLAY_MAX_ALPHA,
  MAX_HEALTH,
  REGEN_DELAY,
  REGEN_RATE,
  STIM_BOOST_DURATION,
  STIM_FOV_BOOST,
  STIM_HEAL_RATE,
  STIM_STAB_TIME,
  applyVitalityDamage,
  createVitalityState,
  startStimShot,
  stepVitality,
} from './playerVitality';

test('auto-regen waits full 4s delay after damage then regenerates at 15 HP/s', () => {
  const state = createVitalityState(MAX_HEALTH);
  applyVitalityDamage(state, 50, 10.0);
  assert.equal(state.hp, 50);

  // Before 4s delay completes -> no regen
  const before = stepVitality(state, 13.5, 0.05);
  assert.equal(before.isRegenerating, false);
  assert.equal(state.hp, 50);

  // At 4s delay -> regenerates smoothly at 15 HP/s
  const dt = 0.1;
  const after = stepVitality(state, 10.0 + REGEN_DELAY, dt);
  assert.equal(after.isRegenerating, true);
  assert.ok(Math.abs(state.hp - (50 + REGEN_RATE * dt)) < 0.001);

  // New damage resets regen delay
  applyVitalityDamage(state, 10, 14.2);
  const reset = stepVitality(state, 15.0, 0.1);
  assert.equal(reset.isRegenerating, false);
});

test('bloodOverlayAlpha smoothly lerps toward (1 - hp/maxHp) * 0.7', () => {
  const state = createVitalityState(100);
  applyVitalityDamage(state, 100, 0);
  assert.equal(state.hp, 0);

  stepVitality(state, 0.1, 0.05);
  assert.ok(state.bloodOverlayAlpha > 0 && state.bloodOverlayAlpha < BLOOD_OVERLAY_MAX_ALPHA);

  for (let i = 0; i < 60; i++) {
    stepVitality(state, 0.1 + i * 0.05, 0.05);
  }
  assert.ok(Math.abs(state.bloodOverlayAlpha - BLOOD_OVERLAY_MAX_ALPHA) < 0.01);
});

test('Stim Shot refuses when full HP or already healing, stabs at 0.4s, heals rapidly, surges FOV +8°, and resets cleanly', () => {
  const state = createVitalityState(100);
  assert.equal(startStimShot(state), false, 'Should not use Stim Shot at full HP');

  applyVitalityDamage(state, 80, 0);
  assert.equal(state.hp, 20);
  assert.equal(startStimShot(state), true);
  assert.equal(startStimShot(state), false, 'Should not restart while already healing');

  // Pre-stab phase (0.0 -> 0.35s): no sound, no rapid heal, no FOV boost
  let soundCount = 0;
  for (let i = 0; i < 7; i++) {
    const res = stepVitality(state, i * 0.05, 0.05);
    if (res.triggerStimSound) soundCount++;
    assert.equal(res.fovOffset, 0);
  }
  assert.equal(soundCount, 0);
  assert.equal(state.hp, 20);

  // Cross 0.4s stab mark -> sound fires once, rapid heal begins
  const stabRes = stepVitality(state, STIM_STAB_TIME, 0.06);
  assert.equal(stabRes.triggerStimSound, true);
  soundCount++;

  // Advance to midpoint of 0.8s boost -> FOV near +8°, HP rapidly recovering
  let peakFov = 0;
  let hpMid = 0;
  for (let i = 0; i < 16; i++) {
    const res = stepVitality(state, 0.45 + i * 0.05, 0.05);
    if (res.triggerStimSound) soundCount++;
    if (res.fovOffset > peakFov) peakFov = res.fovOffset;
    if (i === 7) hpMid = state.hp;
  }

  assert.equal(soundCount, 1, 'Stim sound must trigger exactly once at stab moment');
  assert.ok(peakFov > STIM_FOV_BOOST * 0.96, `Expected peak FOV boost ~+${STIM_FOV_BOOST}°, got ${peakFov}`);
  assert.ok(
    hpMid > 20 + STIM_HEAL_RATE * (STIM_BOOST_DURATION * 0.35),
    `Expected rapid heal at ~120 HP/s, got mid HP=${hpMid}`,
  );
  assert.equal(state.hp, 100, 'Stim Shot should restore HP to max');
  assert.equal(state.isHealing, false, 'Stim Shot should cleanly finish after 1.2s');
});
