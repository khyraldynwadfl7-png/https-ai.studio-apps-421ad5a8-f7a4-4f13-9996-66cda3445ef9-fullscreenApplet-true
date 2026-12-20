import React from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import type { ShotOutcome } from '../game/types';

interface OutcomeModalProps {
  mode: 'paused' | 'gameover';
  outcome: ShotOutcome | null;
  score: number;
  bestScore: number;
  leftHanded: boolean;
  isFullscreen: boolean;
  onResume: () => void;
  onRestart: () => void;
  onToggleLeftHanded: () => void;
  onToggleFullscreen: () => void;
  onBackToTitle: () => void;
}

export const OutcomeModal: React.FC<OutcomeModalProps> = ({
  mode,
  outcome,
  score,
  bestScore,
  leftHanded,
  isFullscreen,
  onResume,
  onRestart,
  onToggleLeftHanded,
  onToggleFullscreen,
  onBackToTitle,
}) => {
  const isVictory = mode === 'gameover' && Boolean(outcome?.won);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        mode === 'paused'
          ? 'Game Paused'
          : isVictory
            ? 'Mission Complete'
            : 'Game Over'
      }
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#180d14]/86 px-4 safe-hud-insets"
    >
      <div className="w-full max-w-md rounded-md border border-[#f5c27b]/70 bg-[#251722] p-5 shadow-[0_14px_34px_rgba(10,4,10,0.65)]">
        <div className="flex items-center justify-between border-b border-[#f5c27b]/25 pb-3">
          <h2
            className={`font-display text-3xl font-bold tracking-wider ${
              mode === 'paused'
                ? 'text-[#f5c27b]'
                : isVictory
                  ? 'text-[#92e084]'
                  : 'text-[#ff453a]'
            }`}
          >
            {mode === 'paused'
              ? 'PAUSED'
              : isVictory
                ? 'SECTOR SECURED'
                : outcome?.barrelExploded
                  ? 'KIA — BLASTED'
                  : 'OVERRUN'}
          </h2>
          <span className="font-mono-hud text-xs text-[#d6bfa9]">
            {mode === 'gameover' ? '0 HP' : 'ACTIVE'}
          </span>
        </div>

        {mode === 'gameover' && outcome ? (
          <>
            <p className="mt-3 text-sm leading-snug text-[#f5e5d5]">
              {outcome.reason}
            </p>

            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded border border-[#f5c27b]/25 bg-[#1a1018] p-2.5">
                <div className="text-[11px] text-[#c2a89f]">Score</div>
                <div className="font-mono-hud mt-0.5 text-lg font-bold text-[#ffe1b0]">
                  {score.toLocaleString()}
                </div>
              </div>
              <div className="rounded border border-[#f5c27b]/25 bg-[#1a1018] p-2.5">
                <div className="text-[11px] text-[#c2a89f]">Eliminated</div>
                <div className="font-mono-hud mt-0.5 text-lg font-bold text-[#ff7552]">
                  {outcome.targetsDestroyed}/{outcome.targetsTotal}
                </div>
              </div>
              <div className="rounded border border-[#f5c27b]/25 bg-[#1a1018] p-2.5">
                <div className="text-[11px] text-[#c2a89f]">Rescued</div>
                <div className="font-mono-hud mt-0.5 text-lg font-bold text-[#38bdf8]">
                  {outcome.ricochets}
                </div>
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between rounded border border-[#f5c27b]/18 bg-[#1a1018] px-3 py-1.5 font-mono-hud text-[11px]">
              <span className="text-[#c2a89f]">BEST SCORE</span>
              <span className="font-bold text-[#f5c27b]">{bestScore.toLocaleString()}</span>
            </div>
          </>
        ) : (
          <div className="mt-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between rounded border border-[#f5c27b]/20 bg-[#1a1018] px-3 py-2.5">
              <span className="text-xs font-medium text-[#e9d2bd]">Thumb Layout</span>
              <button
                type="button"
                onClick={onToggleLeftHanded}
                className="min-h-[38px] rounded border border-[#f5c27b]/45 bg-[#311f2d] px-3 py-1 text-xs font-semibold text-[#f8ebdc] hover:border-[#f5c27b]"
              >
                {leftHanded ? 'Swapped (Move R / Fire L)' : 'Default (Move L / Fire R)'}
              </button>
            </div>
            <div className="flex items-center justify-between rounded border border-[#f5c27b]/20 bg-[#1a1018] px-3 py-2.5">
              <span className="text-xs font-medium text-[#e9d2bd]">Display Mode</span>
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="flex min-h-[38px] items-center gap-1.5 rounded border border-[#f5c27b]/45 bg-[#311f2d] px-3 py-1 text-xs font-semibold text-[#f8ebdc] hover:border-[#f5c27b]"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5 text-[#f5c27b]" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 text-[#f5c27b]" aria-hidden="true" />
                )}
                <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
              </button>
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-2.5">
          {mode === 'paused' && (
            <button
              type="button"
              onClick={onResume}
              className="min-h-[44px] flex-1 rounded border border-[#ffe1b0] bg-[#c9472a] px-4 py-2 font-display text-lg font-bold tracking-wider text-[#fff7eb] hover:bg-[#dc5334]"
            >
              RESUME
            </button>
          )}
          <button
            type="button"
            data-start={mode === 'gameover' ? 'true' : undefined}
            onClick={onRestart}
            className={`min-h-[44px] flex-1 rounded border px-4 py-2 font-display text-lg font-bold tracking-wider ${
              mode === 'gameover'
                ? 'border-[#ffe1b0] bg-[#c9472a] text-[#fff7eb] hover:bg-[#dc5334]'
                : 'border-[#f5c27b]/55 bg-[#311f2d] text-[#f8ebdc] hover:border-[#f5c27b]'
            }`}
          >
            {mode === 'gameover' ? 'RESPAWN' : 'RESTART'}
          </button>
          <button
            type="button"
            onClick={onBackToTitle}
            className="min-h-[44px] rounded border border-[#f5c27b]/35 bg-[#1a1018] px-4 py-2 text-xs font-semibold text-[#d6bfa9] hover:text-[#fff3e2]"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
};
