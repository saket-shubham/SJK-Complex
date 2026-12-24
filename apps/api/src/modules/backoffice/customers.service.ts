import { Injectable } from '@nestjs/common';
import {
  CUSTOMER_RECENT_COUNT,
  mayCallStaffRoute,
  type AdminCustomer,
  type AdminCustomerBusiness,
  type AdminCustomerListQuery,
  type AdminCustomerPage,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { StaffService } from '../identity/index.js';
import { DEMO_ORDER, QUOTE_DEMO_SELECT, isDemoQuote } from './demo-rows.js';

const NO_SUCH_ACCOUNT = 'There is no such account.';

/**
 * What is read of an account for the people who help its owner. Nothing else is selected:
 * no phone number, no address, nothing about the password, two-step sign-in or sessions.
 */
const CUSTOMER_SELECT = {
  id: true,
  fullName: true,
  email: true,
  emailVerifiedAt: true,
  status: true,
  createdAt: true,
  roles: { select: { role: true } },
  memberships: {
    where: { status: 'active' },
    select: {
      role: true,
      business: { select: { id: true, legalName: true, status: true } },
    },
  },
} satisfies Prisma.UserSelect;
type CustomerRow = Prisma.UserGetPayload<{ select: typeof CUSTOMER_SELECT }>;

function businessOf(row: CustomerRow): AdminCustomerBusiness | null {
  const [membership] = row.memberships;
  if (membership === undefined) return null;
  return {
    id: membership.business.id,
    name: membership.business.legalName,
    status: membership.business.status,
    role: membership.role,
  };
}

function toListItem(row: CustomerRow) {
  return {
    id: row.id,
    fullName: row.fullName,
    email: row.email,
    emailVerified: row.emailVerifiedAt !== null,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    staff: row.roles.length > 0,
    business: businessOf(row),
  };
}

const isDemo = (order: { deliveryIsDemo: boolean; items: readonly { isDemo: boolean }[] }) =>
  order.deliveryIsDemo || order.items.some((item) => item.isDemo);

/**
 * Customers as support, order and sales staff look them up: who an account is, where it
 * stands, and what leads to its business, its orders, its returns and its quotations.
 *
 * It is a view of records other modules own, and reads them only. The one change it
 * offers, suspending an account, is `StaffService`'s, for administrators, with a reason.
 */
@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: StaffService,
  ) {}

  async list(query: AdminCustomerListQuery, principal: Principal): Promise<AdminCustomerPage> {
    const conditions: Prisma.UserWhereInput[] = [];
    if (query.status !== undefined) conditions.push({ status: query.status });
    if (query.q !== undefined) {
      const matches: Prisma.UserWhereInput[] = [
        { fullName: { contains: query.q, mode: 'insensitive' } },
        // An email address is stored in small letters.
        { email: { contains: query.q.toLowerCase() } },
      ];
      // An order number leads to its buyer only for somebody who may read orders.
      if (mayCallStaffRoute('GET /admin/orders', principal.roles)) {
        matches.push({
          orders: { some: { orderNumber: { equals: query.q, mode: 'insensitive' } } },
        });
      }
      conditions.push({ OR: matches });
    }
    const where = { AND: conditions } satisfies Prisma.UserWhereInput;
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: CUSTOMER_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items: rows.map(toListItem), page: query.page, pageSize: query.pageSize, total };
  }

  async get(customerId: string, principal: Principal): Promise<AdminCustomer> {
    const row = await this.prisma.user.findUnique({
      where: { id: customerId },
      select: CUSTOMER_SELECT,
    });
    if (row === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_ACCOUNT });

    const readsOrders = mayCallStaffRoute('GET /admin/orders', principal.roles);
    const readsQuotes = mayCallStaffRoute('GET /admin/quotes', principal.roles);
    const [orders, returns, quotes, noteCount] = await Promise.all([
      readsOrders ? this.ordersOf(customerId) : null,
      readsOrders ? this.returnsOf(customerId) : null,
      readsQuotes ? this.quotesOf(customerId) : null,
      this.prisma.supportNote.count({ where: { customerId } }),
    ]);

    // Suspending is for administrators, for a customer's account, and never one's own.
    const maySuspend =
      principal.roles.includes('admin') && row.roles.length === 0 && row.id !== principal.userId;
    return {
      ...toListItem(row),
      orders,
      returns,
      quotes,
      noteCount,
      actions: {
        suspend: maySuspend && row.status === 'active',
        reinstate: maySuspend && row.status === 'suspended',
      },
    };
  }

  async setStatus(
    customerId: string,
    to: 'suspended' | 'active',
    reason: string,
    principal: Principal,
    requestId: string,
  ): Promise<AdminCustomer> {
    await this.accounts.setAccountStatus(principal, customerId, to, reason, requestId);
    return this.get(customerId, principal);
  }

  private async ordersOf(buyerId: string): Promise<NonNullable<AdminCustomer['orders']>> {
    const where = { buyerId } satisfies Prisma.OrderWhereInput;
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
        take: CUSTOMER_RECENT_COUNT,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          placedAt: true,
          totalMinor: true,
          deliveryIsDemo: true,
          items: { select: { isDemo: true } },
        },
      }),
      this.prisma.order.count({ where }),
    ]);
    return {
      total,
      items: rows.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        placedAt: order.placedAt.toISOString(),
        total: { amountMinor: Number(order.totalMinor), currency: 'INR' as const },
        demo: isDemo(order),
      })),
    };
  }

  private async quotesOf(requesterId: string): Promise<NonNullable<AdminCustomer['quotes']>> {
    const where = { requesterId } satisfies Prisma.QuoteWhereInput;
    const [rows, total] = await Promise.all([
      this.prisma.quote.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: CUSTOMER_RECENT_COUNT,
        select: {
          id: true,
          quoteNumber: true,
          status: true,
          createdAt: true,
          ...QUOTE_DEMO_SELECT,
        },
      }),
      this.prisma.quote.count({ where }),
    ]);
    return {
      total,
      items: rows.map((quote) => ({
        id: quote.id,
        quoteNumber: quote.quoteNumber,
        status: quote.status,
        createdAt: quote.createdAt.toISOString(),
        demo: isDemoQuote(quote),
      })),
    };
  }

  private async returnsOf(requestedBy: string): Promise<NonNullable<AdminCustomer['returns']>> {
    const where = { requestedBy } satisfies Prisma.ReturnWhereInput;
    const [rows, total, demo] = await Promise.all([
      this.prisma.return.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: CUSTOMER_RECENT_COUNT,
        select: {
          id: true,
          orderId: true,
          state: true,
          createdAt: true,
          order: { select: { orderNumber: true } },
        },
      }),
      this.prisma.return.count({ where }),
      this.prisma.return.findMany({
        where: { requestedBy, order: DEMO_ORDER },
        select: { id: true },
      }),
    ]);
    const sample = new Set(demo.map((one) => one.id));
    return {
      total,
      items: rows.map((one) => ({
        id: one.id,
        orderId: one.orderId,
        orderNumber: one.order.orderNumber,
        state: one.state,
        createdAt: one.createdAt.toISOString(),
        demo: sample.has(one.id),
      })),
    };
  }
}
