import type { Prisma } from '../../platform/database/index.js';

/**
 * Makes the changes one account makes to its wish list and its purchase lists run one after
 * the other, until the transaction ends. The limits (so many saved products, so many lists)
 * are counted and then written; without this two requests that arrive together would both
 * count one less than the limit and both write.
 *
 * A lock that PostgreSQL keeps by a number made from the account's id; it locks no row, so
 * nothing else that reads or changes the account waits for it.
 */
export async function lockSavedThingsOf(
  transaction: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`saved:${userId}`}, 0))`;
}
