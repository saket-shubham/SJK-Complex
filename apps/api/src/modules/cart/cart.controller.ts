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
  Req,
  Res,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  CART_COOKIE_NAMES,
  basketDeliverySchema,
  cartCountSchema,
  cartDeliveryQuerySchema,
  cartItemAddSchema,
  cartItemUpdateSchema,
  cartMergeResponseSchema,
  cartSchema,
  idParamSchema,
  type BasketDelivery,
  type Cart,
  type CartCount,
  type CartDeliveryQuery,
  type CartItemAdd,
  type CartItemUpdate,
  type CartMergeResponse,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import {
  CurrentUser,
  OptionalUser,
  Public,
  RequireUser,
  type Principal,
} from '../../platform/http/access.js';
import { clearCookie, readCookie, setCookie } from '../../platform/http/cookies.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { CartService, type CartCaller } from './cart.service.js';

/**
 * The caller's own cart. Which cart that is comes from the session, or for a visitor from
 * a cookie that scripts cannot read; no request names a cart, so none can reach another's.
 *
 * Every price in an answer is worked out by the server for that answer. A request carries
 * a product code and a quantity and nothing else: there is no field for a price.
 */
@ApiTags('Cart')
@ApiProblemResponse()
@Public()
@Controller('cart')
export class CartController {
  constructor(
    private readonly carts: CartService,
    private readonly config: AppConfig,
  ) {}

  private get cookieName(): string {
    return this.config.auth.secureCookies ? CART_COOKIE_NAMES.https : CART_COOKIE_NAMES.http;
  }

  private caller(principal: Principal | undefined, request: Request): CartCaller {
    return {
      // A session that still owes its sign-in code is not signed in yet.
      userId: principal === undefined || principal.mfaPending ? undefined : principal.userId,
      guestToken: readCookie(request, this.cookieName),
    };
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Your cart',
    description:
      'The lines with their prices as they are now. A line whose size is no longer sold, ' +
      'whose quantity the size is no longer sold in, or that the store cannot supply now ' +
      'carries an `issue`; a line whose price is not what you were last shown carries ' +
      '`priceWas`. No answer says how many packs the store has. Reading changes nothing.',
  })
  @ApiOkResponse({ description: 'The cart. Empty when there is none.', standardSchema: cartSchema })
  read(@OptionalUser() principal: Principal | undefined, @Req() request: Request): Promise<Cart> {
    return this.carts.read(this.caller(principal, request));
  }

  @Get('count')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'How many lines your cart has' })
  @ApiOkResponse({ description: 'The number of lines.', standardSchema: cartCountSchema })
  async count(
    @OptionalUser() principal: Principal | undefined,
    @Req() request: Request,
  ): Promise<CartCount> {
    return { lines: await this.carts.count(this.caller(principal, request)) };
  }

  @Get('delivery')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'What delivering your cart to a PIN code would cost',
    description:
      'Compares the whole cart (the weight of all its packs, and its longest pack) with ' +
      'each delivery method the store offers for the PIN code’s area, and gives the charge ' +
      'that applies to the cart’s value. A method the cart does not fit, or cannot be shown ' +
      'to fit, is listed and cannot be chosen. Empty `methods` means "not known", never ' +
      '"free". No delivery time is given.',
  })
  @ApiQuery({
    name: 'pincode',
    required: true,
    description: 'A six-digit Indian PIN code.',
    schema: { type: 'string', pattern: '^[1-9][0-9]{5}$' },
  })
  @ApiOkResponse({ description: 'The answer.', standardSchema: basketDeliverySchema })
  delivery(
    @OptionalUser() principal: Principal | undefined,
    @Req() request: Request,
    @Query({ schema: cartDeliveryQuerySchema }) query: CartDeliveryQuery,
  ): Promise<BasketDelivery> {
    return this.carts.deliveryEstimate(this.caller(principal, request), query.pincode);
  }

  @Post('items')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Add packs of a size to your cart',
    description:
      'The quantity is added to what the cart already holds of the size. Refused when the ' +
      'size is not on sale (404), is sold on quotation only or has no stock record (409), ' +
      'when the resulting quantity breaks the size’s minimum or step (422), or when the ' +
      'store could not supply so many now (409 `INSUFFICIENT_STOCK`). A visitor who has ' +
      'no cart gets one, named by a cookie.',
  })
  @ApiOkResponse({ description: 'The cart as it now is.', standardSchema: cartSchema })
  async add(
    @OptionalUser() principal: Principal | undefined,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body({ schema: cartItemAddSchema }) body: CartItemAdd,
  ): Promise<Cart> {
    const { cart, guestToken } = await this.carts.add(this.caller(principal, request), body);
    if (guestToken !== undefined) {
      setCookie(response, this.cookieName, guestToken, {
        secure: this.config.auth.secureCookies,
        maxAgeSeconds: this.config.cart.guestDays * 86_400,
      });
    }
    return cart;
  }

  @Patch('items/:id')
  @ApiOperation({
    summary: 'Change the quantity of a line',
    description: 'Checked as when adding. A line of another cart is "not found".',
  })
  @ApiParam({ name: 'id', description: 'The line.' })
  @ApiOkResponse({ description: 'The cart as it now is.', standardSchema: cartSchema })
  update(
    @OptionalUser() principal: Principal | undefined,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: cartItemUpdateSchema }) body: CartItemUpdate,
  ): Promise<Cart> {
    return this.carts.update(this.caller(principal, request), id, body);
  }

  @Delete('items/:id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove a line', description: 'A line of another cart is "not found".' })
  @ApiParam({ name: 'id', description: 'The line.' })
  @ApiOkResponse({ description: 'The cart as it now is.', standardSchema: cartSchema })
  remove(
    @OptionalUser() principal: Principal | undefined,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<Cart> {
    return this.carts.remove(this.caller(principal, request), id);
  }

  @Post('prices-seen')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Say that you have seen the prices as they are now',
    description:
      'Clears `priceWas` from the lines. It changes no price: lines are always charged at ' +
      'the price the server works out.',
  })
  @ApiOkResponse({ description: 'The cart as it now is.', standardSchema: cartSchema })
  pricesSeen(
    @OptionalUser() principal: Principal | undefined,
    @Req() request: Request,
  ): Promise<Cart> {
    return this.carts.acknowledgePrices(this.caller(principal, request));
  }

  @Post('merge')
  @HttpCode(200)
  @RequireUser()
  @ApiOperation({
    summary: 'Add the cart from before you signed in to your account’s cart',
    description:
      'A size both carts hold keeps the larger quantity. Lines that would take the ' +
      'account’s cart past its limit are left out and counted in `skipped`. The earlier ' +
      'cart is then closed, so calling this again adds nothing.',
  })
  @ApiOkResponse({ description: 'What was done.', standardSchema: cartMergeResponseSchema })
  async merge(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<CartMergeResponse> {
    const guestToken = readCookie(request, this.cookieName);
    const result = await this.carts.merge(principal.userId, guestToken);
    if (guestToken !== undefined) {
      clearCookie(response, this.cookieName, { secure: this.config.auth.secureCookies });
    }
    return result;
  }
}
