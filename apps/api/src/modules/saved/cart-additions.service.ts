import { Injectable } from '@nestjs/common';
import type { CartAdditionLine, CartAdditions } from '@app/contracts';
import { PrismaService } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { CartService } from '../cart/index.js';
import { addedLine, refusalOf, refusedLine, type LineNaming } from './list-lines.js';
import { PurchaseListsService } from './purchase-lists.service.js';

// "Order again" and "add the list to the cart" (FR-20).
//
// Both do one thing: they put product codes and quantities into the buyer's cart, line by
// line, through `CartService.add`, which is the cart's own way of adding a line. So every
// rule of the cart holds (what is on sale, the size's minimum and step, the stock, the size
// of a cart), the cart prices everything at today's prices, and the answer says of each
// line what happened, in the cart's words.
//
// Nothing here places an order, holds stock or starts a payment, and nothing here may: the
// buyer goes on from the cart through the checkout, as for anything else they buy.

@Injectable()
export class CartAdditionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cart: CartService,
    private readonly lists: PurchaseListsService,
  ) {}

  /**
   * Puts the lines of an earlier order of the buyer's into their cart. The order is read
   * with the buyer's id in the query, and its lines are its own copies: what the product
   * is called or costs now is the cart's business, not the order's.
   */
  async reorder(userId: string, orderId: string): Promise<CartAdditions> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, buyerId: userId },
      select: {
        items: {
          orderBy: { lineNo: 'asc' },
          select: { sku: true, title: true, variantName: true, isDemo: true, quantity: true },
        },
      },
    });
    if (order === null) {
      throw new AppException('NOT_FOUND', { detail: 'There is no such order.' });
    }
    return this.addAll(
      userId,
      order.items.map((item) => ({
        sku: item.sku,
        quantity: item.quantity,
        title: item.title,
        variantName: item.variantName,
        demo: item.isDemo,
      })),
    );
  }

  /** Puts the lines of a purchase list of the buyer's into their cart. */
  async addList(userId: string, listId: string): Promise<CartAdditions> {
    const lines = await this.lists.linesForCart(userId, listId);
    return this.addAll(
      userId,
      lines.map((line) => ({
        sku: line.sku,
        quantity: line.quantity,
        // A size that is no longer sold is not described: its line shows the code alone.
        title: line.size?.product.title ?? null,
        variantName: line.size?.name ?? null,
        demo: line.size?.product.isDemo ?? false,
      })),
    );
  }

  /**
   * Adds each line to the cart, one after the other, and reports each. A line the cart
   * refuses does not stop the others: the buyer sees which went in and why the rest did
   * not. An error that is not one of the cart's refusals is not swallowed.
   */
  private async addAll(userId: string, lines: readonly LineNaming[]): Promise<CartAdditions> {
    const caller = { userId, guestToken: undefined };
    const report: CartAdditionLine[] = [];
    let cartLines: number | undefined;
    for (const line of lines) {
      try {
        const { cart } = await this.cart.add(caller, { sku: line.sku, quantity: line.quantity });
        cartLines = cart.lines.length;
        const held = cart.lines.find((cartLine) => cartLine.sku === line.sku);
        report.push(addedLine(line, held?.quantity ?? line.quantity));
      } catch (error) {
        const refusal = refusalOf(error);
        if (refusal === undefined) throw error;
        report.push(refusedLine(line, refusal));
      }
    }
    const added = report.filter((line) => line.added).length;
    return {
      lines: report,
      added,
      notAdded: report.length - added,
      cartLines: cartLines ?? (await this.cart.count(caller)),
    };
  }
}
