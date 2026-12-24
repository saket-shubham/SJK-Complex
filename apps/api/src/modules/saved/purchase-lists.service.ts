import { Injectable } from '@nestjs/common';
import {
  PURCHASE_LIST_MAX_LINES,
  PURCHASE_LIST_MAX_LISTS,
  quantityProblem,
  type PurchaseList,
  type PurchaseListCreate,
  type PurchaseListLineAdd,
  type PurchaseListLineUpdate,
  type PurchaseListRename,
  type PurchaseLists,
  type PurchaseListSummary,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { BusinessService } from '../business/index.js';
import {
  offerOf,
  quantityRuleSentence,
  sizeOnSaleByCode,
  sizesOnSale,
  toListLine,
  type SizeOnSale,
} from './list-lines.js';
import { lockSavedThingsOf } from './saved-lock.js';

// Purchase lists: named lists of sizes and quantities that an account keeps to order from
// again.
//
// A list stores a size and a number of packs and nothing else: no price, no total, no
// stock. Every read asks the catalogue what each size is now. A list belongs to the account
// that made it; the business recorded with it says where it came from and gives nobody
// else a right to it.

type Db = Prisma.TransactionClient;

const NO_LIST = new AppException('NOT_FOUND', { detail: 'There is no such purchase list.' });
const NO_LINE = new AppException('NOT_FOUND', { detail: 'There is no such line on this list.' });

function fieldProblem(path: string, code: string, message: string): AppException {
  return new AppException('VALIDATION_FAILED', { errors: [{ path, code, message }] });
}

const NAME_TAKEN = fieldProblem('name', 'ALREADY_USED', 'You already have a list with this name.');

/** True when the database refused a row because a unique value is already taken. */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'
  );
}

const SUMMARY = {
  id: true,
  name: true,
  createdAt: true,
  updatedAt: true,
  business: { select: { legalName: true } },
  _count: { select: { items: true } },
} satisfies Prisma.PurchaseListSelect;
type SummaryRow = Prisma.PurchaseListGetPayload<{ select: typeof SUMMARY }>;

const WITH_LINES = {
  ...SUMMARY,
  items: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      quantity: true,
      variantId: true,
      variant: { select: { canonicalSku: true } },
    },
  },
} satisfies Prisma.PurchaseListSelect;

function toSummary(row: SummaryRow): PurchaseListSummary {
  return {
    id: row.id,
    name: row.name,
    lineCount: row._count.items,
    businessName: row.business?.legalName ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** One line of a list with what is needed to put it into a cart and to name it. */
export interface ListLineForCart {
  sku: string;
  quantity: number;
  size: SizeOnSale | undefined;
}

@Injectable()
export class PurchaseListsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly business: BusinessService,
  ) {}

  /** The account's lists, the one changed last first. */
  async list(userId: string): Promise<PurchaseLists> {
    const rows = await this.prisma.purchaseList.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: SUMMARY,
    });
    return {
      items: rows.map(toSummary),
      maxLists: PURCHASE_LIST_MAX_LISTS,
      maxLines: PURCHASE_LIST_MAX_LINES,
    };
  }

  /** One list of the account's own, each line with what the catalogue says of it now. */
  async get(userId: string, id: string): Promise<PurchaseList> {
    const row = await this.prisma.purchaseList.findFirst({
      where: { id, userId },
      select: WITH_LINES,
    });
    if (row === null) throw NO_LIST;
    const sizes = await this.sizes(row.items.map((item) => item.variantId));
    const lines = row.items.map((item) =>
      toListLine(
        { id: item.id, quantity: item.quantity, sku: item.variant.canonicalSku },
        sizes.get(item.variantId),
      ),
    );
    return {
      ...toSummary(row),
      lines,
      canAddToCart: lines.some((line) => line.state === 'can_buy'),
      maxLines: PURCHASE_LIST_MAX_LINES,
    };
  }

  /** The lines of a list of the account's own, for putting them into the cart. */
  async linesForCart(userId: string, id: string): Promise<ListLineForCart[]> {
    const row = await this.prisma.purchaseList.findFirst({
      where: { id, userId },
      select: WITH_LINES,
    });
    if (row === null) throw NO_LIST;
    const sizes = await this.sizes(row.items.map((item) => item.variantId));
    return row.items.map((item) => ({
      sku: item.variant.canonicalSku,
      quantity: item.quantity,
      size: sizes.get(item.variantId),
    }));
  }

  /** Makes an empty list. It records the business its owner belongs to now, if any. */
  async create(userId: string, body: PurchaseListCreate): Promise<PurchaseList> {
    try {
      const id = await this.prisma.$transaction(async (transaction) => {
        await lockSavedThingsOf(transaction, userId);
        const lists = await transaction.purchaseList.count({ where: { userId } });
        if (lists >= PURCHASE_LIST_MAX_LISTS) {
          throw new AppException('CONFLICT', {
            detail: `An account keeps at most ${PURCHASE_LIST_MAX_LISTS} purchase lists. Delete one to make another.`,
          });
        }
        await this.refuseTakenName(transaction, userId, body.name);
        const standing = await this.business.buyerStanding(userId, transaction);
        const row = await transaction.purchaseList.create({
          data: { userId, name: body.name, businessId: standing.business?.id ?? null },
          select: { id: true },
        });
        return row.id;
      });
      return await this.get(userId, id);
    } catch (error) {
      if (isUniqueViolation(error)) throw NAME_TAKEN;
      throw error;
    }
  }

  async rename(userId: string, id: string, body: PurchaseListRename): Promise<PurchaseList> {
    try {
      await this.prisma.$transaction(async (transaction) => {
        await lockSavedThingsOf(transaction, userId);
        await this.locked(transaction, userId, id);
        await this.refuseTakenName(transaction, userId, body.name, id);
        await transaction.purchaseList.update({ where: { id }, data: { name: body.name } });
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw NAME_TAKEN;
      throw error;
    }
    return this.get(userId, id);
  }

  /** Deletes a list of the account's own with its lines. */
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.purchaseList.deleteMany({ where: { id, userId } });
    if (count === 0) throw NO_LIST;
  }

  /**
   * Puts a size on a list, or adds to the line the list already has of it. The size must be
   * one a cart would take: on sale to the public now, at a price, in a quantity it is sold
   * in. Stock is not looked at: a list is kept for later, and the store says what it can
   * supply when the list is read and when it goes into the cart.
   */
  async addLine(userId: string, id: string, body: PurchaseListLineAdd): Promise<PurchaseList> {
    await this.prisma.$transaction(async (transaction) => {
      await this.locked(transaction, userId, id);
      const size = await transaction.variant.findFirst(sizeOnSaleByCode(body.sku));
      const offer = offerOf(size ?? undefined);
      if (size === null || offer === undefined) {
        throw fieldProblem('sku', 'NOT_FOUND', 'There is no such size in the store.');
      }
      if (offer.saleMode !== 'buy') {
        throw fieldProblem(
          'sku',
          'QUOTE_ONLY',
          'This size is sold on quotation only, so it cannot be put on a purchase list.',
        );
      }
      const existing = await transaction.purchaseListItem.findUnique({
        where: { listId_variantId: { listId: id, variantId: size.id } },
        select: { id: true, quantity: true },
      });
      if (existing === null) {
        const lines = await transaction.purchaseListItem.count({ where: { listId: id } });
        if (lines >= PURCHASE_LIST_MAX_LINES) {
          throw new AppException('CONFLICT', {
            detail: `A purchase list holds at most ${PURCHASE_LIST_MAX_LINES} different sizes. Remove one to add another.`,
          });
        }
      }
      const quantity = (existing?.quantity ?? 0) + body.quantity;
      this.checkQuantity(quantity, offer, existing !== null);
      if (existing === null) {
        await transaction.purchaseListItem.create({
          data: { listId: id, variantId: size.id, quantity },
        });
      } else {
        await transaction.purchaseListItem.update({
          where: { id: existing.id },
          data: { quantity },
        });
      }
      await this.touch(transaction, id);
    });
    return this.get(userId, id);
  }

  /** Sets the quantity of one line. */
  async updateLine(
    userId: string,
    id: string,
    itemId: string,
    body: PurchaseListLineUpdate,
  ): Promise<PurchaseList> {
    await this.prisma.$transaction(async (transaction) => {
      await this.locked(transaction, userId, id);
      const line = await transaction.purchaseListItem.findFirst({
        where: { id: itemId, listId: id },
        select: { id: true, variantId: true },
      });
      if (line === null) throw NO_LINE;
      // The size's rule is checked while the size is sold. A line whose size is no longer
      // sold has no rule to break: it says "no longer sold" whatever its quantity.
      const [size] = await transaction.variant.findMany(sizesOnSale([line.variantId]));
      const offer = offerOf(size);
      if (offer !== undefined && offer.saleMode === 'buy') {
        this.checkQuantity(body.quantity, offer, false);
      }
      await transaction.purchaseListItem.update({
        where: { id: line.id },
        data: { quantity: body.quantity },
      });
      await this.touch(transaction, id);
    });
    return this.get(userId, id);
  }

  async removeLine(userId: string, id: string, itemId: string): Promise<PurchaseList> {
    await this.prisma.$transaction(async (transaction) => {
      await this.locked(transaction, userId, id);
      const { count } = await transaction.purchaseListItem.deleteMany({
        where: { id: itemId, listId: id },
      });
      if (count === 0) throw NO_LINE;
      await this.touch(transaction, id);
    });
    return this.get(userId, id);
  }

  /** The sizes among `variantIds` that are on sale now, by id. */
  private async sizes(variantIds: readonly string[]): Promise<Map<string, SizeOnSale>> {
    if (variantIds.length === 0) return new Map();
    const rows = await this.prisma.variant.findMany(sizesOnSale(variantIds));
    return new Map(rows.map((row) => [row.id, row]));
  }

  private checkQuantity(
    quantity: number,
    offer: { minQty: number; qtyStep: number },
    addingToLine: boolean,
  ): void {
    const rule = { minQuantity: offer.minQty, quantityStep: offer.qtyStep };
    const problem = quantityProblem(quantity, rule);
    if (problem === null) return;
    const already = addingToLine ? ' The list already holds some of this size.' : '';
    throw fieldProblem('quantity', problem, `${quantityRuleSentence(problem, rule)}${already}`);
  }

  /**
   * Locks a list of the account's own, so that two changes to it run one after the other.
   * The owner's id is in the query: another account's list is "not found".
   */
  private async locked(transaction: Db, userId: string, id: string): Promise<void> {
    const rows = await transaction.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "purchase_lists"
      WHERE "id" = ${id}::uuid AND "user_id" = ${userId}::uuid
      FOR UPDATE`;
    if (rows.length === 0) throw NO_LIST;
  }

  private async refuseTakenName(
    transaction: Db,
    userId: string,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    // Compared as the unique index compares: whatever the capitals, and nothing else.
    const taken = await transaction.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "purchase_lists"
      WHERE "user_id" = ${userId}::uuid AND lower("name") = lower(${name})`;
    if (taken.some((row) => row.id !== exceptId)) throw NAME_TAKEN;
  }

  /** A change to a list's lines is a change to the list: it moves to the top of the lists. */
  private async touch(transaction: Db, id: string): Promise<void> {
    await transaction.purchaseList.update({ where: { id }, data: { updatedAt: new Date() } });
  }
}
