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
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  adminSupplierDetailSchema,
  idParamSchema,
  supplierDecisionRequestSchema,
  supplierItemWriteSchema,
  supplierListQuerySchema,
  supplierPageSchema,
  supplierWriteSchema,
  type AdminSupplierDetail,
  type SupplierDecisionRequest,
  type SupplierItemWrite,
  type SupplierListQuery,
  type SupplierPage,
  type SupplierWrite,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { SuppliersService } from './suppliers.service.js';

/**
 * Supplier records, for inventory staff and administrators. A supplier is a firm the store
 * buys from: these routes are the store's own record keeping and nothing a supplier can
 * reach. There is no supplier sign-in and no supplier-facing route anywhere.
 */
@ApiTags('Staff: suppliers')
@ApiProblemResponse()
@RequireStaff('staff_inventory')
@Controller('admin')
export class AdminSuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get('suppliers')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Suppliers, by name' })
  @ApiOkResponse({ description: 'One page of suppliers.', standardSchema: supplierPageSchema })
  list(
    @Query({ schema: supplierListQuerySchema }) query: SupplierListQuery,
  ): Promise<SupplierPage> {
    return this.suppliers.list(query);
  }

  @Get('suppliers/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One supplier, with the items it supplies' })
  @ApiParam({ name: 'id', description: 'The supplier.' })
  @ApiOkResponse({ description: 'The supplier.', standardSchema: adminSupplierDetailSchema })
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminSupplierDetail> {
    return this.suppliers.get(id);
  }

  @Post('suppliers')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Add a supplier',
    description: 'The new supplier waits for an administrator’s approval.',
  })
  @ApiOkResponse({ description: 'The new supplier.', standardSchema: adminSupplierDetailSchema })
  create(
    @CurrentUser() actor: Principal,
    @Body({ schema: supplierWriteSchema }) body: SupplierWrite,
    @Req() request: Request,
  ): Promise<AdminSupplierDetail> {
    return this.suppliers.create(actor, body, requestIdOf(request));
  }

  @Patch('suppliers/:id')
  @ApiOperation({ summary: "Change a supplier's details" })
  @ApiParam({ name: 'id', description: 'The supplier.' })
  @ApiOkResponse({
    description: 'The supplier as it now is.',
    standardSchema: adminSupplierDetailSchema,
  })
  update(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: supplierWriteSchema }) body: SupplierWrite,
    @Req() request: Request,
  ): Promise<AdminSupplierDetail> {
    return this.suppliers.update(actor, id, body, requestIdOf(request));
  }

  @Post('suppliers/:id/decision')
  @RequireStaff('admin')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Approve or suspend a supplier',
    description: 'Administrators only. Takes a reason, which is kept in the audit log.',
  })
  @ApiParam({ name: 'id', description: 'The supplier.' })
  @ApiOkResponse({
    description: 'The supplier as it now is.',
    standardSchema: adminSupplierDetailSchema,
  })
  decide(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: supplierDecisionRequestSchema }) body: SupplierDecisionRequest,
    @Req() request: Request,
  ): Promise<AdminSupplierDetail> {
    return this.suppliers.decide(actor, id, body, requestIdOf(request));
  }

  @Put('suppliers/:id/items')
  @ApiOperation({
    summary: 'Put an item on a supplier’s record, or change its terms',
    description: 'Only an approved supplier takes a new item.',
  })
  @ApiParam({ name: 'id', description: 'The supplier.' })
  @ApiOkResponse({
    description: 'The supplier as it now is.',
    standardSchema: adminSupplierDetailSchema,
  })
  setItem(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: supplierItemWriteSchema }) body: SupplierItemWrite,
    @Req() request: Request,
  ): Promise<AdminSupplierDetail> {
    return this.suppliers.setItem(actor, id, body, requestIdOf(request));
  }

  @Delete('supplier-items/:id')
  @ApiOperation({ summary: 'Take an item off a supplier’s record' })
  @ApiParam({ name: 'id', description: 'The supplied item.' })
  @ApiOkResponse({
    description: 'The supplier as it now is.',
    standardSchema: adminSupplierDetailSchema,
  })
  removeItem(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: Request,
  ): Promise<AdminSupplierDetail> {
    return this.suppliers.removeItem(actor, id, requestIdOf(request));
  }
}
