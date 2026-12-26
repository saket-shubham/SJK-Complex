import type { ProductSummary } from '@app/contracts';

/** The words beside a stand-in: a picture that is not the store's own (ADR 0028). */
export const SAMPLE_PICTURE = 'Sample picture';

/** What a list says about its pictures. Every part is said only while it is true of the list. */
export function pictureNote(products: readonly Pick<ProductSummary, 'image'>[]): string {
  if (products.every((product) => product.image === undefined)) {
    return 'The pictures are the category drawing, not photographs.';
  }
  const parts: string[] = [];
  if (products.some((product) => product.image?.standIn === true)) {
    parts.push(
      `A picture marked “${SAMPLE_PICTURE}” is not of our own goods and may differ from the product.`,
    );
  }
  if (products.some((product) => product.image === undefined)) {
    parts.push('A product without a photograph shows the category drawing.');
  }
  return parts.join(' ');
}
