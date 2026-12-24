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
import { z } from 'zod';
import {
  IDEMPOTENCY_HEADER,
  businessPricesSchema,
  idParamSchema,
  idempotencyKeySchema,
  quoteAcceptSchema,
  quoteChangeRequestSchema,
  quoteDeclineSchema,
  quoteListQuerySchema,
  quotePageSchema,
  quoteRequestSchema,
  quoteRevisionDocumentSchema,
  quoteRulesSchema,
  quoteSchema,
  slugSchema,
  type BusinessPrices,
  type Quote,
  type QuoteAccept,
  type QuoteChangeRequest,
  type QuoteDecline,
  type QuoteListQuery,
  type QuotePage,
  type QuoteRequest,
  type QuoteRevisionDocument,
  type QuoteRules,
} from '@app/contracts';
import { AppException } from '../../platform/errors/app-exception.js';
import {
  AuthRateLimited,
  CurrentUser,
  OptionalUser,
  Public,
  RequireUser,
  type Principal,
} from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { QuotesService } from './quotes.service.js';

/** The response header that says an attempt had already accepted its quotation. */
export const REPLAYED_HEADER = 'Idempotent-Replayed';

const revisionNoParam = z.coerce.number().int().min(1).max(1_000_000);

/**
 * What anybody may read about quotations: what a request may hold with the terms a
 * quotation would carry, and, for a verified business buyer only, the prices kept for
 * businesses.
 */
@ApiTags('Quotations')
@ApiProblemResponse()
@Controller()
export class QuoteCatalogueController {
  constructor(private readonly quotes: QuotesService) {}

  @Get('quotes/rules')
  @Public()
  @ApiOperation({
    summary: 'What a request for a quotation may hold',
    description:
      'The most lines and packs a request may have, and the terms a quotation would carry. ' +
      'The terms are a draft until the owner approves a wording.',
  })
  @ApiOkResponse({ description: 'The rules.', standardSchema: quoteRulesSchema })
  rules(): QuoteRules {
    return this.quotes.rules();
  }

  @Get('catalogue/products/:slug/business-prices')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'The prices kept for verified businesses, of a product',
    description:
      'The quantity prices of each size that is sold directly, for a signed-in, active ' +
      'member of an approved business. Anybody else is told `audience: "all"` and is sent ' +
      'no price. The server decides who is asking from the session, on every request.',
  })
  @ApiParam({ name: 'slug', description: 'The product as it appears in page addresses.' })
  @ApiOkResponse({ description: 'The prices.', standardSchema: businessPricesSchema })
  businessPrices(
    @Param('slug', { schema: slugSchema }) slug: string,
    @OptionalUser() principal: Principal | undefined,
  ): Promise<BusinessPrices> {
    return this.quotes.businessPrices(slug, principal?.userId);
  }
}

/**
 * The signed-in buyer's quotations. A quotation of another account is "not found".
 *
 * No request here names a price, an amount or a status. Accepting presents the number and
 * the hash of the revision the buyer was shown; the server works everything out again.
 * Nothing here can say that anything was paid.
 */
@ApiTags('Quotations')
@ApiProblemResponse()
@RequireUser()
@Controller()
export class QuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Post('quotes')
  @AuthRateLimited()
  @ApiOperation({
    summary: 'Ask for a quotation',
    description:
      'Each line names a size by its product code or describes an item in words, with a ' +
      'number of packs. A code must be that of a size the public may see; 422 names the ' +
      'line of a code that is not. The request is made for the verified business of the ' +
      'buyer, if they have one.',
  })
  @ApiCreatedResponse({ description: 'The request.', standardSchema: quoteSchema })
  request(
    @CurrentUser() principal: Principal,
    @Body({ schema: quoteRequestSchema }) body: QuoteRequest,
  ): Promise<Quote> {
    return this.quotes.request(principal.userId, body);
  }

  @Get('me/quotes')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Your quotations, newest first' })
  @ApiOkResponse({ description: 'One page of your quotations.', standardSchema: quotePageSchema })
  list(
    @CurrentUser() principal: Principal,
    @Query({ schema: quoteListQuerySchema }) query: QuoteListQuery,
  ): Promise<QuotePage> {
    return this.quotes.list(principal.userId, query);
  }

  @Get('me/quotes/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'One of your quotations',
    description:
      'The request, the revision in force, the history, and `acceptance`: whether the ' +
      'revision can be accepted now, what accepting would lead to, and what to send back. ' +
      'A quotation whose date has passed reads as expired. A draft is never part of it.',
  })
  @ApiParam({ name: 'id', description: 'The quotation.' })
  @ApiOkResponse({ description: 'The quotation.', standardSchema: quoteSchema })
  get(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<Quote> {
    return this.quotes.get(principal.userId, id);
  }

  @Get('me/quotes/:id/revisions/:revisionNo')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'One published revision of your quotation, in full',
    description: 'A revision that is still a draft is "not found".',
  })
  @ApiParam({ name: 'id', description: 'The quotation.' })
  @ApiParam({ name: 'revisionNo', description: 'The number of the revision.' })
  @ApiOkResponse({ description: 'The revision.', standardSchema: quoteRevisionDocumentSchema })
  revision(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('revisionNo', { schema: revisionNoParam }) revisionNo: number,
  ): Promise<QuoteRevisionDocument> {
    return this.quotes.revision(principal.userId, id, revisionNo);
  }

  @Post('me/quotes/:id/accept')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Accept the revision you were shown',
    description:
      'Send the number and the hash of the revision in force, what you were told accepting ' +
      'leads to, one of your own addresses in the PIN code of the quotation, and an ' +
      '`Idempotency-Key` header made up for this attempt. The server works the revision ' +
      'out again. For the outcome `order` an order is placed at the quoted prices with its ' +
      'stock held, to be paid for like any order; for `assisted_review` nothing is placed ' +
      'or charged and staff get in touch. 409 `QUOTE_REVISION_STALE`, `QUOTE_EXPIRED`, ' +
      '`QUOTE_NOT_OPEN`, `QUOTE_INVALID`, `QUOTE_CHANGED`, `QUOTE_LINE_UNAVAILABLE` and ' +
      '`INSUFFICIENT_STOCK`, and 403 `QUOTE_COMPANY_ACCESS`, leave nothing behind. The same ' +
      'key sent again answers as the first attempt did.',
  })
  @ApiHeader({
    name: IDEMPOTENCY_HEADER,
    required: true,
    description: 'A key made up for this attempt: 16 to 64 letters, digits, hyphens, underscores.',
  })
  @ApiParam({ name: 'id', description: 'The quotation.' })
  @ApiOkResponse({ description: 'The quotation, accepted.', standardSchema: quoteSchema })
  async accept(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Headers(IDEMPOTENCY_HEADER.toLowerCase()) header: string | undefined,
    @Body({ schema: quoteAcceptSchema }) body: QuoteAccept,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Quote> {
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
    const { quote, replayed } = await this.quotes.accept(principal.userId, id, key.data, body);
    if (replayed) response.setHeader(REPLAYED_HEADER, 'true');
    return quote;
  }

  @Post('me/quotes/:id/decline')
  @HttpCode(200)
  @ApiOperation({ summary: 'Decline the revision in force' })
  @ApiParam({ name: 'id', description: 'The quotation.' })
  @ApiOkResponse({ description: 'The quotation, declined.', standardSchema: quoteSchema })
  decline(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: quoteDeclineSchema }) body: QuoteDecline,
  ): Promise<Quote> {
    return this.quotes.decline(principal.userId, id, body);
  }

  @Post('me/quotes/:id/request-changes')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Ask for changes to the revision in force',
    description: 'The quotation then waits for a new revision.',
  })
  @ApiParam({ name: 'id', description: 'The quotation.' })
  @ApiOkResponse({ description: 'The quotation.', standardSchema: quoteSchema })
  requestChanges(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: quoteChangeRequestSchema }) body: QuoteChangeRequest,
  ): Promise<Quote> {
    return this.quotes.requestChanges(principal.userId, id, body);
  }

  @Post('me/quotes/:id/withdraw')
  @HttpCode(200)
  @ApiOperation({ summary: 'Withdraw a request that is still open' })
  @ApiParam({ name: 'id', description: 'The quotation.' })
  @ApiOkResponse({ description: 'The quotation, withdrawn.', standardSchema: quoteSchema })
  withdraw(
    @CurrentUser() principal: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<Quote> {
    return this.quotes.withdraw(principal.userId, id);
  }
}
