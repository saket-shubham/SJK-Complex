import type { AttributeDataType, SegmentCode } from '@app/contracts';

// The categories the store opens with, and the specifications each one asks for.
//
// This is reference data: `launchCategoriesSeeder` puts into the database whatever is missing
// and never overwrites what staff have changed since. After that, the database is the one
// place the catalogue lives; nothing answers a request from this file.

/** One specification of a launch category. */
export interface LaunchAttribute {
  code: string;
  label: string;
  dataType: AttributeDataType;
  unit?: string;
  required?: boolean;
  filterable?: boolean;
  allowedValues?: readonly string[];
}

export interface LaunchCategory {
  slug: string;
  name: string;
  navLabel: string;
  description: string;
  includes: readonly string[];
  segments: readonly SegmentCode[];
  attributes: readonly LaunchAttribute[];
}

const material = (...allowedValues: string[]): LaunchAttribute => ({
  code: 'material',
  label: 'Material',
  dataType: 'option',
  required: true,
  filterable: true,
  allowedValues,
});

const finish = (...allowedValues: string[]): LaunchAttribute => ({
  code: 'finish',
  label: 'Finish',
  dataType: 'option',
  filterable: true,
  allowedValues,
});

const millimetres = (code: string, label: string): LaunchAttribute => ({
  code,
  label,
  dataType: 'number',
  unit: 'mm',
  filterable: true,
});

/**
 * The launch categories approved in docs/PROJECT_PLAN.md, section 4. Only non-restricted,
 * non-dangerous goods belong here; adding a category is a business decision, which is why
 * only an administrator can add one, with a reason.
 */
export const LAUNCH_CATEGORIES: readonly LaunchCategory[] = [
  {
    slug: 'door-window-fittings',
    name: 'Door and window fittings',
    navLabel: 'Door & window',
    description: 'Hinges, handles, bolts and stays for doors and windows.',
    includes: [
      'Hinges',
      'Door handles',
      'Tower bolts and latches',
      'Door stoppers',
      'Window stays',
    ],
    segments: ['home', 'office', 'business'],
    attributes: [
      material('Stainless steel', 'Brass', 'Zinc alloy', 'Mild steel', 'Aluminium'),
      finish('Satin', 'Polished', 'Matt black', 'Antique brass', 'Powder coated'),
      millimetres('size_mm', 'Size'),
    ],
  },
  {
    slug: 'cabinet-furniture-hardware',
    name: 'Cabinet and furniture hardware',
    navLabel: 'Cabinet & furniture',
    description: 'Hinges, slides, handles and connectors for cabinets and furniture.',
    includes: [
      'Concealed hinges',
      'Drawer slides',
      'Cabinet handles and knobs',
      'Shelf supports',
      'Furniture connectors',
    ],
    segments: ['home', 'office', 'business'],
    attributes: [
      material('Stainless steel', 'Zinc alloy', 'Mild steel', 'Aluminium', 'Plastic'),
      finish('Satin', 'Polished', 'Matt black', 'Nickel plated', 'Zinc plated'),
      millimetres('size_mm', 'Size'),
      { code: 'soft_close', label: 'Soft close', dataType: 'boolean', filterable: true },
    ],
  },
  {
    slug: 'kitchen-organisers',
    name: 'Kitchen organisers',
    navLabel: 'Kitchen',
    description: 'Baskets, trays and racks that keep kitchen cabinets in order.',
    includes: ['Cutlery trays', 'Pull-out baskets', 'Plate racks', 'Corner units', 'Bottle racks'],
    segments: ['home'],
    attributes: [
      material('Stainless steel', 'Chrome-plated steel', 'Plastic', 'Aluminium', 'Rubber'),
      {
        code: 'mounting',
        label: 'Fitting',
        dataType: 'option',
        filterable: true,
        allowedValues: ['Drawer insert', 'Pull-out', 'Wall mounted', 'Loose laid'],
      },
      millimetres('width_mm', 'Width'),
    ],
  },
  {
    slug: 'plumbing-fittings',
    name: 'Plumbing fittings',
    navLabel: 'Plumbing',
    description: 'Pipe fittings, valves and connection hoses for water supply.',
    includes: [
      'Elbows and tees',
      'Couplers and unions',
      'Valves',
      'Connection hoses',
      'Clamps and seals',
    ],
    segments: ['home', 'office', 'business'],
    attributes: [
      material('CPVC', 'UPVC', 'Brass', 'Stainless steel', 'PTFE'),
      millimetres('nominal_size_mm', 'Nominal size'),
      {
        code: 'connection',
        label: 'Connection',
        dataType: 'option',
        filterable: true,
        allowedValues: ['Solvent weld', 'Threaded', 'Compression'],
      },
    ],
  },
  {
    slug: 'fasteners-fixings',
    name: 'Fasteners and fixings',
    navLabel: 'Fasteners',
    description: 'Screws, bolts, nuts, anchors and washers in trade packs.',
    includes: ['Screws', 'Bolts and nuts', 'Anchors', 'Washers', 'Rivets'],
    segments: ['home', 'office', 'business'],
    attributes: [
      material('Mild steel', 'Stainless steel', 'Brass', 'Nylon'),
      finish('Zinc plated', 'Plain', 'Black oxide', 'Galvanised'),
      { code: 'thread_size', label: 'Thread size', dataType: 'text', filterable: true },
      millimetres('length_mm', 'Length'),
    ],
  },
  {
    slug: 'bathroom-accessories',
    name: 'Bathroom accessories',
    navLabel: 'Bathroom',
    description: 'Towel rails, hooks, shelves and holders for bathrooms and washrooms.',
    includes: [
      'Towel rails and rings',
      'Robe hooks',
      'Soap and tumbler holders',
      'Bathroom shelves',
      'Paper holders',
    ],
    segments: ['home', 'office'],
    attributes: [
      material('Stainless steel', 'Brass', 'Zinc alloy', 'Aluminium', 'Plastic'),
      finish('Satin', 'Polished', 'Matt black', 'Chrome plated'),
      millimetres('length_mm', 'Length'),
    ],
  },
  {
    slug: 'storage-shelving',
    name: 'Storage and shelving',
    navLabel: 'Storage',
    description: 'Brackets, racks and shelving for homes, stores and workrooms.',
    includes: [
      'Shelf brackets',
      'Slotted angle racks',
      'Wall shelves',
      'Storage bins',
      'Hooks and rails',
    ],
    segments: ['home', 'office', 'business'],
    attributes: [
      material('Mild steel', 'Stainless steel', 'Aluminium', 'Plastic', 'Engineered wood'),
      finish('Powder coated', 'Zinc plated', 'Plain', 'Laminated'),
      { code: 'size', label: 'Size', dataType: 'text' },
    ],
  },
  {
    slug: 'office-maintenance',
    name: 'Office maintenance',
    navLabel: 'Office',
    description: 'Everyday upkeep supplies for offices and commercial facilities.',
    includes: [
      'Door closers',
      'Cable management',
      'Chair castors',
      'Floor and door protection',
      'Signage fixings',
    ],
    segments: ['office', 'business'],
    attributes: [
      material('Mild steel', 'Stainless steel', 'Aluminium', 'Zinc alloy', 'Nylon', 'Felt'),
      { code: 'colour', label: 'Colour', dataType: 'text', filterable: true },
      millimetres('size_mm', 'Size'),
    ],
  },
];
