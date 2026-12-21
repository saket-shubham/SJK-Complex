import { Injectable } from '@nestjs/common';
import {
  demoMark,
  supplierStatusAfter,
  type AdminSupplier,
  type AdminSupplierDetail,
  type SupplierDecisionRequest,
  type SupplierItemWrite,
  type SupplierListQuery,
  type SupplierPage,
  type SupplierWrite,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { AuditService } from '../audit/index.js';
import { UserDirectory } from '../identity/index.js';
import { toStockItem } from '../inventory/index.js';

const SUPPLIER_INCLUDE = { _count: { select: { items: true } } } satisfies Prisma.SupplierInclude;
type SupplierRow = Prisma.SupplierGetPayload<{ include: typeof SUPPLIER_INCLUDE }>;

const NO_SUPPLIER = new AppException('NOT_FOUND', { detail: 'There is no such supplier.' });
const NAME_TAKEN = new AppException('VALIDATION_FAILED', {
  errors: [
    { path: 'name', code: 'ALREADY_USED', message: 'There is already a supplier with this name' },
  ],
});

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'
  );
}

/** The fields of a supplier whose stored value differs from what was sent. Names only. */
function changedFields(before: SupplierRow, body: SupplierWrite): string[] {
  const after = {
    name: body.name,
    contactName: body.contactName ?? null,
    contactEmail: body.contactEmail ?? null,
    contactPhone: body.contactPhone ?? null,
    notes: body.notes ?? null,
  };
  return (Object.keys(after) as (keyof typeof after)[]).filter((key) => before[key] !== after[key]);
}

/**
 * Suppliers: the firms the store buys from, and which sizes each supplies on what terms.
 *
 * A supplier is a record for buying. It has no account, cannot sign in, sells nothing on
 * the site and is shown to no customer; approving one does not make it a seller. Inventory
 * staff keep the records. Whether the store deals with a supplier at all is an
 * administrator's decision, made with a reason, and only an approved supplier can be put
 * down as supplying a size.
 *
 * The contact details are personal data: they are stored on the record, sent only to staff
 * who may see suppliers, and written to no log and no audit event.
 */
@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly users: UserDirectory,
  ) {}

  private async toSuppliers(rows: readonly SupplierRow[]): Promise<AdminSupplier[]> {
    const deciders = await this.users.findByIds([
      ...new Set(rows.flatMap((row) => row.decidedBy ?? [])),
    ]);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      contactName: row.contactName,
      contactEmail: row.contactEmail,
      contactPhone: row.contactPhone,
      notes: row.notes,
      status: row.status,
      decision:
        row.decidedAt === null
          ? null
          : {
              at: row.decidedAt.toISOString(),
              by:
                row.decidedBy === null
                  ? null
                  : {
                      id: row.decidedBy,
                      label: deciders.get(row.decidedBy)?.email ?? 'Account no longer exists',
                    },
            },
      items: row._count.items,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async list(query: SupplierListQuery): Promise<SupplierPage> {
    const where: Prisma.SupplierWhereInput = {
      ...(query.q === undefined ? {} : { name: { contains: query.q, mode: 'insensitive' } }),
      ...(query.status === undefined ? {} : { status: query.status }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.supplier.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: SUPPLIER_INCLUDE,
      }),
      this.prisma.supplier.count({ where }),
    ]);
    return {
      items: await this.toSuppliers(rows),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async get(id: string): Promise<AdminSupplierDetail> {
    const row = await this.prisma.supplier.findUnique({
      where: { id },
      include: {
        ...SUPPLIER_INCLUDE,
        items: {
          orderBy: { offer: { variant: { canonicalSku: 'asc' } } },
          include: {
            offer: {
              select: {
                variant: {
                  select: {
                    canonicalSku: true,
                    name: true,
                    product: {
                      select: { id: true, title: true, isDemo: true, publicationState: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (row === null) throw NO_SUPPLIER;
    const [supplier] = await this.toSuppliers([row]);
    if (supplier === undefined) throw NO_SUPPLIER;
    return {
      ...supplier,
      supplies: row.items.map((item) => ({
        id: item.id,
        item: toStockItem(item.offer.variant),
        supplierSku: item.supplierSku,
        leadTimeDays: item.leadTimeDays,
        costMinor: item.costMinor === null ? null : Number(item.costMinor),
      })),
    };
  }

  private async assertNameFree(
    transaction: Prisma.TransactionClient,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const taken = await transaction.supplier.count({
      where: {
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId === undefined ? {} : { id: { not: exceptId } }),
      },
    });
    if (taken > 0) throw NAME_TAKEN;
  }

  /** Adds a supplier. It waits for an administrator's approval. */
  async create(
    actor: Principal,
    body: SupplierWrite,
    requestId: string,
  ): Promise<AdminSupplierDetail> {
    try {
      const id = await this.prisma.$transaction(async (transaction) => {
        await this.assertNameFree(transaction, body.name);
        const row = await transaction.supplier.create({
          data: {
            name: body.name,
            contactName: body.contactName ?? null,
            contactEmail: body.contactEmail ?? null,
            contactPhone: body.contactPhone ?? null,
            notes: body.notes ?? null,
          },
          select: { id: true },
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'supplier.created',
          targetType: 'supplier',
          targetId: row.id,
          requestId,
          data: { status: 'pending' },
        });
        return row.id;
      });
      return await this.get(id);
    } catch (error) {
      if (isUniqueViolation(error)) throw NAME_TAKEN;
      throw error;
    }
  }

  async update(
    actor: Principal,
    id: string,
    body: SupplierWrite,
    requestId: string,
  ): Promise<AdminSupplierDetail> {
    try {
      await this.prisma.$transaction(async (transaction) => {
        const before = await transaction.supplier.findUnique({
          where: { id },
          include: SUPPLIER_INCLUDE,
        });
        if (before === null) throw NO_SUPPLIER;
        await this.assertNameFree(transaction, body.name, id);
        await transaction.supplier.update({
          where: { id },
          data: {
            name: body.name,
            contactName: body.contactName ?? null,
            contactEmail: body.contactEmail ?? null,
            contactPhone: body.contactPhone ?? null,
            notes: body.notes ?? null,
          },
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'supplier.updated',
          targetType: 'supplier',
          targetId: id,
          requestId,
          // Which fields changed, never what they hold.
          data: { changed: changedFields(before, body) },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw NAME_TAKEN;
      throw error;
    }
    return this.get(id);
  }

  /** Approves or suspends a supplier. For administrators, with a reason. */
  async decide(
    actor: Principal,
    id: string,
    body: SupplierDecisionRequest,
    requestId: string,
  ): Promise<AdminSupplierDetail> {
    await this.prisma.$transaction(async (transaction) => {
      const before = await transaction.supplier.findUnique({
        where: { id },
        select: { status: true },
      });
      if (before === null) throw NO_SUPPLIER;
      const after = supplierStatusAfter(before.status, body.decision);
      if (after === null) {
        throw new AppException('CONFLICT', {
          detail:
            body.decision === 'approve'
              ? 'This supplier is already approved. Reload the page to see where it stands.'
              : 'Only an approved supplier can be suspended. Reload the page to see where it stands.',
        });
      }
      // The condition on the old status makes two administrators deciding at once safe:
      // the second changes nothing and is told so.
      const changed = await transaction.supplier.updateMany({
        where: { id, status: before.status },
        data: { status: after, decidedBy: actor.userId, decidedAt: new Date() },
      });
      if (changed.count !== 1) throw new AppException('CONFLICT');
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: body.decision === 'approve' ? 'supplier.approved' : 'supplier.suspended',
        targetType: 'supplier',
        targetId: id,
        requestId,
        data: { from: before.status, to: after, reason: body.reason },
      });
    });
    return this.get(id);
  }

  /** Puts a size on a supplier's record, or changes the terms of one that is on it. */
  async setItem(
    actor: Principal,
    id: string,
    body: SupplierItemWrite,
    requestId: string,
  ): Promise<AdminSupplierDetail> {
    await this.prisma.$transaction(async (transaction) => {
      const supplier = await transaction.supplier.findUnique({
        where: { id },
        select: { status: true },
      });
      if (supplier === null) throw NO_SUPPLIER;
      const offer = await transaction.offer.findFirst({
        where: { variant: { canonicalSku: body.sku }, seller: { type: 'platform' } },
        orderBy: { createdAt: 'asc' },
        select: { id: true, variant: { select: { product: { select: { isDemo: true } } } } },
      });
      if (offer === null) {
        throw new AppException('VALIDATION_FAILED', {
          errors: [
            {
              path: 'sku',
              code: 'UNKNOWN',
              message: 'There is no size or pack with this product code',
            },
          ],
        });
      }
      const existing = await transaction.supplierItem.findUnique({
        where: { supplierId_offerId: { supplierId: id, offerId: offer.id } },
        select: { id: true },
      });
      if (existing === null && supplier.status !== 'approved') {
        throw new AppException('CONFLICT', {
          detail: 'Only an approved supplier can be put down as supplying an item.',
        });
      }
      const terms = {
        supplierSku: body.supplierSku ?? null,
        leadTimeDays: body.leadTimeDays ?? null,
        costMinor:
          body.costMinor === undefined || body.costMinor === null ? null : BigInt(body.costMinor),
      };
      await transaction.supplierItem.upsert({
        where: { supplierId_offerId: { supplierId: id, offerId: offer.id } },
        create: { supplierId: id, offerId: offer.id, ...terms },
        update: terms,
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'supplier.item_set',
        targetType: 'supplier',
        targetId: id,
        requestId,
        data: {
          sku: body.sku,
          ...demoMark(offer.variant.product.isDemo),
          added: existing === null,
          leadTimeDays: terms.leadTimeDays,
          costMinor: body.costMinor ?? null,
        },
      });
    });
    return this.get(id);
  }

  async removeItem(
    actor: Principal,
    itemId: string,
    requestId: string,
  ): Promise<AdminSupplierDetail> {
    const supplierId = await this.prisma.$transaction(async (transaction) => {
      const item = await transaction.supplierItem.findUnique({
        where: { id: itemId },
        select: {
          supplierId: true,
          offer: {
            select: {
              variant: {
                select: { canonicalSku: true, product: { select: { isDemo: true } } },
              },
            },
          },
        },
      });
      if (item === null) {
        throw new AppException('NOT_FOUND', { detail: 'There is no such supplied item.' });
      }
      await transaction.supplierItem.delete({ where: { id: itemId } });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'supplier.item_removed',
        targetType: 'supplier',
        targetId: item.supplierId,
        requestId,
        data: {
          sku: item.offer.variant.canonicalSku,
          ...demoMark(item.offer.variant.product.isDemo),
        },
      });
      return item.supplierId;
    });
    return this.get(supplierId);
  }
}
