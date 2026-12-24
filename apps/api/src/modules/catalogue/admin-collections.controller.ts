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
  Req,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  adminCollectionDetailSchema,
  adminCollectionListSchema,
  collectionCreateSchema,
  collectionOrderSchema,
  collectionProductAddSchema,
  collectionUpdateSchema,
  collectionVisibilitySchema,
  idParamSchema,
  type AdminCollectionDetail,
  type AdminCollectionList,
  type CollectionCreate,
  type CollectionOrder,
  type CollectionProductAdd,
  type CollectionUpdate,
  type CollectionVisibility,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { CollectionsAdminService } from './collections-admin.service.js';

/**
 * Collections: sets of products that staff put together for a kind of job. Catalogue staff
 * make them, word them and choose their products; showing one to the public and hiding it
 * again are for administrators, with a reason, because what the store puts in front of its
 * customers is a business decision. A collection is never deleted.
 */
@ApiTags('Staff: collections')
@ApiProblemResponse()
@RequireStaff('staff_catalogue')
@Controller('admin/collections')
export class AdminCollectionController {
  constructor(private readonly collections: CollectionsAdminService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Every collection, shown or hidden' })
  @ApiOkResponse({ description: 'The collections.', standardSchema: adminCollectionListSchema })
  async list(): Promise<AdminCollectionList> {
    return { items: await this.collections.list() };
  }

  @Post()
  @ApiOperation({
    summary: 'Make a collection',
    description:
      'It starts hidden and empty. Its address is made from the title and never changes.',
  })
  @ApiCreatedResponse({
    description: 'The new collection.',
    standardSchema: adminCollectionDetailSchema,
  })
  create(
    @CurrentUser() actor: Principal,
    @Body({ schema: collectionCreateSchema }) body: CollectionCreate,
    @Req() request: Request,
  ): Promise<AdminCollectionDetail> {
    return this.collections.create(actor, body, requestIdOf(request));
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One collection with its products' })
  @ApiParam({ name: 'id', description: 'The collection.' })
  @ApiOkResponse({ description: 'The collection.', standardSchema: adminCollectionDetailSchema })
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminCollectionDetail> {
    return this.collections.get(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: "Change a collection's wording and its place in the list" })
  @ApiParam({ name: 'id', description: 'The collection.' })
  @ApiOkResponse({
    description: 'The collection as it now is.',
    standardSchema: adminCollectionDetailSchema,
  })
  update(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: collectionUpdateSchema }) body: CollectionUpdate,
    @Req() request: Request,
  ): Promise<AdminCollectionDetail> {
    return this.collections.update(actor, id, body, requestIdOf(request));
  }

  @Post(':id/products')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Put a product into a collection',
    description:
      'By the product code of any of its sizes. The product goes to the end. A product the ' +
      'public may not see can be added: it is shown in the collection once it is published.',
  })
  @ApiParam({ name: 'id', description: 'The collection.' })
  @ApiOkResponse({
    description: 'The collection as it now is.',
    standardSchema: adminCollectionDetailSchema,
  })
  addProduct(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: collectionProductAddSchema }) body: CollectionProductAdd,
    @Req() request: Request,
  ): Promise<AdminCollectionDetail> {
    return this.collections.addProduct(actor, id, body, requestIdOf(request));
  }

  @Delete(':id/products/:productId')
  @ApiOperation({ summary: 'Take a product out of a collection' })
  @ApiParam({ name: 'id', description: 'The collection.' })
  @ApiParam({ name: 'productId', description: 'The product.' })
  @ApiOkResponse({
    description: 'The collection as it now is.',
    standardSchema: adminCollectionDetailSchema,
  })
  removeProduct(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('productId', { schema: idParamSchema }) productId: string,
    @Req() request: Request,
  ): Promise<AdminCollectionDetail> {
    return this.collections.removeProduct(actor, id, productId, requestIdOf(request));
  }

  @Put(':id/order')
  @ApiOperation({
    summary: 'Put the products of a collection in another order',
    description: 'Send every product of the collection once, in the order the public should see.',
  })
  @ApiParam({ name: 'id', description: 'The collection.' })
  @ApiOkResponse({
    description: 'The collection as it now is.',
    standardSchema: adminCollectionDetailSchema,
  })
  reorder(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: collectionOrderSchema }) body: CollectionOrder,
    @Req() request: Request,
  ): Promise<AdminCollectionDetail> {
    return this.collections.reorder(actor, id, body, requestIdOf(request));
  }

  @Post(':id/visibility')
  @RequireStaff('admin')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Show or hide a collection',
    description:
      'Administrators only. Takes a reason, which is kept in the audit log. The public sees ' +
      'a shown collection from the next request on, while it holds a product they may see.',
  })
  @ApiParam({ name: 'id', description: 'The collection.' })
  @ApiOkResponse({
    description: 'The collection as it now is.',
    standardSchema: adminCollectionDetailSchema,
  })
  visibility(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: collectionVisibilitySchema }) body: CollectionVisibility,
    @Req() request: Request,
  ): Promise<AdminCollectionDetail> {
    return this.collections.setVisibility(actor, id, body, requestIdOf(request));
  }
}
