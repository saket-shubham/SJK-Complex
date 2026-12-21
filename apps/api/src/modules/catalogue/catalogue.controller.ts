import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  StreamableFile,
  applyDecorators,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  MAX_FILTER_VALUES,
  PRODUCT_SORTS,
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_SORTS,
  SUGGEST_MIN_LENGTH,
  categoryFiltersQuerySchema,
  categoryListResponseSchema,
  categorySchema,
  listingFiltersSchema,
  productDetailSchema,
  productListQuerySchema,
  productPageSchema,
  relatedProductsSchema,
  searchQuerySchema,
  searchResponseSchema,
  slugSchema,
  suggestQuerySchema,
  suggestResponseSchema,
  type Category,
  type CategoryFiltersQuery,
  type CategoryListResponse,
  type ListingFilters,
  type ProductDetail,
  type ProductListQuery,
  type ProductPage,
  type RelatedProducts,
  type SearchQuery,
  type SearchResponse,
  type SuggestQuery,
  type SuggestResponse,
} from '@app/contracts';
import { AppException } from '../../platform/errors/app-exception.js';
import { Public } from '../../platform/http/access.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { z } from 'zod';
import { CatalogueService } from './catalogue.service.js';
import { MediaService } from './media.service.js';

/** The name of a stored picture: made by the server, never a path. */
const mediaKeySchema = z.string().regex(/^[a-z0-9-]{1,60}\.(png|jpg|webp)$/);

/** Documents the two paging parameters every list endpoint accepts. */
const ApiPagingQueries = (): MethodDecorator =>
  applyDecorators(
    ApiQuery({
      name: 'page',
      required: false,
      schema: { type: 'integer', minimum: 1, default: 1 },
    }),
    ApiQuery({
      name: 'pageSize',
      required: false,
      schema: { type: 'integer', minimum: 1, maximum: 100, default: 24 },
    }),
  );

/** Documents the filters every product list accepts. */
const ApiFilterQueries = (): MethodDecorator =>
  applyDecorators(
    ApiQuery({
      name: 'brand',
      required: false,
      isArray: true,
      type: String,
      description: `Only these brands, by slug. May be repeated, up to ${String(MAX_FILTER_VALUES)} times.`,
    }),
    ApiQuery({
      name: 'attr',
      required: false,
      isArray: true,
      type: String,
      description:
        'Only products with this specification value, written as code, colon, value: ' +
        '`material:Brass`. May be repeated. Values of one specification widen the list, ' +
        'different specifications narrow it. A code the category does not filter by is ignored.',
    }),
    ApiQuery({
      name: 'priceMin',
      required: false,
      schema: { type: 'integer', minimum: 0 },
      description: 'Lowest price of one pack, in paise.',
    }),
    ApiQuery({
      name: 'priceMax',
      required: false,
      schema: { type: 'integer', minimum: 0 },
      description: 'Highest price of one pack, in paise.',
    }),
  );

/**
 * The published catalogue, readable by anyone.
 *
 * Only products that staff have published are answered here, and only while their category
 * is shown and they have something on sale. A product that is sample data says so with
 * `demo: true`. There is no stock information here, because none exists yet; whether the
 * store delivers to a PIN code is answered by `GET /delivery/check`.
 */
@ApiTags('Catalogue')
@ApiProblemResponse()
@Public()
@Controller()
export class CatalogueController {
  constructor(
    private readonly catalogue: CatalogueService,
    private readonly media: MediaService,
  ) {}

  @Get('categories')
  @ApiOperation({ summary: 'List categories', description: 'Every published category.' })
  @ApiOkResponse({ description: 'The categories.', standardSchema: categoryListResponseSchema })
  async listCategories(): Promise<CategoryListResponse> {
    return { items: await this.catalogue.listCategories() };
  }

  @Get('categories/:slug')
  @ApiOperation({ summary: 'One category' })
  @ApiParam({ name: 'slug', description: 'The category as it appears in page addresses.' })
  @ApiOkResponse({ description: 'The category.', standardSchema: categorySchema })
  async category(@Param('slug', { schema: slugSchema }) slug: string): Promise<Category> {
    const category = await this.catalogue.findCategory(slug);
    if (category === undefined) {
      throw new AppException('NOT_FOUND', { detail: 'There is no category at this address.' });
    }
    return category;
  }

  @Get('categories/:slug/filters')
  @ApiOperation({
    summary: 'What a category can be filtered by',
    description:
      'The brands and the specification values that occur among the products of the ' +
      'category, each with the number of products it would leave, and the range of prices. ' +
      'The specifications are the ones staff marked as filters for this category, so two ' +
      'categories answer different ones. Send the filters already chosen to get counts that ' +
      'take them into account.',
  })
  @ApiParam({ name: 'slug', description: 'The category as it appears in page addresses.' })
  @ApiFilterQueries()
  @ApiOkResponse({ description: 'The filters.', standardSchema: listingFiltersSchema })
  async categoryFilters(
    @Param('slug', { schema: slugSchema }) slug: string,
    @Query({ schema: categoryFiltersQuerySchema }) query: CategoryFiltersQuery,
  ): Promise<ListingFilters> {
    const filters = await this.catalogue.categoryFilters(slug, query);
    if (filters === undefined) {
      throw new AppException('NOT_FOUND', { detail: 'There is no category at this address.' });
    }
    return filters;
  }

  @Get('products')
  @ApiOperation({
    summary: 'List products',
    description:
      'One page of product cards. A category that does not exist gives an empty list. ' +
      'Each price is for one pack, in paise. The price a list sorts and filters by is the ' +
      'one its cards show: that of the first size of each product. An item sold by ' +
      'quotation has no price: it comes last in an order by price and is outside every ' +
      'price range.',
  })
  @ApiQuery({
    name: 'category',
    required: false,
    description: 'Only this category (its slug) and its subcategories.',
  })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: PRODUCT_SORTS,
    description: 'Left out: the order in which the products were added.',
  })
  @ApiFilterQueries()
  @ApiQuery({
    name: 'featured',
    required: false,
    enum: ['true', 'false'],
    description: '`true` for the items chosen for the home page only.',
  })
  @ApiPagingQueries()
  @ApiOkResponse({ description: 'One page of products.', standardSchema: productPageSchema })
  listProducts(
    @Query({ schema: productListQuerySchema }) query: ProductListQuery,
  ): Promise<ProductPage> {
    return this.catalogue.listProducts(query);
  }

  @Get('products/:slug')
  @ApiOperation({
    summary: 'One product',
    description:
      'What a product card shows, and with it the description, the specifications, every ' +
      'variant on sale with its price, and the approved pictures. A product that is not ' +
      'published answers 404, the same as one that does not exist.',
  })
  @ApiParam({ name: 'slug', description: 'The product as it appears in page addresses.' })
  @ApiOkResponse({ description: 'The product.', standardSchema: productDetailSchema })
  async product(@Param('slug', { schema: slugSchema }) slug: string): Promise<ProductDetail> {
    const product = await this.catalogue.findProduct(slug);
    if (product === undefined) {
      throw new AppException('NOT_FOUND', { detail: 'There is no product at this address.' });
    }
    return product;
  }

  @Get('products/:slug/related')
  @ApiOperation({
    summary: 'Related products',
    description:
      'Up to four other products of the same category, those that share the most ' +
      'specification values with this one first. The rule is fixed and says nothing about ' +
      'what anyone bought or looked at.',
  })
  @ApiParam({ name: 'slug', description: 'The product as it appears in page addresses.' })
  @ApiOkResponse({ description: 'The related products.', standardSchema: relatedProductsSchema })
  async related(@Param('slug', { schema: slugSchema }) slug: string): Promise<RelatedProducts> {
    const related = await this.catalogue.relatedProducts(slug);
    if (related === undefined) {
      throw new AppException('NOT_FOUND', { detail: 'There is no product at this address.' });
    }
    return related;
  }

  @Get('media/:key')
  @Header('X-Content-Type-Options', 'nosniff')
  // A picture never changes under its name: a new upload gets a new name.
  @Header('Cache-Control', 'public, max-age=86400')
  @ApiOperation({
    summary: 'A product picture',
    description:
      'Only a picture that staff have approved, of a product that is public. Anything else ' +
      'answers 404.',
  })
  @ApiParam({ name: 'key', description: "The file, as named in a product's `images`." })
  @ApiOkResponse({ description: 'The picture file.' })
  async picture(@Param('key', { schema: mediaKeySchema }) key: string): Promise<StreamableFile> {
    const file = await this.media.openForPublic(key);
    return new StreamableFile(file.stream, {
      type: file.contentType,
      length: file.size,
      disposition: 'inline',
    });
  }

  @Get('search')
  @ApiOperation({
    summary: 'Search categories and products',
    description:
      'Matches names, brands, categories, specification values and product codes. Every ' +
      'word searched for must be found; a word may be the beginning of a longer one, a ' +
      'plural also finds its singular, and words the store knows as synonyms find each ' +
      'other. An exact product code comes first, then a match in the name. Where nothing ' +
      'matches the text as typed and a word of it is close to a word of the catalogue, the ' +
      'results are for the corrected text, which `correctedQuery` then holds.',
  })
  @ApiQuery({
    name: 'q',
    required: true,
    description: 'What to search for.',
    schema: { type: 'string', minLength: 1, maxLength: SEARCH_QUERY_MAX_LENGTH },
  })
  @ApiQuery({
    name: 'category',
    required: false,
    description: 'Only products of this category (its slug) and its subcategories.',
  })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: SEARCH_SORTS,
    description: 'Left out: best match first.',
  })
  @ApiFilterQueries()
  @ApiPagingQueries()
  @ApiOkResponse({
    description: 'Matching categories and products, and what the products can be narrowed by.',
    standardSchema: searchResponseSchema,
  })
  search(@Query({ schema: searchQuerySchema }) query: SearchQuery): Promise<SearchResponse> {
    return this.catalogue.search(query);
  }

  @Get('search/suggest')
  @ApiOperation({
    summary: 'Suggestions while typing',
    description:
      'A few categories and products for text that is still being typed, found by the same ' +
      'rules as the search. Spelling is not corrected here.',
  })
  @ApiQuery({
    name: 'q',
    required: true,
    description: 'What has been typed so far.',
    schema: { type: 'string', minLength: SUGGEST_MIN_LENGTH, maxLength: SEARCH_QUERY_MAX_LENGTH },
  })
  @ApiOkResponse({ description: 'The suggestions.', standardSchema: suggestResponseSchema })
  suggest(@Query({ schema: suggestQuerySchema }) query: SuggestQuery): Promise<SuggestResponse> {
    return this.catalogue.suggest(query);
  }
}
