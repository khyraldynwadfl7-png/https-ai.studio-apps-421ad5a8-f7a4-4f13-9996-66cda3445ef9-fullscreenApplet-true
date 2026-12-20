export const MAX_HEALTH = 100;
export const REGEN_DELAY = 4.0; // seconds after last damage before auto-regen starts
export const REGEN_RATE = 15.0; // HP per second during auto-regen

export const STIM_STAB_TIME = 0.4; // seconds until needle enters forearm & sound plays
export const STIM_BOOST_DURATION = 0.8; // seconds of rapid heal + cinematic FOV surge
export const STIM_TOTAL_DURATION = STIM_STAB_TIME + STIM_BOOST_DURATION; // 1.2s total
export const STIM_HEAL_RATE = 120.0; // HP per second during stim boost
export const STIM_FOV_BOOST = 8.0; // peak FOV surge in degrees

export const BLOOD_OVERLAY_MAX_ALPHA = 0.7;
export const BLOOD_OVERLAY_LERP_SPEED = 5.0;

export const HITMARKER_DURATION = 0.15; // seconds (matches CoDFeelEffects WaitForSeconds(0.15f))
export const HIT_SHAKE_DURATION = 0.08; // seconds (matches ShakeCamera(0.08f, 0.05f))
export const HIT_SHAKE_MAGNITUDE = 0.05; // local camera position shake magnitude

export interface PlayerVitalityState {
  hp: number;
  maxHp: number;
  lastDamageTime: number;
  bloodOverlayAlpha: number;
  isHealing: boolean;
  stimElapsed: number;
  stimSoundPlayed: boolean;
}

export interface PlayerVitalityStepResult {
  triggerStimSound: boolean;
  isRegenerating: boolean;
  /** 0..1 normalized progress through the entire 1.2s stim routine (0 when not healing). */
  stimProgress: number;
  /** 0..1 normalized progress through the 0.8s rapid-heal injection phase. */
  stimBoostProgress: number;
  /** Additional camera FOV offset in degrees (peaks at +8°). */
  fovOffset: number;
  /** 0..1 green/cyan adrenaline vignette intensity during stim boost. */
  stimGlow: number;
  dead: boolean;
}

function moveTowards(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export function createVitalityState(maxHp = MAX_HEALTH): PlayerVitalityState {
  return {
    hp: maxHp,
    maxHp,
    lastDamageTime: -999,
    bloodOverlayAlpha: 0,
    isHealing: false,
    stimElapsed: 0,
    stimSoundPlayed: false,
  };
}

export function applyVitalityDamage(
  state: PlayerVitalityState,
  amount: number,
  now: number,
): { hp: number; dead: boolean } {
  const safeAmount = Math.max(0, amount);
  state.hp = Math.max(0, Math.min(state.maxHp, state.hp - safeAmount));
  if (safeAmount > 0) {
    state.lastDamageTime = now;
  }
  return { hp: state.hp, dead: state.hp <= 0 };
}

/** Triggers the Stim Shot only when wounded, alive, and not already healing. */
export function startStimShot(state: PlayerVitalityState): boolean {
  if (state.hp <= 0 || state.hp >= state.maxHp || state.isHealing) {
    return false;
  }
  state.isHealing = true;
  state.stimElapsed = 0;
  state.stimSoundPlayed = false;
  return true;
}

/** Advances auto-regen, smooth blood overlay alpha, and two-stage Stim Shot routine. */
export function stepVitality(
  state: PlayerVitalityState,
  now: number,
  dt: number,
): PlayerVitalityStepResult {
  const safeDt = Math.max(0, Math.min(dt, 0.1));
  let triggerStimSound = false;
  let isRegenerating = false;
  let stimProgress = 0;
  let stimBoostProgress = 0;
  let fovOffset = 0;
  let stimGlow = 0;

  // 1. Two-stage Stim Shot routine (0.4s stab -> 0.8s rapid heal + FOV surge)
  if (state.isHealing && state.hp > 0) {
    state.stimElapsed += safeDt;

    if (!state.stimSoundPlayed && state.stimElapsed >= STIM_STAB_TIME) {
      state.stimSoundPlayed = true;
      triggerStimSound = true;
    }

    if (state.stimElapsed >= STIM_STAB_TIME && state.stimElapsed < STIM_TOTAL_DURATION) {
      const boostT = state.stimElapsed - STIM_STAB_TIME;
      stimBoostProgress = Math.min(1, Math.max(0, boostT / STIM_BOOST_DURATION));
      state.hp = moveTowards(state.hp, state.maxHp, STIM_HEAL_RATE * safeDt);
      const pulse = Math.sin(stimBoostProgress * Math.PI);
      fovOffset = pulse * STIM_FOV_BOOST;
      stimGlow = pulse;
    }

    if (state.stimElapsed >= STIM_TOTAL_DURATION) {
      state.isHealing = false;
      state.stimElapsed = 0;
      state.stimSoundPlayed = false;
      stimProgress = 0;
      stimBoostProgress = 0;
      fovOffset = 0;
      stimGlow = 0;
    } else {
      stimProgress = Math.min(1, state.stimElapsed / STIM_TOTAL_DURATION);
    }
  } else if (state.hp <= 0 && state.isHealing) {
    state.isHealing = false;
    state.stimElapsed = 0;
    state.stimSoundPlayed = false;
  }

  // 2. Call-of-Duty auto health regeneration (after 4s delay when not using stim)
  if (
    state.hp > 0 &&
    state.hp < state.maxHp &&
    !state.isHealing &&
    now - state.lastDamageTime >= REGEN_DELAY
  ) {
    state.hp = moveTowards(state.hp, state.maxHp, REGEN_RATE * safeDt);
    isRegenerating = true;
  }

  // 3. Smooth persistent blood overlay alpha driven by missing health
  const healthRatio = state.maxHp > 0 ? state.hp / state.maxHp : 0;
  const targetAlpha = (1 - Math.max(0, Math.min(1, healthRatio))) * BLOOD_OVERLAY_MAX_ALPHA;
  const lerpFactor = Math.min(1, safeDt * BLOOD_OVERLAY_LERP_SPEED);
  state.bloodOverlayAlpha += (targetAlpha - state.bloodOverlayAlpha) * lerpFactor;

  return {
    triggerStimSound,
    isRegenerating,
    stimProgress,
    stimBoostProgress,
    fovOffset,
    stimGlow,
    dead: state.hp <= 0,
  };
}
