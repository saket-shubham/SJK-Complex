import type { Prisma } from '../../platform/database/index.js';
import { DEMO_USERS } from '../identity/index.js';

// What makes a record "sample data", for the figures and the reports that must say so.

/** An order with a sample product on a line, or with a sample delivery charge. */
export const DEMO_ORDER = {
  OR: [{ deliveryIsDemo: true }, { items: { some: { isDemo: true } } }],
} satisfies Prisma.OrderWhereInput;

/** The email addresses of the demo accounts. They exist only where demo data is allowed. */
export const DEMO_EMAILS: readonly string[] = Object.values(DEMO_USERS).map((user) => user.email);

/**
 * A business of a demo account. A business has no mark of its own: the made-up companies
 * are the ones the demo accounts belong to.
 */
export const DEMO_BUSINESS = {
  memberships: { some: { status: 'active', user: { email: { in: [...DEMO_EMAILS] } } } },
} satisfies Prisma.BusinessWhereInput;

/**
 * A quotation with a sample product on a line it asks for, or with a published revision that
 * quotes one or a sample delivery charge: the rule of the quotation desk's own list.
 */
export const DEMO_QUOTE = {
  OR: [
    { items: { some: { isDemo: true } } },
    {
      revisions: {
        some: {
          state: 'published',
          OR: [{ deliveryIsDemo: true }, { items: { some: { isDemo: true } } }],
        },
      },
    },
  ],
} satisfies Prisma.QuoteWhereInput;

/** What is read of a quotation to say whether it is sample data. */
export const QUOTE_DEMO_SELECT = {
  currentRevisionNo: true,
  items: { select: { isDemo: true } },
  revisions: {
    where: { state: 'published' },
    select: { revisionNo: true, deliveryIsDemo: true, items: { select: { isDemo: true } } },
  },
} satisfies Prisma.QuoteSelect;

/** True for a quotation that is sample data, as the quotation desk marks it. */
export function isDemoQuote(
  quote: Prisma.QuoteGetPayload<{ select: typeof QUOTE_DEMO_SELECT }>,
): boolean {
  const current = quote.revisions.find((one) => one.revisionNo === quote.currentRevisionNo);
  return (
    quote.items.some((item) => item.isDemo) ||
    (current !== undefined && (current.deliveryIsDemo || current.items.some((item) => item.isDemo)))
  );
}
