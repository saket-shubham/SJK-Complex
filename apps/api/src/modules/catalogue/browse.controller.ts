import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  COMPARE_MAX_PRODUCTS,
  MAX_FILTER_VALUES,
  PRODUCT_SORTS,
  brandListResponseSchema,
  brandPageQuerySchema,
  brandPageSchema,
  collectionListResponseSchema,
  collectionPageQuerySchema,
  collectionPageSchema,
  compareQuerySchema,
  compareResponseSchema,
  slugSchema,
  type BrandListResponse,
  type BrandPage,
  type BrandPageQuery,
  type CollectionListResponse,
  type CollectionPage,
  type CollectionPageQuery,
  type CompareQuery,
  type CompareResponse,
} from '@app/contracts';
import { AppException } from '../../platform/errors/app-exception.js';
import { Public } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { BrowseService } from './browse.service.js';

const SORT_QUERY = {
  name: 'sort',
  required: false,
  enum: PRODUCT_SORTS,
} as const;
const PAGE_QUERY = {
  name: 'page',
  required: false,
  schema: { type: 'integer', minimum: 1, default: 1 },
} as const;
const PAGE_SIZE_QUERY = {
  name: 'pageSize',
  required: false,
  schema: { type: 'integer', minimum: 1, maximum: 100, default: 24 },
} as const;

/**
 * Brand pages, collections and the comparison, readable by anyone.
 *
 * They answer with the same product cards as every other list, and only for products the
 * public may see. A brand or a collection made of sample data says so with `demo: true`.
 * Nothing here is ranked by what anyone bought, viewed or rated, and nothing states stock.
 */
@ApiTags('Catalogue: brands, collections and comparison')
@ApiProblemResponse()
@Public()
@Controller()
export class BrowseController {
  constructor(private readonly browse: BrowseService) {}

  @Get('brands')
  @ApiOperation({
    summary: 'List the brands that have a page',
    description:
      'The brands the store uses that have at least one product the public can see, by name.',
  })
  @ApiOkResponse({ description: 'The brands.', standardSchema: brandListResponseSchema })
  async brands(): Promise<BrandListResponse> {
    return { items: await this.browse.listBrands() };
  }

  @Get('brands/:slug')
  @ApiOperation({
    summary: 'One brand and its products',
    description:
      'One page of the brand’s product cards, paged, sorted and narrowed as a category list ' +
      'is, and what the list can be narrowed by: the categories its products are in, the ' +
      'specifications of the category chosen, and the price. A brand the store does not use, ' +
      'or with no product the public can see, answers 404.',
  })
  @ApiParam({ name: 'slug', description: 'The brand as it appears in page addresses.' })
  @ApiQuery({
    name: 'category',
    required: false,
    description: 'Only this category (its slug) and its subcategories.',
  })
  @ApiQuery({ ...SORT_QUERY, description: 'Left out: the order in which the products were added.' })
  @ApiQuery({
    name: 'attr',
    required: false,
    isArray: true,
    type: String,
    description:
      'Only products with this specification value, written as code, colon, value. May be ' +
      `repeated, up to ${String(MAX_FILTER_VALUES)} times. Applies within the category chosen.`,
  })
  @ApiQuery({
    name: 'priceMin',
    required: false,
    schema: { type: 'integer', minimum: 0 },
    description: 'Lowest price of one pack, in paise.',
  })
  @ApiQuery({
    name: 'priceMax',
    required: false,
    schema: { type: 'integer', minimum: 0 },
    description: 'Highest price of one pack, in paise.',
  })
  @ApiQuery(PAGE_QUERY)
  @ApiQuery(PAGE_SIZE_QUERY)
  @ApiOkResponse({ description: 'The brand and its products.', standardSchema: brandPageSchema })
  async brand(
    @Param('slug', { schema: slugSchema }) slug: string,
    @Query({ schema: brandPageQuerySchema }) query: BrandPageQuery,
  ): Promise<BrandPage> {
    const page = await this.browse.brandPage(slug, query);
    if (page === undefined) {
      throw new AppException('NOT_FOUND', { detail: 'There is no brand at this address.' });
    }
    return page;
  }

  @Get('collections')
  @ApiOperation({
    summary: 'List the collections',
    description:
      'Sets of products that the store’s staff put together for a kind of job. Only those ' +
      'staff have shown, and that hold a product the public can see.',
  })
  @ApiOkResponse({ description: 'The collections.', standardSchema: collectionListResponseSchema })
  async collections(): Promise<CollectionListResponse> {
    return { items: await this.browse.listCollections() };
  }

  @Get('collections/:slug')
  @ApiOperation({
    summary: 'One collection and its products',
    description:
      'One page of product cards, in the order staff gave them unless another is asked ' +
      'for. `chosenBy` says who chose them: the store’s staff. A hidden collection answers ' +
      '404, the same as one that does not exist.',
  })
  @ApiParam({ name: 'slug', description: 'The collection as it appears in page addresses.' })
  @ApiQuery({ ...SORT_QUERY, description: 'Left out: the order staff gave the products.' })
  @ApiQuery(PAGE_QUERY)
  @ApiQuery(PAGE_SIZE_QUERY)
  @ApiOkResponse({
    description: 'The collection and its products.',
    standardSchema: collectionPageSchema,
  })
  async collection(
    @Param('slug', { schema: slugSchema }) slug: string,
    @Query({ schema: collectionPageQuerySchema }) query: CollectionPageQuery,
  ): Promise<CollectionPage> {
    const page = await this.browse.collectionPage(slug, query);
    if (page === undefined) {
      throw new AppException('NOT_FOUND', { detail: 'There is no collection at this address.' });
    }
    return page;
  }

  @Get('compare')
  @ApiOperation({
    summary: 'Compare products side by side',
    description:
      `The cards of up to ${String(COMPARE_MAX_PRODUCTS)} products and one row for each ` +
      'specification their categories ask for, with "Not specified" where a product gives ' +
      'no value. A product that does not exist, or that the public may not see, is left out ' +
      'and named in `dropped`, as is every product after the last one compared. Nothing ' +
      'about stock is stated.',
  })
  @ApiQuery({
    name: 'slug',
    required: false,
    isArray: true,
    type: String,
    description: 'A product, by the slug of its page. Given once for each product.',
  })
  @ApiOkResponse({ description: 'The comparison.', standardSchema: compareResponseSchema })
  compare(@Query({ schema: compareQuerySchema }) query: CompareQuery): Promise<CompareResponse> {
    return this.browse.compare(query.slug);
  }
}
