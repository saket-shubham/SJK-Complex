import type { Seeder } from '../../platform/database/index.js';

// Sample collections over the sample catalogue (Phase 11), so that the collection pages have
// something to show in development, in tests and in a demonstration.
//
// They are sample data like the products in them: marked `isDemo`, labelled "Demo" wherever
// they are shown, never offered to search engines, and seeded only where demo data is
// allowed. Their slugs end in "-demo" because a slug never changes and a collection is never
// deleted: the plain address stays free for a real collection.

export interface DemoCollection {
  slug: string;
  title: string;
  summary: string;
  /** Sample products, by slug, in the order the collection shows them. */
  products: readonly string[];
}

export const DEMO_COLLECTIONS: readonly DemoCollection[] = [
  {
    slug: 'fit-an-internal-door-demo',
    title: 'Fit an internal door',
    summary:
      'Hinges, a handle, a bolt, a stopper and a closer: what goes on one internal door, with fixings for the frame.',
    products: [
      'stainless-steel-butt-hinge-100mm',
      'lever-door-handle-on-rose',
      'tower-bolt-150mm-satin',
      'floor-door-stopper-half-moon',
      'hydraulic-door-closer-silver',
      'wall-plug-with-screw-6x35mm',
    ],
  },
  {
    slug: 'fit-out-a-kitchen-cabinet-demo',
    title: 'Fit out a kitchen cabinet',
    summary:
      'Hinges, drawer slides, handles and organisers for the inside and the front of one kitchen cabinet.',
    products: [
      'soft-close-concealed-hinge-full-overlay',
      'ball-bearing-drawer-slide',
      'cabinet-bar-handle-160mm',
      'shelf-support-pin-5mm',
      'cutlery-tray-450mm-drawer',
      'pull-out-wire-basket-500mm',
    ],
  },
  {
    slug: 'put-up-shelves-demo',
    title: 'Put up shelves',
    summary:
      'Brackets, a floating shelf, a hook rail and the plugs and screws that hold them on a wall.',
    products: [
      'shelf-bracket-200x250mm',
      'floating-wall-shelf',
      'hook-rail-5-hooks-450mm',
      'wall-plug-with-screw-6x35mm',
      'pan-head-self-tapping-screw-4-2mm',
    ],
  },
];

/**
 * The sample collections. Run after the demo catalogue, whose products they hold.
 *
 * Adds a collection that is missing, with the sample products that exist, and changes
 * nothing that is there: once a collection is in the database, what staff made of it (its
 * wording, its products, whether it is shown) stays. A sample collection is seeded as shown,
 * as a sample product is seeded as published.
 */
export const demoCollectionsSeeder: Seeder = {
  name: 'demo collections',
  kind: 'demo',
  async run({ prisma, log }) {
    let created = 0;
    for (const [index, demo] of DEMO_COLLECTIONS.entries()) {
      const existing = await prisma.collection.findUnique({
        where: { slug: demo.slug },
        select: { id: true },
      });
      if (existing !== null) continue;

      const products = await prisma.product.findMany({
        where: { slug: { in: [...demo.products] }, isDemo: true },
        select: { id: true, slug: true },
      });
      const idOf = new Map(products.map((product) => [product.slug, product.id]));
      const missing = demo.products.filter((slug) => !idOf.has(slug));
      if (missing.length > 0) {
        log(`Collection ${demo.slug}: no sample product ${missing.join(', ')}; left out.`);
      }

      await prisma.$transaction(async (transaction) => {
        const collection = await transaction.collection.create({
          data: {
            slug: demo.slug,
            title: demo.title,
            summary: demo.summary,
            status: 'shown',
            isDemo: true,
            sortOrder: (index + 1) * 10,
          },
          select: { id: true },
        });
        await transaction.collectionItem.createMany({
          data: demo.products.flatMap((slug, position) => {
            const productId = idOf.get(slug);
            return productId === undefined
              ? []
              : [{ collectionId: collection.id, productId, sortOrder: position }];
          }),
        });
        await transaction.auditEvent.create({
          data: {
            actorId: null,
            action: 'catalogue.collection_created',
            targetType: 'collection',
            targetId: collection.id,
            data: { slug: demo.slug, demo: true, via: 'demo seed' },
          },
        });
      });
      created += 1;
    }
    if (created > 0) log(`Demo collections: ${String(created)} created.`);
  },
};
