import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  cartAdditionsSchema,
  idParamSchema,
  purchaseListCreateSchema,
  purchaseListLineAddSchema,
  purchaseListLineUpdateSchema,
  purchaseListRenameSchema,
  purchaseListSchema,
  purchaseListsSchema,
  removedSchema,
  wishlistItemSchema,
  wishlistSaveSchema,
  wishlistSchema,
  wishlistStateQuerySchema,
  wishlistStateSchema,
  type CartAdditions,
  type PurchaseList,
  type PurchaseListCreate,
  type PurchaseListLineAdd,
  type PurchaseListLineUpdate,
  type PurchaseListRename,
  type PurchaseLists,
  type Removed,
  type Wishlist,
  type WishlistItem,
  type WishlistSave,
  type WishlistState,
  type WishlistStateQuery,
} from '@app/contracts';
import { CurrentUser, RequireUser, type Principal } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { CartAdditionsService } from './cart-additions.service.js';
import { PurchaseListsService } from './purchase-lists.service.js';
import { WishlistService } from './wishlist.service.js';

const NOTHING_ORDERED =
  'Each line goes through the cart’s own rules, on top of what the cart already holds, and ' +
  'the answer says of every line whether it was added and, if not, why. No order is placed, ' +
  'no stock is held and nothing is charged: the buyer goes on from the cart.';

/**
 * The signed-in account's wish list. An entry of another account is "not found".
 *
 * An entry is a product and, at most, one of its sizes. What is shown of it is the
 * product's card as the store shows it now; a product that is no longer sold is not
 * described, and its entry says only that.
 */
@ApiTags('Wish list')
@ApiProblemResponse()
@RequireUser()
@Controller('me/wishlist')
export class WishlistController {
  constructor(private readonly wishlist: WishlistService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The products you saved, the newest first' })
  @ApiOkResponse({ description: 'The wish list.', standardSchema: wishlistSchema })
  list(@CurrentUser() principal: Principal): Promise<Wishlist> {
    return this.wishlist.list(principal.userId);
  }

  @Get('saved')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Which of these products you have saved',
    description:
      'For a page that is about to show products: send their slugs and get back the ones ' +
      'that are on your wish list, each with the reference to remove it by.',
  })
  @ApiQuery({
    name: 'slug',
    required: true,
    isArray: true,
    type: String,
    description: 'A product, by the slug of its page. Given once for each product.',
  })
  @ApiOkResponse({ description: 'The saved ones.', standardSchema: wishlistStateSchema })
  saved(
    @CurrentUser() principal: Principal,
    @Query({ schema: wishlistStateQuerySchema }) query: WishlistStateQuery,
  ): Promise<WishlistState> {
    return this.wishlist.state(principal.userId, query.slug);
  }

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Save a product',
    description:
      'By the slug of its page and, if you like, the product code of one of its sizes. ' +
      'Saving a product that is saved already changes nothing, except that a size named ' +
      'with it becomes the entry’s size.',
  })
  @ApiOkResponse({ description: 'The entry.', standardSchema: wishlistItemSchema })
  save(
    @CurrentUser() principal: Principal,
    @Body({ schema: wishlistSaveSchema }) body: WishlistSave,
  ): Promise<WishlistItem> {
    return this.wishlist.save(principal.userId, body);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove an entry from your wish list' })
  @ApiParam({ name: 'id', description: 'The entry.' })
  @ApiOkResponse({ description: 'The entry is gone.', standardSchema: removedSchema })
  async remove(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<Removed> {
    await this.wishlist.remove(principal.userId, id);
    return { removed: true };
  }
}

/**
 * The signed-in account's purchase lists: named lists of sizes and quantities to order from
 * again. A list or a line of another account is "not found".
 *
 * A list holds no price and no total. Each answer says what the catalogue says of every
 * size at that moment, and whether it could be ordered. No request names an amount.
 */
@ApiTags('Purchase lists')
@ApiProblemResponse()
@RequireUser()
@Controller('me/purchase-lists')
export class PurchaseListsController {
  constructor(
    private readonly lists: PurchaseListsService,
    private readonly additions: CartAdditionsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Your purchase lists, the one changed last first' })
  @ApiOkResponse({ description: 'The lists.', standardSchema: purchaseListsSchema })
  list(@CurrentUser() principal: Principal): Promise<PurchaseLists> {
    return this.lists.list(principal.userId);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Make a purchase list' })
  @ApiCreatedResponse({ description: 'The new, empty list.', standardSchema: purchaseListSchema })
  create(
    @CurrentUser() principal: Principal,
    @Body({ schema: purchaseListCreateSchema }) body: PurchaseListCreate,
  ): Promise<PurchaseList> {
    return this.lists.create(principal.userId, body);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'One purchase list',
    description:
      'Each line with the product, the size and the ordinary price of one pack as they ' +
      'are now, and whether the line could be ordered now. A size that is no longer sold ' +
      'says so and shows its code alone. No total is worked out.',
  })
  @ApiParam({ name: 'id', description: 'The list.' })
  @ApiOkResponse({ description: 'The list.', standardSchema: purchaseListSchema })
  get(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<PurchaseList> {
    return this.lists.get(principal.userId, id);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Rename a purchase list' })
  @ApiParam({ name: 'id', description: 'The list.' })
  @ApiOkResponse({ description: 'The list as it now is.', standardSchema: purchaseListSchema })
  rename(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: purchaseListRenameSchema }) body: PurchaseListRename,
  ): Promise<PurchaseList> {
    return this.lists.rename(principal.userId, id, body);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a purchase list with its lines' })
  @ApiParam({ name: 'id', description: 'The list.' })
  @ApiOkResponse({ description: 'The list is gone.', standardSchema: removedSchema })
  async remove(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<Removed> {
    await this.lists.remove(principal.userId, id);
    return { removed: true };
  }

  @Post(':id/items')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Put a size on a purchase list',
    description:
      'By its product code and a number of packs, which is added to what the list already ' +
      'holds of the size. The size must be on sale at a price, and the quantity one it is ' +
      'sold in. Stock is not checked here.',
  })
  @ApiParam({ name: 'id', description: 'The list.' })
  @ApiOkResponse({ description: 'The list as it now is.', standardSchema: purchaseListSchema })
  addLine(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: purchaseListLineAddSchema }) body: PurchaseListLineAdd,
  ): Promise<PurchaseList> {
    return this.lists.addLine(principal.userId, id, body);
  }

  @Patch(':id/items/:itemId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Change the quantity of a line' })
  @ApiParam({ name: 'id', description: 'The list.' })
  @ApiParam({ name: 'itemId', description: 'The line.' })
  @ApiOkResponse({ description: 'The list as it now is.', standardSchema: purchaseListSchema })
  updateLine(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('itemId', { schema: idParamSchema }) itemId: string,
    @Body({ schema: purchaseListLineUpdateSchema }) body: PurchaseListLineUpdate,
  ): Promise<PurchaseList> {
    return this.lists.updateLine(principal.userId, id, itemId, body);
  }

  @Delete(':id/items/:itemId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Take a line off a purchase list' })
  @ApiParam({ name: 'id', description: 'The list.' })
  @ApiParam({ name: 'itemId', description: 'The line.' })
  @ApiOkResponse({ description: 'The list as it now is.', standardSchema: purchaseListSchema })
  removeLine(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('itemId', { schema: idParamSchema }) itemId: string,
  ): Promise<PurchaseList> {
    return this.lists.removeLine(principal.userId, id, itemId);
  }

  @Post(':id/add-to-cart')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Put the lines of a purchase list into your cart',
    description: NOTHING_ORDERED,
  })
  @ApiParam({ name: 'id', description: 'The list.' })
  @ApiOkResponse({
    description: 'What happened to each line.',
    standardSchema: cartAdditionsSchema,
  })
  addToCart(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<CartAdditions> {
    return this.additions.addList(principal.userId, id);
  }
}

/**
 * "Order again": the lines of one of the buyer's earlier orders, put into their cart at
 * today's prices. It is a way of filling a cart and nothing more.
 */
@ApiTags('Orders')
@ApiProblemResponse()
@RequireUser()
@Controller('me/orders')
export class ReorderController {
  constructor(private readonly additions: CartAdditionsService) {}

  @Post(':id/reorder')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Put the lines of an earlier order into your cart',
    description:
      'The codes and quantities are the order’s own copies; the prices are the cart’s, ' +
      `today. An order of another account is "not found". ${NOTHING_ORDERED}`,
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({
    description: 'What happened to each line.',
    standardSchema: cartAdditionsSchema,
  })
  reorder(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<CartAdditions> {
    return this.additions.reorder(principal.userId, id);
  }
}
