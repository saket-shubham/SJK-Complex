import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../platform/database/index.js';
import {
  toSynonymGroup,
  toTsQuery,
  type Correctable,
  type SearchPlan,
  type SynonymGroup,
} from './search-terms.js';

/** What the search engine knows about one typed word. */
export interface WordCheck {
  word: string;
  /** True when a word of the catalogue is this word or begins with it. */
  known: boolean;
  /** The catalogue's nearest word within the distance allowed, if there is one. */
  nearest: string | null;
}

/**
 * The search engine behind the catalogue (ADR 0009, ADR 0018).
 *
 * It finds candidates and nothing more. It never decides what a visitor may see and never
 * answers a price or a title: the service loads every candidate again through its one rule
 * for what is public, and drops what that rule does not pass. A different engine can
 * replace the PostgreSQL one below by providing this class.
 */
export abstract class SearchProvider {
  /** The synonym groups that are switched on. */
  abstract synonyms(): Promise<SynonymGroup[]>;

  /**
   * Ids of products that hold everything the plan asks for, best match first: an exact
   * product code, then the beginning of a code, then a match in the title, then any other.
   * Within each, in the order the products were added.
   */
  abstract candidates(plan: SearchPlan, limit: number): Promise<string[]>;

  /** For each word, whether the catalogue has it and which of its words is nearest. */
  abstract checkWords(words: readonly Correctable[]): Promise<WordCheck[]>;
}

/**
 * Search in PostgreSQL: the `product_search` table, which triggers keep current, read with
 * full-text matching; spelling by edit distance over the words of that table.
 *
 * The SQL narrows to published products because that is cheap and removes most of what the
 * service would drop anyway. It is a first cut, not the rule.
 */
@Injectable()
export class PostgresSearchProvider extends SearchProvider {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async synonyms(): Promise<SynonymGroup[]> {
    const rows = await this.prisma.searchSynonym.findMany({
      where: { isActive: true },
      orderBy: { key: 'asc' },
      select: { terms: true },
    });
    return rows.map((row) => toSynonymGroup(row.terms)).filter((group) => group.length > 1);
  }

  async candidates(plan: SearchPlan, limit: number): Promise<string[]> {
    const query = toTsQuery(plan);
    if (query === undefined) return [];
    const code = plan.code;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT s."product_id"::text AS "id"
        FROM "product_search" s
        JOIN "products" p ON p."id" = s."product_id",
             to_tsquery('simple', ${query}::text) AS q
       WHERE p."publication_state" = 'published'
         AND (s."document" @@ q
              OR (${code}::text <> ''
                  AND EXISTS (SELECT 1 FROM unnest(s."codes") AS c WHERE starts_with(c, ${code}::text))))
       ORDER BY CASE
                  WHEN ${code}::text = ANY (s."codes") THEN 0
                  WHEN ${code}::text <> ''
                       AND EXISTS (SELECT 1 FROM unnest(s."codes") AS c WHERE starts_with(c, ${code}::text))
                    THEN 1
                  WHEN s."title_document" @@ q THEN 2
                  ELSE 3
                END,
                p."created_at",
                p."id"
       LIMIT ${limit}::int`;
    return rows.map((row) => row.id);
  }

  async checkWords(words: readonly Correctable[]): Promise<WordCheck[]> {
    if (words.length === 0) return [];
    const typed = words.map((entry) => entry.word);
    const distances = words.map((entry) => entry.distance);
    // The vocabulary is every word of the search rows of published products. A correction
    // must begin with the letter that was typed, which is the one people rarely get wrong
    // and keeps "less" from becoming "mess".
    return this.prisma.$queryRaw<WordCheck[]>`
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
        FROM unnest(${typed}::text[], ${distances}::int[]) AS q("word", "distance")`;
  }
}
