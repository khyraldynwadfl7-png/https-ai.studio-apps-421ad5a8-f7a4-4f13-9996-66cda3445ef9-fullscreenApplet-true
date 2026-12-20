import React, { useRef, useState } from 'react';
import {
  Bomb,
  Crosshair,
  Flashlight,
  Hand,
  Maximize2,
  Minimize2,
  Pause,
  Radio,
  RotateCcw,
  Syringe,
  Tv,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import type { HudTelemetry } from '../game/engine';

interface GameHudProps {
  telemetry: HudTelemetry;
  leftHanded: boolean;
  muted: boolean;
  isFullscreen: boolean;
  onMoveInput: (moveX: number, moveForward: number) => void;
  onAimDrag: (dyaw: number, dpitch: number) => void;
  onScopeStart: () => void;
  onScopeRelease: () => void;
  onScopeCancel: () => void;
  onFire: () => void;
  onUseStim: () => void;
  onCycleWeapon: () => void;
  onDetonateC4: () => void;
  onToggleCrouch: () => void;
  onJump: () => void;
  onToggleLeftHanded: () => void;
  onTogglePs2Effect: () => void;
  onToggleFlashlight: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onRestart: () => void;
  onPause: () => void;
}

const STICK_MAX_RADIUS = 38;

export const GameHud: React.FC<GameHudProps> = ({
  telemetry,
  leftHanded,
  muted,
  isFullscreen,
  onMoveInput,
  onAimDrag,
  onScopeStart,
  onScopeRelease,
  onScopeCancel,
  onFire,
  onUseStim,
  onCycleWeapon,
  onDetonateC4,
  onToggleCrouch,
  onJump,
  onToggleLeftHanded,
  onTogglePs2Effect,
  onToggleFlashlight,
  onToggleMute,
  onToggleFullscreen,
  onRestart,
  onPause,
}) => {
  const aimPointerIdRef = useRef<number | null>(null);
  const lastLookPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const scopePointerIdRef = useRef<number | null>(null);

  const stickPointerIdRef = useRef<number | null>(null);
  const stickCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });

  // --- Virtual Movement Joystick ---
  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== null) return;
    stickPointerIdRef.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    stickCenterRef.current = { x: cx, y: cy };
    e.currentTarget.setPointerCapture(e.pointerId);
    updateStickFromPoint(e.clientX, e.clientY);
  };

  const updateStickFromPoint = (clientX: number, clientY: number) => {
    let dx = clientX - stickCenterRef.current.x;
    let dy = clientY - stickCenterRef.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > STICK_MAX_RADIUS) {
      dx = (dx / dist) * STICK_MAX_RADIUS;
      dy = (dy / dist) * STICK_MAX_RADIUS;
    }
    setKnobOffset({ x: dx, y: dy });
    const nx = dx / STICK_MAX_RADIUS;
    const nForward = -dy / STICK_MAX_RADIUS;
    const mag = Math.hypot(nx, nForward);
    // Tiny deadzone for clean neutral stop
    if (mag < 0.08) {
      onMoveInput(0, 0);
    } else {
      onMoveInput(nx, nForward);
    }
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    updateStickFromPoint(e.clientX, e.clientY);
  };

  const handleStickEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    stickPointerIdRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setKnobOffset({ x: 0, y: 0 });
    onMoveInput(0, 0);
  };

  // --- Look Drag Zone ---
  const handleAimPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerIdRef.current !== null) return;
    aimPointerIdRef.current = e.pointerId;
    lastLookPosRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleAimPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - lastLookPosRef.current.x;
    const dy = e.clientY - lastLookPosRef.current.y;
    lastLookPosRef.current = { x: e.clientX, y: e.clientY };
    onAimDrag(dx * 0.0042, dy * 0.0038);
  };

  const handleAimPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerIdRef.current !== e.pointerId) return;
    aimPointerIdRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // --- Hold-to-Scope Button ---
  const handleScopeDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (scopePointerIdRef.current !== null) return;
    scopePointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    onScopeStart();
  };

  const handleScopeUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (scopePointerIdRef.current !== e.pointerId) return;
    scopePointerIdRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    onScopeRelease();
  };

  const handleScopeCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (scopePointerIdRef.current !== e.pointerId) return;
    scopePointerIdRef.current = null;
    onScopeCancel();
  };

  const showScope =
    telemetry.activeWeapon === 'sniper' &&
    !telemetry.bulletCamActive &&
    telemetry.zoomRatio > 0.58;

  const weaponMeta =
    telemetry.activeWeapon === 'c4'
      ? { label: 'C4 BOMB', short: 'C4', fireText: 'PLANT', color: 'border-[#ff9d42] text-[#ffd4a6]' }
      : { label: 'SNIPER', short: 'SNP', fireText: 'FIRE', color: 'border-[#f5c27b] text-[#ffe1b0]' };

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none"
      data-view={telemetry.viewMode}
      data-camera="first_person"
      data-crt={telemetry.ps2EffectEnabled ? '1' : '0'}
      data-anim={telemetry.animState}
      data-quality={telemetry.qualityTier}
      data-weapon={telemetry.activeWeapon}
      data-swapped={leftHanded ? '1' : '0'}
    >
      {/* 1. Look-Drag Zone (Right 60% by default, Left 60% when swapped) */}
      {!telemetry.bulletCamActive && (
        <div
          data-testid="aim-zone"
          aria-label="Drag to look around"
          onPointerDown={handleAimPointerDown}
          onPointerMove={handleAimPointerMove}
          onPointerUp={handleAimPointerEnd}
          onPointerCancel={handleAimPointerEnd}
          className={`pointer-events-auto absolute top-0 bottom-0 w-[60%] touch-none ${
            leftHanded ? 'left-0' : 'right-0'
          }`}
        />
      )}

      {/* 2. Center Reticle / Zoomed First-Person Sniper Scope */}
      {telemetry.ammo > 0 && !telemetry.bulletCamActive && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          {!showScope ? (
            <svg viewBox="0 0 40 40" className="h-8 w-8" aria-hidden="true">
              <line x1="20" y1="8" x2="20" y2="15" stroke="#fff3d6" strokeWidth="1.8" strokeOpacity="0.9" />
              <line x1="20" y1="25" x2="20" y2="32" stroke="#fff3d6" strokeWidth="1.8" strokeOpacity="0.9" />
              <line x1="8" y1="20" x2="15" y2="20" stroke="#fff3d6" strokeWidth="1.8" strokeOpacity="0.9" />
              <line x1="25" y1="20" x2="32" y2="20" stroke="#fff3d6" strokeWidth="1.8" strokeOpacity="0.9" />
              <circle cx="20" cy="20" r="1.8" fill="#ff5436" />
            </svg>
          ) : (
            <div
              className="fixed inset-0 flex items-center justify-center pointer-events-none"
              data-testid="scope-overlay"
              style={{
                background:
                  'radial-gradient(circle at center, rgba(0,0,0,0) 0%, rgba(0,0,0,0.08) 25%, rgba(6,4,8,0.68) 38%, rgba(4,3,6,0.97) 52%, rgba(2,2,4,0.99) 100%)',
              }}
            >
              <svg
                viewBox="0 0 280 280"
                className="h-[min(92dvh,430px)] w-[min(92dvh,430px)]"
                aria-hidden="true"
              >
                {/* Outer optic housing & beveled gold ring */}
                <circle cx="140" cy="140" r="126" fill="none" stroke="#0b080d" strokeWidth="18" />
                <circle cx="140" cy="140" r="117" fill="none" stroke="#2f2730" strokeWidth="2.4" />
                <circle cx="140" cy="140" r="115" fill="none" stroke="#f5c27b" strokeWidth="1.2" opacity="0.55" />
                {/* Heavy outer German/Mil-Dot posts */}
                <line x1="14" y1="140" x2="96" y2="140" stroke="#0b080d" strokeWidth="4.2" />
                <line x1="184" y1="140" x2="266" y2="140" stroke="#0b080d" strokeWidth="4.2" />
                <line x1="140" y1="184" x2="140" y2="266" stroke="#0b080d" strokeWidth="4.2" />
                {/* Fine crosshair filaments */}
                <line x1="96" y1="140" x2="184" y2="140" stroke="#181216" strokeWidth="1.4" />
                <line x1="140" y1="24" x2="140" y2="184" stroke="#181216" strokeWidth="1.4" />
                <line x1="96" y1="140" x2="184" y2="140" stroke="#ffe7bd" strokeWidth="0.65" opacity="0.7" />
                <line x1="140" y1="60" x2="140" y2="184" stroke="#ffe7bd" strokeWidth="0.65" opacity="0.7" />
                {/* Mildot range marks */}
                {[154, 168, 182, 198].map((my, idx) => (
                  <g key={my}>
                    <circle cx="140" cy={my} r="1.5" fill="#ffe7bd" opacity="0.9" />
                    <line
                      x1={idx % 2 === 1 ? 133 : 136}
                      y1={my}
                      x2={idx % 2 === 1 ? 147 : 144}
                      y2={my}
                      stroke="#f5c27b"
                      strokeWidth="1.1"
                    />
                  </g>
                ))}
                <text x="150" y="157" fill="#ffe7bd" fontSize="6.5" fontFamily="Space Mono, monospace" opacity="0.85">
                  20m
                </text>
                <text x="150" y="171" fill="#f5c27b" fontSize="6.5" fontFamily="Space Mono, monospace" opacity="0.95">
                  40m
                </text>
                <text x="150" y="185" fill="#ffe7bd" fontSize="6.5" fontFamily="Space Mono, monospace" opacity="0.8">
                  60m
                </text>
                {/* Windage dots left/right */}
                {[102, 114, 126, 154, 166, 178].map((mx) => (
                  <g key={mx}>
                    <circle cx={mx} cy="140" r="1.4" fill="#85def5" opacity="0.85" />
                    <line x1={mx} y1="136.5" x2={mx} y2="143.5" stroke="#85def5" strokeWidth="0.9" opacity="0.7" />
                  </g>
                ))}
                {/* Illuminated center sniper reticle dot */}
                <circle cx="140" cy="140" r="2.1" fill="#ff3b2f" />
                <circle cx="140" cy="140" r="4.2" fill="none" stroke="#ff5436" strokeWidth="0.6" opacity="0.55" />
                {/* Breath steadiness gauge */}
                <line x1="94" y1="224" x2="186" y2="224" stroke="#0c080e" strokeWidth="6" strokeLinecap="round" />
                <line
                  x1="96"
                  y1="224"
                  x2={96 + Math.round(88 * telemetry.breath)}
                  y2="224"
                  stroke={telemetry.breath > 0.25 ? '#85def5' : '#ff5a3b'}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          )}

          {telemetry.hitmarker !== 'none' && (
            <svg
              viewBox="0 0 40 40"
              data-testid="hitmarker"
              data-kind={telemetry.hitmarker}
              className={`pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${
                telemetry.hitmarker === 'headshot' ? 'h-12 w-12 scale-110' : 'h-9 w-9'
              }`}
              aria-hidden="true"
            >
              {/* Dark crisp backing outline so white/red X reads clearly on bright skies & windows */}
              <g stroke="#000000" strokeOpacity="0.65" strokeWidth={telemetry.hitmarker === 'headshot' ? '4.8' : '3.8'} strokeLinecap="round">
                <line x1="8" y1="8" x2="15" y2="15" />
                <line x1="32" y1="8" x2="25" y2="15" />
                <line x1="8" y1="32" x2="15" y2="25" />
                <line x1="32" y1="32" x2="25" y2="25" />
              </g>
              <g stroke={telemetry.hitmarker === 'headshot' ? '#ff2424' : '#ffffff'} strokeWidth={telemetry.hitmarker === 'headshot' ? '3.0' : '2.2'} strokeLinecap="round">
                <line x1="8" y1="8" x2="15" y2="15" />
                <line x1="32" y1="8" x2="25" y2="15" />
                <line x1="8" y1="32" x2="15" y2="25" />
                <line x1="32" y1="32" x2="25" y2="25" />
              </g>
            </svg>
          )}

          {/* Directional red damage arc pointing toward attacker / explosion */}
          {telemetry.damageDirActive > 0.04 && (
            <div
              data-testid="damage-direction"
              className="pointer-events-none fixed left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2"
              style={{
                opacity: Math.min(1, telemetry.damageDirActive),
                transform: `translate(-50%, -50%) rotate(${telemetry.damageDirAngle}rad)`,
              }}
              aria-hidden="true"
            >
              <svg viewBox="0 0 120 120" className="h-full w-full">
                <path
                  d="M 36 16 A 48 48 0 0 1 84 16"
                  fill="none"
                  stroke="#ff2b2b"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  opacity="0.92"
                />
                <polygon points="60,4 53,16 67,16" fill="#ff5442" />
              </svg>
            </div>
          )}
        </div>
      )}

      {/* 3. Compact Top Perimeter HUD */}
      <div className="absolute top-0 left-0 right-0 flex items-start justify-between gap-2 safe-hud-insets">
        {/* Top-Left: Sleek PS2 Corner Minimap/Radar + Live District Stats */}
        <div className="flex items-start gap-2">
          <div
            data-testid="minimap-radar"
            aria-label="City radar minimap"
            className="relative h-[86px] w-[86px] sm:h-[104px] sm:w-[104px] shrink-0 overflow-hidden rounded-full border-2 border-[#f5c27b]/70 bg-[#1a121b]/88 shadow-[0_4px_14px_rgba(8,4,10,0.65)]"
          >
            <svg viewBox="-50 -50 100 100" className="h-full w-full" aria-hidden="true">
              {/* Subtle PS2 radar concentric rings & crosshairs */}
              <circle cx="0" cy="0" r="46" fill="none" stroke="#f5c27b" strokeOpacity="0.18" strokeWidth="1" />
              <circle cx="0" cy="0" r="30" fill="none" stroke="#f5c27b" strokeOpacity="0.18" strokeWidth="0.9" />
              <circle cx="0" cy="0" r="15" fill="none" stroke="#f5c27b" strokeOpacity="0.14" strokeWidth="0.8" />
              <line x1="-46" y1="0" x2="46" y2="0" stroke="#f5c27b" strokeOpacity="0.15" strokeWidth="0.8" />
              <line x1="0" y1="-46" x2="0" y2="46" stroke="#f5c27b" strokeOpacity="0.15" strokeWidth="0.8" />
              {/* Field-of-view cone */}
              <polygon points="0,0 -20,-42 20,-42" fill="#f5c27b" fillOpacity="0.12" />
              {/* Blips: yellow=explosives/vehicles, blue=civilians, red=zombies, orange=C4 */}
              {telemetry.minimapBlips.map((b, i) => {
                const bx = b.x * 43;
                const by = b.y * 43;
                if (b.kind === 'zombie') {
                  return <circle key={i} cx={bx} cy={by} r="2.6" fill="#ff3b30" />;
                }
                if (b.kind === 'civilian') {
                  return <circle key={i} cx={bx} cy={by} r="3.1" fill="#38bdf8" stroke="#e0f7ff" strokeWidth="0.7" />;
                }
                if (b.kind === 'c4') {
                  return (
                    <rect
                      key={i}
                      x={bx - 2.6}
                      y={by - 2.6}
                      width="5.2"
                      height="5.2"
                      fill="#ff8a24"
                      transform={`rotate(45 ${bx} ${by})`}
                    />
                  );
                }
                return <circle key={i} cx={bx} cy={by} r="2.1" fill="#facc15" fillOpacity="0.92" />;
              })}
              {/* Player center directional arrow */}
              <polygon points="0,-5 4,4 0,2 -4,4" fill="#fff7eb" stroke="#180e15" strokeWidth="0.8" />
            </svg>
            <div className="pointer-events-none absolute top-0.5 left-1/2 -translate-x-1/2 font-mono-hud text-[8px] font-bold text-[#ffe1b0]/85">
              N
            </div>
          </div>

          <div className="flex flex-col gap-0.5 rounded border border-[#f5c27b]/35 bg-[#21141e]/84 px-2 py-1.5 shadow-[0_3px_10px_rgba(12,6,10,0.45)]">
            <div className="flex items-center gap-1.5 font-mono-hud text-[11px] font-bold text-[#ffe1b0]" data-testid="score-hud">
              <span>{telemetry.score.toLocaleString()}</span>
              <span className="text-[9px] text-[#c7a999]">PTS</span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-mono-hud">
              <span className="inline-block h-2 w-2 rounded-full bg-[#ff3b30]" aria-hidden="true" />
              <span className="text-[#f8d7d5]" data-testid="zombies-hud">
                {telemetry.zombiesAlive}
              </span>
              <span className="text-[#8a7070]" aria-hidden="true">·</span>
              <span className="inline-block h-2 w-2 rounded-full bg-[#38bdf8]" aria-hidden="true" />
              <span className="text-[#d6f3ff]" data-testid="civilians-hud">
                {telemetry.civiliansRescued}/{telemetry.civiliansTotal}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-mono-hud text-[#facc15]">
              <span className="inline-block h-2 w-2 rounded-full bg-[#facc15]" aria-hidden="true" />
              <span>
                {telemetry.vehiclesDestroyed}/{telemetry.vehiclesTotal}
              </span>
            </div>

            {/* 100 HP Health Bar with delayed trailing ghost damage fill */}
            <div className="mt-1 flex flex-col gap-0.5 border-t border-[#f5c27b]/20 pt-1">
              <div className="flex items-center justify-between gap-2 font-mono-hud text-[9px] font-bold">
                <span
                  className={
                    telemetry.isHealing
                      ? 'text-[#22e8c2]'
                      : telemetry.isRegenerating
                        ? 'text-[#4ade80]'
                        : telemetry.lowHp
                          ? 'text-[#ff5952]'
                          : 'text-[#e9d2bd]'
                  }
                >
                  {telemetry.isHealing ? 'STIM' : telemetry.isRegenerating ? 'REGEN' : 'HP'}
                </span>
                <span
                  data-testid="hp-hud"
                  className={
                    telemetry.isHealing
                      ? 'text-[#86f7e0]'
                      : telemetry.lowHp
                        ? 'text-[#ff453a]'
                        : 'text-[#fff7eb]'
                  }
                >
                  {telemetry.hp}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Player health"
                aria-valuenow={telemetry.hp}
                aria-valuemin={0}
                aria-valuemax={telemetry.maxHp}
                className={`relative h-2 w-[84px] sm:w-[98px] overflow-hidden rounded-sm border ${
                  telemetry.isHealing
                    ? 'border-[#22e8c2]/90 bg-[#0c2624]/90'
                    : telemetry.lowHp
                      ? 'border-[#ff453a]/90 bg-[#320c0c]/90'
                      : 'border-[#f5c27b]/40 bg-[#140d12]/90'
                }`}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-[#ffe1b0]/75 transition-[width] duration-75"
                  style={{
                    width: `${Math.max(0, Math.min(100, (telemetry.ghostHp / Math.max(1, telemetry.maxHp)) * 100))}%`,
                  }}
                />
                <div
                  className={`absolute inset-y-0 left-0 transition-[width] duration-75 ${
                    telemetry.isHealing
                      ? 'bg-[#22e8c2]'
                      : telemetry.lowHp
                        ? 'bg-[#ff2b2b]'
                        : telemetry.hp < 60
                          ? 'bg-[#f59e0b]'
                          : 'bg-[#4ade80]'
                  }`}
                  style={{
                    width: `${Math.max(0, Math.min(100, (telemetry.hp / Math.max(1, telemetry.maxHp)) * 100))}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Top-Center: Wind + Radio Thank-You Toast */}
        <div className="flex flex-col items-center gap-1.5">
          <div
            data-testid="wind-indicator"
            className="flex items-center gap-1.5 rounded border border-[#f5c27b]/35 bg-[#21141e]/82 px-2.5 py-1.5 shadow-[0_3px_10px_rgba(12,6,10,0.45)]"
          >
            <Wind className="h-3.5 w-3.5 text-[#85def5]" aria-hidden="true" />
            <span className="font-mono-hud text-xs font-bold text-[#85def5]">
              {telemetry.windDirX > 0 ? '→' : '←'} {telemetry.windSpeed.toFixed(1)} m/s
            </span>
          </div>

          {telemetry.radioMessage && (
            <div
              data-testid="radio-message"
              className={`flex max-w-[230px] items-center gap-1.5 rounded border px-2 py-1 shadow-[0_3px_10px_rgba(6,12,18,0.55)] ${
                telemetry.radioMessage.kind === 'alert'
                  ? 'border-[#ff6b4a]/75 bg-[#2d1314]/90'
                  : 'border-[#38bdf8]/70 bg-[#122634]/88'
              }`}
            >
              <Radio
                className={`h-3.5 w-3.5 shrink-0 ${
                  telemetry.radioMessage.kind === 'alert'
                    ? 'text-[#ff7552]'
                    : 'text-[#4cc9ff]'
                }`}
                aria-hidden="true"
              />
              <div className="flex min-w-0 flex-col leading-tight">
                <span
                  className={`truncate font-mono-hud text-[8px] font-bold tracking-wider ${
                    telemetry.radioMessage.kind === 'alert'
                      ? 'text-[#ffb4a2]'
                      : 'text-[#7dd3fc]'
                  }`}
                >
                  {telemetry.radioMessage.caller} ·{' '}
                  {telemetry.radioMessage.kind === 'alert'
                    ? 'ALERT'
                    : telemetry.radioMessage.kind === 'demo'
                      ? 'DEMO'
                      : 'RESCUED'}
                </span>
                <span className="truncate text-[10px] font-medium text-[#e6f7ff]">
                  {telemetry.radioMessage.text}
                </span>
              </div>
            </div>
          )}

          {telemetry.eventBanner && !telemetry.radioMessage && (
            <div className="rounded border border-[#ffe1b0]/70 bg-[#21141e]/88 px-2 py-0.5 shadow-[0_3px_10px_rgba(12,6,10,0.5)]">
              <span className="font-display text-[11px] font-bold tracking-widest text-[#ffe1b0]">
                {telemetry.eventBanner}
              </span>
            </div>
          )}
        </div>

        {/* Top-Right: Utility Buttons including Flashlight, CRT, Swap, Fullscreen */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            data-testid="flashlight-button"
            aria-pressed={telemetry.flashlightOn}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFlashlight();
            }}
            aria-label={
              telemetry.flashlightOn
                ? 'Turn off tactical flashlight'
                : 'Turn on tactical flashlight'
            }
            title="Tactical Flashlight (T)"
            className={`flex h-9 min-w-[36px] items-center justify-center gap-1 rounded border px-2 text-[11px] font-bold transition-colors hover:border-[#bae6fd] ${
              telemetry.flashlightOn
                ? 'border-[#e0f2fe] bg-[#1e3a4c]/92 text-[#e0f2fe] shadow-[0_0_12px_rgba(186,230,253,0.45)]'
                : 'border-[#f5c27b]/35 bg-[#21141e]/86 text-[#a89690]'
            }`}
          >
            <Flashlight className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">LIGHT</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="crt-toggle-button"
            aria-pressed={telemetry.ps2EffectEnabled}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePs2Effect();
            }}
            aria-label={
              telemetry.ps2EffectEnabled
                ? 'Disable PS2 CRT filter'
                : 'Enable PS2 CRT filter'
            }
            title="Toggle PS2 CRT shader"
            className={`flex h-9 min-w-[36px] items-center justify-center gap-1 rounded border px-2 text-[11px] font-bold hover:border-[#f5c27b] ${
              telemetry.ps2EffectEnabled
                ? 'border-[#f5c27b] bg-[#36202e]/90 text-[#ffe1b0]'
                : 'border-[#f5c27b]/35 bg-[#21141e]/86 text-[#a89690]'
            }`}
          >
            <Tv className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">CRT</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="swap-sides-button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleLeftHanded();
            }}
            aria-label={`Swap controls (${leftHanded ? 'swapped' : 'default'})`}
            title="Swap left/right controls"
            className="flex h-9 min-w-[36px] items-center justify-center gap-1 rounded border border-[#f5c27b]/35 bg-[#21141e]/86 px-2 text-xs font-bold text-[#f8ebdc] hover:border-[#f5c27b]"
          >
            <Hand className="h-3.5 w-3.5 text-[#f5c27b]" aria-hidden="true" />
            <span className="hidden sm:inline">{leftHanded ? 'L' : 'R'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="fullscreen-button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFullscreen();
            }}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="flex h-9 w-9 items-center justify-center rounded border border-[#f5c27b]/35 bg-[#21141e]/86 text-[#f8ebdc] hover:border-[#f5c27b]"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4 text-[#f5c27b]" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4 text-[#f5c27b]" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-9 w-9 items-center justify-center rounded border border-[#f5c27b]/35 bg-[#21141e]/86 text-[#f8ebdc] hover:border-[#f5c27b]"
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-[#ff7552]" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            aria-label="Restart stage"
            className="flex h-9 w-9 items-center justify-center rounded border border-[#f5c27b]/35 bg-[#21141e]/86 text-[#f8ebdc] hover:border-[#f5c27b]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game"
            className="flex h-9 w-9 items-center justify-center rounded border border-[#f5c27b]/35 bg-[#21141e]/86 text-[#f8ebdc] hover:border-[#f5c27b]"
          >
            <Pause className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 4. Bullet Cam Banner */}
      {telemetry.bulletCamActive && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 rounded border border-[#ffe1b0] bg-[#21141e]/90 px-4 py-1.5 shadow-[0_4px_12px_rgba(12,6,10,0.55)]">
          <span className="font-display text-sm font-bold tracking-widest text-[#ffe1b0]">
            {telemetry.eventBanner ?? 'SLOW-MO BULLET CAM'}
          </span>
        </div>
      )}

      {/* 5. Virtual Analog Joystick (Bottom-Left default, Bottom-Right when swapped) */}
      {!telemetry.bulletCamActive && (
        <div
          className={`fixed bottom-0 z-30 safe-hud-insets ${
            leftHanded ? 'right-0' : 'left-0'
          }`}
        >
          <div
            data-testid="move-joystick"
            role="application"
            aria-label="Movement joystick"
            onPointerDown={handleStickDown}
            onPointerMove={handleStickMove}
            onPointerUp={handleStickEnd}
            onPointerCancel={handleStickEnd}
            className="pointer-events-auto relative flex h-[108px] w-[108px] sm:h-[116px] sm:w-[116px] items-center justify-center rounded-full border-2 border-[#f5c27b]/55 bg-[#21141e]/60 touch-none"
          >
            {/* Subtle directional cross ticks */}
            <div className="pointer-events-none absolute inset-3 rounded-full border border-[#f5c27b]/20" />
            <div
              style={{
                transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
              }}
              className="pointer-events-none h-11 w-11 rounded-full border-2 border-[#ffe1b0] bg-[#d98d4b]/80 shadow-[0_3px_10px_rgba(12,6,10,0.55)]"
            />
          </div>
        </div>
      )}

      {/* 6. Right-Side Action Cluster: SCOPE (hold), FIRE, CROUCH, JUMP (moves Left when swapped) */}
      {!telemetry.bulletCamActive && (
        <div
          className={`fixed bottom-0 z-30 safe-hud-insets ${
            leftHanded ? 'left-0' : 'right-0'
          }`}
        >
          <div className="pointer-events-none flex items-end gap-2.5">
            {/* Secondary stack: STIM SHOT, WEAPON TOGGLE, JUMP & CROUCH */}
            <div
              className={`flex flex-col gap-1.5 ${
                leftHanded ? 'order-2' : 'order-1'
              }`}
            >
              <button
                type="button"
                tabIndex={-1}
                data-testid="stim-button"
                disabled={!telemetry.canStim}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.blur();
                  onUseStim();
                }}
                aria-label="Use Stim Shot syringe to heal rapidly"
                title="Stim Shot (H)"
                className={`pointer-events-auto relative flex h-10 w-[74px] items-center justify-center gap-1 overflow-hidden rounded-md border font-display text-xs font-bold tracking-wider active:scale-95 touch-none ${
                  telemetry.isHealing
                    ? 'border-[#22e8c2] bg-[#0f3d38]/95 text-[#99f6e4]'
                    : telemetry.canStim
                      ? 'border-[#22e8c2]/90 bg-[#12302d]/92 text-[#5eead4] shadow-[0_0_12px_rgba(34,232,194,0.35)]'
                      : 'border-[#f5c27b]/25 bg-[#241621]/65 text-[#7c6a64]'
                }`}
              >
                {telemetry.isHealing && (
                  <div
                    className="absolute inset-y-0 left-0 bg-[#22e8c2]/30"
                    style={{ width: `${Math.round(telemetry.stimProgress * 100)}%` }}
                  />
                )}
                <Syringe className="relative h-3.5 w-3.5" aria-hidden="true" />
                <span className="relative">STIM</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="weapon-toggle-button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.blur();
                  onCycleWeapon();
                }}
                aria-label={`Switch weapon (current: ${weaponMeta.label})`}
                title="Cycle weapon (Q / 1-2)"
                className={`pointer-events-auto flex h-11 w-[74px] items-center justify-center gap-1 rounded-md border bg-[#241621]/90 font-display text-xs font-bold tracking-wider active:scale-95 touch-none ${weaponMeta.color}`}
              >
                {telemetry.activeWeapon === 'c4' ? (
                  <Bomb className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{weaponMeta.short}</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                data-testid="jump-button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.blur();
                  onJump();
                }}
                aria-label="Jump"
                className="pointer-events-auto flex h-11 w-[74px] items-center justify-center rounded-md border border-[#f5c27b]/60 bg-[#241621]/84 font-display text-sm font-bold tracking-wider text-[#f8ebdc] active:scale-95 active:bg-[#3a2435] touch-none"
              >
                JUMP
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="crouch-button"
                aria-pressed={telemetry.crouched}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.blur();
                  onToggleCrouch();
                }}
                aria-label={telemetry.crouched ? 'Stand up' : 'Crouch'}
                className={`pointer-events-auto flex h-11 w-[74px] items-center justify-center rounded-md border font-display text-sm font-bold tracking-wider active:scale-95 touch-none ${
                  telemetry.crouched
                    ? 'border-[#ffe1b0] bg-[#d98d4b]/90 text-[#1d1119]'
                    : 'border-[#f5c27b]/60 bg-[#241621]/84 text-[#f8ebdc]'
                }`}
              >
                {telemetry.crouched ? 'STAND' : 'CROUCH'}
              </button>
            </div>

            {/* Primary thumb buttons: SCOPE / DETONATE & FIRE */}
            <div
              className={`flex flex-col items-center gap-2 ${
                leftHanded ? 'order-1' : 'order-2'
              }`}
            >
              {telemetry.activeWeapon === 'sniper' && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="scope-button"
                  aria-pressed={telemetry.scopeHeld}
                  onPointerDown={handleScopeDown}
                  onPointerUp={handleScopeUp}
                  onPointerCancel={handleScopeCancel}
                  aria-label="Hold to look through scope and steady breath"
                  className={`pointer-events-auto flex h-14 w-[78px] flex-col items-center justify-center rounded-md border-2 transition-transform touch-none ${
                    telemetry.scopeHeld
                      ? 'scale-95 border-[#85def5] bg-[#25495c]/92 text-[#eafaff]'
                      : 'border-[#f5c27b]/75 bg-[#241621]/88 text-[#f8ebdc]'
                  }`}
                >
                  <Crosshair className="h-4 w-4" aria-hidden="true" />
                  <span className="font-display text-xs font-bold leading-none mt-0.5 tracking-wider">
                    SCOPE
                  </span>
                </button>
              )}

              {(telemetry.activeWeapon === 'c4' || telemetry.c4Planted > 0) && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="detonate-button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.currentTarget.blur();
                    onDetonateC4();
                  }}
                  disabled={telemetry.c4Planted === 0}
                  aria-label="Detonate planted C4 charges"
                  className={`pointer-events-auto flex h-14 w-[78px] flex-col items-center justify-center rounded-md border-2 transition-transform touch-none ${
                    telemetry.c4Planted > 0
                      ? 'border-[#ff9d42] bg-[#8f2d14]/95 text-[#fff4e6] active:scale-95'
                      : 'border-[#f5c27b]/30 bg-[#241621]/60 text-[#8a756f]'
                  }`}
                >
                  <Bomb className="h-4 w-4" aria-hidden="true" />
                  <span className="font-display text-[11px] font-bold leading-none mt-0.5 tracking-wider">
                    BOOM ({telemetry.c4Planted})
                  </span>
                </button>
              )}

              <button
                type="button"
                tabIndex={-1}
                data-testid="fire-button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.blur();
                  onFire();
                }}
                aria-label={weaponMeta.fireText}
                className="pointer-events-auto flex h-[68px] w-[78px] flex-col items-center justify-center rounded-full border-2 border-[#ffe1b0] bg-[#c9472a]/94 text-[#fff7eb] shadow-[0_4px_14px_rgba(16,6,10,0.58)] active:scale-95 active:bg-[#e25737] touch-none"
              >
                <span className="font-display text-base font-bold tracking-widest">
                  {weaponMeta.fireText}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
