import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { OutcomeModal } from './components/OutcomeModal';
import { RotateOverlay } from './components/RotateOverlay';
import { TitleOverlay } from './components/TitleOverlay';
import { soundEngine } from './game/audio';
import { SniperGameEngine, type HudTelemetry } from './game/engine';
import type { GamePhase, ShotOutcome } from './game/types';

const LEFT_HANDED_KEY = 'one_shot_left_handed';
const BEST_SCORE_KEY = 'one_shot_best_score';

const INITIAL_TELEMETRY: HudTelemetry = {
  phase: 'title',
  ammo: 999,
  targetsDestroyed: 0,
  targetsTotal: 38,
  targetStates: [],
  scopeHeld: false,
  viewMode: 'third_person',
  zoomRatio: 0,
  breath: 1,
  windSpeed: 2.8,
  windDirX: 1,
  bulletCamActive: false,
  bulletBounced: false,
  eventBanner: null,
  yaw: 0,
  pitch: 0,
  crouched: false,
  grounded: true,
  animState: 'idle',
  qualityTier: 'high',
  internalHeight: 480,
  cameraClipped: false,
  ps2EffectEnabled: true,
  score: 0,
  zombiesAlive: 38,
  zombiesTotal: 38,
  civiliansRescued: 0,
  civiliansTotal: 7,
  vehiclesDestroyed: 0,
  vehiclesTotal: 18,
  activeWeapon: 'sniper',
  c4Planted: 0,
  minimapBlips: [],
  radioMessage: null,
  playerPos: { x: -16.2, y: 4.8, z: 16.5 },
  hitmarker: 'none',
  hp: 100,
  maxHp: 100,
  ghostHp: 100,
  damageDirAngle: 0,
  damageDirActive: 0,
  lowHp: false,
  isRegenerating: false,
  isHealing: false,
  stimProgress: 0,
  canStim: false,
  flashlightOn: false,
};

function readInitialBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_KEY);
    const val = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

function readInitialAutostart(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

function readInitialLeftHanded(): boolean {
  try {
    return window.localStorage.getItem(LEFT_HANDED_KEY) === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SniperGameEngine | null>(null);
  const keysHeldRef = useRef<Set<string>>(new Set());
  const stickInputRef = useRef<{ x: number; forward: number }>({ x: 0, forward: 0 });
  const firstInteractionDoneRef = useRef(false);

  const [phase, setPhase] = useState<GamePhase>(() =>
    readInitialAutostart() ? 'playing' : 'title',
  );
  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;

  const [isPortrait, setIsPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.innerHeight > window.innerWidth
      : false,
  );
  const isPortraitRef = useRef(isPortrait);
  isPortraitRef.current = isPortrait;

  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [leftHanded, setLeftHanded] = useState<boolean>(readInitialLeftHanded);
  const [muted, setMuted] = useState<boolean>(false);
  const [outcome, setOutcome] = useState<ShotOutcome | null>(null);
  const [telemetry, setTelemetry] = useState<HudTelemetry>(INITIAL_TELEMETRY);
  const [bestScore, setBestScore] = useState<number>(readInitialBestScore);

  // Sync fullscreen state with browser fullscreenchange event
  useEffect(() => {
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    syncFs();
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  const tryLockLandscape = useCallback(() => {
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        orientation.lock('landscape').catch(() => {});
      }
    } catch {
      // Orientation lock unsupported on desktop/iOS
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    soundEngine.unlock();
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) {
          doc.exitFullscreen().catch(() => {});
        } else if (doc.webkitExitFullscreen) {
          doc.webkitExitFullscreen();
        }
      } else {
        if (root.requestFullscreen) {
          root
            .requestFullscreen()
            .then(() => tryLockLandscape())
            .catch(() => {});
        } else if (root.webkitRequestFullscreen) {
          root.webkitRequestFullscreen();
          tryLockLandscape();
        }
      }
    } catch {
      // Graceful fallback when fullscreen API is blocked by browser/iframe policy
    }
  }, [tryLockLandscape]);

  const unlockAndLockLandscapeOnFirstTap = useCallback(() => {
    if (firstInteractionDoneRef.current) return;
    firstInteractionDoneRef.current = true;
    soundEngine.unlock();
    tryLockLandscape();
  }, [tryLockLandscape]);

  // Sync document.body.dataset.state & engine phase
  useEffect(() => {
    const effectivePhase: GamePhase =
      isPortrait && phase === 'playing' ? 'paused' : phase;
    document.body.dataset.state = effectivePhase;
    engineRef.current?.setPhase(effectivePhase);
  }, [phase, isPortrait]);

  // Mount WebGL engine once
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const engine = new SniperGameEngine(mount, {
      onTelemetry: (t) => {
        setTelemetry(t);
        if (t.score > 0) {
          setBestScore((prev) => {
            if (t.score > prev) {
              try {
                window.localStorage.setItem(BEST_SCORE_KEY, String(t.score));
              } catch {
                // ignore storage failure
              }
              return t.score;
            }
            return prev;
          });
        }
      },
      onShotComplete: (res) => {
        setOutcome(res);
        setPhase('gameover');
      },
    });
    engineRef.current = engine;

    if (readInitialAutostart()) {
      engine.setPhase(
        window.innerHeight > window.innerWidth ? 'paused' : 'playing',
      );
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Track portrait vs landscape orientation changes
  useEffect(() => {
    const updateOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    updateOrientation();
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  const handleStart = useCallback(() => {
    unlockAndLockLandscapeOnFirstTap();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setOutcome(null);
    engineRef.current?.resetLevel();
    setPhase('playing');
  }, [unlockAndLockLandscapeOnFirstTap]);

  const handleRestart = useCallback(() => {
    unlockAndLockLandscapeOnFirstTap();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setOutcome(null);
    engineRef.current?.resetLevel();
    setPhase('playing');
  }, [unlockAndLockLandscapeOnFirstTap]);

  const handleToggleLeftHanded = useCallback(() => {
    setLeftHanded((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(LEFT_HANDED_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handlePause = useCallback(() => {
    setPhase((prev) => (prev === 'playing' ? 'paused' : prev));
  }, []);

  const handleResume = useCallback(() => {
    setPhase('playing');
  }, []);

  const handleBackToTitle = useCallback(() => {
    setOutcome(null);
    engineRef.current?.resetLevel();
    setPhase('title');
  }, []);

  const handleStickMove = useCallback((moveX: number, moveForward: number) => {
    stickInputRef.current = { x: moveX, forward: moveForward };
    engineRef.current?.setMoveInput(moveX, moveForward);
  }, []);

  // Desktop keyboard controls (WASD move, Arrow keys look, Shift hold scope, F/Enter fire, C crouch, Space jump)
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const stepKeys = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      if (phaseRef.current === 'playing' && !isPortraitRef.current) {
        const held = keysHeldRef.current;
        const hasMoveKey =
          held.has('KeyW') ||
          held.has('KeyS') ||
          held.has('KeyA') ||
          held.has('KeyD');

        if (hasMoveKey) {
          let mx = 0;
          let mf = 0;
          if (held.has('KeyA')) mx -= 1;
          if (held.has('KeyD')) mx += 1;
          if (held.has('KeyW')) mf += 1;
          if (held.has('KeyS')) mf -= 1;
          const mag = Math.hypot(mx, mf);
          engineRef.current?.setMoveInput(
            mag > 1 ? mx / mag : mx,
            mag > 1 ? mf / mag : mf,
          );
        } else if (
          stickInputRef.current.x === 0 &&
          stickInputRef.current.forward === 0
        ) {
          engineRef.current?.setMoveInput(0, 0);
        }

        // Arrow keys look around smoothly
        let dyaw = 0;
        let dpitch = 0;
        const lookSpeed = 1.45 * dt;
        if (held.has('ArrowLeft')) dyaw -= lookSpeed;
        if (held.has('ArrowRight')) dyaw += lookSpeed;
        if (held.has('ArrowUp')) dpitch -= lookSpeed;
        if (held.has('ArrowDown')) dpitch += lookSpeed;
        if (dyaw !== 0 || dpitch !== 0) {
          engineRef.current?.adjustAim(dyaw, dpitch);
        }
      }
      rafId = requestAnimationFrame(stepKeys);
    };
    rafId = requestAnimationFrame(stepKeys);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (phaseRef.current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleStart();
        return;
      }
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (phaseRef.current === 'playing') setPhase('paused');
        else if (phaseRef.current === 'paused') setPhase('playing');
        return;
      }
      if (e.code === 'KeyR' && phaseRef.current !== 'title') {
        handleRestart();
        return;
      }
      if (e.code === 'KeyM') {
        handleToggleMute();
        return;
      }
      if (e.code === 'KeyB' && phaseRef.current === 'playing' && !isPortraitRef.current) {
        engineRef.current?.triggerBoltCycle();
        return;
      }
      if (phaseRef.current === 'playing' && !isPortraitRef.current) {
        if (e.code === 'Space') {
          e.preventDefault();
          engineRef.current?.triggerJump();
        } else if (e.code === 'KeyC') {
          engineRef.current?.toggleCrouch();
        } else if (e.code === 'KeyQ') {
          engineRef.current?.cycleWeapon();
        } else if (e.code === 'Digit1') {
          engineRef.current?.setWeapon('sniper');
        } else if (e.code === 'Digit2') {
          engineRef.current?.setWeapon('c4');
        } else if (e.code === 'KeyG') {
          engineRef.current?.detonateC4();
        } else if (e.code === 'KeyH') {
          engineRef.current?.useStimShot();
        } else if (e.code === 'KeyT') {
          engineRef.current?.toggleFlashlight();
        } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') {
          engineRef.current?.setScopeHeld(true);
        } else if (e.code === 'KeyF' || e.code === 'Enter') {
          e.preventDefault();
          engineRef.current?.triggerFire();
        } else {
          keysHeldRef.current.add(e.code);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') {
        engineRef.current?.setScopeHeld(false);
      }
      keysHeldRef.current.delete(e.code);
    };

    const clearInputs = () => {
      keysHeldRef.current.clear();
      stickInputRef.current = { x: 0, forward: 0 };
      engineRef.current?.setMoveInput(0, 0);
      engineRef.current?.cancelScope();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputs);
    };
  }, [handleRestart, handleStart, handleToggleMute]);

  return (
    <main
      onPointerDown={unlockAndLockLandscapeOnFirstTap}
      className="relative h-[100dvh] w-full overflow-hidden bg-[#241620] select-none"
    >
      {/* Dedicated WebGL mount container */}
      <div
        ref={mountRef}
        className="absolute inset-0 flex items-center justify-center bg-[#241620]"
      />

      {phase === 'title' && !isPortrait && (
        <TitleOverlay
          onStart={handleStart}
          leftHanded={leftHanded}
          onToggleLeftHanded={handleToggleLeftHanded}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
        />
      )}

      {phase === 'playing' && !isPortrait && (
        <GameHud
          telemetry={telemetry}
          leftHanded={leftHanded}
          muted={muted}
          isFullscreen={isFullscreen}
          onMoveInput={handleStickMove}
          onAimDrag={(dyaw, dpitch) => engineRef.current?.adjustAim(dyaw, dpitch)}
          onScopeStart={() => engineRef.current?.setScopeHeld(true)}
          onScopeRelease={() => engineRef.current?.setScopeHeld(false)}
          onScopeCancel={() => engineRef.current?.cancelScope()}
          onFire={() => engineRef.current?.triggerFire()}
          onUseStim={() => engineRef.current?.useStimShot()}
          onCycleWeapon={() => engineRef.current?.cycleWeapon()}
          onDetonateC4={() => engineRef.current?.detonateC4()}
          onToggleCrouch={() => engineRef.current?.toggleCrouch()}
          onJump={() => engineRef.current?.triggerJump()}
          onToggleLeftHanded={handleToggleLeftHanded}
          onTogglePs2Effect={() => engineRef.current?.togglePs2Effect()}
          onToggleFlashlight={() => engineRef.current?.toggleFlashlight()}
          onToggleMute={handleToggleMute}
          onToggleFullscreen={toggleFullscreen}
          onRestart={handleRestart}
          onPause={handlePause}
        />
      )}

      {(phase === 'paused' || phase === 'gameover') && !isPortrait && (
        <OutcomeModal
          mode={phase}
          outcome={outcome}
          score={telemetry.score}
          bestScore={bestScore}
          leftHanded={leftHanded}
          isFullscreen={isFullscreen}
          onResume={handleResume}
          onRestart={handleRestart}
          onToggleLeftHanded={handleToggleLeftHanded}
          onToggleFullscreen={toggleFullscreen}
          onBackToTitle={handleBackToTitle}
        />
      )}

      {isPortrait && <RotateOverlay />}
    </main>
  );
}
