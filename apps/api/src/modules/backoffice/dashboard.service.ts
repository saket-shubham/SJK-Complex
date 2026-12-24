import { Injectable } from '@nestjs/common';
import {
  DASHBOARD_FIGURES,
  DASHBOARD_FIGURE_KEYS,
  mayCallStaffRoute,
  type Dashboard,
  type DashboardFigureKey,
} from '@app/contracts';
import { Prisma, PrismaService } from '../../platform/database/index.js';
import type { Principal } from '../../platform/http/access.js';
import { PaymentsService } from '../payments/index.js';
import { DEMO_BUSINESS, DEMO_ORDER, DEMO_QUOTE } from './demo-rows.js';

interface Counted {
  count: number;
  includesDemo: boolean;
}

// The same two tests the stock list filters by (`inventory-admin.service.ts`).
const STOCK_OUT = Prisma.sql`i.on_hand - i.reserved <= 0`;
const STOCK_LOW = Prisma.sql`(i.on_hand - i.reserved > 0
  AND i.low_stock_threshold > 0
  AND i.on_hand - i.reserved <= i.low_stock_threshold)`;

/** Sizes on sale of published products that have no stock record anywhere, as the list has them. */
const UNTRACKED = {
  status: 'active',
  product: { publicationState: 'published' },
  offers: { some: { status: 'active' }, every: { inventory: { none: {} } } },
} satisfies Prisma.VariantWhereInput;

/**
 * The staff dashboard: how many records wait for somebody, counted when it is asked.
 *
 * Nothing is kept: no total is stored, cached or added up over time. Each figure is the
 * number of rows the list behind it shows with the filter of the figure's link, and a
 * caller is given only the figures whose list their roles may open. There is no sum of
 * money and no comparison with another day.
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
  ) {}

  async read(principal: Principal, now = new Date()): Promise<Dashboard> {
    const keys = DASHBOARD_FIGURE_KEYS.filter((key) =>
      mayCallStaffRoute(DASHBOARD_FIGURES[key].list, principal.roles),
    );
    const figures = await Promise.all(
      keys.map(async (key) => {
        const { label, counts, href } = DASHBOARD_FIGURES[key];
        return { key, label, counts, href, ...(await this.count(key)) };
      }),
    );
    return { generatedAt: now.toISOString(), figures };
  }

  private count(key: DashboardFigureKey): Promise<Counted> {
    switch (key) {
      case 'orders_to_pack':
        return this.orders({ status: 'confirmed' });
      case 'orders_packing':
        return this.orders({ status: 'processing' });
      case 'orders_sent':
        return this.orders({ status: 'shipped' });
      case 'payments_to_review':
        return this.payments
          .ordersNeedingAttention(this.prisma)
          .then((ids) => this.orders({ id: { in: ids } }));
      case 'refunds_refused':
        return this.payments
          .ordersWithRefusedRefund(this.prisma)
          .then((ids) => this.orders({ id: { in: ids } }));
      case 'returns_to_decide':
        return this.counted(
          this.prisma.return.count({ where: { state: 'requested' } }),
          this.prisma.return.findFirst({
            where: { state: 'requested', order: DEMO_ORDER },
            select: { id: true },
          }),
        );
      case 'shipments_to_review':
        return this.counted(
          this.prisma.shipment.count({ where: { state: 'exception' } }),
          this.prisma.shipment.findFirst({
            where: { state: 'exception', OR: [{ isDemo: true }, { order: DEMO_ORDER }] },
            select: { id: true },
          }),
        );
      case 'business_applications':
        return this.counted(
          this.prisma.business.count({ where: { status: 'submitted' } }),
          this.prisma.business.findFirst({
            where: { status: 'submitted', ...DEMO_BUSINESS },
            select: { id: true },
          }),
        );
      case 'quotes_waiting':
        return this.quotes({ status: 'submitted' });
      case 'quotes_changes_requested':
        return this.quotes({ status: 'changes_requested' });
      case 'quotes_to_follow_up':
        // As the quotation desk's own "to follow up" has it.
        return this.quotes({
          status: 'accepted',
          outcome: 'assisted_review',
          reviewHandledAt: null,
        });
      case 'stock_low':
        return this.stock(STOCK_LOW);
      case 'stock_out':
        return this.stock(STOCK_OUT);
      case 'sizes_untracked':
        return this.counted(
          this.prisma.variant.count({ where: UNTRACKED }),
          this.prisma.variant.findFirst({
            where: { ...UNTRACKED, product: { publicationState: 'published', isDemo: true } },
            select: { id: true },
          }),
        );
      case 'products_draft':
        return this.products('draft');
      case 'products_in_review':
        return this.products('in_review');
    }
  }

  private async counted(count: Promise<number>, demo: Promise<unknown>): Promise<Counted> {
    const [total, sample] = await Promise.all([count, demo]);
    return { count: total, includesDemo: sample !== null };
  }

  private orders(where: Prisma.OrderWhereInput): Promise<Counted> {
    return this.counted(
      this.prisma.order.count({ where }),
      this.prisma.order.findFirst({ where: { AND: [where, DEMO_ORDER] }, select: { id: true } }),
    );
  }

  private quotes(where: Prisma.QuoteWhereInput): Promise<Counted> {
    return this.counted(
      this.prisma.quote.count({ where }),
      this.prisma.quote.findFirst({ where: { AND: [where, DEMO_QUOTE] }, select: { id: true } }),
    );
  }

  private products(publicationState: 'draft' | 'in_review'): Promise<Counted> {
    return this.counted(
      this.prisma.product.count({ where: { publicationState } }),
      this.prisma.product.findFirst({
        where: { publicationState, isDemo: true },
        select: { id: true },
      }),
    );
  }

  private async stock(condition: Prisma.Sql): Promise<Counted> {
    const [row] = await this.prisma.$queryRaw<{ total: number; demo: number }[]>(Prisma.sql`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE p.is_demo OR w.is_demo)::int AS demo
      FROM inventory i
      JOIN warehouses w ON w.id = i.warehouse_id
      JOIN offers o ON o.id = i.offer_id
      JOIN variants v ON v.id = o.variant_id
      JOIN products p ON p.id = v.product_id
      WHERE ${condition}`);
    return { count: row?.total ?? 0, includesDemo: (row?.demo ?? 0) > 0 };
  }
}
