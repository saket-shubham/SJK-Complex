import { Injectable } from '@nestjs/common';
import {
  MAX_ADDRESSES,
  type Address,
  type AddressInput,
  type IndianStateCode,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';

type AddressRow = Prisma.AddressGetPayload<object>;

function toAddress(row: AddressRow): Address {
  return {
    id: row.id,
    label: row.label,
    fullName: row.fullName,
    phone: row.phone,
    line1: row.line1,
    line2: row.line2,
    landmark: row.landmark,
    city: row.city,
    state: row.state as IndianStateCode,
    pinCode: row.pinCode,
    country: 'IN',
    isDefaultShipping: row.isDefaultShipping,
    isDefaultBilling: row.isDefaultBilling,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const NOT_FOUND_DETAIL = 'There is no such address in your account.';

/**
 * A customer's saved addresses.
 *
 * Every query here includes the owner's id, taken from the session. An address that belongs
 * to someone else is therefore simply not found: the answer is the same 404 as for an id that
 * does not exist, so nobody can learn which ids are in use.
 */
@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<Address[]> {
    const rows = await this.prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefaultShipping: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toAddress);
  }

  async get(userId: string, id: string): Promise<Address> {
    const row = await this.prisma.address.findFirst({ where: { id, userId } });
    if (row === null) throw new AppException('NOT_FOUND', { detail: NOT_FOUND_DETAIL });
    return toAddress(row);
  }

  /** Takes the "default" marks away from the user's other addresses before one is given them. */
  private async clearDefaults(
    transaction: Prisma.TransactionClient,
    userId: string,
    input: Pick<AddressInput, 'isDefaultShipping' | 'isDefaultBilling'>,
    exceptId?: string,
  ): Promise<void> {
    const others = { userId, ...(exceptId !== undefined ? { id: { not: exceptId } } : {}) };
    if (input.isDefaultShipping) {
      await transaction.address.updateMany({
        where: { ...others, isDefaultShipping: true },
        data: { isDefaultShipping: false },
      });
    }
    if (input.isDefaultBilling) {
      await transaction.address.updateMany({
        where: { ...others, isDefaultBilling: true },
        data: { isDefaultBilling: false },
      });
    }
  }

  async create(userId: string, input: AddressInput): Promise<Address> {
    const row = await this.prisma.$transaction(async (transaction) => {
      // Locks the user's row, so two requests cannot both pass the count below.
      await transaction.$queryRaw`SELECT 1 FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`;
      const count = await transaction.address.count({ where: { userId } });
      if (count >= MAX_ADDRESSES) {
        throw new AppException('CONFLICT', {
          detail: `An account can keep ${MAX_ADDRESSES} addresses. Remove one to add another.`,
        });
      }
      // A first address is the default for both, whatever the form said: there is no other.
      const defaults =
        count === 0
          ? { isDefaultShipping: true, isDefaultBilling: true }
          : {
              isDefaultShipping: input.isDefaultShipping,
              isDefaultBilling: input.isDefaultBilling,
            };
      await this.clearDefaults(transaction, userId, defaults);
      return transaction.address.create({ data: { ...input, ...defaults, userId } });
    });
    return toAddress(row);
  }

  async update(userId: string, id: string, input: AddressInput): Promise<Address> {
    const row = await this.prisma.$transaction(async (transaction) => {
      const existing = await transaction.address.findFirst({
        where: { id, userId },
        select: { id: true },
      });
      if (existing === null) throw new AppException('NOT_FOUND', { detail: NOT_FOUND_DETAIL });
      await this.clearDefaults(transaction, userId, input, id);
      return transaction.address.update({ where: { id }, data: input });
    });
    return toAddress(row);
  }

  async remove(userId: string, id: string): Promise<void> {
    const removed = await this.prisma.address.deleteMany({ where: { id, userId } });
    if (removed.count === 0) throw new AppException('NOT_FOUND', { detail: NOT_FOUND_DETAIL });
  }
}
