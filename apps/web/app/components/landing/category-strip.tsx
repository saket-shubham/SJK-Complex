import type { Category } from '@app/contracts';
import { Link } from 'react-router';
import { TEXT_LINK } from '~/components/ui/button';
import { ErrorState } from '~/components/ui/feedback';
import { SectionHeading } from '~/components/ui/page-header';
import type { ApiResult } from '~/lib/api-result';
import { symbolOfCategory } from '~/lib/landing';
import { SymbolOrBox } from './pack-tile';

const COUNTS = [
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
];

/** "Eight categories, one store", counted from what the store sent. */
export function categoriesTitle(count: number | null): string {
  const word = count === null ? undefined : COUNTS[count - 1];
  if (word === undefined) return 'Product categories';
  return `${word} ${count === 1 ? 'category' : 'categories'}, one store`;
}

/** The arrow of the approved design. */
function Arrow() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 14" className="kps-arrow">
      <path d="M1 7h16M12 1.5L18 7l-6 5.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
    </svg>
  );
}

/** The store's categories as one ruled strip, or the notice that they could not be loaded. */
export function CategoryStrip({ categories }: { categories: ApiResult<readonly Category[]> }) {
  return (
    <section
      id="categories"
      aria-labelledby="categories-title"
      className="kps-shop-section kps-shop-open"
    >
      <SectionHeading
        id="categories-title"
        title={categoriesTitle(categories.status === 'ok' ? categories.data.length : null)}
        action={
          <Link to="/categories" className={`${TEXT_LINK} kps-shop-more`}>
            All categories
          </Link>
        }
      />
      {categories.status === 'ok' ? (
        <ul className="kps-cats">
          {categories.data.map((category) => (
            <li key={category.slug}>
              <Link to={`/c/${category.slug}`}>
                <SymbolOrBox symbol={symbolOfCategory(category.slug)} />
                <span>{category.navLabel}</span>
                <Arrow />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="kps-shop-body">
          <ErrorState
            heading="h3"
            title="The categories could not be loaded"
            reference={categories.status === 'unavailable' ? categories.reference : undefined}
          >
            <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      )}
    </section>
  );
}
