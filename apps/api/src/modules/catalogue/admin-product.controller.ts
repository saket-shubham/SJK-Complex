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
  StreamableFile,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  adminProductListQuerySchema,
  adminProductPageSchema,
  adminProductSchema,
  idParamSchema,
  mediaUploadSchema,
  priceTierCreateSchema,
  productCreateSchema,
  productTransitionRequestSchema,
  productUpdateSchema,
  removedSchema,
  variantCreateSchema,
  variantUpdateSchema,
  type AdminProduct,
  type AdminProductListQuery,
  type AdminProductPage,
  type MediaUpload,
  type PriceTierCreate,
  type ProductCreate,
  type ProductTransitionRequest,
  type ProductUpdate,
  type Removed,
  type VariantCreate,
  type VariantUpdate,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { MediaService } from './media.service.js';
import { ProductAdminService } from './product-admin.service.js';

const PRODUCT_NOW = {
  description: 'The product as it now is.',
  standardSchema: adminProductSchema,
};

/**
 * Products, their variants, prices and pictures. Catalogue staff and administrators.
 *
 * Every route that changes something answers with the whole product, so a page can show
 * what the change left behind, including what now stops the product from being published.
 */
@ApiTags('Staff: products')
@ApiProblemResponse()
@RequireStaff('staff_catalogue')
@Controller('admin/catalogue')
export class AdminProductController {
  constructor(
    private readonly products: ProductAdminService,
    private readonly media: MediaService,
  ) {}

  @Get('products')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List products in any state',
    description: 'Most recently changed first.',
  })
  @ApiOkResponse({ description: 'One page.', standardSchema: adminProductPageSchema })
  list(
    @Query({ schema: adminProductListQuerySchema }) query: AdminProductListQuery,
  ): Promise<AdminProductPage> {
    return this.products.list(query);
  }

  @Post('products')
  @HttpCode(200)
  @ApiOperation({ summary: 'Create a product', description: 'It starts as a draft.' })
  @ApiOkResponse({ description: 'The new draft.', standardSchema: adminProductSchema })
  create(
    @CurrentUser() actor: Principal,
    @Body({ schema: productCreateSchema }) body: ProductCreate,
    @Req() request: Request,
  ): Promise<AdminProduct> {
    return this.products.create(actor, body, requestIdOf(request));
  }

  @Get('products/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One product with its variants, prices and pictures' })
  @ApiParam({ name: 'id', description: 'The product.' })
  @ApiOkResponse({ description: 'The product.', standardSchema: adminProductSchema })
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminProduct> {
    return this.products.get(id);
  }

  @Patch('products/:id')
  @ApiOperation({
    summary: "Change a product's details",
    description: 'Refused with 409 if it would leave a published product incomplete.',
  })
  @ApiParam({ name: 'id', description: 'The product.' })
  @ApiOkResponse(PRODUCT_NOW)
  update(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: productUpdateSchema }) body: ProductUpdate,
    @Req() request: Request,
  ): Promise<AdminProduct> {
    return this.products.update(actor, id, body, requestIdOf(request));
  }

  @Delete('products/:id')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Delete a product that has never been public',
    description: 'A product that has been in the store answers 409: it is unpublished instead.',
  })
  @ApiParam({ name: 'id', description: 'The product.' })
  @ApiOkResponse({ description: 'It is gone.', standardSchema: removedSchema })
  async remove(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: Request,
  ): Promise<Removed> {
    await this.products.remove(actor, id, requestIdOf(request));
    return { removed: true };
  }

  @Post('products/:id/transition')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Send for review, send back, publish or unpublish',
    description:
      'Each step is possible from certain states only; otherwise the answer is 409. ' +
      'Publishing is refused with 409, saying why, while anything blocks it.',
  })
  @ApiParam({ name: 'id', description: 'The product.' })
  @ApiOkResponse(PRODUCT_NOW)
  transition(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: productTransitionRequestSchema }) body: ProductTransitionRequest,
    @Req() request: Request,
  ): Promise<AdminProduct> {
    return this.products.transition(actor, id, body, requestIdOf(request));
  }

  @Post('products/:id/variants')
  @HttpCode(200)
  @ApiOperation({ summary: 'Add a variant with its price' })
  @ApiParam({ name: 'id', description: 'The product.' })
  @ApiOkResponse(PRODUCT_NOW)
  addVariant(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: variantCreateSchema }) body: VariantCreate,
    @Req() request: Request,
  ): Promise<AdminProduct> {
    return this.products.addVariant(actor, id, body, requestIdOf(request));
  }

  @Patch('variants/:id')
  @ApiOperation({ summary: 'Change a variant, its price or whether it is on sale' })
  @ApiParam({ name: 'id', description: 'The variant.' })
  @ApiOkResponse(PRODUCT_NOW)
  updateVariant(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: variantUpdateSchema }) body: VariantUpdate,
    @Req() request: Request,
  ): Promise<AdminProduct> {
    return this.products.updateVariant(actor, id, body, requestIdOf(request));
  }

  @Post('variants/:id/price-tiers')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Add a price for a larger quantity',
    description: 'Bands for the same buyers may not overlap.',
  })
  @ApiParam({ name: 'id', description: 'The variant.' })
  @ApiOkResponse(PRODUCT_NOW)
  addPriceTier(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: priceTierCreateSchema }) body: PriceTierCreate,
    @Req() request: Request,
  ): Promise<AdminProduct> {
    return this.products.addPriceTier(actor, id, body, requestIdOf(request));
  }

  @Delete('price-tiers/:id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove a quantity price' })
  @ApiParam({ name: 'id', description: 'The quantity price.' })
  @ApiOkResponse(PRODUCT_NOW)
  removePriceTier(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: Request,
  ): Promise<AdminProduct> {
    return this.products.removePriceTier(actor, id, requestIdOf(request));
  }

  @Post('products/:id/media')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Upload a picture',
    description:
      'The file travels as base64 text, 2 MB at most. It must be a PNG, JPEG or WebP ' +
      'picture by its content. It is not shown to the public until it is approved.',
  })
  @ApiParam({ name: 'id', description: 'The product.' })
  @ApiOkResponse(PRODUCT_NOW)
  uploadMedia(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: mediaUploadSchema }) body: MediaUpload,
    @Req() request: Request,
  ): Promise<AdminProduct> {
    return this.media.upload(actor, id, body, requestIdOf(request));
  }

  @Post('media/:id/approve')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Approve a picture',
    description: 'Says that the store may use it. From then on the public can see it.',
  })
  @ApiParam({ name: 'id', description: 'The picture.' })
  @ApiOkResponse(PRODUCT_NOW)
  approveMedia(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: Request,
  ): Promise<AdminProduct> {
    return this.media.approve(actor, id, requestIdOf(request));
  }

  @Delete('media/:id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove a picture' })
  @ApiParam({ name: 'id', description: 'The picture.' })
  @ApiOkResponse(PRODUCT_NOW)
  removeMedia(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: Request,
  ): Promise<AdminProduct> {
    return this.media.remove(actor, id, requestIdOf(request));
  }

  @Get('media/:id/file')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'The file of a picture, approved or not' })
  @ApiParam({ name: 'id', description: 'The picture.' })
  @ApiOkResponse({ description: 'The picture file.' })
  async mediaFile(@Param('id', { schema: idParamSchema }) id: string): Promise<StreamableFile> {
    const file = await this.media.openForStaff(id);
    return new StreamableFile(file.stream, {
      type: file.contentType,
      length: file.size,
      disposition: 'inline',
    });
  }
}
