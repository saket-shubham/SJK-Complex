import type { ReactNode } from 'react';

// One original line drawing per launch category, drawn here as SVG. They stand in for
// photographs until the owner supplies approved product images (docs/UI_UX_SPEC.md, section 8),
// and pages that use them say that they are drawings, not pictures of the goods.
//
// All share one 120 by 90 frame and one style: a 2 px ink outline, white bodies and a single
// orange part. Colours come from the design tokens through classes.

const BODY = 'fill-surface stroke-ink';
const ACCENT = 'fill-accent stroke-ink';
const LINE = 'stroke-ink';
const SOLID = 'fill-ink';

const DRAWINGS = new Map<string, ReactNode>([
  [
    // Three sheets of plywood, one on another.
    'plywood-boards',
    <>
      <path d="M14 60h66l26-24v10L80 70H14z" className={BODY} />
      <path d="M14 46h66l26-24v10L80 56H14z" className={ACCENT} />
      <path d="M40 18h66L80 42H14z" className={BODY} />
      <path d="M14 42v4h66l26-24v-4M80 42v4" className={LINE} />
      <path d="M36 32h32M52 26h28" className={LINE} />
    </>,
  ],
  [
    // A lever door handle on its backplate.
    'door-window-fittings',
    <>
      <rect x="30" y="10" width="20" height="70" rx="4" className={BODY} />
      <circle cx="40" cy="16" r="1.5" className={SOLID} />
      <circle cx="40" cy="74" r="1.5" className={SOLID} />
      <circle cx="40" cy="58" r="3.5" className={SOLID} />
      <path d="M38.6 59h2.8l1.3 9h-5.4z" className={SOLID} />
      <rect x="33" y="24" width="64" height="11" rx="5.5" className={ACCENT} />
      <circle cx="40" cy="29.5" r="8.5" className={BODY} />
      <circle cx="40" cy="29.5" r="2" className={SOLID} />
    </>,
  ],
  [
    // A two-door cabinet with bar handles.
    'cabinet-furniture-hardware',
    <>
      <rect x="22" y="10" width="76" height="64" rx="2" className={BODY} />
      <path d="M60 10v64M28 74v6M92 74v6" className={LINE} />
      <path d="M22 22h4M22 62h4M94 22h4M94 62h4" className={LINE} />
      <rect x="51" y="32" width="4" height="20" rx="2" className={ACCENT} />
      <rect x="65" y="32" width="4" height="20" rx="2" className={ACCENT} />
    </>,
  ],
  [
    // A cutlery tray seen from above.
    'kitchen-organisers',
    <>
      <rect x="16" y="12" width="88" height="66" rx="5" className={BODY} />
      <path d="M40 12v66M64 12v66M64 46h40" className={LINE} />
      <path d="M24 22v10a4 4 0 0 0 8 0V22M28 22v46" className={LINE} />
      <ellipse cx="52" cy="28" rx="5" ry="7.5" className={ACCENT} />
      <path d="M52 35.5V68M72 24h24M72 34h24" className={LINE} />
      <circle cx="84" cy="62" r="8" className={BODY} />
    </>,
  ],
  [
    // A pipe elbow with a collar at each end.
    'plumbing-fittings',
    <>
      <path
        d="M22 32h42a22 22 0 0 1 22 22v18"
        className={LINE}
        strokeWidth="24"
        strokeLinecap="butt"
      />
      <path
        d="M22 32h42a22 22 0 0 1 22 22v18"
        className="stroke-surface"
        strokeWidth="20"
        strokeLinecap="butt"
      />
      <rect x="16" y="16" width="12" height="32" rx="2" className={ACCENT} />
      <rect x="70" y="66" width="32" height="12" rx="2" className={ACCENT} />
    </>,
  ],
  [
    // A hex bolt and its nut.
    'fasteners-fixings',
    <>
      <rect x="16" y="24" width="16" height="32" rx="2" className={BODY} />
      <rect x="32" y="32" width="58" height="16" rx="1" className={BODY} />
      <path
        d="M56 32l-4 16M62 32l-4 16M68 32l-4 16M74 32l-4 16M80 32l-4 16M86 32l-4 16"
        className={LINE}
      />
      <path d="M105 68l-6.5 11.3h-13L79 68l6.5-11.3h13z" className={ACCENT} />
      <circle cx="92" cy="68" r="5.5" className={BODY} />
    </>,
  ],
  [
    // A towel on a wall-mounted rail.
    'bathroom-accessories',
    <>
      <path d="M18 26h84" className={LINE} strokeWidth="4" />
      <rect x="12" y="18" width="8" height="16" rx="2" className={BODY} />
      <rect x="100" y="18" width="8" height="16" rx="2" className={BODY} />
      <path d="M40 23h40v52H40z" className={BODY} />
      <path d="M40 60h40v7H40z" className={ACCENT} />
      <path d="M40 30h40" className={LINE} />
    </>,
  ],
  [
    // A shelving rack with boxes on it.
    'storage-shelving',
    <>
      <path d="M24 8v74M96 8v74M24 28h72M24 54h72M24 78h72" className={LINE} strokeWidth="3" />
      <rect x="32" y="12" width="20" height="14.5" rx="1" className={BODY} />
      <rect x="60" y="34" width="26" height="18.5" rx="1" className={ACCENT} />
      <rect x="34" y="40" width="14" height="12.5" rx="1" className={BODY} />
      <rect x="36" y="62" width="18" height="14.5" rx="1" className={BODY} />
      <rect x="62" y="64" width="22" height="12.5" rx="1" className={BODY} />
    </>,
  ],
  [
    // A swivel castor wheel.
    'office-maintenance',
    <>
      <rect x="38" y="10" width="44" height="6" rx="1.5" className={BODY} />
      <rect x="55" y="16" width="10" height="10" className={BODY} />
      <circle cx="60" cy="58" r="22" className={BODY} />
      <circle cx="60" cy="58" r="15" className={LINE} />
      <path d="M44 26h32v8l-9 26H53l-9-26z" className={BODY} />
      <circle cx="60" cy="58" r="5" className={ACCENT} />
    </>,
  ],
]);

/** A plain carton, for a category that has no drawing of its own yet. */
const FALLBACK = (
  <>
    <path d="M24 34l36-16 36 16v30L60 80 24 64z" className={BODY} />
    <path d="M24 34l36 16 36-16M60 50v30" className={LINE} />
  </>
);

/** The category slugs that have a drawing of their own. */
export const ILLUSTRATED_CATEGORIES: readonly string[] = [...DRAWINGS.keys()];

interface CategoryIllustrationProps {
  /** The category's slug. An unknown one gets the carton. */
  slug: string;
  className?: string;
}

/**
 * The drawing for a category. It is decoration: the category's name is always printed next to
 * it, so the drawing is hidden from screen readers.
 */
export function CategoryIllustration({ slug, className = '' }: CategoryIllustrationProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 90"
      className={className}
      fill="none"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {DRAWINGS.get(slug) ?? FALLBACK}
    </svg>
  );
}
