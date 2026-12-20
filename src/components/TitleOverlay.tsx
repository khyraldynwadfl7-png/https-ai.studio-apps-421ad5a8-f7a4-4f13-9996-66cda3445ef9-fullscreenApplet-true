import React from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

interface TitleOverlayProps {
  onStart: () => void;
  leftHanded: boolean;
  onToggleLeftHanded: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  onStart,
  leftHanded,
  onToggleLeftHanded,
  isFullscreen,
  onToggleFullscreen,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between safe-hud-insets pointer-events-none">
      {/* Top quiet header row */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-hud rounded border border-[#f5c27b]/30 bg-[#23151f]/80 px-2.5 py-1 text-xs tracking-wider text-[#f8ebdc]">
          District 01 · Dusk City Sandbox
        </span>
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleLeftHanded();
            }}
            className="min-h-[40px] rounded border border-[#f5c27b]/45 bg-[#23151f]/80 px-3 py-1.5 text-xs font-semibold text-[#f8ebdc] transition-colors hover:border-[#f5c27b]"
          >
            Controls: {leftHanded ? 'Left' : 'Right'}
          </button>
          <button
            type="button"
            data-testid="fullscreen-button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFullscreen();
            }}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="flex min-h-[40px] items-center gap-1.5 rounded border border-[#f5c27b]/45 bg-[#23151f]/80 px-3 py-1.5 text-xs font-semibold text-[#f8ebdc] transition-colors hover:border-[#f5c27b]"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5 text-[#f5c27b]" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5 text-[#f5c27b]" aria-hidden="true" />
            )}
            <span className="whitespace-nowrap">{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
          </button>
        </div>
      </div>

      {/* Upper negative-space tactical title lockup so the Dusk City stays open below */}
      <div className="mt-1 mb-auto flex flex-col items-center text-center">
        <svg
          viewBox="0 0 380 96"
          className="w-[min(356px,72vw)] drop-shadow-[0_4px_10px_rgba(18,8,14,0.8)]"
          aria-label="ONE SHOT"
        >
          {/* Smooth PS2 tactical reticle emblem */}
          <circle cx="44" cy="48" r="28" fill="#21141e" fillOpacity="0.82" stroke="#f5c27b" strokeWidth="2.5" />
          <circle cx="44" cy="48" r="18" fill="none" stroke="#d95738" strokeWidth="1.5" strokeDasharray="6 4" />
          <line x1="44" y1="12" x2="44" y2="30" stroke="#f5c27b" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="44" y1="66" x2="44" y2="84" stroke="#f5c27b" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="8" y1="48" x2="26" y2="48" stroke="#f5c27b" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="62" y1="48" x2="80" y2="48" stroke="#f5c27b" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="44" cy="48" r="3.5" fill="#ff6238" />

          <text
            x="92"
            y="58"
            fill="#fff3e2"
            fontFamily="Barlow Condensed, sans-serif"
            fontWeight="700"
            fontSize="58"
            letterSpacing="4"
          >
            ONE SHOT
          </text>
          <rect x="92" y="64" width="238" height="19" rx="2" fill="#21141e" fillOpacity="0.62" />
          <text
            x="98"
            y="77"
            fill="#ffd08a"
            fontFamily="Space Mono, monospace"
            fontWeight="700"
            fontSize="11"
            letterSpacing="2.4"
          >
            SNIPE · RESCUE · DEMOLISH
          </text>
        </svg>

        <button
          type="button"
          data-start="true"
          onClick={onStart}
          className="pointer-events-auto mt-3 min-h-[48px] rounded border border-[#ffe1b0] bg-[#c9472a] px-9 py-2.5 font-display text-2xl font-bold tracking-widest text-[#fff7eb] shadow-[0_4px_14px_rgba(20,8,14,0.55)] transition-transform hover:bg-[#dc5334] active:translate-y-0.5"
        >
          ENTER CITY
        </button>
      </div>

      {/* Flat 1-line bottom control hint */}
      <div className="text-center text-[11px] font-medium text-[#f5e3d0] drop-shadow-[0_1px_3px_rgba(16,8,14,0.95)]">
        {leftHanded
          ? 'Right stick move · Drag left look · Q/1-3 Weapon · G Detonate · H Stim · T Light · Hold Scope · Fire  (WASD, Shift, C, Space, F)'
          : 'Left stick move · Drag right look · Q/1-3 Weapon · G Detonate · H Stim · T Light · Hold Scope · Fire  (WASD, Shift, C, Space, F)'}
      </div>
    </div>
  );
};
