import React from 'react';

export const RotateOverlay: React.FC = () => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rotate your phone to landscape"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#21141e] px-6 text-center safe-hud-insets"
    >
      <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-lg border border-[#f5c27b]/80 bg-[#2f1d2b]">
        <svg
          viewBox="0 0 64 64"
          className="h-16 w-16 text-[#f5c27b]"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="16"
            y="8"
            width="20"
            height="34"
            rx="3"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeDasharray="3 2"
            opacity="0.45"
          />
          <rect
            x="22"
            y="26"
            width="34"
            height="22"
            rx="3"
            fill="#21141e"
            stroke="currentColor"
            strokeWidth="3"
          />
          <circle cx="51" cy="37" r="2" fill="currentColor" />
          <path
            d="M42 12 C50 12 54 16 54 22"
            stroke="#ff6b4a"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path d="M50 19 L54 24 L58 19" fill="#ff6b4a" />
        </svg>
      </div>
      <h2 className="font-display text-3xl font-bold tracking-wider text-[#fff3e2]">
        ROTATE YOUR PHONE
      </h2>
      <p className="mt-2.5 max-w-xs text-sm leading-relaxed text-[#d9c1ae]">
        ONE SHOT is played in landscape with two thumbs. The game pauses until
        you turn your device sideways.
      </p>
    </div>
  );
};
