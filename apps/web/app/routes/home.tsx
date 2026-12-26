import type { Category } from '@app/contracts';
import { data } from 'react-router';
import { CabinetStory } from '~/components/landing/cabinet-story';
import { ShopSections } from '~/components/landing/shop-sections';
import { dataOr } from '~/lib/api-result';
import { getCategories, getProducts } from '~/lib/catalogue.server';
import { getCollections } from '~/lib/collections.server';
import { assembleStory, demoOnPage } from '~/lib/landing';
import { getStoryProducts } from '~/lib/landing.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { serverContext } from '~/server-context';
import type { Route } from './+types/home';

/**
 * The home page is drawn in the peacock palette and in Archivo. The document (root.tsx) reads
 * this and puts the palette's class on <body>, so header and footer take it too.
 */
export const handle = { palette: 'peacock' } as const;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { path: '/', indexable: true });
}

export async function loader({ context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const [categories, featured, collections, storyProducts] = await Promise.all([
    getCategories(server),
    getProducts(server, { featured: true }),
    getCollections(server),
    getStoryProducts(server),
  ]);
  // The products of the page are one thing to a visitor: when either list did not come, the
  // story shows no product and the shopping sections say once that they could not be loaded.
  const products =
    featured.status === 'ok' && storyProducts.status === 'ok' ? storyProducts.data : null;
  const story = assembleStory(dataOr<Category[] | null>(categories, null), products);
  // The page still has its frame and its fixed parts without the catalogue, but it is not
  // the page it should be: say so in the status, so monitoring and crawlers know.
  const complete = categories.status === 'ok' && products !== null && collections.status === 'ok';
  return data(
    { categories, featured, storyProducts, collections: dataOr(collections, []), story },
    { status: complete ? 200 : 503 },
  );
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { categories, featured, storyProducts, collections, story } = loaderData;
  const shown =
    featured.status === 'ok' && storyProducts.status === 'ok' ? featured.data.items : null;

  return (
    <>
      <CabinetStory story={story} demo={demoOnPage(story, shown)} />
      <ShopSections
        categories={categories}
        featured={featured}
        storyProducts={storyProducts}
        collections={collections}
      />
    </>
  );
}
