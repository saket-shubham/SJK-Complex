import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  adminStockDetailSchema,
  adminStockListQuerySchema,
  adminStockPageSchema,
  adminStockRecordSchema,
  adminWarehouseListSchema,
  adminWarehouseSchema,
  idParamSchema,
  stockAdjustSchema,
  stockDetailQuerySchema,
  stockReconciliationSchema,
  stockThresholdSchema,
  stockTrackSchema,
  untrackedListQuerySchema,
  untrackedPageSchema,
  warehouseCreateSchema,
  warehouseUpdateSchema,
  type AdminStockDetail,
  type AdminStockListQuery,
  type AdminStockPage,
  type AdminStockRecord,
  type AdminWarehouse,
  type AdminWarehouseList,
  type StockAdjust,
  type StockDetailQuery,
  type StockReconciliation,
  type StockThreshold,
  type StockTrack,
  type UntrackedListQuery,
  type UntrackedPage,
  type WarehouseCreate,
  type WarehouseUpdate,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { InventoryAdminService } from './inventory-admin.service.js';
import { StockService } from './stock.service.js';

/**
 * Stock, for inventory staff and administrators. Nobody else may read a stock figure or
 * change one, and every change is kept in the record's history and in the audit log.
 */
@ApiTags('Staff: stock')
@ApiProblemResponse()
@RequireStaff('staff_inventory')
@Controller('admin')
export class AdminInventoryController {
  constructor(
    private readonly inventory: InventoryAdminService,
    private readonly stock: StockService,
  ) {}

  @Get('warehouses')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Every warehouse' })
  @ApiOkResponse({ description: 'The warehouses.', standardSchema: adminWarehouseListSchema })
  async warehouses(): Promise<AdminWarehouseList> {
    return { items: await this.inventory.listWarehouses() };
  }

  @Post('warehouses')
  @HttpCode(200)
  @ApiOperation({ summary: 'Add a warehouse' })
  @ApiOkResponse({ description: 'The new warehouse.', standardSchema: adminWarehouseSchema })
  createWarehouse(
    @CurrentUser() actor: Principal,
    @Body({ schema: warehouseCreateSchema }) body: WarehouseCreate,
    @Req() request: Request,
  ): Promise<AdminWarehouse> {
    return this.inventory.createWarehouse(actor, body, requestIdOf(request));
  }

  @Patch('warehouses/:id')
  @ApiOperation({
    summary: 'Change a warehouse',
    description:
      'A warehouse that is not in use keeps its stock records; their stock is not offered ' +
      'for sale until it is in use again.',
  })
  @ApiParam({ name: 'id', description: 'The warehouse.' })
  @ApiOkResponse({
    description: 'The warehouse as it now is.',
    standardSchema: adminWarehouseSchema,
  })
  updateWarehouse(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: warehouseUpdateSchema }) body: WarehouseUpdate,
    @Req() request: Request,
  ): Promise<AdminWarehouse> {
    return this.inventory.updateWarehouse(actor, id, body, requestIdOf(request));
  }

  @Get('inventory')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Stock records',
    description:
      'By product code. `state=low` lists records at or below their low-stock level, ' +
      '`state=out` those with nothing available.',
  })
  @ApiOkResponse({ description: 'One page of records.', standardSchema: adminStockPageSchema })
  list(
    @Query({ schema: adminStockListQuerySchema }) query: AdminStockListQuery,
  ): Promise<AdminStockPage> {
    return this.inventory.list(query);
  }

  // The fixed addresses come before `inventory/:id`, which would otherwise take them.
  @Get('inventory/untracked')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Sizes on sale that have no stock record' })
  @ApiOkResponse({ description: 'One page of sizes.', standardSchema: untrackedPageSchema })
  untracked(
    @Query({ schema: untrackedListQuerySchema }) query: UntrackedListQuery,
  ): Promise<UntrackedPage> {
    return this.inventory.untracked(query);
  }

  @Get('inventory/reconciliation')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Check every stock record against its history',
    description:
      'Lists the records whose numbers differ from the sum of their movements, or whose ' +
      'reserved number differs from the holds in force. An empty list is the expected answer.',
  })
  @ApiOkResponse({ description: 'The result.', standardSchema: stockReconciliationSchema })
  reconciliation(): Promise<StockReconciliation> {
    return this.stock.reconcile();
  }

  @Get('inventory/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One stock record, with its holds and its history' })
  @ApiParam({ name: 'id', description: 'The stock record.' })
  @ApiOkResponse({ description: 'The record.', standardSchema: adminStockDetailSchema })
  get(
    @Param('id', { schema: idParamSchema }) id: string,
    @Query({ schema: stockDetailQuerySchema }) query: StockDetailQuery,
  ): Promise<AdminStockDetail> {
    return this.inventory.get(id, query);
  }

  @Post('inventory')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Start keeping stock of a size in a warehouse',
    description:
      'One record for each size in each warehouse. The opening quantity is its first movement.',
  })
  @ApiOkResponse({ description: 'The new record.', standardSchema: adminStockRecordSchema })
  track(
    @CurrentUser() actor: Principal,
    @Body({ schema: stockTrackSchema }) body: StockTrack,
    @Req() request: Request,
  ): Promise<AdminStockRecord> {
    return this.inventory.track(actor, body, requestIdOf(request));
  }

  @Patch('inventory/:id')
  @ApiOperation({ summary: 'Change the low-stock level of a record' })
  @ApiParam({ name: 'id', description: 'The stock record.' })
  @ApiOkResponse({
    description: 'The record as it now is.',
    standardSchema: adminStockRecordSchema,
  })
  threshold(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: stockThresholdSchema }) body: StockThreshold,
    @Req() request: Request,
  ): Promise<AdminStockRecord> {
    return this.inventory.setThreshold(actor, id, body, requestIdOf(request));
  }

  @Post('inventory/:id/adjust')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Change the packs on hand',
    description:
      'Adds packs, takes packs off, or sets the number that was counted. Takes a reason ' +
      'and a note. The number on hand can never go below what is held for orders.',
  })
  @ApiParam({ name: 'id', description: 'The stock record.' })
  @ApiOkResponse({
    description: 'The record as it now is.',
    standardSchema: adminStockRecordSchema,
  })
  adjust(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: stockAdjustSchema }) body: StockAdjust,
    @Req() request: Request,
  ): Promise<AdminStockRecord> {
    return this.inventory.adjust(actor, id, body, requestIdOf(request));
  }
}
