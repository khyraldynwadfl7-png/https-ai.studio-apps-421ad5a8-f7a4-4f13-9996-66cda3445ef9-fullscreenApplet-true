import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAimSwayOffsets,
  createInitialScopeState,
  markShotResolved,
  stepScopeStateMachine,
} from './scopeState';

test('holding SCOPE enters first-person scoping with zoom & breath drain; releasing returns to third-person without firing', () => {
  const state = createInitialScopeState(1);
  assert.equal(state.mode, 'third_person');
  assert.equal(state.zoomRatio, 0);
  assert.equal(state.breath, 1);

  // Hold SCOPE for 0.5s
  let entered = false;
  for (let i = 0; i < 30; i++) {
    const res = stepScopeStateMachine(state, {
      scopeHeld: true,
      firePressed: false,
      crouched: false,
      grounded: true,
      dt: 1 / 60,
    });
    if (res.enteredScope) entered = true;
    assert.equal(res.fired, false);
  }

  assert.equal(entered, true);
  assert.equal(state.mode, 'scoping');
  assert.equal(state.scopeHeld, true);
  assert.equal(state.zoomRatio, 1);
  assert.ok(state.breath < 0.95 && state.breath > 0.7);
  assert.equal(state.ammo, 1);

  // Release SCOPE without pressing FIRE
  const relRes = stepScopeStateMachine(state, {
    scopeHeld: false,
    firePressed: false,
    crouched: false,
    grounded: true,
    dt: 1 / 60,
  });
  assert.equal(relRes.exitedScope, true);
  assert.equal(relRes.fired, false);
  assert.equal(state.mode, 'third_person');
  assert.equal(state.ammo, 1);

  // Breath recovers when unscoped
  for (let i = 0; i < 30; i++) {
    stepScopeStateMachine(state, {
      scopeHeld: false,
      firePressed: false,
      crouched: false,
      grounded: true,
      dt: 1 / 60,
    });
  }
  assert.ok(state.breath > 0.95);
  assert.equal(state.zoomRatio, 0);
});

test('dedicated FIRE button shoots from both scoped and unscoped states, consumes ammo, and locks bullet_cam', () => {
  // 1. Fire while scoping
  const scopedState = createInitialScopeState(1);
  stepScopeStateMachine(scopedState, {
    scopeHeld: true,
    firePressed: false,
    crouched: true,
    grounded: true,
    dt: 0.2,
  });
  const fireWhileScoped = stepScopeStateMachine(scopedState, {
    scopeHeld: true,
    firePressed: true,
    crouched: true,
    grounded: true,
    dt: 1 / 60,
  });
  assert.equal(fireWhileScoped.fired, true);
  assert.equal(fireWhileScoped.exitedScope, true);
  assert.equal(scopedState.mode, 'bullet_cam');
  assert.equal(scopedState.ammo, 0);
  assert.equal(scopedState.scopeHeld, false);

  // Cannot fire or scope again in bullet_cam or resolved
  const secondFire = stepScopeStateMachine(scopedState, {
    scopeHeld: true,
    firePressed: true,
    crouched: true,
    grounded: true,
    dt: 1 / 60,
  });
  assert.equal(secondFire.fired, false);
  assert.equal(secondFire.enteredScope, false);

  markShotResolved(scopedState);
  assert.equal(scopedState.mode, 'resolved');

  // 2. Fire directly from third-person hip/shoulder view
  const hipState = createInitialScopeState(1);
  const fireFromHip = stepScopeStateMachine(hipState, {
    scopeHeld: false,
    firePressed: true,
    crouched: false,
    grounded: true,
    dt: 1 / 60,
  });
  assert.equal(fireFromHip.fired, true);
  assert.equal(hipState.mode, 'bullet_cam');
  assert.equal(hipState.ammo, 0);
});

test('crouching steadies aim sway and slows breath drain compared to standing or airborne', () => {
  const standState = createInitialScopeState(1);
  const crouchState = createInitialScopeState(1);

  for (let i = 0; i < 60; i++) {
    stepScopeStateMachine(standState, {
      scopeHeld: true,
      firePressed: false,
      crouched: false,
      grounded: true,
      dt: 1 / 60,
    });
    stepScopeStateMachine(crouchState, {
      scopeHeld: true,
      firePressed: false,
      crouched: true,
      grounded: true,
      dt: 1 / 60,
    });
  }

  assert.ok(
    crouchState.breath > standState.breath,
    'Crouching should conserve more breath while scoping',
  );

  const standSway = computeAimSwayOffsets(standState);
  const crouchSway = computeAimSwayOffsets(crouchState);
  assert.ok(crouchSway.swayAmplitude < standSway.swayAmplitude);

  standState.grounded = false;
  const airSway = computeAimSwayOffsets(standState);
  assert.ok(airSway.swayAmplitude > standSway.swayAmplitude);
});
