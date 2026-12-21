import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  idParamSchema,
  importJobPageSchema,
  importJobSchema,
  importListQuerySchema,
  importRejectedReportSchema,
  importRowsQuerySchema,
  importUploadSchema,
  type ImportJob,
  type ImportJobPage,
  type ImportListQuery,
  type ImportRejectedReport,
  type ImportRowsQuery,
  type ImportUpload,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { ImportService } from './import.service.js';

/** Importing products from a spreadsheet saved as CSV. Catalogue staff and administrators. */
@ApiTags('Staff: product import')
@ApiProblemResponse()
@RequireStaff('staff_catalogue')
@Controller('admin/imports')
export class AdminImportController {
  constructor(private readonly imports: ImportService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List uploaded files', description: 'Newest first.' })
  @ApiOkResponse({ description: 'One page.', standardSchema: importJobPageSchema })
  list(@Query({ schema: importListQuerySchema }) query: ImportListQuery): Promise<ImportJobPage> {
    return this.imports.list(query);
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Upload a file and check it',
    description:
      'Every row is checked and the result is stored. Nothing in the catalogue changes. A ' +
      'file that cannot be read at all answers 422 and is not stored.',
  })
  @ApiOkResponse({ description: 'The result of the check.', standardSchema: importJobSchema })
  preview(
    @CurrentUser() actor: Principal,
    @Body({ schema: importUploadSchema }) body: ImportUpload,
    @Req() request: Request,
  ): Promise<ImportJob> {
    return this.imports.preview(actor, body, requestIdOf(request));
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One uploaded file with a page of its rows' })
  @ApiParam({ name: 'id', description: 'The import.' })
  @ApiOkResponse({ description: 'The import.', standardSchema: importJobSchema })
  get(
    @Param('id', { schema: idParamSchema }) id: string,
    @Query({ schema: importRowsQuerySchema }) query: ImportRowsQuery,
  ): Promise<ImportJob> {
    return this.imports.get(id, query);
  }

  @Post(':id/commit')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Create the products of the rows that passed',
    description:
      'As drafts, all in one transaction. The rows are checked again first; if the ' +
      'catalogue has changed so that one no longer passes, the answer is 409 and nothing ' +
      'is created.',
  })
  @ApiParam({ name: 'id', description: 'The import.' })
  @ApiOkResponse({ description: 'The import as it now is.', standardSchema: importJobSchema })
  commit(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: Request,
  ): Promise<ImportJob> {
    return this.imports.commit(actor, id, requestIdOf(request));
  }

  @Get(':id/rejected')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'The rejected rows as a CSV file',
    description: 'The original columns, the row number and why each row was rejected.',
  })
  @ApiParam({ name: 'id', description: 'The import.' })
  @ApiOkResponse({ description: 'The report.', standardSchema: importRejectedReportSchema })
  rejected(@Param('id', { schema: idParamSchema }) id: string): Promise<ImportRejectedReport> {
    return this.imports.rejectedReport(id);
  }
}
