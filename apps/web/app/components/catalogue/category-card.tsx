import type { Category } from '@app/contracts';
import { Link } from 'react-router';
import { LINK_CARD, STRETCHED_LINK } from '~/components/ui/card';
import { CategoryIllustration } from './category-illustration';

interface CategoryCardProps {
  category: Category;
  /** The heading level that fits the page's outline where the card is used. */
  heading?: 'h2' | 'h3';
}

/** One category: its drawing, its name and, on a wide screen, what it covers. */
export function CategoryCard({ category, heading: Heading = 'h3' }: CategoryCardProps) {
  return (
    <div className={`${LINK_CARD} h-full`}>
      <div className="rounded-t-lg bg-sunken px-4 py-3">
        <CategoryIllustration slug={category.slug} className="mx-auto aspect-4/3 w-full max-w-44" />
      </div>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <Heading className="text-lg/6 sm:text-xl">
          <Link to={`/c/${category.slug}`} className={STRETCHED_LINK}>
            {category.name}
          </Link>
        </Heading>
        {/* Below 1024 px the cards are too narrow for a paragraph each: two to a row on a phone,
            four to a row on a tablet. */}
        <p className="mt-1 hidden text-sm text-ink-muted lg:block">{category.description}</p>
      </div>
    </div>
  );
}

/** Categories as a grid: two to a row on a phone, four from tablet width up. */
export function CategoryGrid({
  categories,
  heading,
}: {
  categories: readonly Category[];
  heading?: 'h2' | 'h3';
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
      {categories.map((category) => (
        <li key={category.slug}>
          <CategoryCard category={category} heading={heading} />
        </li>
      ))}
    </ul>
  );
}
