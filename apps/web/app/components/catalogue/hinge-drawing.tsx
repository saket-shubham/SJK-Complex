// The home page's picture: an original drawing of a butt hinge, laid out like a sheet from a
// workshop drawing with its two dimensions. It shows what the store is about (parts, by size)
// without borrowing anyone's photograph.

/** Centres of the six countersunk screw holes, three to a leaf. */
const SCREW_HOLES: readonly (readonly [number, number])[] = [
  [181, 92],
  [207, 165],
  [181, 238],
  [299, 92],
  [273, 165],
  [299, 238],
];

/** Decoration only: the heading beside it says everything that matters. */
export function HingeDrawing({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 480 380"
      className={className}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* The sheet and its border */}
      <rect x="1" y="1" width="478" height="378" rx="8" className="fill-surface stroke-border" />
      <rect x="14" y="14" width="452" height="352" className="stroke-border-strong" />

      {/* The hinge: two leaves and a five-part knuckle */}
      <g className="stroke-ink" strokeWidth="2.5">
        <rect x="161" y="60" width="67" height="210" rx="4" className="fill-sunken" />
        <rect x="252" y="60" width="67" height="210" rx="4" className="fill-sunken" />
        <rect x="228" y="52" width="24" height="226" rx="8" className="fill-accent" />
        <path d="M228 97.2h24M228 142.4h24M228 187.6h24M228 232.8h24" />
      </g>
      {SCREW_HOLES.map(([cx, cy]) => (
        <g key={`${cx}-${cy}`}>
          <circle cx={cx} cy={cy} r="10" className="fill-surface stroke-ink" strokeWidth="2" />
          <circle cx={cx} cy={cy} r="4" className="fill-ink" />
        </g>
      ))}

      {/* Height, on the left */}
      <path d="M153 60H96M153 270H96M106 60v210" className="stroke-ink-muted" />
      <path d="M101 65l10-10M101 275l10-10" className="stroke-ink" strokeWidth="2" />
      <text
        x="92"
        y="165"
        transform="rotate(-90 92 165)"
        textAnchor="middle"
        className="fill-ink font-mono text-[15px]"
      >
        100
      </text>

      {/* Width when open, underneath */}
      <path d="M161 278v34M319 278v34M161 302h158" className="stroke-ink-muted" />
      <path d="M156 307l10-10M314 307l10-10" className="stroke-ink" strokeWidth="2" />
      <text x="240" y="325" textAnchor="middle" className="fill-ink font-mono text-[15px]">
        75
      </text>

      {/* Title block */}
      <path d="M262 328h204M262 328v38" className="stroke-border-strong" />
      <text x="272" y="345" className="fill-ink font-mono text-[11px]">
        BUTT HINGE · 100 × 75 mm
      </text>
      <text x="272" y="359" className="fill-ink-muted font-mono text-[10px]">
        SAMPLE DRAWING · NOT TO SCALE
      </text>
    </svg>
  );
}
