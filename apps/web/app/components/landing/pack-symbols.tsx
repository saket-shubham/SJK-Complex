import type { PackSymbol as PackSymbolName } from '~/site/landing-story';

// Nine drawings, eight of them fittings: seven from docs/design/landing/Main.dc.html.txt, and the
// concealed hinge (`cup`) as build.cjs.txt draws it, the way the story shows it. The ninth, a stack of boards, was drawn here for the plywood.
//
// The page holds them once, as symbols in a hidden drawing (`PackSprite`, which the cabinet
// scene renders: the bolt on its pack is one of them). `PackSymbol` shows one. Its colour is
// the colour of the text round it. A page that shows a `PackSymbol` without the cabinet has to
// render `PackSprite` itself, once.

interface Shape {
  d: string;
  /** True for an outline with holes in it (the even-odd rule). */
  cut?: true;
}

const SHAPES: Readonly<Record<PackSymbolName, readonly Shape[]>> = {
  hinge: [
    {
      d: 'M12 12h31v76H12zM23 24a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM17 41a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM17 59a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM23 76a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM57 12h31v76H57zM69 24a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM75 41a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM75 59a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM69 76a4 4 0 1 0 8 0a4 4 0 1 0 -8 0z',
      cut: true,
    },
    { d: 'M45 9h10v15H45zM45 26h10v15H45zM45 43h10v14H45zM45 59h10v15H45zM45 76h10v15H45z' },
  ],
  cup: [
    {
      d: 'M4 50a22 22 0 1 0 44 0a22 22 0 1 0-44 0zM10 50a16 16 0 1 0 32 0a16 16 0 1 0-32 0zM16 50a10 10 0 1 0 20 0a10 10 0 1 0-20 0z',
      cut: true,
    },
    {
      d: 'M19 8h14a4 4 0 0 1 4 4v19H15V12a4 4 0 0 1 4-4zM22.5 17a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0zM15 69h22v19a4 4 0 0 1-4 4H19a4 4 0 0 1-4-4zM22.5 83a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0z',
      cut: true,
    },
    { d: 'M26 43h46v14H26zM50 39h12v22H50z' },
    {
      d: 'M75 20h12a3 3 0 0 1 3 3v17h8v20h-8v17a3 3 0 0 1-3 3H75a3 3 0 0 1-3-3V60h-6V40h6V23a3 3 0 0 1 3-3zM77 30a4 4 0 1 0 8 0a4 4 0 1 0-8 0zM77 70a4 4 0 1 0 8 0a4 4 0 1 0-8 0z',
      cut: true,
    },
  ],
  tray: [
    {
      d: 'M12 8h76a5 5 0 0 1 5 5v74a5 5 0 0 1-5 5H12a5 5 0 0 1-5-5V13a5 5 0 0 1 5-5zM14 15v50h15V15zM35 15v50h13V15zM54 15v50h13V15zM73 15v50h13V15zM14 71v14h72V71z',
      cut: true,
    },
  ],
  elbow: [
    {
      d: 'M14 10h40v19H14zM18 32h32v9a13 13 0 0 0 13 13h4v32h-4a45 45 0 0 1-45-45zM70 50h19v40H70z',
    },
  ],
  bolt: [
    {
      d: 'M27 8h10v20H27zM39 8h22v20H39zM63 8h10v20H63zM41 31h18v25H41zM39 60l22-3v5l-22 3zM39 68l22-3v5l-22 3zM39 76l22-3v5l-22 3zM39 84l22-3v5l-22 3zM41 91l18-2-3 6H44z',
    },
  ],
  rail: [
    {
      d: 'M3 50a12 12 0 1 0 24 0a12 12 0 1 0 -24 0zM11 50a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM73 50a12 12 0 1 0 24 0a12 12 0 1 0 -24 0zM81 50a4 4 0 1 0 8 0a4 4 0 1 0 -8 0z',
      cut: true,
    },
    { d: 'M29 45h42v10H29z' },
  ],
  bracket: [
    {
      d: 'M14 10h76v13H27v67H14zM17.5 36a3 3 0 1 0 6 0a3 3 0 1 0 -6 0zM17.5 78a3 3 0 1 0 6 0a3 3 0 1 0 -6 0zM45 16.5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0zM77 16.5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0zM31 62L67 27h15L31 77z',
      cut: true,
    },
  ],
  closer: [
    {
      d: 'M10 52h64a5 5 0 0 1 5 5v20a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V57a5 5 0 0 1 5-5zM11 67a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM65 67a4 4 0 1 0 8 0a4 4 0 1 0 -8 0z',
      cut: true,
    },
    { d: 'M36 42h12v7H36zM40 36l50-9 1 7-50 9zM89 24L58 11l-3 6 32 14zM46 8h12v11H46z' },
  ],
  board: [
    {
      d: 'M30 14h64L70 46H6zM6 51h64l24-32v9L70 60H6zM6 65h64l24-32v9L70 74H6zM6 79h64l24-32v9L70 88H6z',
    },
  ],
};

const NAMES = Object.keys(SHAPES) as PackSymbolName[];

/** The id of a drawing's symbol. The scene's own tree names `kp-bolt`. */
export function packSymbolId(name: PackSymbolName): string {
  return `kp-${name}`;
}

function Drawing({ name }: { name: PackSymbolName }) {
  return (
    <g fill="currentColor" transform={name === 'cup' ? 'translate(7 5) scale(.86 .9)' : undefined}>
      {SHAPES[name].map((shape) => (
        <path key={shape.d} d={shape.d} fillRule={shape.cut ? 'evenodd' : undefined} />
      ))}
    </g>
  );
}

/** One drawing whole, for a place whose page may have no `PackSprite`: the header's menu. */
export function PackDrawing({ name, className }: { name: PackSymbolName; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" className={className}>
      <Drawing name={name} />
    </svg>
  );
}

/** The drawings themselves, unseen. Once a page. */
export function PackSprite() {
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute">
      {NAMES.map((name) => (
        <symbol key={name} id={packSymbolId(name)} viewBox="0 0 100 100">
          <Drawing name={name} />
        </symbol>
      ))}
    </svg>
  );
}

/** One drawing, for the eye only: the words beside it say what it is. */
export function PackSymbol({ name, className }: { name: PackSymbolName; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" className={className}>
      <use href={`#${packSymbolId(name)}`} />
    </svg>
  );
}
