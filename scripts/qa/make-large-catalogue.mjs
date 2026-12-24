// Puts a large number of generated products into a TEST database, so that the catalogue API
// can be measured against more than the forty sample products, and takes them out again.
//
//   node scripts/qa/make-large-catalogue.mjs [--database hardware_qa_test] [--products 10000]
//   node scripts/qa/make-large-catalogue.mjs --remove [--database hardware_qa_test]
//   node scripts/qa/make-large-catalogue.mjs --count  [--database hardware_qa_test]
//
// What it makes is honest about what it is: every product is marked as sample data (the store
// shows "Demo" beside it), its code begins with DEMO-QL-, and all of them sit in one category
// of their own, "QA load catalogue (demo)". Each product has two sizes with a price. None has
// a stock record: stock movements cannot be deleted, and these products must be removable.
// The store therefore shows them as "not tracked" and takes no order for them.
//
// It writes with SQL, not through the API: ten thousand products through the back office would
// take an hour. The search rows are still written by the database's own trigger. The database
// is the one of TEST_DATABASE_URL (environment or .env) with the name replaced, and the name
// must end in _test. `pg` is the driver the API already uses; nothing is installed.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import pg from 'pg';

const REPO_ROOT = resolve(import.meta.dirname, '../..');
export const LOAD_CATEGORY = 'qa-load-catalogue';

const { values: flags } = parseArgs({
  options: {
    database: { type: 'string', default: 'hardware_qa_test' },
    products: { type: 'string', default: '10000' },
    remove: { type: 'boolean', default: false },
    count: { type: 'boolean', default: false },
  },
});
if (!flags.database.endsWith('_test')) {
  console.error(`Refusing database "${flags.database}": the name must end in "_test".`);
  process.exit(1);
}
const wanted = Number(flags.products);
if (!Number.isInteger(wanted) || wanted < 1 || wanted > 200_000) {
  console.error('--products must be a whole number between 1 and 200000.');
  process.exit(1);
}

function databaseUrl() {
  let base = process.env.TEST_DATABASE_URL;
  const file = join(REPO_ROOT, '.env');
  if (base === undefined && existsSync(file)) {
    base = readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .find((line) => line.startsWith('TEST_DATABASE_URL='))
      ?.slice('TEST_DATABASE_URL='.length)
      .trim();
  }
  if (base === undefined || base === '') {
    console.error('TEST_DATABASE_URL is not set, in the environment or in .env.');
    process.exit(1);
  }
  const url = new URL(base);
  url.pathname = `/${flags.database}`;
  return url.href;
}

const THINGS = [
  'butt hinge',
  'tower bolt',
  'door handle',
  'cabinet knob',
  'drawer slide',
  'shelf bracket',
  'gate latch',
  'window stay',
  'door stopper',
  'pull handle',
  'hasp and staple',
  'pad bolt',
  'corner brace',
  'mending plate',
  'coat hook',
  'towel rail',
  'curtain bracket',
  'wall anchor',
  'cable clip',
  'pipe clamp',
  'hose clamp',
  'eye bolt',
  'wing nut',
  'coach screw',
  'wood screw',
  'machine screw',
  'hex bolt',
  'flat washer',
  'spring washer',
  'lock nut',
  'rivet',
  'dowel pin',
  'castor wheel',
  'furniture leg',
  'magnetic catch',
  'roller catch',
  'cupboard lock',
  'drawer lock',
  'letter plate',
  'door viewer',
  'door chain',
  'kick plate',
  'push plate',
  'sign holder',
  'key cabinet',
  'floor spring',
  'door closer',
  'panic bar',
  'threshold strip',
  'weather seal',
];
const MATERIALS = ['Stainless steel', 'Brass', 'Zinc alloy', 'Mild steel', 'Aluminium', 'Nylon'];
const FINISHES = [
  'Satin',
  'Polished',
  'Matt black',
  'Antique brass',
  'Powder coated',
  'Zinc plated',
];
const SIZES = [6, 8, 10, 12, 16, 19, 20, 25, 32, 38, 40, 50, 63, 75, 100, 125, 150, 200, 250, 300];

async function count(client) {
  const { rows } = await client.query(
    `SELECT (SELECT count(*)::int FROM products p JOIN categories c ON c.id = p.category_id
              WHERE c.slug = $1) AS "generated",
            (SELECT count(*)::int FROM products) AS "products",
            (SELECT count(*)::int FROM variants) AS "variants",
            (SELECT count(*)::int FROM offers) AS "offers",
            (SELECT count(*)::int FROM product_search) AS "product_search",
            pg_size_pretty(pg_database_size(current_database())) AS "database_size"`,
    [LOAD_CATEGORY],
  );
  return rows[0];
}

async function remove(client) {
  await client.query('BEGIN');
  const { rows } = await client.query('SELECT id FROM categories WHERE slug = $1', [LOAD_CATEGORY]);
  if (rows.length === 0) {
    await client.query('ROLLBACK');
    console.log('There is no generated catalogue in this database.');
    return;
  }
  // Sizes, prices and search rows go with their product (ON DELETE CASCADE).
  const gone = await client.query('DELETE FROM products WHERE category_id = $1', [rows[0].id]);
  await client.query('DELETE FROM categories WHERE id = $1', [rows[0].id]);
  await client.query('COMMIT');
  await client.query('VACUUM ANALYZE products, variants, offers, product_search');
  console.log(`Removed ${gone.rowCount} generated products and their category.`);
}

async function make(client) {
  const existing = await client.query('SELECT 1 FROM categories WHERE slug = $1', [LOAD_CATEGORY]);
  if (existing.rowCount > 0) {
    console.error('A generated catalogue is already there. Remove it first (--remove).');
    process.exitCode = 1;
    return;
  }
  const seller = (await client.query('SELECT id FROM sellers ORDER BY created_at LIMIT 1')).rows[0];
  if (seller === undefined) {
    console.error('The database has no seller: seed it first (node scripts/qa/serve.mjs seed).');
    process.exitCode = 1;
    return;
  }
  const brands = (
    await client.query(`SELECT id FROM brands WHERE status = 'active' ORDER BY slug`)
  ).rows.map((row) => row.id);

  const started = Date.now();
  await client.query('BEGIN');
  const categoryId = randomUUID();
  await client.query(
    `INSERT INTO categories (id, slug, name, nav_label, description, includes, segments, status, sort_order)
     VALUES ($1, $2, 'QA load catalogue (demo)', 'QA load (demo)',
             'Generated sample products for measuring the store under load. Not for sale.',
             '{}', '{business}', 'active', 99)`,
    [categoryId, LOAD_CATEGORY],
  );
  await client.query(
    `INSERT INTO category_attributes (id, category_id, code, label, data_type, unit, is_required, is_filterable, allowed_values, sort_order)
     VALUES (gen_random_uuid(), $1, 'material', 'Material', 'option', NULL, false, true, $2, 1),
            (gen_random_uuid(), $1, 'finish', 'Finish', 'option', NULL, false, true, $3, 2),
            (gen_random_uuid(), $1, 'size_mm', 'Size', 'number', 'mm', false, true, '{}', 3)`,
    [categoryId, MATERIALS, FINISHES],
  );

  const products = { id: [], brand: [], slug: [], title: [], description: [], attributes: [] };
  const variants = { id: [], product: [], sku: [], name: [], pack: [], weight: [], order: [] };
  const offers = { id: [], variant: [], sku: [], price: [] };
  for (let n = 1; n <= wanted; n += 1) {
    const thing = THINGS[n % THINGS.length];
    const material = MATERIALS[(n * 7) % MATERIALS.length];
    const finish = FINISHES[(n * 11) % FINISHES.length];
    const size = SIZES[(n * 13) % SIZES.length];
    const number = String(n).padStart(6, '0');
    const id = randomUUID();
    products.id.push(id);
    products.brand.push(brands.length === 0 ? null : brands[n % brands.length]);
    products.slug.push(`qa-load-${number}`);
    products.title.push(`${material} ${thing}, ${size} mm, load item ${number}`);
    products.description.push(
      `Generated for load measurement, not a real product. A ${thing} in ${material.toLowerCase()} with a ${finish.toLowerCase()} finish.`,
    );
    products.attributes.push(JSON.stringify({ material, finish, size_mm: size }));
    const base = 2000 + ((n * 37) % 400) * 50;
    for (const [at, pack] of [1, 10].entries()) {
      const variantId = randomUUID();
      const sku = `DEMO-QL-${number}${pack === 1 ? '' : '-P10'}`;
      variants.id.push(variantId);
      variants.product.push(id);
      variants.sku.push(sku);
      variants.name.push(pack === 1 ? 'Single' : 'Pack of 10');
      variants.pack.push(pack);
      variants.weight.push((50 + (n % 40) * 10) * pack);
      variants.order.push(at);
      offers.id.push(randomUUID());
      offers.variant.push(variantId);
      offers.sku.push(sku);
      offers.price.push(base * pack - (pack === 1 ? 0 : base));
    }
  }
  await client.query(
    `INSERT INTO products (id, category_id, brand_id, slug, title, description, attributes,
                           publication_state, is_demo, published_at, first_published_at)
     SELECT id, $1, brand, slug, title, description, attributes::jsonb, 'published', true, now(), now()
       FROM unnest($2::uuid[], $3::uuid[], $4::text[], $5::text[], $6::text[], $7::text[])
            AS t(id, brand, slug, title, description, attributes)`,
    [
      categoryId,
      products.id,
      products.brand,
      products.slug,
      products.title,
      products.description,
      products.attributes,
    ],
  );
  await client.query(
    `INSERT INTO variants (id, product_id, canonical_sku, name, pack_unit, pack_quantity, status,
                           shipping_weight_g, shipping_length_mm, sort_order)
     SELECT id, product, sku, name, 'piece', pack, 'active', weight, 200, sort_order
       FROM unnest($1::uuid[], $2::uuid[], $3::text[], $4::text[], $5::int[], $6::int[], $7::int[])
            AS t(id, product, sku, name, pack, weight, sort_order)`,
    [
      variants.id,
      variants.product,
      variants.sku,
      variants.name,
      variants.pack,
      variants.weight,
      variants.order,
    ],
  );
  await client.query(
    `INSERT INTO offers (id, seller_id, variant_id, seller_sku, unit_price_minor, sale_mode, status)
     SELECT id, $1, variant, sku, price, 'buy', 'active'
       FROM unnest($2::uuid[], $3::uuid[], $4::text[], $5::bigint[]) AS t(id, variant, sku, price)`,
    [seller.id, offers.id, offers.variant, offers.sku, offers.price],
  );
  await client.query('COMMIT');
  await client.query('VACUUM ANALYZE products, variants, offers, product_search');
  console.log(
    `Made ${wanted} products (${variants.id.length} sizes with a price each) in the category ` +
      `"${LOAD_CATEGORY}" in ${((Date.now() - started) / 1000).toFixed(1)} s.`,
  );
}

const client = new pg.Client({ connectionString: databaseUrl() });
await client.connect();
try {
  if (flags.remove) await remove(client);
  else if (!flags.count) await make(client);
  console.log(JSON.stringify(await count(client)));
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
