// Server only: what the staff catalogue pages share when they talk to the API.
import {
  adminBrandListSchema,
  adminCategoryListSchema,
  adminProductSchema,
  idParamSchema,
  type AdminCategory,
  type AdminProduct,
} from '@app/contracts';
import type { ServerContext } from '~/server-context';
import { apiGet } from './api.server';
import { attributeRenames, attributesFrom } from './attribute-fields';
import type { ApiResult } from './api-result';
import { notFound } from './not-found';

/** One entry of a drop-down list. */
export interface Choice {
  id: string;
  label: string;
}

/** What a product can be filed under and assigned to. */
export interface ProductChoices {
  categories: Choice[];
  brands: Choice[];
}

/** "Fasteners and fixings › Wall plugs (hidden)": a category as a line in a list. */
export function categoryLabel(category: AdminCategory): string {
  const name =
    category.parent === null ? category.name : `${category.parent.name} › ${category.name}`;
  const notes = [
    ...(category.restricted ? ['restricted'] : []),
    ...(category.status === 'hidden' ? ['hidden'] : []),
  ];
  return notes.length === 0 ? name : `${name} (${notes.join(', ')})`;
}

/**
 * The lists a product form offers. Hidden categories and brands that are not in use are
 * listed too, and say so: a draft may be prepared under them, though it cannot be published.
 */
export async function getProductChoices(server: ServerContext): Promise<ApiResult<ProductChoices>> {
  const [categories, brands] = await Promise.all([
    apiGet(server, '/admin/categories', adminCategoryListSchema),
    apiGet(server, '/admin/brands', adminBrandListSchema),
  ]);
  if (categories.status !== 'ok') return categories;
  if (brands.status !== 'ok') return brands;
  return {
    status: 'ok',
    data: {
      categories: categories.data.items.map((category) => ({
        id: category.id,
        label: categoryLabel(category),
      })),
      brands: brands.data.items.map((brand) => ({
        id: brand.id,
        label: brand.status === 'active' ? brand.name : `${brand.name} (not in use)`,
      })),
    },
  };
}

/** An id from the address bar, or "not found" when the text is not an id at all. */
export function idOf(value: string | undefined): string {
  const id = idParamSchema.safeParse(value);
  if (!id.success) notFound();
  return id.data;
}

/** One product as staff see it. */
export function getAdminProduct(
  server: ServerContext,
  id: string,
): Promise<ApiResult<AdminProduct>> {
  return apiGet(server, `/admin/catalogue/products/${id}`, adminProductSchema);
}

/**
 * A size's form as the API takes it: the price under the API's name for it, and the
 * specification fields gathered into one object.
 */
export function variantBodyOf<T extends { price: number }>(
  checked: T,
  fields: Readonly<Record<string, string>>,
): Omit<T, 'price'> & { priceMinor: number; attributes: Record<string, string> } {
  const { price, ...rest } = checked;
  return { ...rest, priceMinor: price, attributes: attributesFrom(fields) };
}

/** The API's names for a size's fields, mapped to the form's. */
export function variantRenames(fields: Readonly<Record<string, string>>): Record<string, string> {
  return { priceMinor: 'price', ...attributeRenames(fields) };
}

/** A chosen file as base64 text, which is how the API takes a picture. */
export async function fileAsBase64(file: File): Promise<string> {
  return Buffer.from(await file.arrayBuffer()).toString('base64');
}
