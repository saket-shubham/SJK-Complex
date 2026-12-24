import { Injectable } from '@nestjs/common';
import {
  AUDIT_ACTION_LABELS,
  AUDIT_DEMO_PRODUCT_KEY,
  EXPORT_REPORTS,
  EXPORT_REPORT_INFO,
  endOfUtcDay,
  exportReportPath,
  exportTooManyRowsMessage,
  isKnownAuditAction,
  mayCallStaffRoute,
  orderAddressSchema,
  startOfUtcDay,
  type ExportAnswer,
  type ExportList,
  type ExportQuery,
  type ExportReport,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { Prisma, PrismaService } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { AuditService } from '../audit/index.js';
import { moment, rupees, text, toCsvFile, whole, yesNo, type CsvCell } from './csv.js';
import { QUOTE_DEMO_SELECT, isDemoQuote } from './demo-rows.js';

interface Filters {
  /** The moments a dated report lies between: from the first, and before the second. */
  range: { gte?: Date; lt?: Date } | undefined;
  status: string | undefined;
}

interface Sheet {
  rows: CsvCell[][];
  includesDemo: boolean;
}

const isDemoOrder = (order: { deliveryIsDemo: boolean; items: readonly { isDemo: boolean }[] }) =>
  order.deliveryIsDemo || order.items.some((item) => item.isDemo);

const DEMO_ORDER_SELECT = {
  orderNumber: true,
  deliveryIsDemo: true,
  items: { select: { isDemo: true } },
} satisfies Prisma.OrderSelect;

// The same two tests the stock list filters by (`inventory-admin.service.ts`).
const STOCK_OUT = Prisma.sql`i.on_hand - i.reserved <= 0`;
const STOCK_LOW = Prisma.sql`(i.on_hand - i.reserved > 0
  AND i.low_stock_threshold > 0
  AND i.on_hand - i.reserved <= i.low_stock_threshold)`;

function fieldProblem(path: string, message: string): AppException {
  return new AppException('VALIDATION_FAILED', { errors: [{ path, code: 'INVALID', message }] });
}

/**
 * Reports that a member of staff takes away as a file.
 *
 * A report is the rows of a list its reader may already see, and holds no more about a
 * person than that list: an order row has a city and a PIN code, and no name, phone
 * number, email address or street. Making one changes nothing but the audit log, which
 * records who took which report, with which filters and how many rows, and never what was
 * in it.
 *
 * A report that would be longer than the limit is refused whole. Half a report looks like
 * a whole one, and somebody would add it up.
 */
@Injectable()
export class ExportsService {
  constructor(
    private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** The reports the caller may take. */
  offers(principal: Principal): ExportList {
    return {
      rowLimit: this.config.exports.maxRows,
      reports: EXPORT_REPORTS.filter((report) =>
        mayCallStaffRoute(EXPORT_REPORT_INFO[report].route, principal.roles),
      ).map((report) => {
        const info = EXPORT_REPORT_INFO[report];
        return {
          report,
          label: info.label,
          contains: info.contains,
          path: exportReportPath(report),
          dateOf: info.dateOf,
          filter: { label: info.filter.label, options: [...info.filter.options] },
          columns: [...info.columns],
        };
      }),
    };
  }

  async run(
    report: ExportReport,
    query: ExportQuery,
    principal: Principal,
    requestId: string,
    now = new Date(),
  ): Promise<ExportAnswer> {
    const info = EXPORT_REPORT_INFO[report];
    if (
      query.status !== undefined &&
      !info.filter.options.some((option) => option.value === query.status)
    ) {
      throw fieldProblem('status', 'Choose one of the values offered');
    }
    if (info.dateOf === null && (query.from !== undefined || query.to !== undefined)) {
      throw fieldProblem(
        query.from !== undefined ? 'from' : 'to',
        'This report is of the present moment and takes no dates',
      );
    }
    const filters: Filters = {
      range:
        query.from === undefined && query.to === undefined
          ? undefined
          : {
              ...(query.from === undefined ? {} : { gte: startOfUtcDay(query.from) }),
              ...(query.to === undefined ? {} : { lt: endOfUtcDay(query.to) }),
            },
      status: query.status,
    };
    const rowLimit = this.config.exports.maxRows;

    const rowCount = await this.count(report, filters);
    if (rowCount > rowLimit) return this.tooMany(report, rowCount, rowLimit);
    if (query.check !== undefined) return { status: 'counted', report, rowCount, rowLimit };

    // One row more than a file may hold is asked for, so that rows written since the count
    // can never be dropped unseen.
    const sheet = await this.rows(report, filters, rowLimit + 1);
    if (sheet.rows.length > rowLimit) return this.tooMany(report, sheet.rows.length, rowLimit);

    await this.prisma.$transaction((transaction) =>
      this.audit.record(transaction, {
        actorId: principal.userId,
        action: 'report.exported',
        targetType: 'report',
        targetId: report,
        requestId,
        data: {
          report,
          from: query.from ?? null,
          to: query.to ?? null,
          status: query.status ?? null,
          rows: sheet.rows.length,
        },
      }),
    );
    return {
      status: 'ready',
      report,
      fileName: fileNameOf(report, query, now),
      content: toCsvFile(info.columns, sheet.rows),
      rowCount: sheet.rows.length,
      rowLimit,
      includesDemo: sheet.includesDemo,
      generatedAt: now.toISOString(),
    };
  }

  private tooMany(report: ExportReport, rowCount: number, rowLimit: number): ExportAnswer {
    return {
      status: 'too_many_rows',
      report,
      rowCount,
      rowLimit,
      message: exportTooManyRowsMessage(rowCount, rowLimit),
    };
  }

  // --- What each report selects -----------------------------------------------------------

  private orderWhere(filters: Filters): Prisma.OrderWhereInput {
    return {
      ...(filters.range === undefined ? {} : { placedAt: filters.range }),
      ...(filters.status === undefined ? {} : { status: filters.status as 'confirmed' }),
    };
  }

  private returnWhere(filters: Filters): Prisma.ReturnWhereInput {
    return {
      ...(filters.range === undefined ? {} : { createdAt: filters.range }),
      ...(filters.status === undefined ? {} : { state: filters.status as 'requested' }),
    };
  }

  private refundWhere(filters: Filters): Prisma.RefundWhereInput {
    return {
      ...(filters.range === undefined ? {} : { createdAt: filters.range }),
      ...(filters.status === undefined ? {} : { status: filters.status as 'pending' }),
    };
  }

  private quoteWhere(filters: Filters): Prisma.QuoteWhereInput {
    return {
      ...(filters.range === undefined ? {} : { createdAt: filters.range }),
      ...(filters.status === undefined ? {} : { status: filters.status as 'submitted' }),
    };
  }

  private movementWhere(filters: Filters): Prisma.StockMovementWhereInput {
    return {
      ...(filters.range === undefined ? {} : { createdAt: filters.range }),
      ...(filters.status === undefined ? {} : { reason: filters.status as 'sale' }),
    };
  }

  private auditWhere(filters: Filters): Prisma.AuditEventWhereInput {
    return {
      ...(filters.range === undefined ? {} : { occurredAt: filters.range }),
      ...(filters.status === undefined ? {} : { action: filters.status }),
    };
  }

  private stockFrom(filters: Filters): Prisma.Sql {
    const condition =
      filters.status === 'low'
        ? STOCK_LOW
        : filters.status === 'out'
          ? STOCK_OUT
          : Prisma.sql`TRUE`;
    return Prisma.sql`
      FROM inventory i
      JOIN warehouses w ON w.id = i.warehouse_id
      JOIN offers o ON o.id = i.offer_id
      JOIN variants v ON v.id = o.variant_id
      JOIN products p ON p.id = v.product_id
      WHERE ${condition}`;
  }

  private async count(report: ExportReport, filters: Filters): Promise<number> {
    switch (report) {
      case 'orders':
        return this.prisma.order.count({ where: this.orderWhere(filters) });
      case 'order-lines':
        return this.prisma.orderItem.count({ where: { order: this.orderWhere(filters) } });
      case 'returns':
        return this.prisma.return.count({ where: this.returnWhere(filters) });
      case 'refunds':
        return this.prisma.refund.count({ where: this.refundWhere(filters) });
      case 'quotes':
        return this.prisma.quote.count({ where: this.quoteWhere(filters) });
      case 'stock': {
        const [row] = await this.prisma.$queryRaw<{ total: number }[]>(
          Prisma.sql`SELECT count(*)::int AS total ${this.stockFrom(filters)}`,
        );
        return row?.total ?? 0;
      }
      case 'stock-movements':
        return this.prisma.stockMovement.count({ where: this.movementWhere(filters) });
      case 'audit':
        return this.prisma.auditEvent.count({ where: this.auditWhere(filters) });
    }
  }

  private rows(report: ExportReport, filters: Filters, take: number): Promise<Sheet> {
    switch (report) {
      case 'orders':
        return this.orders(filters, take);
      case 'order-lines':
        return this.orderLines(filters, take);
      case 'returns':
        return this.returns(filters, take);
      case 'refunds':
        return this.refunds(filters, take);
      case 'quotes':
        return this.quotes(filters, take);
      case 'stock':
        return this.stock(filters, take);
      case 'stock-movements':
        return this.stockMovements(filters, take);
      case 'audit':
        return this.auditLog(filters, take);
    }
  }

  private async orders(filters: Filters, take: number): Promise<Sheet> {
    const found = await this.prisma.order.findMany({
      where: this.orderWhere(filters),
      orderBy: [{ placedAt: 'asc' }, { id: 'asc' }],
      take,
      select: {
        orderNumber: true,
        placedAt: true,
        status: true,
        confirmedAt: true,
        closedAt: true,
        subtotalMinor: true,
        deliveryMinor: true,
        totalMinor: true,
        deliveryMethodName: true,
        shipTo: true,
        deliveryIsDemo: true,
        items: { select: { isDemo: true, quantity: true } },
      },
    });
    let includesDemo = false;
    const rows = found.map((order) => {
      // The order's own copy of where it goes. Only the town, the state and the PIN code
      // are written: who it goes to, and the street, stay in the order.
      const shipTo = orderAddressSchema.parse(order.shipTo);
      const demo = isDemoOrder(order);
      includesDemo ||= demo;
      return [
        text(order.orderNumber),
        moment(order.placedAt),
        text(order.status),
        moment(order.confirmedAt),
        moment(order.closedAt),
        whole(order.items.length),
        whole(order.items.reduce((packs, item) => packs + item.quantity, 0)),
        rupees(order.subtotalMinor),
        whole(order.subtotalMinor),
        rupees(order.deliveryMinor),
        whole(order.deliveryMinor),
        rupees(order.totalMinor),
        whole(order.totalMinor),
        text(order.deliveryMethodName),
        text(shipTo.city),
        text(shipTo.state),
        text(shipTo.pinCode),
        yesNo(demo),
      ];
    });
    return { rows, includesDemo };
  }

  private async orderLines(filters: Filters, take: number): Promise<Sheet> {
    const found = await this.prisma.orderItem.findMany({
      where: { order: this.orderWhere(filters) },
      orderBy: [{ order: { placedAt: 'asc' } }, { orderId: 'asc' }, { lineNo: 'asc' }],
      take,
      select: {
        lineNo: true,
        sku: true,
        title: true,
        variantName: true,
        quantity: true,
        unitPriceMinor: true,
        lineTotalMinor: true,
        isDemo: true,
        order: { select: { orderNumber: true, placedAt: true, status: true } },
      },
    });
    return {
      rows: found.map((line) => [
        text(line.order.orderNumber),
        moment(line.order.placedAt),
        text(line.order.status),
        whole(line.lineNo),
        text(line.sku),
        text(line.title),
        text(line.variantName),
        whole(line.quantity),
        rupees(line.unitPriceMinor),
        whole(line.unitPriceMinor),
        rupees(line.lineTotalMinor),
        whole(line.lineTotalMinor),
        yesNo(line.isDemo),
      ]),
      includesDemo: found.some((line) => line.isDemo),
    };
  }

  private async returns(filters: Filters, take: number): Promise<Sheet> {
    const found = await this.prisma.return.findMany({
      where: this.returnWhere(filters),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take,
      select: {
        id: true,
        state: true,
        reason: true,
        createdAt: true,
        decidedAt: true,
        receivedAt: true,
        order: { select: DEMO_ORDER_SELECT },
        items: {
          select: { quantity: true, orderItem: { select: { unitPriceMinor: true } } },
        },
        refund: { select: { status: true, amountMinor: true } },
      },
    });
    let includesDemo = false;
    const rows = found.map((one) => {
      const demo = isDemoOrder(one.order);
      includesDemo ||= demo;
      // What the goods cost, as the order priced them: the same sum the return page shows.
      const goods = one.items.reduce(
        (total, item) => total + item.orderItem.unitPriceMinor * BigInt(item.quantity),
        0n,
      );
      return [
        text(one.id),
        text(one.order.orderNumber),
        moment(one.createdAt),
        text(one.state),
        text(one.reason),
        moment(one.decidedAt),
        moment(one.receivedAt),
        whole(one.items.length),
        whole(one.items.reduce((packs, item) => packs + item.quantity, 0)),
        rupees(goods),
        whole(goods),
        text(one.refund?.status),
        rupees(one.refund?.amountMinor),
        whole(one.refund?.amountMinor),
        yesNo(demo),
      ];
    });
    return { rows, includesDemo };
  }

  private async refunds(filters: Filters, take: number): Promise<Sheet> {
    const found = await this.prisma.refund.findMany({
      where: this.refundWhere(filters),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take,
      select: {
        id: true,
        status: true,
        reason: true,
        amountMinor: true,
        provider: true,
        providerRef: true,
        createdAt: true,
        processedAt: true,
        returnId: true,
        order: { select: DEMO_ORDER_SELECT },
      },
    });
    let includesDemo = false;
    const rows = found.map((refund) => {
      const demo = isDemoOrder(refund.order);
      includesDemo ||= demo;
      return [
        text(refund.id),
        text(refund.order.orderNumber),
        moment(refund.createdAt),
        text(refund.status),
        text(refund.reason),
        rupees(refund.amountMinor),
        whole(refund.amountMinor),
        text(refund.provider),
        text(refund.providerRef),
        moment(refund.processedAt),
        text(refund.returnId),
        yesNo(demo),
      ];
    });
    return { rows, includesDemo };
  }

  private async quotes(filters: Filters, take: number): Promise<Sheet> {
    const found = await this.prisma.quote.findMany({
      where: this.quoteWhere(filters),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take,
      select: {
        quoteNumber: true,
        createdAt: true,
        status: true,
        businessId: true,
        deliveryPincode: true,
        outcome: true,
        acceptedAt: true,
        order: { select: { orderNumber: true } },
        ...QUOTE_DEMO_SELECT,
        revisions: {
          where: { state: 'published' },
          select: {
            revisionNo: true,
            validUntil: true,
            subtotalMinor: true,
            deliveryMinor: true,
            totalMinor: true,
            deliveryIsDemo: true,
            items: { select: { isDemo: true } },
          },
        },
      },
    });
    let includesDemo = false;
    const rows = found.map((quote) => {
      // The revision in force: the published one the quotation points at. A request that
      // has not been answered has none, and its amounts are left empty.
      const current = quote.revisions.find((one) => one.revisionNo === quote.currentRevisionNo);
      const demo = isDemoQuote(quote);
      includesDemo ||= demo;
      return [
        text(quote.quoteNumber),
        moment(quote.createdAt),
        text(quote.status),
        // Whether a business asked. Which one, and who, stay in the quotation.
        yesNo(quote.businessId !== null),
        text(quote.deliveryPincode),
        whole(quote.items.length),
        whole(current?.revisionNo),
        moment(current?.validUntil),
        rupees(current?.subtotalMinor),
        whole(current?.subtotalMinor),
        // Empty when delivery is to be arranged: no charge was quoted.
        rupees(current?.deliveryMinor),
        whole(current?.deliveryMinor),
        rupees(current?.totalMinor),
        whole(current?.totalMinor),
        text(quote.status === 'accepted' ? quote.outcome : null),
        moment(quote.status === 'accepted' ? quote.acceptedAt : null),
        text(quote.order?.orderNumber),
        yesNo(demo),
      ];
    });
    return { rows, includesDemo };
  }

  private async stock(filters: Filters, take: number): Promise<Sheet> {
    const found = await this.prisma.$queryRaw<
      {
        sku: string;
        title: string;
        warehouseCode: string;
        warehouseName: string;
        onHand: number;
        reserved: number;
        lowMark: number;
        state: string;
        demo: boolean;
      }[]
    >(Prisma.sql`
      SELECT v.canonical_sku AS sku,
             p.title AS title,
             w.code AS "warehouseCode",
             w.name AS "warehouseName",
             i.on_hand AS "onHand",
             i.reserved AS reserved,
             i.low_stock_threshold AS "lowMark",
             CASE WHEN ${STOCK_OUT} THEN 'out' WHEN ${STOCK_LOW} THEN 'low' ELSE 'in_stock' END AS state,
             (p.is_demo OR w.is_demo) AS demo
      ${this.stockFrom(filters)}
      ORDER BY v.canonical_sku, w.code, i.id
      LIMIT ${take}::int`);
    return {
      rows: found.map((record) => [
        text(record.sku),
        text(record.title),
        text(record.warehouseCode),
        text(record.warehouseName),
        whole(record.onHand),
        whole(record.reserved),
        whole(record.onHand - record.reserved),
        whole(record.lowMark),
        text(record.state),
        yesNo(record.demo),
      ]),
      includesDemo: found.some((record) => record.demo),
    };
  }

  private async stockMovements(filters: Filters, take: number): Promise<Sheet> {
    const found = await this.prisma.stockMovement.findMany({
      where: this.movementWhere(filters),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take,
      select: {
        createdAt: true,
        deltaOnHand: true,
        deltaReserved: true,
        reason: true,
        referenceType: true,
        referenceId: true,
        actorId: true,
        inventory: {
          select: {
            warehouse: { select: { code: true, isDemo: true } },
            offer: {
              select: {
                variant: {
                  select: { canonicalSku: true, product: { select: { isDemo: true } } },
                },
              },
            },
          },
        },
      },
    });
    let includesDemo = false;
    const rows = found.map((movement) => {
      const { warehouse, offer } = movement.inventory;
      const demo = warehouse.isDemo || offer.variant.product.isDemo;
      includesDemo ||= demo;
      return [
        moment(movement.createdAt),
        text(offer.variant.canonicalSku),
        text(warehouse.code),
        text(movement.reason),
        whole(movement.deltaOnHand),
        whole(movement.deltaReserved),
        text(movement.referenceType),
        text(movement.referenceId),
        // Whether a person made the change. Who it was is in the audit log.
        yesNo(movement.actorId !== null),
        yesNo(demo),
      ];
    });
    return { rows, includesDemo };
  }

  private async auditLog(filters: Filters, take: number): Promise<Sheet> {
    const found = await this.prisma.auditEvent.findMany({
      where: this.auditWhere(filters),
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      take,
    });
    let includesDemo = false;
    const rows = found.map((entry) => {
      const data = (entry.data ?? {}) as Record<string, unknown>;
      const demo = data[AUDIT_DEMO_PRODUCT_KEY] === true;
      includesDemo ||= demo;
      return [
        moment(entry.occurredAt),
        text(entry.action),
        text(isKnownAuditAction(entry.action) ? AUDIT_ACTION_LABELS[entry.action] : entry.action),
        // The account by its reference. A name or an email address is not written.
        text(entry.actorId),
        text(entry.targetType),
        text(entry.targetId),
        text(entry.requestId),
        text(JSON.stringify(data)),
        yesNo(demo),
      ];
    });
    return { rows, includesDemo };
  }
}

/** The name of the file: the report and what it covers. Letters, digits, dots and hyphens. */
export function fileNameOf(report: ExportReport, query: ExportQuery, now: Date): string {
  const today = now.toISOString().slice(0, 10);
  const covers =
    query.from !== undefined && query.to !== undefined
      ? `${query.from}-to-${query.to}`
      : query.from !== undefined
        ? `from-${query.from}`
        : query.to !== undefined
          ? `until-${query.to}`
          : `as-of-${today}`;
  const status = query.status === undefined ? '' : `-${query.status.replace(/[^a-z0-9]+/gi, '-')}`;
  return `${report}${status}-${covers}.csv`;
}
