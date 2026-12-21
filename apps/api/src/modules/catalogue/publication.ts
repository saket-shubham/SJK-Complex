import type { PublicationBlocker } from '@app/contracts';
import { missingRequired, staleValues, type AttributeDefinition } from './attributes.js';

/** What the check needs to know about a product. Built from the database rows. */
export interface PublishableProduct {
  description: string;
  attributes: Readonly<Record<string, unknown>>;
  category: {
    status: 'active' | 'hidden';
    restricted: boolean;
    parent: { status: 'active' | 'hidden'; restricted: boolean } | null;
  };
  brand: { status: 'active' | 'inactive' } | null;
  /** The specifications its category asks for, inherited ones included. */
  definitions: readonly AttributeDefinition[];
  variants: readonly {
    sku: string;
    /** Only an `active` size is on sale; one shown as unavailable is not checked for a price. */
    status: 'active' | 'inactive' | 'unavailable';
    attributes: Readonly<Record<string, unknown>>;
    offer: {
      status: 'active' | 'inactive';
      saleMode: 'buy' | 'quote_only';
      priceMinor: number;
    } | null;
  }[];
}

/** The shortest description a product may be published with. */
export const MIN_DESCRIPTION_LENGTH = 20;

/**
 * Everything that stops a product from being shown to the public, in words staff can act
 * on. An empty list means it may be published.
 *
 * The same check runs when a published product is changed: a change that would leave it
 * incomplete is refused, so what the public sees is always something that passed.
 */
export function publicationBlockers(product: PublishableProduct): PublicationBlocker[] {
  const blockers: PublicationBlocker[] = [];
  const { category } = product;

  if (category.restricted || category.parent?.restricted === true) {
    blockers.push({
      code: 'CATEGORY_RESTRICTED',
      message: 'Its category is restricted: nothing in it may be sold.',
    });
  }
  if (category.status === 'hidden' || category.parent?.status === 'hidden') {
    blockers.push({
      code: 'CATEGORY_HIDDEN',
      message: 'Its category is hidden from the store.',
    });
  }
  if (product.brand?.status === 'inactive') {
    blockers.push({ code: 'BRAND_INACTIVE', message: 'Its brand is marked as not in use.' });
  }
  if (product.description.trim().length < MIN_DESCRIPTION_LENGTH) {
    blockers.push({
      code: 'DESCRIPTION_MISSING',
      message: `It needs a description of at least ${MIN_DESCRIPTION_LENGTH} characters.`,
    });
  }
  for (const problem of staleValues(product.definitions, product.attributes)) {
    blockers.push({ code: 'SPECIFICATION_INVALID', message: `${problem.message}.` });
  }

  const onSale = product.variants.filter((variant) => variant.status === 'active');
  if (onSale.length === 0) {
    blockers.push({
      code: 'NO_VARIANT',
      message: 'It needs at least one variant that is on sale.',
    });
  }
  for (const variant of onSale) {
    const { offer } = variant;
    if (offer === null || offer.status !== 'active') {
      blockers.push({ code: 'NO_PRICE', message: `${variant.sku} has no price.` });
    } else if (offer.saleMode === 'buy' && offer.priceMinor <= 0) {
      blockers.push({ code: 'NO_PRICE', message: `${variant.sku} needs a price above zero.` });
    }
    for (const problem of staleValues(product.definitions, variant.attributes)) {
      blockers.push({
        code: 'SPECIFICATION_INVALID',
        message: `${variant.sku}: ${problem.message}.`,
      });
    }
    // A required specification may be given once for the product or for each variant.
    const merged = { ...product.attributes, ...variant.attributes };
    for (const missing of missingRequired(product.definitions, merged)) {
      blockers.push({
        code: 'SPECIFICATION_MISSING',
        message: `${variant.sku} has no value for "${missing.label}", which its category requires.`,
      });
    }
  }
  return blockers;
}
