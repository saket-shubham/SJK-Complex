import type { ReactNode } from 'react';

export type Tone = 'success' | 'warning' | 'danger' | 'neutral';

// Text and background pairs from docs/UI_UX_SPEC.md (each at least 5.75:1).
const TONE_CLASSES: Record<Tone, string> = {
  success: 'bg-success-surface text-success',
  warning: 'bg-warning-surface text-warning',
  danger: 'bg-danger-surface text-danger',
  neutral: 'bg-neutral-surface text-neutral',
};

// One 16 px icon per tone, drawn here so no icon set has to be loaded or licensed.
const TONE_ICON_PATHS: Record<Tone, string> = {
  // Tick
  success: 'M3.5 8.5l3 3 6-7',
  // Exclamation mark
  warning: 'M8 3.5v5.5M8 12v.5',
  // Cross
  danger: 'M4.5 4.5l7 7M11.5 4.5l-7 7',
  // Dash
  neutral: 'M4.5 8h7',
};

interface StatusPillProps {
  tone: Tone;
  children: ReactNode;
}

/**
 * A short status label. The tone is carried by the icon shape and the words as well as the
 * colour, so it does not depend on colour vision.
 */
export function StatusPill({ tone, children }: StatusPillProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold ${TONE_CLASSES[tone]}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="size-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={TONE_ICON_PATHS[tone]} />
      </svg>
      {children}
    </span>
  );
}
