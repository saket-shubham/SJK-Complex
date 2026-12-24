import { Controller, Get, Header, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ORDER_EXPORT_ROLES,
  QUOTE_EXPORT_ROLES,
  STOCK_EXPORT_ROLES,
  exportAnswerSchema,
  exportListSchema,
  exportQuerySchema,
  type ExportAnswer,
  type ExportList,
  type ExportQuery,
  type ExportReport,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { ExportsService } from './exports.service.js';

const ANSWER =
  'Always 200 for a caller who may take the report: the file ("ready"), how many rows it ' +
  'would have ("counted", for check=1), or "too_many_rows" when there are more rows than a ' +
  'file may hold, in which case nothing is made. A file that is made is recorded in the ' +
  'audit log: who, which report, the filters and the number of rows.';

/**
 * Reports to take away as a file. Each is a route of its own, so that who may take it is
 * said where the route is written. Support staff may take none.
 *
 * Every one is a GET, and changes nothing but the audit log.
 */
@ApiTags('Staff: reports')
@ApiProblemResponse()
@Controller('admin/exports')
export class ExportsController {
  constructor(private readonly exports: ExportsService) {}

  @Get()
  @RequireStaff()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'The reports the caller may take',
    description: 'With what each holds, its filter and the most rows a file may have.',
  })
  @ApiOkResponse({ description: 'The reports.', standardSchema: exportListSchema })
  list(@CurrentUser() principal: Principal): ExportList {
    return this.exports.offers(principal);
  }

  @Get('orders')
  @RequireStaff(...ORDER_EXPORT_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Report: orders',
    description: `One row for an order, without a name, phone number, email address or street. ${ANSWER}`,
  })
  @ApiOkResponse({ description: 'The report, or why not.', standardSchema: exportAnswerSchema })
  orders(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Query({ schema: exportQuerySchema }) query: ExportQuery,
  ): Promise<ExportAnswer> {
    return this.run('orders', query, principal, request);
  }

  @Get('order-lines')
  @RequireStaff(...ORDER_EXPORT_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Report: order lines', description: ANSWER })
  @ApiOkResponse({ description: 'The report, or why not.', standardSchema: exportAnswerSchema })
  orderLines(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Query({ schema: exportQuerySchema }) query: ExportQuery,
  ): Promise<ExportAnswer> {
    return this.run('order-lines', query, principal, request);
  }

  @Get('returns')
  @RequireStaff(...ORDER_EXPORT_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Report: returns',
    description: `References and amounts only. ${ANSWER}`,
  })
  @ApiOkResponse({ description: 'The report, or why not.', standardSchema: exportAnswerSchema })
  returns(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Query({ schema: exportQuerySchema }) query: ExportQuery,
  ): Promise<ExportAnswer> {
    return this.run('returns', query, principal, request);
  }

  @Get('refunds')
  @RequireStaff(...ORDER_EXPORT_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Report: refunds',
    description: `References and amounts only. ${ANSWER}`,
  })
  @ApiOkResponse({ description: 'The report, or why not.', standardSchema: exportAnswerSchema })
  refunds(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Query({ schema: exportQuerySchema }) query: ExportQuery,
  ): Promise<ExportAnswer> {
    return this.run('refunds', query, principal, request);
  }

  @Get('quotes')
  @RequireStaff(...QUOTE_EXPORT_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Report: quotations',
    description: `For the staff who write quotations. One row for a request, with the revision in force; no name, email address or note. ${ANSWER}`,
  })
  @ApiOkResponse({ description: 'The report, or why not.', standardSchema: exportAnswerSchema })
  quotes(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Query({ schema: exportQuerySchema }) query: ExportQuery,
  ): Promise<ExportAnswer> {
    return this.run('quotes', query, principal, request);
  }

  @Get('stock')
  @RequireStaff(...STOCK_EXPORT_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Report: stock as it stands now',
    description: `Takes no dates (422 when one is sent). ${ANSWER}`,
  })
  @ApiOkResponse({ description: 'The report, or why not.', standardSchema: exportAnswerSchema })
  stock(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Query({ schema: exportQuerySchema }) query: ExportQuery,
  ): Promise<ExportAnswer> {
    return this.run('stock', query, principal, request);
  }

  @Get('stock-movements')
  @RequireStaff(...STOCK_EXPORT_ROLES)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Report: stock movements', description: ANSWER })
  @ApiOkResponse({ description: 'The report, or why not.', standardSchema: exportAnswerSchema })
  stockMovements(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Query({ schema: exportQuerySchema }) query: ExportQuery,
  ): Promise<ExportAnswer> {
    return this.run('stock-movements', query, principal, request);
  }

  @Get('audit')
  @RequireStaff('admin')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Report: the audit log',
    description: `Administrators only. An account is written by its reference, not by name. ${ANSWER}`,
  })
  @ApiOkResponse({ description: 'The report, or why not.', standardSchema: exportAnswerSchema })
  audit(
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Query({ schema: exportQuerySchema }) query: ExportQuery,
  ): Promise<ExportAnswer> {
    return this.run('audit', query, principal, request);
  }

  private run(
    report: ExportReport,
    query: ExportQuery,
    principal: Principal,
    request: Request,
  ): Promise<ExportAnswer> {
    return this.exports.run(report, query, principal, requestIdOf(request));
  }
}
