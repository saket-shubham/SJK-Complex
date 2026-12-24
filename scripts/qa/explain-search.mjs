// Prints PostgreSQL's own account (EXPLAIN ANALYZE) of the two hand-written statements behind
// a search: the one that finds products for the words typed, and the one that looks for the
// nearest known word when a word finds nothing. The statements are copied from
// apps/api/src/modules/catalogue/search.provider.ts; when that file changes, change them here.
//
//   node scripts/qa/explain-search.mjs [--database hardware_qa_test] [--word hinge] [--typo hinqe]
//
// It reads only. The database is the one of TEST_DATABASE_URL (environment or .env) with the
// name replaced; the name must end in _test.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import pg from 'pg';

const REPO_ROOT = resolve(import.meta.dirname, '../..');
const { values: flags } = parseArgs({
  options: {
    database: { type: 'string', default: 'hardware_qa_test' },
    word: { type: 'string', default: 'hinge' },
    typo: { type: 'string', default: 'hinqe' },
  },
});
if (!flags.database.endsWith('_test')) {
  console.error(`Refusing database "${flags.database}": the name must end in "_test".`);
  process.exit(1);
}
for (const name of ['word', 'typo']) {
  if (!/^[a-z]{2,30}$/.test(flags[name])) {
    console.error(`--${name} must be 2 to 30 lower-case letters.`);
    process.exit(1);
  }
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

const CANDIDATES = `
  SELECT s."product_id"::text AS "id"
    FROM "product_search" s
    JOIN "products" p ON p."id" = s."product_id",
         to_tsquery('simple', $1::text) AS q
   WHERE p."publication_state" = 'published'
     AND (s."document" @@ q
          OR ($2::text <> ''
              AND EXISTS (SELECT 1 FROM unnest(s."codes") AS c WHERE starts_with(c, $2::text))))
   ORDER BY CASE
              WHEN $2::text = ANY (s."codes") THEN 0
              WHEN $2::text <> ''
                   AND EXISTS (SELECT 1 FROM unnest(s."codes") AS c WHERE starts_with(c, $2::text))
                THEN 1
              WHEN s."title_document" @@ q THEN 2
              ELSE 3
            END,
            p."created_at",
            p."id"
   LIMIT $3::int`;

const CHECK_WORDS = `
  WITH vocabulary AS MATERIALIZED (
    SELECT "word", "ndoc"
      FROM ts_stat('SELECT s."document" FROM "product_search" s JOIN "products" p ON p."id" = s."product_id" WHERE p."publication_state" = ''published''')
  )
  SELECT q."word" AS "word",
         EXISTS (SELECT 1 FROM vocabulary v WHERE starts_with(v."word", q."word")) AS "known",
         (SELECT v."word"
            FROM vocabulary v
           WHERE length(v."word") >= 4
             AND v."word" ~ '^[[:alpha:]]+$'
             AND left(v."word", 1) = left(q."word", 1)
             AND levenshtein_less_equal(v."word", q."word", q."distance") <= q."distance"
           ORDER BY levenshtein_less_equal(v."word", q."word", q."distance"), v."ndoc" DESC, v."word"
           LIMIT 1) AS "nearest"
    FROM unnest($1::text[], $2::int[]) AS q("word", "distance")`;

const client = new pg.Client({ connectionString: databaseUrl() });
await client.connect();
try {
  const size = await client.query(
    `SELECT (SELECT count(*)::int FROM product_search) AS "search_rows",
            (SELECT count(*)::int FROM ts_stat('SELECT document FROM product_search')) AS "distinct_words"`,
  );
  console.log(
    `Search rows: ${size.rows[0].search_rows}; distinct words: ${size.rows[0].distinct_words}`,
  );
  const show = async (title, text, values) => {
    // Twice: the first run fills the cache, the second is the one to read.
    await client.query(`EXPLAIN (ANALYZE) ${text}`, values);
    const plan = await client.query(`EXPLAIN (ANALYZE, BUFFERS) ${text}`, values);
    console.log(`\n== ${title}`);
    for (const row of plan.rows) console.log(row['QUERY PLAN']);
  };
  await show(
    `Products for the word "${flags.word}" (a prefix match, as the store asks)`,
    CANDIDATES,
    [`${flags.word}:*`, '', 500],
  );
  await show(`The nearest known word for "${flags.typo}"`, CHECK_WORDS, [[flags.typo], [2]]);
} finally {
  await client.end();
}
