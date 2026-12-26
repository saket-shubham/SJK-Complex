import type { PackUnit } from '@app/contracts';
import type { LaunchCategory } from './launch-catalogue.js';
import { slugify } from './slugs.js';

// The products the store opens with: common plywood, hardware and fittings, chosen by the owner
// on 25 December 2026. They are not sample data. `npm run db:store-catalogue` puts them into the
// database (store-catalogue.setup.ts); from then on the database is the one place they live.
//
// No price is written here, because none has been set: every size is sold on quotation until
// staff enter the store's own price. A brand is named only where the product is that brand's own
// (CenturyPly's names and thicknesses are those its website stated on that day). Everything else
// is described by what it is. No standard, warranty, stock or delivery time is claimed.

type Value = string | number | boolean;

export interface StoreVariant {
  /** What tells this size from the others. Left out where there is only one. */
  name?: string;
  attributes?: Readonly<Record<string, Value>>;
}

export interface StoreProduct {
  slug: string;
  /** The product's code. With several sizes each gets a number after it: KP-DW-101-2. */
  code: string;
  title: string;
  categorySlug: string;
  brandSlug?: string;
  description: string;
  featured: boolean;
  attributes: Readonly<Record<string, Value>>;
  packQuantity: number;
  packUnit: PackUnit;
  variants: readonly StoreVariant[];
}

export const STORE_BRANDS = [
  { slug: 'centuryply', name: 'CenturyPly' },
  { slug: 'centurydoors', name: 'CenturyDoors' },
] as const;

/** Plywood and boards: the ninth category, which the launch list does not have. */
export const PLYWOOD_CATEGORY: LaunchCategory = {
  slug: 'plywood-boards',
  name: 'Plywood and boards',
  navLabel: 'Plywood',
  description: 'Plywood, blockboard, MDF, doors, laminates and what finishes their edges.',
  includes: ['Plywood', 'Blockboard and MDF', 'Flush doors', 'Laminates and veneers', 'Edge band'],
  segments: ['home', 'office', 'business'],
  attributes: [
    {
      code: 'material',
      label: 'Material',
      dataType: 'option',
      required: true,
      filterable: true,
      allowedValues: [
        'Plywood',
        'Blockboard',
        'MDF',
        'Particle board',
        'Flush door',
        'Laminate',
        'Veneer',
        'PVC',
        'Adhesive',
      ],
    },
    {
      code: 'resistance',
      label: 'Water resistance',
      dataType: 'option',
      filterable: true,
      allowedValues: ['Waterproof', 'Moisture resistant'],
    },
    {
      code: 'thickness_mm',
      label: 'Thickness',
      dataType: 'number',
      unit: 'mm',
      filterable: true,
    },
  ],
};

/** Sizes in millimetres, each stored in the specification `code`. */
const mm = (code: string, ...sizes: number[]): StoreVariant[] =>
  sizes.map((size) => ({ name: `${String(size)} mm`, attributes: { [code]: size } }));

/** Sizes the trade names in inches, stored in millimetres to the nearest five. */
const inches = (code: string, ...sizes: number[]): StoreVariant[] =>
  sizes.map((size) => {
    const metric = Math.round((size * 25.4) / 5) * 5;
    return { name: `${String(size)} inch (${String(metric)} mm)`, attributes: { [code]: metric } };
  });

/** Kinds that no specification tells apart. */
const kinds = (...names: string[]): StoreVariant[] => names.map((name) => ({ name }));

type Attributes = Readonly<Record<string, Value>>;
interface More {
  pack?: readonly [number, PackUnit];
  brand?: string;
  featured?: true;
}
type Row = readonly [
  title: string,
  attributes: Attributes,
  description: string,
  variants?: readonly StoreVariant[],
  more?: More,
];

function range(prefix: string, categorySlug: string, rows: readonly Row[]): StoreProduct[] {
  return rows.map(([title, attributes, description, variants = [{}], more = {}], index) => ({
    slug: slugify(title),
    code: `KP-${prefix}-${String(101 + index)}`,
    title,
    categorySlug,
    ...(more.brand === undefined ? {} : { brandSlug: more.brand }),
    description,
    featured: more.featured ?? false,
    attributes,
    packQuantity: more.pack?.[0] ?? 1,
    packUnit: more.pack?.[1] ?? 'piece',
    variants,
  }));
}

const SHEET = 'One piece is one sheet. Write the sheet size you need in your request.';
const SS = { material: 'Stainless steel' };
const MS = { material: 'Mild steel' };
const BRASS = { material: 'Brass' };
const ZINC = { material: 'Zinc alloy' };
const PLASTIC = { material: 'Plastic' };
const T = 'thickness_mm';

const PLYWOOD = range('PB', 'plywood-boards', [
  [
    'CenturyPly Club Prime plywood',
    { material: 'Plywood', resistance: 'Waterproof' },
    `Waterproof plywood for kitchens, wardrobes and other furniture. ${SHEET}`,
    mm(T, 4, 6, 9, 12, 16, 19, 25),
    { brand: 'centuryply', featured: true },
  ],
  [
    'CenturyPly Architect Ply plywood',
    { material: 'Plywood', resistance: 'Waterproof' },
    `Waterproof plywood for furniture and interior work. ${SHEET}`,
    mm(T, 4, 6, 9, 12, 16, 19, 25),
    { brand: 'centuryply' },
  ],
  [
    'CenturyPly Sainik 710 plywood',
    { material: 'Plywood', resistance: 'Waterproof' },
    `Waterproof plywood for furniture. Write the thickness you need in your request. ${SHEET}`,
    undefined,
    { brand: 'centuryply' },
  ],
  [
    'CenturyPly Sainik MR plywood',
    { material: 'Plywood', resistance: 'Moisture resistant' },
    `Moisture-resistant plywood for furniture in dry rooms. ${SHEET}`,
    mm(T, 4, 6, 8, 12, 15, 16, 18),
    { brand: 'centuryply' },
  ],
  [
    'Commercial plywood, moisture resistant',
    { material: 'Plywood', resistance: 'Moisture resistant' },
    `Plywood for furniture and panels in dry rooms. ${SHEET}`,
    mm(T, 6, 9, 12, 18),
  ],
  [
    'Waterproof plywood',
    { material: 'Plywood', resistance: 'Waterproof' },
    `Plywood for kitchens, bathrooms and other places that get wet. ${SHEET}`,
    mm(T, 6, 9, 12, 18),
  ],
  [
    'Flexible plywood',
    { material: 'Plywood' },
    `Thin plywood that bends, for curved counters, columns and furniture fronts. ${SHEET}`,
  ],
  [
    'Blockboard',
    { material: 'Blockboard' },
    `A board with a core of wooden strips, for long shelves, table tops and door shutters. ${SHEET}`,
    mm(T, 19, 25),
  ],
  [
    'MDF board, plain',
    { material: 'MDF' },
    `A smooth, even board for painted panels, mouldings and cut patterns. ${SHEET}`,
    mm(T, 6, 9, 12, 18),
  ],
  [
    'Pre-laminated MDF board',
    { material: 'MDF' },
    `MDF with a decorative face on it, for wardrobes and office furniture. Write the colour you need in your request. ${SHEET}`,
    mm(T, 9, 12, 18),
  ],
  [
    'Pre-laminated particle board',
    { material: 'Particle board' },
    `Particle board with a decorative face on it, for light furniture in dry rooms. Write the colour you need in your request. ${SHEET}`,
    mm(T, 9, 12, 18),
  ],
  [
    'CenturyDoors Sainik flush door',
    { material: 'Flush door', resistance: 'Waterproof' },
    'A flat door shutter, ready to be finished. Write the height and width you need in your request.',
    mm(T, 25, 30, 32, 35, 38),
    { brand: 'centurydoors' },
  ],
  [
    'Decorative laminate sheet',
    { material: 'Laminate' },
    `A hard decorative sheet that is glued to plywood and boards, also called sunmica. Write the colour or pattern you need in your request. ${SHEET}`,
    mm(T, 0.8, 1),
  ],
  [
    'Wood veneer sheet',
    { material: 'Veneer' },
    `A thin face of real wood that is glued to plywood and then polished. Write the wood you need in your request. ${SHEET}`,
  ],
  [
    'PVC edge band tape',
    { material: 'PVC' },
    'A strip that covers the cut edge of a board. One piece is one roll. Write the colour you need in your request.',
    kinds('22 mm wide', '45 mm wide'),
  ],
  [
    'White wood adhesive',
    { material: 'Adhesive' },
    'A water-based white glue for plywood, laminate and joints in wood.',
    kinds('1 kg', '5 kg', '20 kg'),
  ],
]);

const DOOR = range('DW', 'door-window-fittings', [
  [
    'Butt hinge, stainless steel',
    SS,
    'A plain hinge for room doors and heavy shutters, let into the edge of the door.',
    inches('size_mm', 3, 4, 5),
    { pack: [2, 'piece'], featured: true },
  ],
  [
    'Butt hinge, brass',
    BRASS,
    'A plain brass hinge for wooden doors and windows.',
    inches('size_mm', 3, 4, 5),
    { pack: [2, 'piece'] },
  ],
  [
    'Parliament hinge',
    SS,
    'A wide hinge that lets a door open flat against the wall, clear of its frame.',
    inches('size_mm', 4, 5),
    { pack: [2, 'piece'] },
  ],
  [
    'Tower bolt, stainless steel',
    SS,
    'A sliding bolt that holds a door or window shut from the inside.',
    inches('size_mm', 4, 6, 8, 12),
  ],
  [
    'Tower bolt, aluminium',
    { material: 'Aluminium' },
    'A light sliding bolt for doors, windows and cupboard shutters.',
    inches('size_mm', 4, 6, 8, 12),
  ],
  [
    'Aldrop with bolt',
    MS,
    'A heavy sliding bolt with a hasp, for main doors that are closed with a padlock.',
    inches('size_mm', 8, 10, 12),
  ],
  ['Baby latch', SS, 'A small latch that keeps a door or window closed from the inside.'],
  [
    'Mortise door handle set with lock',
    ZINC,
    'A pair of lever handles on plates with a lock body, a cylinder and keys, for wooden doors.',
    undefined,
    { pack: [1, 'set'] },
  ],
  [
    'Lever handle on rose',
    SS,
    'A pair of lever handles on round plates, for inside doors.',
    undefined,
    { pack: [1, 'pair'] },
  ],
  [
    'Door pull handle',
    SS,
    'A straight handle for pulling a main door or a glass door open.',
    inches('size_mm', 8, 10, 12, 18),
  ],
  [
    'Mortise lock body',
    SS,
    'The lock that sits inside the edge of a wooden door. Handles and cylinder are separate.',
  ],
  [
    'Cylinder for a mortise lock',
    BRASS,
    'The part of a mortise lock that takes the key.',
    kinds('Key on both sides', 'Key and knob'),
  ],
  [
    'Cylindrical knob lock',
    SS,
    'A round knob with a lock in it, for bedroom, bathroom and office doors.',
  ],
  ['Rim lock for a main door', MS, 'A lock that is fixed on the inside face of a main door.'],
  [
    'Padlock',
    BRASS,
    'A loose lock for aldrops, hasps, shutters and gates.',
    mm('size_mm', 40, 50, 65),
  ],
  [
    'Hasp and staple',
    MS,
    'A hinged plate and a loop that are held together with a padlock.',
    inches('size_mm', 3, 4, 6),
  ],
  [
    'Door closer, hydraulic',
    { material: 'Aluminium' },
    'Closes a door by itself after it has been opened. Write the weight and width of the door in your request.',
  ],
  [
    'Floor spring',
    SS,
    'Sits in the floor under a heavy or glass door and swings it back. Write the weight and width of the door in your request.',
  ],
  [
    'Door stopper, magnetic',
    SS,
    'Holds an open door with a magnet, on the floor or on the skirting.',
  ],
  [
    'Door stopper, floor fixed',
    SS,
    'A small post with a rubber ring that keeps the handle off the wall.',
  ],
  ['Door viewer', BRASS, 'A small lens in a main door for seeing who is outside.'],
  [
    'Door safety chain',
    SS,
    'Lets a main door open only a little way until the chain is taken off.',
  ],
  [
    'Door kick plate',
    SS,
    'A flat plate that protects the bottom of a door. Write the size you need in your request.',
  ],
  [
    'Window stay',
    SS,
    'Holds an opened window where it is, so that the wind does not move it.',
    inches('size_mm', 8, 10, 12),
  ],
  [
    'Window friction hinge',
    SS,
    'A pair of arms on which an aluminium or UPVC window opens and stays open.',
    inches('size_mm', 8, 10, 12),
    { pack: [1, 'pair'] },
  ],
  [
    'Gate hook with eye',
    MS,
    'A hook and a ring that hold a door, window or gate.',
    inches('size_mm', 4, 6, 8),
  ],
  [
    'Sliding door track and rollers',
    { material: 'Aluminium' },
    'A rail and its rollers for a sliding door. Write the width and weight of the door in your request.',
    undefined,
    { pack: [1, 'set'] },
  ],
]);

const CABINET = range('CF', 'cabinet-furniture-hardware', [
  [
    'Soft-close concealed hinge',
    { ...MS, soft_close: true },
    'A cup hinge that cannot be seen from outside and closes the door slowly over the last part of its travel.',
    kinds('Full overlay', 'Half overlay', 'Inset'),
    { pack: [2, 'piece'], featured: true },
  ],
  [
    'Concealed hinge, plain',
    { ...MS, soft_close: false },
    'A cup hinge that cannot be seen from outside, without the soft-close action.',
    kinds('Full overlay', 'Half overlay', 'Inset'),
    { pack: [2, 'piece'] },
  ],
  [
    'Telescopic drawer channel',
    { ...MS, soft_close: false },
    'A pair of ball-bearing slides on which a drawer pulls all the way out.',
    inches('size_mm', 10, 12, 14, 16, 18, 20, 22, 24),
    { pack: [1, 'pair'] },
  ],
  [
    'Telescopic drawer channel, soft close',
    { ...MS, soft_close: true },
    'A pair of ball-bearing slides that close the drawer slowly over the last part of its travel.',
    inches('size_mm', 14, 16, 18, 20, 22),
    { pack: [1, 'pair'] },
  ],
  [
    'Cabinet bar handle, stainless steel',
    SS,
    'A straight bar handle for drawers and cabinet doors. The size is the distance between its two fixing holes.',
    mm('size_mm', 96, 128, 160),
  ],
  [
    'Cabinet handle, zinc alloy',
    ZINC,
    'A cast handle for drawers and wardrobe doors. The size is the distance between its two fixing holes.',
    mm('size_mm', 96, 128, 160, 224),
  ],
  [
    'Profile handle for cabinets',
    { material: 'Aluminium' },
    'A length of aluminium profile that is fixed along the edge of a door and is gripped from behind.',
  ],
  ['Cabinet knob', ZINC, 'A small round knob for drawers and cabinet doors.'],
  [
    'Cupboard and drawer lock',
    ZINC,
    'A small lock with keys for a drawer or a cupboard door.',
    kinds('For a drawer', 'For a cupboard door'),
  ],
  [
    'Magnetic catch',
    PLASTIC,
    'Holds a light cabinet door shut with a magnet.',
    undefined,
    { pack: [2, 'piece'] },
  ],
  [
    'Push-to-open catch',
    PLASTIC,
    'Opens a cabinet door without a handle: press the door and it springs out.',
  ],
  [
    'Gas lift for a cabinet door',
    MS,
    'Holds up a cabinet door that opens upwards. Write the size and weight of the door in your request.',
    undefined,
    { pack: [1, 'pair'] },
  ],
  [
    'Bed lift, hydraulic',
    MS,
    'Raises the top of a storage bed and holds it. Write the size of the bed in your request.',
    undefined,
    { pack: [1, 'pair'] },
  ],
  [
    'Minifix connector set',
    ZINC,
    'A cam, a bolt and a sleeve that join two boards and can be taken apart again.',
    undefined,
    { pack: [50, 'set'] },
  ],
  [
    'Corner bracket, L shape',
    MS,
    'A small angle that joins two boards at a corner.',
    inches('size_mm', 1, 1.5, 2, 3),
    { pack: [10, 'piece'] },
  ],
  [
    'Shelf support pin',
    MS,
    'A pin that carries a loose shelf inside a cabinet.',
    undefined,
    { pack: [20, 'piece'] },
  ],
  [
    'Wardrobe hanging rail',
    SS,
    'A tube with two end holders on which clothes hang. Write the length you need in your request.',
    undefined,
    { pack: [1, 'set'] },
  ],
  [
    'Furniture castor wheel',
    PLASTIC,
    'A small wheel for tables, trolleys and movable furniture.',
    mm('size_mm', 40, 50, 75),
    { pack: [4, 'piece'] },
  ],
  [
    'Furniture leg, adjustable',
    PLASTIC,
    'A leg under a kitchen or bathroom cabinet whose height can be set.',
    mm('size_mm', 100, 150),
    { pack: [4, 'piece'] },
  ],
]);

const KITCHEN = range('KO', 'kitchen-organisers', [
  [
    'Cutlery tray for a drawer',
    { ...PLASTIC, mounting: 'Drawer insert' },
    'A tray with compartments that lies in a kitchen drawer. The size is the width of the drawer.',
    mm('width_mm', 450, 600),
    { featured: true },
  ],
  [
    'Kitchen basket, plain',
    { ...SS, mounting: 'Pull-out' },
    'A wire basket that runs on drawer channels, for pots and packets. Write the inside width and depth of the cabinet in your request.',
  ],
  [
    'Cup and saucer basket',
    { ...SS, mounting: 'Pull-out' },
    'A wire basket with holders for cups and saucers. Write the inside width and depth of the cabinet in your request.',
  ],
  [
    'Plate basket (thali basket)',
    { ...SS, mounting: 'Pull-out' },
    'A wire basket in which plates stand upright. Write the inside width and depth of the cabinet in your request.',
  ],
  [
    'Tandem drawer box',
    { material: 'Chrome-plated steel', mounting: 'Pull-out' },
    'A complete kitchen drawer with steel sides and concealed slides. Write the width and depth you need in your request.',
    undefined,
    { pack: [1, 'set'] },
  ],
  [
    'Bottle pull-out',
    { ...SS, mounting: 'Pull-out' },
    'A narrow rack for bottles and packets that pulls out of the cabinet.',
    mm('width_mm', 150, 200),
  ],
  [
    'Corner carousel unit',
    { ...SS, mounting: 'Pull-out' },
    'Shelves that turn out of a corner cabinet, so that nothing is out of reach.',
    undefined,
    { pack: [1, 'set'] },
  ],
  [
    'Dish drying rack',
    { ...SS, mounting: 'Wall mounted' },
    'A rack for wet plates and glasses, fixed on the wall or in a wall cabinet.',
  ],
  [
    'Waste bin for a kitchen cabinet',
    { ...PLASTIC, mounting: 'Pull-out' },
    'A bin that is fixed inside the cabinet and comes out with the door.',
  ],
]);

const PLUMBING = range('PL', 'plumbing-fittings', [
  [
    'CPVC elbow, 90 degrees',
    { material: 'CPVC', connection: 'Solvent weld' },
    'Turns a CPVC water pipe through a right angle.',
    mm('nominal_size_mm', 20, 15, 25),
    { pack: [10, 'piece'], featured: true },
  ],
  [
    'CPVC tee',
    { material: 'CPVC', connection: 'Solvent weld' },
    'Branches one CPVC water pipe off another.',
    mm('nominal_size_mm', 15, 20, 25),
    { pack: [10, 'piece'] },
  ],
  [
    'CPVC coupler',
    { material: 'CPVC', connection: 'Solvent weld' },
    'Joins two CPVC water pipes in a straight line.',
    mm('nominal_size_mm', 15, 20, 25),
    { pack: [10, 'piece'] },
  ],
  [
    'CPVC pipe',
    { material: 'CPVC', connection: 'Solvent weld' },
    'Pipe for hot and cold water inside a building. One piece is one length of pipe.',
    mm('nominal_size_mm', 15, 20, 25),
  ],
  [
    'UPVC pipe',
    { material: 'UPVC', connection: 'Solvent weld' },
    'Pipe for cold water. One piece is one length of pipe.',
    mm('nominal_size_mm', 15, 20, 25, 40, 50),
  ],
  [
    'Braided connection hose',
    { ...SS, connection: 'Threaded' },
    'A flexible hose with a steel braid that connects a tap, a basin or a geyser to the supply.',
    kinds('450 mm long', '600 mm long'),
  ],
  [
    'Angle valve',
    { ...BRASS, connection: 'Threaded' },
    'Shuts off the water to one tap, basin or cistern.',
  ],
  [
    'Bib tap',
    { ...BRASS, connection: 'Threaded' },
    'A wall tap for bathrooms, balconies and wash areas.',
    kinds('Short body', 'Long body'),
  ],
  [
    'Sink tap with swivel spout',
    { ...BRASS, connection: 'Threaded' },
    'A kitchen tap whose spout turns over both bowls of the sink.',
  ],
  [
    'Ball valve',
    { ...BRASS, connection: 'Threaded' },
    'Opens and shuts a water line with a quarter turn of its lever.',
    mm('nominal_size_mm', 15, 20, 25),
  ],
  [
    'Thread seal tape',
    { material: 'PTFE' },
    'A thin white tape that is wound on a pipe thread to seal it. One piece is one roll.',
    undefined,
    { pack: [10, 'piece'] },
  ],
  [
    'Floor drain grating',
    SS,
    'A cover for the drain in a bathroom or balcony floor.',
    kinds('Square', 'Round'),
  ],
]);

/** Threaded goods: "M8 x 40 mm". */
const threaded = (...sizes: (readonly [thread: string, length: number])[]): StoreVariant[] =>
  sizes.map(([thread, length]) => ({
    name: `${thread} × ${String(length)} mm`,
    attributes: { thread_size: thread, length_mm: length },
  }));
const THREADS: StoreVariant[] = ['M6', 'M8', 'M10', 'M12'].map((thread) => ({
  name: thread,
  attributes: { thread_size: thread },
}));
const ZINC_PLATED = { ...MS, finish: 'Zinc plated' };

const FASTENERS = range('FF', 'fasteners-fixings', [
  [
    'Hex bolt, zinc plated',
    ZINC_PLATED,
    'A bolt with a six-sided head for steel and wood. Nuts and washers are separate.',
    threaded(['M8', 40], ['M6', 25], ['M6', 40], ['M8', 50], ['M10', 50], ['M10', 75]),
    { pack: [50, 'piece'], featured: true },
  ],
  [
    'Hex nut for bolts, zinc plated',
    ZINC_PLATED,
    'A six-sided nut for bolts and threaded rod.',
    THREADS,
    { pack: [100, 'piece'] },
  ],
  [
    'Flat washer, zinc plated',
    ZINC_PLATED,
    'Spreads the pressure of a nut or a bolt head.',
    THREADS,
    { pack: [100, 'piece'] },
  ],
  [
    'Threaded rod',
    ZINC_PLATED,
    'A rod with a thread along its whole length, for hanging pipes and ceilings.',
    THREADS,
  ],
  [
    'Chipboard screw',
    ZINC_PLATED,
    'A countersunk screw for plywood, MDF and particle board.',
    mm('length_mm', 16, 19, 25, 32, 38, 50),
    { pack: [100, 'piece'] },
  ],
  [
    'Drywall screw, black',
    { ...MS, finish: 'Black oxide' },
    'A sharp black screw for gypsum board and plywood.',
    mm('length_mm', 25, 32, 38, 50),
    { pack: [100, 'piece'] },
  ],
  [
    'Self-tapping screw',
    SS,
    'A screw that cuts its own thread in sheet metal, aluminium and plastic.',
    mm('length_mm', 13, 19, 25, 38),
    { pack: [100, 'piece'] },
  ],
  [
    'Self-drilling screw',
    ZINC_PLATED,
    'A screw with a drill point for fixing sheets to steel.',
    mm('length_mm', 19, 25, 38, 50),
    { pack: [100, 'piece'] },
  ],
  [
    'Nylon wall plug',
    { material: 'Nylon' },
    'Holds a screw in brick or concrete. The size is the width of the hole to drill.',
    kinds('6 mm', '8 mm', '10 mm'),
    { pack: [100, 'piece'] },
  ],
  [
    'Anchor bolt',
    ZINC_PLATED,
    'An expanding bolt that fixes heavy things to concrete.',
    threaded(['M8', 65], ['M10', 75], ['M12', 100]),
    { pack: [10, 'piece'] },
  ],
  [
    'Wire nail',
    { ...MS, finish: 'Plain' },
    'A plain steel nail for carpentry and shuttering.',
    inches('length_mm', 1, 1.5, 2, 3),
    { pack: [100, 'piece'] },
  ],
]);

const BATHROOM = range('BA', 'bathroom-accessories', [
  [
    'Towel rail, stainless steel',
    SS,
    'A straight rail on two holders for drying a towel.',
    mm('length_mm', 600, 450),
    { featured: true },
  ],
  ['Towel rack with shelf', SS, 'A wall rack with a shelf for folded towels and a rail under it.'],
  ['Towel ring', SS, 'A ring beside the basin for a hand towel.'],
  ['Robe hook', SS, 'A wall hook for clothes and towels.'],
  ['Soap dish', SS, 'A wall dish that lets the soap drain.'],
  ['Tumbler holder', SS, 'A wall holder for a tumbler with toothbrushes.'],
  ['Toilet paper holder', SS, 'A wall holder for one roll of toilet paper.'],
  ['Bathroom corner shelf', SS, 'A shelf that fits into the corner of a shower or bathroom.'],
  [
    'Grab bar',
    SS,
    'A strong bar beside a toilet or in a shower to hold on to. It must be fixed to a solid wall.',
    mm('length_mm', 300, 450, 600),
  ],
]);

const STORAGE = range('SS', 'storage-shelving', [
  [
    'Shelf bracket',
    { ...MS, finish: 'Powder coated' },
    'A pair of steel angles that carry a shelf on a wall.',
    [
      { name: '200 × 250 mm', attributes: { size: '200 × 250 mm' } },
      { name: '150 × 200 mm', attributes: { size: '150 × 200 mm' } },
      { name: '250 × 300 mm', attributes: { size: '250 × 300 mm' } },
    ],
    { pack: [1, 'pair'], featured: true },
  ],
  [
    'Folding shelf bracket',
    { ...MS, finish: 'Powder coated' },
    'A pair of brackets that fold down, for a table or shelf that is not always needed.',
    kinds('12 inch', '15 inch', '16 inch'),
    { pack: [1, 'pair'] },
  ],
  [
    'Slotted wall channel',
    { ...MS, finish: 'Powder coated' },
    'An upright with slots for shelf brackets, so that the shelves can be moved.',
    kinds('2 feet', '3 feet', '4 feet', '6 feet'),
  ],
  [
    'Bracket for a slotted wall channel',
    { ...MS, finish: 'Powder coated' },
    'Hooks into a slotted wall channel and carries a shelf.',
    kinds('8 inch', '10 inch', '12 inch'),
    { pack: [1, 'pair'] },
  ],
  [
    'Glass shelf bracket',
    SS,
    'A pair of clamps that hold a glass shelf on a wall.',
    undefined,
    { pack: [1, 'pair'] },
  ],
  [
    'Slotted angle',
    { ...MS, finish: 'Powder coated' },
    'A steel angle with holes along both sides, for building racks. Write the length you need in your request.',
  ],
  ['Hook rail', SS, 'A rail with several hooks for clothes, bags or tools.'],
]);

const OFFICE = range('OM', 'office-maintenance', [
  [
    'Office chair castor',
    { material: 'Nylon', colour: 'Black' },
    'A set of five wheels for an office chair.',
    undefined,
    { pack: [5, 'piece'] },
  ],
  ['Gas lift for an office chair', MS, 'The cylinder that raises and lowers an office chair.'],
  [
    'Keyboard tray with slides',
    MS,
    'A tray that pulls out from under a desk. It comes with its slides.',
    undefined,
    { pack: [1, 'set'] },
  ],
  [
    'Cable grommet for a desk',
    { material: 'Nylon' },
    'A ring with a cover for the hole through which cables leave a desk.',
    mm('size_mm', 50, 60, 80),
    { pack: [5, 'piece'] },
  ],
  [
    'Cable tie',
    { material: 'Nylon' },
    'A strap that bundles cables and locks by itself.',
    kinds('100 mm long', '200 mm long', '300 mm long'),
    { pack: [100, 'piece'] },
  ],
  [
    'Felt pads for furniture legs',
    { material: 'Felt' },
    'Self-adhesive pads that keep furniture from scratching the floor.',
    undefined,
    { pack: [20, 'piece'] },
  ],
  [
    'Glass door patch fitting',
    SS,
    'Holds a frameless glass door at its top or bottom corner. Write the thickness of the glass in your request.',
  ],
]);

export const STORE_PRODUCTS: readonly StoreProduct[] = [
  ...PLYWOOD,
  ...DOOR,
  ...CABINET,
  ...KITCHEN,
  ...PLUMBING,
  ...FASTENERS,
  ...BATHROOM,
  ...STORAGE,
  ...OFFICE,
];

/** The code of one size of a product. */
export function storeSku(product: StoreProduct, position: number): string {
  return product.variants.length === 1 ? product.code : `${product.code}-${String(position + 1)}`;
}
