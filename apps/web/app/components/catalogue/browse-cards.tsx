import type { BrandCard, CollectionCard } from '@app/contracts';
import { Link } from 'react-router';
import { TEXT_LINK } from '~/components/ui/button';
import { LINK_CARD, STRETCHED_LINK } from '~/components/ui/card';
import { Badge } from '~/components/ui/feedback';
import { Icon } from '~/components/ui/icon';
import { SectionHeading } from '~/components/ui/page-header';

// The cards of brands and of collections: two more ways into the catalogue.

type HeadingLevel = 'h2' | 'h3' | 'h4';

export function productCountText(count: number): string {
  return `${String(count)} ${count === 1 ? 'product' : 'products'}`;
}

/** One brand: its name and how many of its products the store shows. */
export function BrandTile({
  brand,
  heading: Heading = 'h3',
}: {
  brand: BrandCard;
  heading?: HeadingLevel;
}) {
  return (
    <div className={`${LINK_CARD} h-full gap-1 p-4 sm:p-5`}>
      {brand.demo ? (
        <p>
          <Badge tone="demo">Demo</Badge>
        </p>
      ) : null}
      <Heading className="text-xl wrap-anywhere">
        <Link to={`/brands/${brand.slug}`} className={STRETCHED_LINK}>
          {brand.name}
        </Link>
      </Heading>
      <p className="text-ink-muted">{productCountText(brand.productCount)}</p>
    </div>
  );
}

export function BrandGrid({
  brands,
  heading,
}: {
  brands: readonly BrandCard[];
  heading?: HeadingLevel;
}) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
      {brands.map((brand) => (
        <li key={brand.slug}>
          <BrandTile brand={brand} heading={heading} />
        </li>
      ))}
    </ul>
  );
}

/** One collection: the job it is for, in the words of the staff who put it together. */
export function CollectionTile({
  collection,
  heading: Heading = 'h3',
}: {
  collection: CollectionCard;
  heading?: HeadingLevel;
}) {
  return (
    <div className={`${LINK_CARD} h-full gap-2 p-4 sm:p-5`}>
      {collection.demo ? (
        <p>
          <Badge tone="demo">Demo</Badge>
        </p>
      ) : null}
      <Heading className="text-xl wrap-anywhere">
        <Link to={`/collections/${collection.slug}`} className={STRETCHED_LINK}>
          {collection.title}
        </Link>
      </Heading>
      <p className="wrap-anywhere text-ink-muted">{collection.summary}</p>
      <p className="mt-auto flex items-center justify-between gap-3 text-sm text-ink-muted">
        {productCountText(collection.productCount)}
        <Icon name="arrow-right" className="size-5 text-link" />
      </p>
    </div>
  );
}

export function CollectionGrid({
  collections,
  heading,
}: {
  collections: readonly CollectionCard[];
  heading?: HeadingLevel;
}) {
  return (
    <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {collections.map((collection) => (
        <li key={collection.slug}>
          <CollectionTile collection={collection} heading={heading} />
        </li>
      ))}
    </ul>
  );
}

/**
 * The home page's links to the collections. Nothing at all while the store shows none.
 *
 * `ruled` draws them as columns under a rule instead of cards. Its classes are in
 * components/landing/shop.css, so it is for the home page's shopping sections only.
 */
export function CollectionsSection({
  collections,
  look = 'cards',
}: {
  collections: readonly CollectionCard[];
  look?: 'cards' | 'ruled';
}) {
  if (collections.length === 0) return null;
  const ruled = look === 'ruled';
  return (
    <section
      aria-labelledby="by-job"
      className={ruled ? 'kps-shop-section kps-shop-open' : 'page-width mt-12 md:mt-16'}
    >
      <SectionHeading
        id="by-job"
        title="Shop by job"
        action={
          <Link to="/collections" className={ruled ? `${TEXT_LINK} kps-shop-more` : TEXT_LINK}>
            All collections
          </Link>
        }
      >
        <p>Products that the store’s staff put together, each list for the job it names.</p>
      </SectionHeading>
      {ruled ? (
        <ul className="kps-columns">
          {collections.map((collection) => (
            <li key={collection.slug}>
              {collection.demo ? <p className="kps-word">Demo</p> : null}
              <h3>
                <Link to={`/collections/${collection.slug}`}>{collection.title}</Link>
              </h3>
              <p>{collection.summary}</p>
              <p>{productCountText(collection.productCount)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-6">
          <CollectionGrid collections={collections} />
        </div>
      )}
    </section>
  );
}
