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
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  adminBrandListQuerySchema,
  adminBrandListSchema,
  adminBrandSchema,
  adminCategoryListQuerySchema,
  adminCategoryListSchema,
  type AdminBrandListQuery,
  type AdminCategoryListQuery,
  adminCategorySchema,
  brandCreateSchema,
  brandUpdateSchema,
  categoryAttributeCreateSchema,
  categoryAttributeUpdateSchema,
  categoryAvailabilitySchema,
  categoryCreateSchema,
  categoryUpdateSchema,
  idParamSchema,
  type AdminBrand,
  type AdminBrandList,
  type AdminCategory,
  type AdminCategoryList,
  type BrandCreate,
  type BrandUpdate,
  type CategoryAttributeCreate,
  type CategoryAttributeUpdate,
  type CategoryAvailability,
  type CategoryCreate,
  type CategoryUpdate,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { TaxonomyService } from './taxonomy.service.js';

/**
 * Categories and the specifications they ask for. Catalogue staff keep the wording and the
 * specifications; adding a category, hiding one and marking one restricted are for
 * administrators, because which goods the store sells is a business decision.
 */
@ApiTags('Staff: categories')
@ApiProblemResponse()
@RequireStaff('staff_catalogue')
@Controller('admin')
export class AdminCategoryController {
  constructor(private readonly taxonomy: TaxonomyService) {}

  @Get('categories')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Every category, with its specifications',
    description: 'Or those a search (name, address) and a status pick out, in the same order.',
  })
  @ApiOkResponse({ description: 'The categories.', standardSchema: adminCategoryListSchema })
  async list(
    @Query({ schema: adminCategoryListQuerySchema }) query: AdminCategoryListQuery,
  ): Promise<AdminCategoryList> {
    return { items: await this.taxonomy.listCategories(query) };
  }

  @Get('categories/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One category' })
  @ApiParam({ name: 'id', description: 'The category.' })
  @ApiOkResponse({ description: 'The category.', standardSchema: adminCategorySchema })
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminCategory> {
    return this.taxonomy.getCategory(id);
  }

  @Post('categories')
  @RequireStaff('admin')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Add a category',
    description: 'Administrators only. Takes a reason, which is kept in the audit log.',
  })
  @ApiOkResponse({ description: 'The new category.', standardSchema: adminCategorySchema })
  create(
    @CurrentUser() actor: Principal,
    @Body({ schema: categoryCreateSchema }) body: CategoryCreate,
    @Req() request: Request,
  ): Promise<AdminCategory> {
    return this.taxonomy.createCategory(actor, body, requestIdOf(request));
  }

  @Patch('categories/:id')
  @ApiOperation({ summary: "Change a category's wording and order" })
  @ApiParam({ name: 'id', description: 'The category.' })
  @ApiOkResponse({ description: 'The category as it now is.', standardSchema: adminCategorySchema })
  update(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: categoryUpdateSchema }) body: CategoryUpdate,
    @Req() request: Request,
  ): Promise<AdminCategory> {
    return this.taxonomy.updateCategory(actor, id, body, requestIdOf(request));
  }

  @Post('categories/:id/availability')
  @RequireStaff('admin')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Hide, show, restrict or release a category',
    description:
      'Administrators only. Nothing under a hidden or restricted category is shown to the ' +
      'public, from the next request on.',
  })
  @ApiParam({ name: 'id', description: 'The category.' })
  @ApiOkResponse({ description: 'The category as it now is.', standardSchema: adminCategorySchema })
  availability(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: categoryAvailabilitySchema }) body: CategoryAvailability,
    @Req() request: Request,
  ): Promise<AdminCategory> {
    return this.taxonomy.setAvailability(actor, id, body, requestIdOf(request));
  }

  @Post('categories/:id/attributes')
  @HttpCode(200)
  @ApiOperation({ summary: 'Add a specification to a category' })
  @ApiParam({ name: 'id', description: 'The category.' })
  @ApiOkResponse({ description: 'The category as it now is.', standardSchema: adminCategorySchema })
  addAttribute(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: categoryAttributeCreateSchema }) body: CategoryAttributeCreate,
    @Req() request: Request,
  ): Promise<AdminCategory> {
    return this.taxonomy.addAttribute(actor, id, body, requestIdOf(request));
  }

  @Patch('category-attributes/:id')
  @ApiOperation({ summary: 'Change a specification' })
  @ApiParam({ name: 'id', description: 'The specification.' })
  @ApiOkResponse({ description: 'Its category as it now is.', standardSchema: adminCategorySchema })
  updateAttribute(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: categoryAttributeUpdateSchema }) body: CategoryAttributeUpdate,
    @Req() request: Request,
  ): Promise<AdminCategory> {
    return this.taxonomy.updateAttribute(actor, id, body, requestIdOf(request));
  }

  @Delete('category-attributes/:id')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Remove a specification',
    description: 'Refused with 409 while a product still has a value for it.',
  })
  @ApiParam({ name: 'id', description: 'The specification.' })
  @ApiOkResponse({ description: 'Its category as it now is.', standardSchema: adminCategorySchema })
  removeAttribute(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: Request,
  ): Promise<AdminCategory> {
    return this.taxonomy.removeAttribute(actor, id, requestIdOf(request));
  }
}

/** The brands products can be assigned to. */
@ApiTags('Staff: brands')
@ApiProblemResponse()
@RequireStaff('staff_catalogue')
@Controller('admin/brands')
export class AdminBrandController {
  constructor(private readonly taxonomy: TaxonomyService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Every brand, by name',
    description:
      'Or those a search and a status pick out. With "page" the answer is one page and ' +
      'says how many there are; without, it holds all of them.',
  })
  @ApiOkResponse({ description: 'The brands.', standardSchema: adminBrandListSchema })
  list(
    @Query({ schema: adminBrandListQuerySchema }) query: AdminBrandListQuery,
  ): Promise<AdminBrandList> {
    return this.taxonomy.listBrands(query);
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Add a brand' })
  @ApiOkResponse({ description: 'The new brand.', standardSchema: adminBrandSchema })
  create(
    @CurrentUser() actor: Principal,
    @Body({ schema: brandCreateSchema }) body: BrandCreate,
    @Req() request: Request,
  ): Promise<AdminBrand> {
    return this.taxonomy.createBrand(actor, body, requestIdOf(request));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a brand or mark it as not in use' })
  @ApiParam({ name: 'id', description: 'The brand.' })
  @ApiOkResponse({ description: 'The brand as it now is.', standardSchema: adminBrandSchema })
  update(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: brandUpdateSchema }) body: BrandUpdate,
    @Req() request: Request,
  ): Promise<AdminBrand> {
    return this.taxonomy.updateBrand(actor, id, body, requestIdOf(request));
  }
}
