import { Injectable } from '@nestjs/common';
import type {
  AdminDeliveryMethod,
  AdminDeliveryMethodDetail,
  AdminPincode,
  AdminPincodeListQuery,
  AdminPincodePage,
  DeliveryMethodCreate,
  DeliveryMethodUpdate,
  DeliveryRateSet,
  DeliveryZoneSummary,
  PincodeUpdate,
  PincodesAdd,
  PincodesAdded,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { AuditService } from '../audit/index.js';

type PincodeRow = Prisma.ServiceablePincodeGetPayload<object>;

function toPincode(row: PincodeRow): AdminPincode {
  return {
    pincode: row.pincode,
    city: row.city,
    state: row.state,
    zone: row.zone,
    active: row.isActive,
    demo: row.isDemo,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const NO_PINCODE = new AppException('NOT_FOUND', {
  detail: 'This PIN code is not on the delivery list.',
});
const NO_METHOD = new AppException('NOT_FOUND', { detail: 'There is no such delivery method.' });

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'
  );
}

/**
 * Delivery as staff configure it: the PIN codes the store delivers to, grouped into areas,
 * the methods it delivers by, and the charge of each method in each area.
 *
 * Nothing is ever deleted from the list of PIN codes: one the store stops serving is
 * switched off, so the record of where it once delivered stays.
 */
@Injectable()
export class DeliveryAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // --- PIN codes --------------------------------------------------------------------------

  /** Every area that has a PIN code, by name. */
  private async zones(): Promise<DeliveryZoneSummary[]> {
    const groups = await this.prisma.serviceablePincode.groupBy({
      by: ['zone'],
      _count: { _all: true },
      orderBy: { zone: 'asc' },
    });
    return groups.flatMap((group) =>
      group.zone === null ? [] : [{ zone: group.zone, pincodes: group._count._all }],
    );
  }

  async listPincodes(query: AdminPincodeListQuery): Promise<AdminPincodePage> {
    const where: Prisma.ServiceablePincodeWhereInput = {
      ...(query.q === undefined
        ? {}
        : /^[0-9]+$/.test(query.q)
          ? { pincode: { startsWith: query.q } }
          : { city: { contains: query.q, mode: 'insensitive' } }),
      ...(query.zone === undefined ? {} : { zone: query.zone }),
    };
    const [rows, total, zones] = await Promise.all([
      this.prisma.serviceablePincode.findMany({
        where,
        orderBy: { pincode: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.serviceablePincode.count({ where }),
      this.zones(),
    ]);
    return {
      items: rows.map(toPincode),
      page: query.page,
      pageSize: query.pageSize,
      total,
      zones,
    };
  }

  /** Adds PIN codes of one place. One that is already on the list is left as it is. */
  async addPincodes(
    actor: Principal,
    body: PincodesAdd,
    requestId: string,
  ): Promise<PincodesAdded> {
    return this.prisma.$transaction(async (transaction) => {
      const listed = new Set(
        (
          await transaction.serviceablePincode.findMany({
            where: { pincode: { in: body.pincodes } },
            select: { pincode: true },
          })
        ).map((row) => row.pincode),
      );
      const added = body.pincodes.filter((pincode) => !listed.has(pincode));
      if (added.length > 0) {
        await transaction.serviceablePincode.createMany({
          data: added.map((pincode) => ({
            pincode,
            city: body.city,
            state: body.state,
            zone: body.zone,
          })),
          // Two people adding the same PIN code at the same moment: the second is a no-op.
          skipDuplicates: true,
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'delivery.pincodes_added',
          targetType: 'pincode',
          targetId: null,
          requestId,
          data: { zone: body.zone, count: added.length, pincodes: added },
        });
      }
      return { added, alreadyListed: body.pincodes.filter((pincode) => listed.has(pincode)) };
    });
  }

  async updatePincode(
    actor: Principal,
    pincode: string,
    body: PincodeUpdate,
    requestId: string,
  ): Promise<AdminPincode> {
    return this.prisma.$transaction(async (transaction) => {
      const before = await transaction.serviceablePincode.findUnique({ where: { pincode } });
      if (before === null) throw NO_PINCODE;
      const row = await transaction.serviceablePincode.update({
        where: { pincode },
        data: { city: body.city, state: body.state, zone: body.zone, isActive: body.active },
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'delivery.pincode_updated',
        targetType: 'pincode',
        targetId: pincode,
        requestId,
        data: {
          zoneFrom: before.zone,
          zoneTo: body.zone,
          activeFrom: before.isActive,
          activeTo: body.active,
        },
      });
      return toPincode(row);
    });
  }

  // --- Methods and charges ----------------------------------------------------------------

  async listMethods(): Promise<AdminDeliveryMethod[]> {
    const rows = await this.prisma.deliveryMethod.findMany({
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      include: { _count: { select: { rates: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      maxWeightG: row.maxWeightG,
      maxLengthMm: row.maxLengthMm,
      status: row.status,
      demo: row.isDemo,
      sortOrder: row.sortOrder,
      rates: row._count.rates,
    }));
  }

  async getMethod(id: string): Promise<AdminDeliveryMethodDetail> {
    const [row, zones] = await Promise.all([
      this.prisma.deliveryMethod.findUnique({
        where: { id },
        include: { rates: { orderBy: [{ zone: 'asc' }, { minOrderMinor: 'asc' }] } },
      }),
      this.zones(),
    ]);
    if (row === null) throw NO_METHOD;
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      maxWeightG: row.maxWeightG,
      maxLengthMm: row.maxLengthMm,
      status: row.status,
      demo: row.isDemo,
      sortOrder: row.sortOrder,
      rates: row.rates.map((rate) => ({
        id: rate.id,
        zone: rate.zone,
        minOrderMinor: Number(rate.minOrderMinor),
        chargeMinor: Number(rate.chargeMinor),
      })),
      zones,
    };
  }

  async createMethod(
    actor: Principal,
    body: DeliveryMethodCreate,
    requestId: string,
  ): Promise<AdminDeliveryMethodDetail> {
    try {
      const id = await this.prisma.$transaction(async (transaction) => {
        const row = await transaction.deliveryMethod.create({
          data: {
            code: body.code,
            name: body.name,
            maxWeightG: body.maxWeightG ?? null,
            maxLengthMm: body.maxLengthMm ?? null,
            sortOrder: body.sortOrder,
          },
          select: { id: true },
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'delivery.method_created',
          targetType: 'delivery_method',
          targetId: row.id,
          requestId,
          data: { code: body.code },
        });
        return row.id;
      });
      return await this.getMethod(id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppException('VALIDATION_FAILED', {
          errors: [
            {
              path: 'code',
              code: 'ALREADY_USED',
              message: 'There is already a delivery method with this code',
            },
          ],
        });
      }
      throw error;
    }
  }

  async updateMethod(
    actor: Principal,
    id: string,
    body: DeliveryMethodUpdate,
    requestId: string,
  ): Promise<AdminDeliveryMethodDetail> {
    await this.prisma.$transaction(async (transaction) => {
      const before = await transaction.deliveryMethod.findUnique({ where: { id } });
      if (before === null) throw NO_METHOD;
      await transaction.deliveryMethod.update({
        where: { id },
        data: {
          name: body.name,
          maxWeightG: body.maxWeightG ?? null,
          maxLengthMm: body.maxLengthMm ?? null,
          status: body.status,
          sortOrder: body.sortOrder,
        },
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'delivery.method_updated',
        targetType: 'delivery_method',
        targetId: id,
        requestId,
        data: {
          code: before.code,
          statusFrom: before.status,
          statusTo: body.status,
          maxWeightGFrom: before.maxWeightG,
          maxWeightGTo: body.maxWeightG ?? null,
          maxLengthMmFrom: before.maxLengthMm,
          maxLengthMmTo: body.maxLengthMm ?? null,
        },
      });
    });
    return this.getMethod(id);
  }

  /** Sets the charge of a method for one area from one order value. */
  async setRate(
    actor: Principal,
    methodId: string,
    body: DeliveryRateSet,
    requestId: string,
  ): Promise<AdminDeliveryMethodDetail> {
    await this.prisma.$transaction(async (transaction) => {
      const method = await transaction.deliveryMethod.findUnique({
        where: { id: methodId },
        select: { code: true },
      });
      if (method === null) throw NO_METHOD;
      const key = {
        methodId_zone_minOrderMinor: {
          methodId,
          zone: body.zone,
          minOrderMinor: BigInt(body.minOrderMinor),
        },
      };
      const before = await transaction.deliveryRate.findUnique({
        where: key,
        select: { chargeMinor: true },
      });
      await transaction.deliveryRate.upsert({
        where: key,
        create: {
          methodId,
          zone: body.zone,
          minOrderMinor: BigInt(body.minOrderMinor),
          chargeMinor: BigInt(body.chargeMinor),
        },
        update: { chargeMinor: BigInt(body.chargeMinor) },
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'delivery.rate_set',
        targetType: 'delivery_method',
        targetId: methodId,
        requestId,
        data: {
          code: method.code,
          zone: body.zone,
          minOrderMinor: body.minOrderMinor,
          chargeFrom: before === null ? null : Number(before.chargeMinor),
          chargeTo: body.chargeMinor,
        },
      });
    });
    return this.getMethod(methodId);
  }

  async removeRate(
    actor: Principal,
    rateId: string,
    requestId: string,
  ): Promise<AdminDeliveryMethodDetail> {
    const methodId = await this.prisma.$transaction(async (transaction) => {
      const rate = await transaction.deliveryRate.findUnique({
        where: { id: rateId },
        include: { method: { select: { code: true } } },
      });
      if (rate === null) {
        throw new AppException('NOT_FOUND', { detail: 'There is no such delivery charge.' });
      }
      await transaction.deliveryRate.delete({ where: { id: rateId } });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'delivery.rate_removed',
        targetType: 'delivery_method',
        targetId: rate.methodId,
        requestId,
        data: {
          code: rate.method.code,
          zone: rate.zone,
          minOrderMinor: Number(rate.minOrderMinor),
          charge: Number(rate.chargeMinor),
        },
      });
      return rate.methodId;
    });
    return this.getMethod(methodId);
  }
}
