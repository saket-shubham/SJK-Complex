import type { PackUnit, PriceAudience } from '@app/contracts';

// Sample products for development, tests and demonstrations.
//
// Everything here is made up: the brands, the prices and the product codes. Each product is
// stored with `isDemo`, which puts the "Demo" label on it wherever it is shown, and every code
// starts with `DEMO-` so that a sample code can never be mistaken for a real one. There are
// no pictures, ratings, stock levels or delivery times, because none of those exist.
//
// Only ordinary goods of the approved launch categories belong here.

type Value = string | number | boolean;

export interface DemoTier {
  audience: PriceAudience;
  minQty: number;
  maxQty?: number;
  priceMinor: number;
}

export interface DemoVariant {
  sku: string;
  /** What tells this variant from the others of its product. */
  name?: string;
  attributes?: Readonly<Record<string, Value>>;
  packQuantity: number;
  packUnit: PackUnit;
  /** Made-up price of one pack, in paise. */
  priceMinor: number;
  tiers?: readonly DemoTier[];
  /** Stored as "shown as unavailable": listed on the product page, without a price. */
  unavailable?: boolean;
}

export interface DemoProduct {
  slug: string;
  title: string;
  categorySlug: string;
  brandSlug?: string;
  description: string;
  /** Shown on the home page. */
  featured?: boolean;
  attributes: Readonly<Record<string, Value>>;
  variants: readonly DemoVariant[];
}

/** Made-up brand names. None of them is a real company. */
export const DEMO_BRANDS = [
  { slug: 'northfield-demo', name: 'Northfield (demo brand)' },
  { slug: 'kestrel-fittings-demo', name: 'Kestrel Fittings (demo brand)' },
  { slug: 'plainline-demo', name: 'Plainline (demo brand)' },
] as const;

const NORTHFIELD = 'northfield-demo';
const KESTREL = 'kestrel-fittings-demo';
const PLAINLINE = 'plainline-demo';

function variant(
  sku: string,
  packQuantity: number,
  packUnit: PackUnit,
  priceMinor: number,
  more: Pick<DemoVariant, 'name' | 'attributes' | 'tiers' | 'unavailable'> = {},
): DemoVariant {
  return { sku, packQuantity, packUnit, priceMinor, ...more };
}

/**
 * The first sixteen are the products the store has shown since Phase 2, in the same order and
 * under the same addresses and codes. The rest follow, category by category.
 */
export const DEMO_PRODUCTS: readonly DemoProduct[] = [
  {
    slug: 'stainless-steel-butt-hinge-100mm',
    title: 'Stainless steel butt hinge, 100 mm',
    categorySlug: 'door-window-fittings',
    brandSlug: NORTHFIELD,
    description:
      'A plain butt hinge for room and cupboard doors. Each hinge has four countersunk screw holes in each leaf; screws are not included.',
    featured: true,
    attributes: { material: 'Stainless steel', finish: 'Satin', size_mm: 100 },
    variants: [
      variant('DEMO-DW-1001', 2, 'piece', 18_000, {
        name: 'Pack of 2',
        tiers: [
          { audience: 'all', minQty: 5, maxQty: 19, priceMinor: 17_000 },
          { audience: 'all', minQty: 20, priceMinor: 16_000 },
          { audience: 'business', minQty: 50, priceMinor: 15_000 },
        ],
      }),
      variant('DEMO-DW-1001-P10', 10, 'piece', 82_000, { name: 'Pack of 10' }),
    ],
  },
  {
    slug: 'tower-bolt-150mm-satin',
    title: 'Tower bolt, 150 mm, satin finish',
    categorySlug: 'door-window-fittings',
    description:
      'A surface-fixed sliding bolt for doors and shutters, supplied with its keep. Fixing screws are not included.',
    attributes: { material: 'Stainless steel', finish: 'Satin', size_mm: 150 },
    variants: [variant('DEMO-DW-1002', 1, 'piece', 14_000)],
  },
  {
    slug: 'soft-close-concealed-hinge-full-overlay',
    title: 'Soft-close concealed hinge, full overlay',
    categorySlug: 'cabinet-furniture-hardware',
    brandSlug: KESTREL,
    description:
      'A cup hinge for cabinet doors that cover the full edge of the carcass. The door closes slowly over the last part of its travel. For a 35 mm cup hole.',
    featured: true,
    attributes: { material: 'Mild steel', finish: 'Nickel plated', size_mm: 35, soft_close: true },
    variants: [
      variant('DEMO-CF-2001', 2, 'piece', 22_000, { name: 'Pack of 2' }),
      variant('DEMO-CF-2001-P20', 20, 'piece', 205_000, {
        name: 'Pack of 20',
        tiers: [{ audience: 'business', minQty: 5, priceMinor: 195_000 }],
      }),
    ],
  },
  {
    slug: 'cabinet-bar-handle-160mm',
    title: 'Cabinet bar handle, 160 mm centres',
    categorySlug: 'cabinet-furniture-hardware',
    description:
      'A round bar handle for drawers and cabinet doors. The two fixing holes are 160 mm apart, centre to centre.',
    attributes: { material: 'Stainless steel', finish: 'Satin', size_mm: 160 },
    variants: [variant('DEMO-CF-2002', 5, 'piece', 45_000)],
  },
  {
    slug: 'cutlery-tray-450mm-drawer',
    title: 'Cutlery tray for 450 mm drawer',
    categorySlug: 'kitchen-organisers',
    brandSlug: PLAINLINE,
    description:
      'A moulded tray with five compartments that sits inside a kitchen drawer. Made for a cabinet 450 mm wide.',
    featured: true,
    attributes: { material: 'Plastic', mounting: 'Drawer insert', width_mm: 450 },
    variants: [variant('DEMO-KO-3001', 1, 'piece', 65_000)],
  },
  {
    slug: 'pull-out-wire-basket-500mm',
    title: 'Pull-out wire basket for 500 mm cabinet',
    categorySlug: 'kitchen-organisers',
    description:
      'A wire basket that runs on side-mounted slides inside a base cabinet. The slides are included.',
    attributes: { material: 'Chrome-plated steel', mounting: 'Pull-out', width_mm: 500 },
    variants: [variant('DEMO-KO-3002', 1, 'piece', 145_000)],
  },
  {
    slug: 'cpvc-elbow-90-20mm',
    title: 'CPVC elbow 90°, 20 mm',
    categorySlug: 'plumbing-fittings',
    description:
      'A right-angle elbow for 20 mm CPVC water pipe, joined with solvent cement. Cement is not included.',
    featured: true,
    attributes: { material: 'CPVC', nominal_size_mm: 20, connection: 'Solvent weld' },
    variants: [
      variant('DEMO-PF-4001', 10, 'piece', 16_000, {
        tiers: [
          { audience: 'all', minQty: 10, priceMinor: 14_500 },
          { audience: 'business', minQty: 25, priceMinor: 13_500 },
        ],
      }),
    ],
  },
  {
    slug: 'braided-connection-hose-450mm',
    title: 'Braided connection hose, 450 mm',
    categorySlug: 'plumbing-fittings',
    description:
      'A flexible hose with a braided outer layer and a threaded nut at each end, for connecting a tap or cistern to the supply.',
    attributes: { material: 'Stainless steel', nominal_size_mm: 15, connection: 'Threaded' },
    variants: [variant('DEMO-PF-4002', 1, 'piece', 12_000)],
  },
  {
    slug: 'hex-bolt-m8-40mm-zinc',
    title: 'Hex bolt M8 × 40 mm, zinc plated',
    categorySlug: 'fasteners-fixings',
    brandSlug: NORTHFIELD,
    description:
      'A hexagon head bolt with a metric coarse thread along part of its length. Nuts and washers are sold separately.',
    featured: true,
    attributes: {
      material: 'Mild steel',
      finish: 'Zinc plated',
      thread_size: 'M8',
      length_mm: 40,
    },
    variants: [
      variant('DEMO-FF-5001', 50, 'piece', 24_000, {
        name: 'Pack of 50',
        tiers: [
          { audience: 'all', minQty: 4, maxQty: 9, priceMinor: 22_500 },
          { audience: 'all', minQty: 10, priceMinor: 21_000 },
          { audience: 'business', minQty: 20, priceMinor: 19_500 },
        ],
      }),
      variant('DEMO-FF-5001-P200', 200, 'piece', 88_000, { name: 'Pack of 200' }),
    ],
  },
  {
    slug: 'wall-plug-with-screw-6x35mm',
    title: 'Wall plug with screw, 6 × 35 mm',
    categorySlug: 'fasteners-fixings',
    description:
      'A nylon plug with a matching screw for light fixings in brick and concrete. Needs a 6 mm hole.',
    attributes: { material: 'Nylon', length_mm: 35 },
    variants: [variant('DEMO-FF-5002', 100, 'piece', 19_000)],
  },
  {
    slug: 'towel-rail-600mm-stainless',
    title: 'Towel rail, 600 mm, stainless steel',
    categorySlug: 'bathroom-accessories',
    brandSlug: KESTREL,
    description:
      'A single round rail on two wall brackets. The brackets hide their fixing screws once fitted.',
    featured: true,
    attributes: { material: 'Stainless steel', finish: 'Satin', length_mm: 600 },
    variants: [variant('DEMO-BA-6001', 1, 'piece', 78_000)],
  },
  {
    slug: 'double-robe-hook',
    title: 'Double robe hook',
    categorySlug: 'bathroom-accessories',
    description:
      'A wall hook with two prongs for robes and towels. Supplied with wall plugs and screws.',
    attributes: { material: 'Zinc alloy', finish: 'Chrome plated' },
    variants: [variant('DEMO-BA-6002', 2, 'piece', 21_000)],
  },
  {
    slug: 'shelf-bracket-200x250mm',
    title: 'Shelf bracket, 200 × 250 mm, powder coated',
    categorySlug: 'storage-shelving',
    brandSlug: PLAINLINE,
    description:
      'A pressed steel bracket for a wall shelf. The shorter arm goes against the wall. Sold in pairs; screws are not included.',
    featured: true,
    attributes: { material: 'Mild steel', finish: 'Powder coated', size: '200 × 250 mm' },
    variants: [
      variant('DEMO-SS-7001', 1, 'pair', 26_000, {
        tiers: [
          { audience: 'all', minQty: 6, priceMinor: 24_000 },
          { audience: 'business', minQty: 24, priceMinor: 22_000 },
        ],
      }),
    ],
  },
  {
    slug: 'slotted-angle-rack-4-shelf',
    title: 'Slotted angle rack, 4 shelves, 900 × 300 × 1500 mm',
    categorySlug: 'storage-shelving',
    description:
      'A bolt-together rack of four uprights and four shelf panels, with the nuts and bolts to assemble it.',
    attributes: { material: 'Mild steel', finish: 'Powder coated', size: '900 × 300 × 1500 mm' },
    variants: [variant('DEMO-SS-7002', 1, 'set', 340_000)],
  },
  {
    slug: 'hydraulic-door-closer-silver',
    title: 'Hydraulic door closer, silver finish',
    categorySlug: 'office-maintenance',
    brandSlug: NORTHFIELD,
    description:
      'An overhead closer that shuts a door at a steady speed. The closing speed is set with a screw on the body. Supplied with its arm and fixings.',
    featured: true,
    attributes: { material: 'Aluminium', colour: 'Silver' },
    variants: [variant('DEMO-OM-8001', 1, 'piece', 125_000)],
  },
  {
    slug: 'chair-castor-wheel-50mm',
    title: 'Chair castor wheel, 50 mm',
    categorySlug: 'office-maintenance',
    description:
      'A twin-wheel castor with a push-in stem, for office chairs with a standard five-arm base.',
    attributes: { material: 'Nylon', colour: 'Black', size_mm: 50 },
    variants: [
      variant('DEMO-OM-8002', 5, 'piece', 35_000, {
        tiers: [{ audience: 'all', minQty: 4, priceMinor: 32_000 }],
      }),
    ],
  },

  // Door and window fittings
  {
    slug: 'lever-door-handle-on-rose',
    title: 'Lever door handle on rose',
    categorySlug: 'door-window-fittings',
    brandSlug: KESTREL,
    description:
      'A pair of lever handles on round roses, for a door with a tubular latch. The latch is sold separately.',
    attributes: { material: 'Zinc alloy' },
    variants: [
      variant('DEMO-DW-1003-SA', 1, 'pair', 85_000, {
        name: 'Satin',
        attributes: { finish: 'Satin' },
      }),
      variant('DEMO-DW-1003-MB', 1, 'pair', 89_000, {
        name: 'Matt black',
        attributes: { finish: 'Matt black' },
      }),
    ],
  },
  {
    slug: 'floor-door-stopper-half-moon',
    title: 'Floor door stopper, half moon',
    categorySlug: 'door-window-fittings',
    description:
      'A low stopper screwed to the floor, with a rubber buffer where the door meets it.',
    attributes: { material: 'Stainless steel', finish: 'Satin' },
    variants: [variant('DEMO-DW-1004', 2, 'piece', 12_000)],
  },
  {
    slug: 'casement-window-stay',
    title: 'Casement window stay',
    categorySlug: 'door-window-fittings',
    description:
      'A peg stay that holds an outward-opening window at one of several positions. Supplied with two pegs.',
    attributes: { material: 'Mild steel', finish: 'Powder coated' },
    variants: [
      variant('DEMO-DW-1005-200', 1, 'piece', 16_000, {
        name: '200 mm',
        attributes: { size_mm: 200 },
      }),
      variant('DEMO-DW-1005-250', 1, 'piece', 18_500, {
        name: '250 mm',
        attributes: { size_mm: 250 },
      }),
      variant('DEMO-DW-1005-300', 1, 'piece', 21_000, {
        name: '300 mm',
        attributes: { size_mm: 300 },
      }),
    ],
  },

  // Cabinet and furniture hardware
  {
    slug: 'ball-bearing-drawer-slide',
    title: 'Ball-bearing drawer slide, full extension',
    categorySlug: 'cabinet-furniture-hardware',
    brandSlug: KESTREL,
    description:
      'A side-mounted slide in three sections that lets a drawer open to its full depth. Sold as a pair for one drawer.',
    attributes: { material: 'Mild steel', finish: 'Zinc plated' },
    variants: [
      variant('DEMO-CF-2003-300', 1, 'pair', 32_000, {
        name: '300 mm',
        attributes: { size_mm: 300 },
      }),
      variant('DEMO-CF-2003-400', 1, 'pair', 36_000, {
        name: '400 mm',
        attributes: { size_mm: 400 },
      }),
      variant('DEMO-CF-2003-450', 1, 'pair', 39_000, {
        name: '450 mm',
        attributes: { size_mm: 450 },
        tiers: [{ audience: 'all', minQty: 10, priceMinor: 36_500 }],
      }),
      variant('DEMO-CF-2003-500', 1, 'pair', 42_000, {
        name: '500 mm',
        attributes: { size_mm: 500 },
      }),
    ],
  },
  {
    slug: 'round-cabinet-knob-30mm',
    title: 'Round cabinet knob, 30 mm',
    categorySlug: 'cabinet-furniture-hardware',
    description:
      'A plain round knob for drawers and cabinet doors, fixed from behind with one screw. Screws are included.',
    attributes: { material: 'Zinc alloy', size_mm: 30 },
    variants: [
      variant('DEMO-CF-2004-SA', 10, 'piece', 38_000, {
        name: 'Satin',
        attributes: { finish: 'Satin' },
      }),
      variant('DEMO-CF-2004-MB', 10, 'piece', 40_000, {
        name: 'Matt black',
        attributes: { finish: 'Matt black' },
      }),
    ],
  },
  {
    slug: 'shelf-support-pin-5mm',
    title: 'Shelf support pin, 5 mm',
    categorySlug: 'cabinet-furniture-hardware',
    description:
      'A metal pin that pushes into a 5 mm hole in the cabinet side and carries a loose shelf.',
    attributes: { material: 'Mild steel', finish: 'Nickel plated', size_mm: 5 },
    variants: [
      variant('DEMO-CF-2005-P20', 20, 'piece', 6_000, { name: 'Pack of 20' }),
      variant('DEMO-CF-2005-P100', 100, 'piece', 26_000, { name: 'Pack of 100' }),
    ],
  },

  // Kitchen organisers
  {
    slug: 'wall-mounted-plate-rack',
    title: 'Wall-mounted plate rack',
    categorySlug: 'kitchen-organisers',
    brandSlug: PLAINLINE,
    description:
      'A two-level rack for plates and bowls that fixes inside a wall cabinet, with a drip tray below.',
    attributes: { material: 'Stainless steel', mounting: 'Wall mounted' },
    variants: [
      variant('DEMO-KO-3003-600', 1, 'piece', 185_000, {
        name: 'For 600 mm cabinet',
        attributes: { width_mm: 600 },
      }),
      variant('DEMO-KO-3003-750', 1, 'piece', 215_000, {
        name: 'For 750 mm cabinet',
        attributes: { width_mm: 750 },
      }),
      variant('DEMO-KO-3003-900', 1, 'piece', 245_000, {
        name: 'For 900 mm cabinet',
        attributes: { width_mm: 900 },
      }),
    ],
  },
  {
    slug: 'non-slip-drawer-liner-450mm',
    title: 'Non-slip drawer liner, 450 mm wide',
    categorySlug: 'kitchen-organisers',
    description:
      'A ribbed mat that is cut to length with scissors and laid loose in a drawer or on a shelf.',
    attributes: { material: 'Rubber', mounting: 'Loose laid', width_mm: 450 },
    variants: [
      variant('DEMO-KO-3004-2M', 2, 'metre', 24_000, { name: '2 metre roll' }),
      variant('DEMO-KO-3004-5M', 5, 'metre', 55_000, { name: '5 metre roll' }),
    ],
  },
  {
    slug: 'pull-out-spice-rack',
    title: 'Pull-out spice rack',
    categorySlug: 'kitchen-organisers',
    description:
      'A narrow three-level rack on slides for the gap beside a hob or oven. The slides are included.',
    attributes: { material: 'Chrome-plated steel', mounting: 'Pull-out' },
    variants: [
      variant('DEMO-KO-3005-150', 1, 'piece', 165_000, {
        name: 'For 150 mm cabinet',
        attributes: { width_mm: 150 },
      }),
      variant('DEMO-KO-3005-200', 1, 'piece', 182_000, {
        name: 'For 200 mm cabinet',
        attributes: { width_mm: 200 },
      }),
    ],
  },

  // Plumbing fittings
  {
    slug: 'cpvc-equal-tee',
    title: 'CPVC equal tee',
    categorySlug: 'plumbing-fittings',
    description:
      'A tee with three sockets of the same size for CPVC water pipe, joined with solvent cement.',
    attributes: { material: 'CPVC', connection: 'Solvent weld' },
    variants: [
      variant('DEMO-PF-4003-15', 10, 'piece', 14_000, {
        name: '15 mm',
        attributes: { nominal_size_mm: 15 },
      }),
      variant('DEMO-PF-4003-20', 10, 'piece', 19_000, {
        name: '20 mm',
        attributes: { nominal_size_mm: 20 },
        tiers: [{ audience: 'all', minQty: 10, priceMinor: 17_500 }],
      }),
      variant('DEMO-PF-4003-25', 10, 'piece', 27_000, {
        name: '25 mm',
        attributes: { nominal_size_mm: 25 },
      }),
    ],
  },
  {
    slug: 'brass-ball-valve-threaded',
    title: 'Brass ball valve, threaded',
    categorySlug: 'plumbing-fittings',
    brandSlug: NORTHFIELD,
    description:
      'A quarter-turn shut-off valve with a lever handle and a female thread at each end, for water lines.',
    attributes: { material: 'Brass', connection: 'Threaded' },
    variants: [
      variant('DEMO-PF-4004-15', 1, 'piece', 32_000, {
        name: '15 mm',
        attributes: { nominal_size_mm: 15 },
      }),
      variant('DEMO-PF-4004-20', 1, 'piece', 45_000, {
        name: '20 mm',
        attributes: { nominal_size_mm: 20 },
      }),
      variant('DEMO-PF-4004-25', 1, 'piece', 68_000, {
        name: '25 mm',
        attributes: { nominal_size_mm: 25 },
      }),
    ],
  },
  {
    slug: 'thread-seal-tape-12mm',
    title: 'Thread seal tape, 12 mm × 10 m',
    categorySlug: 'plumbing-fittings',
    description:
      'A thin tape wound around a pipe thread before the joint is tightened, to help it seal.',
    attributes: { material: 'PTFE', nominal_size_mm: 12 },
    variants: [variant('DEMO-PF-4005', 10, 'piece', 9_000)],
  },

  // Fasteners and fixings
  {
    slug: 'pan-head-self-tapping-screw-4-2mm',
    title: 'Pan head self-tapping screw, 4.2 mm',
    categorySlug: 'fasteners-fixings',
    description:
      'A cross-recess screw that cuts its own thread in sheet metal and plastic. Needs a pilot hole.',
    attributes: { material: 'Mild steel', finish: 'Zinc plated', thread_size: '4.2 mm' },
    variants: [
      variant('DEMO-FF-5003-19', 100, 'piece', 9_500, {
        name: '19 mm long',
        attributes: { length_mm: 19 },
      }),
      variant('DEMO-FF-5003-25', 100, 'piece', 11_000, {
        name: '25 mm long',
        attributes: { length_mm: 25 },
      }),
      variant('DEMO-FF-5003-32', 100, 'piece', 12_500, {
        name: '32 mm long',
        attributes: { length_mm: 32 },
      }),
      variant('DEMO-FF-5003-38', 100, 'piece', 14_000, {
        name: '38 mm long',
        attributes: { length_mm: 38 },
      }),
    ],
  },
  {
    slug: 'hex-nut-zinc-plated',
    title: 'Hex nut, zinc plated',
    categorySlug: 'fasteners-fixings',
    brandSlug: NORTHFIELD,
    description: 'A plain hexagon nut with a metric coarse thread, for bolts of the same size.',
    attributes: { material: 'Mild steel', finish: 'Zinc plated' },
    variants: [
      variant('DEMO-FF-5004-M6', 100, 'piece', 9_000, {
        name: 'M6',
        attributes: { thread_size: 'M6' },
      }),
      variant('DEMO-FF-5004-M8', 100, 'piece', 13_000, {
        name: 'M8',
        attributes: { thread_size: 'M8' },
        tiers: [
          { audience: 'all', minQty: 5, priceMinor: 12_000 },
          { audience: 'business', minQty: 20, priceMinor: 11_000 },
        ],
      }),
      variant('DEMO-FF-5004-M10', 100, 'piece', 19_000, {
        name: 'M10',
        attributes: { thread_size: 'M10' },
      }),
      // The one sample size that cannot be ordered, so that the product page has that state
      // to show. Its price is stored and sent to nobody.
      variant('DEMO-FF-5004-M12', 100, 'piece', 27_000, {
        name: 'M12',
        attributes: { thread_size: 'M12' },
        unavailable: true,
      }),
    ],
  },
  {
    slug: 'flat-washer-stainless-steel',
    title: 'Flat washer, stainless steel',
    categorySlug: 'fasteners-fixings',
    description:
      'A plain round washer that spreads the load under a bolt head or nut of the same size.',
    attributes: { material: 'Stainless steel', finish: 'Plain' },
    variants: [
      variant('DEMO-FF-5005-M6', 100, 'piece', 7_000, {
        name: 'M6',
        attributes: { thread_size: 'M6' },
      }),
      variant('DEMO-FF-5005-M8', 100, 'piece', 9_000, {
        name: 'M8',
        attributes: { thread_size: 'M8' },
      }),
      variant('DEMO-FF-5005-M10', 100, 'piece', 12_000, {
        name: 'M10',
        attributes: { thread_size: 'M10' },
      }),
    ],
  },

  // Bathroom accessories
  {
    slug: 'wall-mounted-soap-dish',
    title: 'Wall-mounted soap dish',
    categorySlug: 'bathroom-accessories',
    brandSlug: KESTREL,
    description:
      'A slotted dish on a wall bracket, so that water drains away from the soap. Supplied with wall plugs and screws.',
    attributes: { material: 'Stainless steel' },
    variants: [
      variant('DEMO-BA-6003-SA', 1, 'piece', 32_000, {
        name: 'Satin',
        attributes: { finish: 'Satin' },
      }),
      variant('DEMO-BA-6003-MB', 1, 'piece', 35_000, {
        name: 'Matt black',
        attributes: { finish: 'Matt black' },
      }),
    ],
  },
  {
    slug: 'paper-holder-with-shelf',
    title: 'Toilet paper holder with shelf',
    categorySlug: 'bathroom-accessories',
    description:
      'A roll holder with a flat shelf above it for a phone or a small bottle. Supplied with wall plugs and screws.',
    attributes: { material: 'Stainless steel', finish: 'Satin', length_mm: 180 },
    variants: [variant('DEMO-BA-6004', 1, 'piece', 54_000)],
  },
  {
    slug: 'corner-bathroom-shelf',
    title: 'Corner bathroom shelf',
    categorySlug: 'bathroom-accessories',
    description:
      'A triangular shelf with a raised rail, fixed into the corner of two walls. Supplied with wall plugs and screws.',
    attributes: { material: 'Stainless steel', finish: 'Polished' },
    variants: [
      variant('DEMO-BA-6005-200', 1, 'piece', 62_000, {
        name: '200 mm',
        attributes: { length_mm: 200 },
      }),
      variant('DEMO-BA-6005-250', 1, 'piece', 72_000, {
        name: '250 mm',
        attributes: { length_mm: 250 },
      }),
    ],
  },

  // Storage and shelving
  {
    slug: 'floating-wall-shelf',
    title: 'Floating wall shelf',
    categorySlug: 'storage-shelving',
    brandSlug: PLAINLINE,
    description:
      'A shelf board that slides over a hidden wall bracket, so that no fixing shows. The bracket is included.',
    attributes: { material: 'Engineered wood', finish: 'Laminated' },
    variants: [
      variant('DEMO-SS-7003-600', 1, 'piece', 78_000, {
        name: '600 mm',
        attributes: { size: '600 × 200 mm' },
      }),
      variant('DEMO-SS-7003-900', 1, 'piece', 105_000, {
        name: '900 mm',
        attributes: { size: '900 × 200 mm' },
      }),
      variant('DEMO-SS-7003-1200', 1, 'piece', 138_000, {
        name: '1200 mm',
        attributes: { size: '1200 × 200 mm' },
      }),
    ],
  },
  {
    slug: 'stackable-storage-bin',
    title: 'Stackable storage bin',
    categorySlug: 'storage-shelving',
    description:
      'An open-fronted bin for small parts. Bins of one size stack on each other or hang on a louvre panel.',
    attributes: { material: 'Plastic' },
    variants: [
      variant('DEMO-SS-7004-S', 5, 'piece', 42_000, {
        name: 'Small',
        attributes: { size: '160 × 100 × 75 mm' },
      }),
      variant('DEMO-SS-7004-M', 5, 'piece', 60_000, {
        name: 'Medium',
        attributes: { size: '240 × 150 × 125 mm' },
        tiers: [
          { audience: 'all', minQty: 4, priceMinor: 56_000 },
          { audience: 'business', minQty: 12, priceMinor: 52_000 },
        ],
      }),
      variant('DEMO-SS-7004-L', 5, 'piece', 85_000, {
        name: 'Large',
        attributes: { size: '350 × 200 × 150 mm' },
      }),
    ],
  },
  {
    slug: 'hook-rail-5-hooks-450mm',
    title: 'Hook rail with 5 hooks, 450 mm',
    categorySlug: 'storage-shelving',
    description:
      'A flat rail with five fixed hooks for coats, bags or tools. Fixing screws are not included.',
    attributes: { material: 'Stainless steel', finish: 'Plain', size: '450 mm' },
    variants: [variant('DEMO-SS-7005', 1, 'piece', 36_000)],
  },

  // Office maintenance
  {
    slug: 'under-desk-cable-tray',
    title: 'Under-desk cable tray',
    categorySlug: 'office-maintenance',
    brandSlug: PLAINLINE,
    description:
      'An open wire tray that screws to the underside of a desk and carries cables and a power strip.',
    attributes: { material: 'Mild steel', colour: 'Black' },
    variants: [
      variant('DEMO-OM-8003-600', 1, 'piece', 68_000, {
        name: '600 mm',
        attributes: { size_mm: 600 },
      }),
      variant('DEMO-OM-8003-900', 1, 'piece', 89_000, {
        name: '900 mm',
        attributes: { size_mm: 900 },
      }),
    ],
  },
  {
    slug: 'self-adhesive-floor-protector-pad-25mm',
    title: 'Self-adhesive floor protector pad, 25 mm',
    categorySlug: 'office-maintenance',
    description:
      'A round felt pad that sticks under a chair or table leg, so that it slides without marking the floor.',
    attributes: { material: 'Felt', colour: 'Grey', size_mm: 25 },
    variants: [
      variant('DEMO-OM-8004-P24', 24, 'piece', 8_000, { name: 'Pack of 24' }),
      variant('DEMO-OM-8004-P96', 96, 'piece', 28_000, { name: 'Pack of 96' }),
    ],
  },
  {
    slug: 'sign-standoff-fixing-19mm',
    title: 'Sign standoff fixing, 19 mm',
    categorySlug: 'office-maintenance',
    description:
      'A two-part barrel that holds a sign panel a short distance off the wall. One pack fixes one sign at its four corners.',
    attributes: { material: 'Stainless steel', colour: 'Satin steel', size_mm: 19 },
    variants: [variant('DEMO-OM-8005', 4, 'piece', 26_000)],
  },
];

// --- Packed sizes ----------------------------------------------------------------------------
//
// Made up, like the prices: what one pack of a sample size weighs and how long it is when
// packed for sending. A few are given by hand so that the delivery check has something to
// refuse; the rest follow a rule that only spreads the numbers out.

/** Sample sizes too long for a parcel carrier. */
const DEMO_LONG_PARCELS: Readonly<Record<string, { weightG: number; lengthMm: number }>> = {
  'DEMO-SS-7002': { weightG: 18_000, lengthMm: 1_600 },
  'DEMO-SS-7003-1200': { weightG: 3_200, lengthMm: 1_250 },
};

/** A sample size left without a packed weight, to show what the store says when it has none. */
export const DEMO_UNWEIGHED_SKU = 'DEMO-OM-8005';

/** The made-up packed size of a sample size. `null` for the one that is left without. */
export function demoParcelSize(sku: string): { weightG: number; lengthMm: number } | null {
  if (sku === DEMO_UNWEIGHED_SKU) return null;
  const given = DEMO_LONG_PARCELS[sku];
  if (given !== undefined) return given;
  let spread = 0;
  for (const character of sku) spread = (spread * 31 + character.charCodeAt(0)) % 1_000;
  return { weightG: 250 + spread * 3, lengthMm: 150 + (spread % 9) * 50 };
}
