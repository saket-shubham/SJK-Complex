import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  QUOTE_READ_ROLES,
  QUOTE_WRITE_ROLES,
  adminQuoteListQuerySchema,
  adminQuotePageSchema,
  adminQuoteSchema,
  idParamSchema,
  quoteCloseSchema,
  quoteDraftSchema,
  quotePublishSchema,
  quoteReviewHandledSchema,
  type AdminQuote,
  type AdminQuoteListQuery,
  type AdminQuotePage,
  type QuoteClose,
  type QuoteDraft,
  type QuotePublish,
  type QuoteReviewHandled,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { QuotesAdminService, type QuoteStaffActor } from './quotes-admin.service.js';

const actorOf = (principal: Principal, request: Request): QuoteStaffActor => ({
  actorId: principal.userId,
  requestId: requestIdOf(request),
});

/**
 * Quotations for staff. Sales staff and administrators write, publish and close them;
 * order and support staff read. Staff type the price of one pack and the delivery charge,
 * and the server works out every total. A published revision cannot be changed. Every
 * change writes an audit entry.
 */
@ApiTags('Staff: quotations')
@ApiProblemResponse()
@Controller('admin')
export class QuotesAdminController {
  constructor(private readonly quotes: QuotesAdminService) {}

  @Get('quotes')
  @RequireStaff(...QUOTE_READ_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Quotations',
    description:
      'Lists of quotations that wait for staff come with the one that has waited longest ' +
      'first; every other list newest first.',
  })
  @ApiOkResponse({ description: 'One page of quotations.', standardSchema: adminQuotePageSchema })
  list(
    @Query({ schema: adminQuoteListQuerySchema }) query: AdminQuoteListQuery,
  ): Promise<AdminQuotePage> {
    return this.quotes.list(query);
  }

  @Get('quotes/:id')
  @RequireStaff(...QUOTE_READ_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'One quotation',
    description:
      'The request, every revision with the draft, the history, and for each size what one ' +
      'pack costs now and whether it can be had. No supplier’s cost is part of it.',
  })
  @ApiParam({ name: 'id', description: 'The quotation.' })
  @ApiOkResponse({ description: 'The quotation.', standardSchema: adminQuoteSchema })
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminQuote> {
    return this.quotes.get(id);
  }

  @Put('quotes/:id/draft')
  @RequireStaff(...QUOTE_WRITE_ROLES)
  @ApiOperation({
    summary: 'Write the draft of the next revision',
    description:
      'Replaces the draft that was there. The request names the price of one pack, in whole ' +
      'paise above zero, and the delivery charge; line totals and the total are worked out ' +
      'by the server. Nothing reaches the buyer until the draft is published.',
  })
  @ApiParam({ name: 'id', description: 'The quotation.' })
  @ApiOkResponse({ description: 'The quotation.', standardSchema: adminQuoteSchema })
  saveDraft(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: quoteDraftSchema }) body: QuoteDraft,
    @Req() request: Request,
  ): Promise<AdminQuote> {
    return this.quotes.saveDraft(actorOf(principal, request), id, body);
  }

  @Post('quotes/:id/publish')
  @RequireStaff(...QUOTE_WRITE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Publish the draft',
    description:
      'Send the number of the draft and its `updatedAt` as you were shown it; 409 if it was ' +
      'changed in between. The revision before it is replaced, the quotation becomes ' +
      '"quoted" and the buyer is told. A published revision cannot be changed.',
  })
  @ApiParam({ name: 'id', description: 'The quotation.' })
  @ApiOkResponse({ description: 'The quotation.', standardSchema: adminQuoteSchema })
  publish(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: quotePublishSchema }) body: QuotePublish,
    @Req() request: Request,
  ): Promise<AdminQuote> {
    return this.quotes.publish(actorOf(principal, request), id, body);
  }

  @Post('quotes/:id/close')
  @RequireStaff(...QUOTE_WRITE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Close a request that is still open',
    description: 'Takes a reason, which is sent to the buyer.',
  })
  @ApiParam({ name: 'id', description: 'The quotation.' })
  @ApiOkResponse({ description: 'The quotation.', standardSchema: adminQuoteSchema })
  close(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: quoteCloseSchema }) body: QuoteClose,
    @Req() request: Request,
  ): Promise<AdminQuote> {
    return this.quotes.close(actorOf(principal, request), id, body);
  }

  @Post('quotes/:id/review-handled')
  @RequireStaff(...QUOTE_WRITE_ROLES)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Record that an acceptance without an order was followed up',
    description: 'Takes a note, which is for staff and is not shown to the buyer.',
  })
  @ApiParam({ name: 'id', description: 'The quotation.' })
  @ApiOkResponse({ description: 'The quotation.', standardSchema: adminQuoteSchema })
  reviewHandled(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: quoteReviewHandledSchema }) body: QuoteReviewHandled,
    @Req() request: Request,
  ): Promise<AdminQuote> {
    return this.quotes.reviewHandled(actorOf(principal, request), id, body);
  }
}
