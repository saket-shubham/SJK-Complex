import type { Category, CollectionCard, ProductSummary } from '@app/contracts';
import { CollectionsSection } from '~/components/catalogue/browse-cards';
import { ErrorState } from '~/components/ui/feedback';
import { SectionHeading } from '~/components/ui/page-header';
import type { ApiResult } from '~/lib/api-result';
import { pictureNote } from '~/lib/pictures';
import { BulkBand } from './bulk-band';
import { CategoryStrip } from './category-strip';
import { HelpColumns } from './help-columns';
import { PackTile } from './pack-tile';
import './shop.css';

export interface ShopSectionsProps {
  categories: ApiResult<readonly Category[]>;
  /** The products that staff put on the home page. */
  featured: ApiResult<{ items: readonly ProductSummary[] }>;
  /** The products of the cabinet story (`getStoryProducts`). */
  storyProducts: ApiResult<readonly ProductSummary[]>;
  collections: readonly CollectionCard[];
}

/** Everything below the cabinet story. The stylesheet is this component's own. */
export function ShopSections({
  categories,
  featured,
  storyProducts,
  collections,
}: ShopSectionsProps) {
  // The page's products are one answer: either it can show them all, or it says once that
  // they could not be loaded.
  const failed = [featured, storyProducts].find((result) => result.status !== 'ok');
  const shown = failed === undefined && featured.status === 'ok' ? featured.data.items : null;
  const read =
    shown !== null && storyProducts.status === 'ok' ? [...shown, ...storyProducts.data] : null;

  return (
    <>
      <div aria-hidden="true" className="kps-ply" />
      <div className="kps-shop">
        <CategoryStrip categories={categories} />
        <CollectionsSection collections={collections} look="ruled" />
        <section id="products" aria-labelledby="products-title" className="kps-shop-section">
          <SectionHeading id="products-title" title="See what is in the pack">
            {shown !== null && shown.length > 0 ? (
              <p>
                {shown.some((product) => product.image === undefined)
                  ? 'Where a product has a drawing of its own, the picture shows as many pieces as one pack holds, up to 50. The orange ones are fittings of the cabinet above.'
                  : 'Every product is sold by the stated pack.'}
                {shown.some((product) => product.image !== undefined)
                  ? ` ${pictureNote(shown.filter((product) => product.image !== undefined))}`.trimEnd()
                  : null}
                {shown.some((product) => product.demo)
                  ? ` These are sample items. Their names, codes and prices are made up, ${
                      shown.every((product) => product.image === undefined)
                        ? 'the pictures are drawings and not photographs, '
                        : ''
                    }and none of them is delivered.`
                  : null}
              </p>
            ) : undefined}
          </SectionHeading>
          {shown === null ? (
            <div className="kps-shop-body">
              <ErrorState
                heading="h3"
                title="The products could not be loaded"
                reference={failed?.status === 'unavailable' ? failed.reference : undefined}
              >
                <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
              </ErrorState>
            </div>
          ) : shown.length > 0 ? (
            <ul className="kps-tiles">
              {shown.map((product) => (
                <li key={product.slug}>
                  <PackTile product={product} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="kps-shop-body">No products are shown here at the moment.</p>
          )}
        </section>
        <BulkBand products={read} />
        <HelpColumns />
      </div>
    </>
  );
}
