import type { ProductSummary } from '@app/contracts';
import { Badge } from '~/components/ui/feedback';
import { SAMPLE_PICTURE } from '~/lib/pictures';
import { CategoryIllustration } from './category-illustration';

/**
 * The picture of a product beside its name, on a card or in the comparison: its photograph,
 * or the drawing of its category. Both take the same room, so a row that mixes them lines up
 * and nothing moves when a photograph arrives. The name stands next to it, so the picture
 * itself is not read out.
 */
export function ProductPicture({
  product,
  eager = false,
}: {
  product: Pick<ProductSummary, 'image' | 'category'>;
  /** Loads at once: for the pictures that are on the screen when the page opens. */
  eager?: boolean;
}) {
  const { image } = product;
  if (image === undefined) {
    return (
      <div className="flex aspect-4/3 w-full items-center justify-center">
        <CategoryIllustration slug={product.category.slug} className="aspect-4/3 w-full max-w-36" />
      </div>
    );
  }
  return (
    <img
      src={image.url}
      alt=""
      width={image.width}
      height={image.height}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      className="aspect-4/3 h-auto w-full rounded-sm bg-surface object-contain p-1"
    />
  );
}

/** Says that a picture is a stand-in, wherever one is shown. Nothing for any other picture. */
export function SamplePictureBadge({ image }: { image: ProductSummary['image'] }) {
  return image?.standIn === true ? <Badge tone="demo">{SAMPLE_PICTURE}</Badge> : null;
}
