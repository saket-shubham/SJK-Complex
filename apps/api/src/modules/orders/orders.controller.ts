import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  IDEMPOTENCY_HEADER,
  idParamSchema,
  idempotencyKeySchema,
  orderCreateSchema,
  orderListQuerySchema,
  orderPageSchema,
  orderSchema,
  orderSummaryDocumentSchema,
  paymentStartSchema,
  returnListQuerySchema,
  returnPageSchema,
  returnRequestSchema,
  returnSchema,
  type Order,
  type OrderCreate,
  type OrderListQuery,
  type OrderPage,
  type OrderSummaryDocument,
  type PaymentStart,
  type Return,
  type ReturnListQuery,
  type ReturnPage,
  type ReturnRequest,
} from '@app/contracts';
import { AppException } from '../../platform/errors/app-exception.js';
import { CurrentUser, RequireUser, type Principal } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { OrdersService } from './orders.service.js';
import { ReturnsService } from './returns.service.js';

/** The response header that says an attempt had already placed its order. */
export const REPLAYED_HEADER = 'Idempotent-Replayed';

/**
 * The signed-in buyer's orders. An order of another account is "not found".
 *
 * An order is placed waiting for payment. Nothing here can say that it was paid: the buyer
 * is sent to the payment provider, and the provider tells the server what happened, in a
 * signed message (`POST /webhooks/payments/:provider`). No request of a browser carries
 * an amount or a state.
 */
@ApiTags('Orders')
@ApiProblemResponse()
@RequireUser()
@Controller()
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly returns: ReturnsService,
  ) {}

  @Post('orders')
  @ApiOperation({
    summary: 'Place the order you were shown',
    description:
      'Send the `pricingHash` of `GET /checkout` and an `Idempotency-Key` header that you ' +
      'made up for this attempt. The server works the order out again. If it is no longer ' +
      'the order that hash names (a price, the stock, the address or a charge changed) ' +
      'nothing is placed and the answer is 409 `CHECKOUT_CHANGED`: read the checkout again, ' +
      'show it, and ask the buyer to confirm. 409 `CHECKOUT_NOT_READY` lists what stands in ' +
      'the way; 409 `INSUFFICIENT_STOCK` names the product codes that could not be held; ' +
      '409 `ORDER_OPEN` means another order of yours is waiting for payment. The same key ' +
      'sent again answers with the order the first attempt placed. The order is placed ' +
      'waiting for payment, with its stock held until `expiresAt`.',
  })
  @ApiHeader({
    name: IDEMPOTENCY_HEADER,
    required: true,
    description: 'A key made up for this attempt: 16 to 64 letters, digits, hyphens, underscores.',
  })
  @ApiCreatedResponse({ description: 'The order.', standardSchema: orderSchema })
  async place(
    @CurrentUser() principal: Principal,
    @Headers(IDEMPOTENCY_HEADER.toLowerCase()) header: string | undefined,
    @Body({ schema: orderCreateSchema }) body: OrderCreate,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Order> {
    const key = idempotencyKeySchema.safeParse(header);
    if (!key.success) {
      throw new AppException('VALIDATION_FAILED', {
        errors: [
          {
            path: IDEMPOTENCY_HEADER,
            code: header === undefined ? 'REQUIRED' : 'INVALID',
            message: `The ${IDEMPOTENCY_HEADER} header must be 16 to 64 letters, digits, hyphens or underscores.`,
          },
        ],
      });
    }
    const { order, replayed } = await this.orders.place(principal.userId, key.data, body);
    if (replayed) response.setHeader(REPLAYED_HEADER, 'true');
    return order;
  }

  @Get('me/orders')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Your orders, newest first' })
  @ApiOkResponse({ description: 'One page of your orders.', standardSchema: orderPageSchema })
  list(
    @CurrentUser() principal: Principal,
    @Query({ schema: orderListQuerySchema }) query: OrderListQuery,
  ): Promise<OrderPage> {
    return this.orders.list(principal.userId, query);
  }

  @Get('me/orders/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'One of your orders',
    description:
      'The order as it was placed: its lines, prices and addresses do not change when the ' +
      'catalogue or your address book does. An order whose wait for payment is over reads ' +
      'as lapsed. `payment` says where paying for it stands; it reads `paid` only once the ' +
      'payment provider has told the server so.',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'The order.', standardSchema: orderSchema })
  get(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<Order> {
    return this.orders.get(principal.userId, id);
  }

  @Post('me/orders/:id/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cancel an order',
    description:
      'For an order that waits for payment, or one that was paid for and that nobody has ' +
      'begun to pack; the latter is refunded in full. Gives the order’s stock back. ' +
      'Cancelling an order that is already cancelled answers the same again; one that has ' +
      'lapsed, is being packed or was sent is refused (409).',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'The order as it now is.', standardSchema: orderSchema })
  cancel(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<Order> {
    return this.orders.cancel(principal.userId, id);
  }

  @Post('me/orders/:id/payment')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Begin to pay for an order',
    description:
      'Takes no body: the amount is the order’s own total. Answers with the payment ' +
      'provider’s page to send the buyer to; asked again, with the same page. 409 for an ' +
      'order that no longer waits for payment; 503 `PAYMENT_UNAVAILABLE` where no ' +
      'provider is set up. The order becomes paid only when the provider tells the server.',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'Where to send the buyer.', standardSchema: paymentStartSchema })
  pay(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<PaymentStart> {
    return this.orders.startPayment(principal.userId, id);
  }

  @Get('me/orders/:id/summary')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'The order summary of a paid order',
    description:
      'The document written once when the order was paid for. It is a copy of the order ' +
      'and is not a tax invoice. 404 for an order that was never paid for.',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'The summary.', standardSchema: orderSummaryDocumentSchema })
  summary(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<OrderSummaryDocument> {
    return this.orders.summary(principal.userId, id);
  }

  @Post('me/orders/:id/returns')
  @ApiOperation({
    summary: 'Ask to return lines of a delivered order',
    description:
      'Names lines by their number and how many packs of each; never an amount. 409 for ' +
      'an order that was not delivered or whose time for returns is over; 422 for a line ' +
      'the order does not have or more packs than can still be returned.',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiCreatedResponse({ description: 'The return.', standardSchema: returnSchema })
  requestReturn(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: returnRequestSchema }) body: ReturnRequest,
  ): Promise<Return> {
    return this.returns.request(principal.userId, id, body);
  }

  @Get('me/returns')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Your returns, newest first' })
  @ApiOkResponse({ description: 'One page of your returns.', standardSchema: returnPageSchema })
  listReturns(
    @CurrentUser() principal: Principal,
    @Query({ schema: returnListQuerySchema }) query: ReturnListQuery,
  ): Promise<ReturnPage> {
    return this.returns.listOwn(principal.userId, query);
  }

  @Get('me/returns/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One of your returns' })
  @ApiParam({ name: 'id', description: 'The return.' })
  @ApiOkResponse({ description: 'The return.', standardSchema: returnSchema })
  getReturn(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<Return> {
    return this.returns.getOwn(principal.userId, id);
  }
}
