export type ScopeViewMode =
  | 'third_person'
  | 'scoping'
  | 'bullet_cam'
  | 'resolved';

export interface ScopeFireState {
  mode: ScopeViewMode;
  scopeHeld: boolean;
  zoomRatio: number; // 0 = third-person, 1 = full first-person scope zoom
  breath: number; // 0..1 steadiness gauge
  swayTime: number;
  ammo: number;
  crouched: boolean;
  grounded: boolean;
}

export interface ScopeStepInput {
  scopeHeld: boolean;
  firePressed: boolean;
  crouched: boolean;
  grounded: boolean;
  dt: number;
}

export interface ScopeStepResult {
  fired: boolean;
  enteredScope: boolean;
  exitedScope: boolean;
}

export function createInitialScopeState(ammo = 1): ScopeFireState {
  return {
    mode: 'third_person',
    scopeHeld: false,
    zoomRatio: 0,
    breath: 1.0,
    swayTime: 0,
    ammo,
    crouched: false,
    grounded: true,
  };
}

/**
 * Pure deterministic Scope / Fire / Breath state machine.
 * - Holding SCOPE transitions third_person <-> scoping (first-person ADS with zoom + breath hold).
 * - Releasing SCOPE returns to third_person without firing.
 * - Pressing FIRE fires immediately if ammo > 0 (from either third-person or scoped view) and enters bullet_cam.
 */
export function stepScopeStateMachine(
  state: ScopeFireState,
  input: ScopeStepInput,
): ScopeStepResult {
  const dt = Math.min(Math.max(input.dt, 0), 0.1);
  state.swayTime += dt;
  state.crouched = input.crouched;
  state.grounded = input.grounded;

  let fired = false;
  let enteredScope = false;
  let exitedScope = false;

  if (state.mode === 'bullet_cam' || state.mode === 'resolved') {
    state.scopeHeld = false;
    state.zoomRatio = Math.max(0, state.zoomRatio - dt * 10);
    return { fired: false, enteredScope: false, exitedScope: false };
  }

  // Handle dedicated FIRE trigger (works from third-person OR while scoping)
  if (input.firePressed && state.ammo > 0) {
    state.ammo -= 1;
    if (state.scopeHeld) {
      exitedScope = true;
    }
    state.scopeHeld = false;
    state.mode = 'bullet_cam';
    state.zoomRatio = 0;
    fired = true;
    return { fired, enteredScope, exitedScope };
  }

  // Handle SCOPE hold-to-ADS state transitions
  if (input.scopeHeld && !state.scopeHeld) {
    state.scopeHeld = true;
    state.mode = 'scoping';
    enteredScope = true;
  } else if (!input.scopeHeld && state.scopeHeld) {
    state.scopeHeld = false;
    state.mode = 'third_person';
    exitedScope = true;
  }

  // Smooth zoom & breath updates
  if (state.scopeHeld) {
    const drainRate = input.crouched ? 0.14 : 0.23;
    state.breath = Math.max(0, state.breath - dt * drainRate);
    state.zoomRatio = Math.min(1, state.zoomRatio + dt * 7.5);
  } else {
    const recoverRate = input.crouched ? 0.55 : 0.42;
    state.breath = Math.min(1, state.breath + dt * recoverRate);
    state.zoomRatio = Math.max(0, state.zoomRatio - dt * 7.5);
  }

  return { fired, enteredScope, exitedScope };
}

export function markShotResolved(state: ScopeFireState): void {
  state.scopeHeld = false;
  state.mode = 'resolved';
  state.zoomRatio = 0;
}

export function computeAimSwayOffsets(state: ScopeFireState): {
  swayYaw: number;
  swayPitch: number;
  swayAmplitude: number;
} {
  let amp: number;
  if (state.scopeHeld) {
    // Breath steadies the scope; low breath introduces tremor
    amp = (1 - state.breath) * 0.0065 + 0.00045;
  } else {
    amp = 0.0022;
  }
  if (state.crouched) amp *= 0.55;
  if (!state.grounded) amp *= 2.4;

  return {
    swayYaw: Math.sin(state.swayTime * 1.45) * amp,
    swayPitch: Math.cos(state.swayTime * 2.15) * amp * 0.8,
    swayAmplitude: amp,
  };
}
