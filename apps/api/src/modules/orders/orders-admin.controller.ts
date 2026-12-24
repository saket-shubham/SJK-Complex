import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ORDER_READ_ROLES,
  ORDER_WRITE_ROLES,
  RETURN_DECIDE_ROLES,
  acceptReturnRequestSchema,
  adminOrderListQuerySchema,
  adminOrderPageSchema,
  adminOrderSchema,
  adminReturnListQuerySchema,
  adminReturnPageSchema,
  adminReturnSchema,
  adminShipmentListQuerySchema,
  adminShipmentPageSchema,
  cancelOrderRequestSchema,
  handOverRequestSchema,
  idParamSchema,
  recordTrackingRequestSchema,
  resolveShipmentRequestSchema,
  refundPaymentRequestSchema,
  rejectReturnRequestSchema,
  type AcceptReturnRequest,
  type AdminOrder,
  type AdminOrderListQuery,
  type AdminOrderPage,
  type AdminReturn,
  type AdminReturnListQuery,
  type AdminReturnPage,
  type AdminShipmentListQuery,
  type AdminShipmentPage,
  type CancelOrderRequest,
  type HandOverRequest,
  type RecordTrackingRequest,
  type RefundPaymentRequest,
  type RejectReturnRequest,
  type ResolveShipmentRequest,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import type { StaffActor } from './order-transitions.js';
import { OrdersAdminService } from './orders-admin.service.js';
import { ReturnsService } from './returns.service.js';

const actorOf = (principal: Principal, request: Request): StaffActor => ({
  actorId: principal.userId,
  requestId: requestIdOf(request),
});

/**
 * Orders, shipments, returns and refunds for staff. Order staff and administrators move
 * an order on; support staff read, and may accept or refuse a return. No request here
 * names an amount or a state: each names a step, and the server decides whether the order
 * can take it. Every step writes an audit entry.
 */
@ApiTags('Staff: orders')
@ApiProblemResponse()
@Controller('admin')
export class OrdersAdminController {
  constructor(
    private readonly orders: OrdersAdminService,
    private readonly returns: ReturnsService,
  ) {}

  @Get('orders')
  @RequireStaff(...ORDER_READ_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Orders, newest first' })
  @ApiOkResponse({ description: 'One page of orders.', standardSchema: adminOrderPageSchema })
  list(
    @Query({ schema: adminOrderListQuerySchema }) query: AdminOrderListQuery,
  ): Promise<AdminOrderPage> {
    return this.orders.list(query);
  }

  @Get('orders/:id')
  @RequireStaff(...ORDER_READ_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One order with its payments, refunds and history' })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'The order.', standardSchema: adminOrderSchema })
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminOrder> {
    return this.orders.get(id);
  }

  @Post('orders/:id/start-packing')
  @RequireStaff(...ORDER_WRITE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Begin to pack a paid order',
    description: 'From "paid, to be packed" only (409 otherwise). The buyer can no longer cancel.',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'The order as it now is.', standardSchema: adminOrderSchema })
  startPacking(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<AdminOrder> {
    return this.orders.startPacking(id, actorOf(principal, request));
  }

  @Post('orders/:id/ship')
  @RequireStaff(...ORDER_WRITE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Record that an order was handed to the carrier',
    description:
      'From "being packed" only (409 otherwise). The goods leave the stock now, and the ' +
      'buyer is told by email. The carrier adapter books the consignment: where staff ' +
      'enter the carrier by hand its name is required (422 on "carrier"); the carrier ' +
      'simulator makes up a reference, marked as demo, and ignores what is sent.',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'The order as it now is.', standardSchema: adminOrderSchema })
  ship(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: handOverRequestSchema }) body: HandOverRequest,
  ): Promise<AdminOrder> {
    return this.orders.ship(id, body, actorOf(principal, request));
  }

  @Post('orders/:id/tracking')
  @RequireStaff(...ORDER_WRITE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Record what happened to an order’s shipment',
    description:
      'Names an event, never a state or a time. Only for an order that is on its way, and ' +
      'only forwards (409 otherwise). "delivered" is the same step as marking the order ' +
      'as delivered. "exception" takes a reason and puts the shipment under review. With ' +
      'the carrier simulator the event is marked as demo.',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'The order as it now is.', standardSchema: adminOrderSchema })
  recordTracking(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: recordTrackingRequestSchema }) body: RecordTrackingRequest,
  ): Promise<AdminOrder> {
    return this.orders.recordTracking(id, body, actorOf(principal, request));
  }

  @Post('orders/:id/tracking/resolve')
  @RequireStaff(...ORDER_WRITE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Decide about a shipment the carrier reported a problem with',
    description:
      'Only while the shipment is under review (409 otherwise). "send_again" books a new ' +
      'consignment. "cancel_and_refund" gives the shipment up: the order is cancelled and ' +
      'what was paid is refunded in full; the request names no amount, and the goods are ' +
      'not put back into stock by this step.',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'The order as it now is.', standardSchema: adminOrderSchema })
  resolveShipment(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: resolveShipmentRequestSchema }) body: ResolveShipmentRequest,
  ): Promise<AdminOrder> {
    return this.orders.resolveShipment(id, body, actorOf(principal, request));
  }

  @Post('orders/:id/deliver')
  @RequireStaff(...ORDER_WRITE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Record that an order was delivered',
    description: 'From "sent" only (409 otherwise). The time for a return begins.',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'The order as it now is.', standardSchema: adminOrderSchema })
  deliver(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<AdminOrder> {
    return this.orders.deliver(id, actorOf(principal, request));
  }

  @Post('orders/:id/cancel')
  @RequireStaff(...ORDER_WRITE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cancel a paid order that has not been sent',
    description:
      'Takes a reason. Gives the goods back to stock and refunds what was paid in full; ' +
      'the request names no amount. 409 for an order that was sent, or never paid for.',
  })
  @ApiParam({ name: 'id', description: 'The order.' })
  @ApiOkResponse({ description: 'The order as it now is.', standardSchema: adminOrderSchema })
  cancel(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: cancelOrderRequestSchema }) body: CancelOrderRequest,
  ): Promise<AdminOrder> {
    return this.orders.cancel(id, body.reason, actorOf(principal, request));
  }

  @Post('payments/:id/refund')
  @RequireStaff(...ORDER_WRITE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Refund a payment that is not paying for anything',
    description:
      'For a payment that was received and could not be used for its order (another ' +
      'amount, too late, a second payment), or one of a cancelled order whose refund ' +
      'failed. Refunds what remains of it: the request names no amount. 409 when nothing ' +
      'remains, or when the payment paid for an order that still stands.',
  })
  @ApiParam({ name: 'id', description: 'The payment.' })
  @ApiOkResponse({ description: 'The payment’s order.', standardSchema: adminOrderSchema })
  refundPayment(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: refundPaymentRequestSchema }) body: RefundPaymentRequest,
  ): Promise<AdminOrder> {
    return this.orders.refundPayment(id, body.reason, actorOf(principal, request));
  }

  @Get('shipments')
  @RequireStaff(...ORDER_READ_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Shipments, the ones that began to be packed first at the top' })
  @ApiOkResponse({ description: 'One page.', standardSchema: adminShipmentPageSchema })
  shipments(
    @Query({ schema: adminShipmentListQuerySchema }) query: AdminShipmentListQuery,
  ): Promise<AdminShipmentPage> {
    return this.orders.shipments(query);
  }

  @Get('returns')
  @RequireStaff(...ORDER_READ_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Returns, the oldest request first' })
  @ApiOkResponse({ description: 'One page.', standardSchema: adminReturnPageSchema })
  listReturns(
    @Query({ schema: adminReturnListQuerySchema }) query: AdminReturnListQuery,
  ): Promise<AdminReturnPage> {
    return this.returns.list(query);
  }

  @Get('returns/:id')
  @RequireStaff(...ORDER_READ_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One return' })
  @ApiParam({ name: 'id', description: 'The return.' })
  @ApiOkResponse({ description: 'The return.', standardSchema: adminReturnSchema })
  getReturn(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminReturn> {
    return this.returns.get(id);
  }

  @Post('returns/:id/accept')
  @RequireStaff(...RETURN_DECIDE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Accept a return',
    description: 'While it waits for a decision (409 otherwise). The buyer is told by email.',
  })
  @ApiParam({ name: 'id', description: 'The return.' })
  @ApiOkResponse({ description: 'The return as it now is.', standardSchema: adminReturnSchema })
  accept(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: acceptReturnRequestSchema }) body: AcceptReturnRequest,
  ): Promise<AdminReturn> {
    return this.returns.accept(id, body.note, actorOf(principal, request));
  }

  @Post('returns/:id/reject')
  @RequireStaff(...RETURN_DECIDE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Refuse a return',
    description: 'Takes a reason, which the buyer is shown. While it waits for a decision.',
  })
  @ApiParam({ name: 'id', description: 'The return.' })
  @ApiOkResponse({ description: 'The return as it now is.', standardSchema: adminReturnSchema })
  reject(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: rejectReturnRequestSchema }) body: RejectReturnRequest,
  ): Promise<AdminReturn> {
    return this.returns.reject(id, body.reason, actorOf(principal, request));
  }

  @Post('returns/:id/receive')
  @RequireStaff(...ORDER_WRITE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Record that returned goods came back',
    description:
      'For an accepted return (409 otherwise). Refunds the value of the goods, as the ' +
      'order priced them, from the order’s payment: the request names no amount, and the ' +
      'refund cannot exceed what was received (409 `REFUND_EXCEEDS_PAYMENT`).',
  })
  @ApiParam({ name: 'id', description: 'The return.' })
  @ApiOkResponse({ description: 'The return as it now is.', standardSchema: adminReturnSchema })
  receive(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<AdminReturn> {
    return this.returns.receive(id, actorOf(principal, request));
  }
}
