// Server only: the products of the home page's cabinet story, as the store shows them now.
import { COMPARE_MAX_PRODUCTS, type ProductSummary } from '@app/contracts';
import type { ServerContext } from '~/server-context';
import type { ApiResult } from './api-result';
import { STORY_PRODUCTS, storyProductsIn } from './landing';
import { getComparison } from './saved.server';

/**
 * The story's products in the groups they are asked for. The comparison sets at most
 * `COMPARE_MAX_PRODUCTS` side by side and leaves the rest out, so no group is larger.
 *
 * Every written slug is asked for as it stands. One that could not be a product's address
 * would make the API refuse its whole request, so there may be none: the spec of
 * `site/landing-story.ts` holds every written slug to the catalogue's schema, and the spec
 * beside this file every slug that is asked for.
 */
function storyRequests(): string[][] {
  const groups: string[][] = [];
  for (let start = 0; start < STORY_PRODUCTS.length; start += COMPARE_MAX_PRODUCTS) {
    groups.push(STORY_PRODUCTS.slice(start, start + COMPARE_MAX_PRODUCTS));
  }
  return groups;
}

/**
 * The products the story names, as the public may see them now, in the written order.
 *
 * They are read with the comparison (`GET /compare`), the one public answer that gives the
 * cards of products named by slug: the story does not depend on what staff put on the home
 * page. A product the public may not see is simply not in the answer, and its row is then
 * left out. What is sent is passed on as it came: name, pack, price and the demo mark.
 *
 * `unavailable` when any of the requests is: half a story would leave rows out for no reason
 * a visitor could see, so the page then shows none and says once that the catalogue did not
 * answer.
 */
export async function getStoryProducts(
  server: ServerContext,
): Promise<ApiResult<ProductSummary[]>> {
  const answers = await Promise.all(storyRequests().map((slugs) => getComparison(server, slugs)));

  const sent: ProductSummary[] = [];
  for (const answer of answers) {
    if (answer.status === 'unavailable') return answer;
    if (answer.status === 'not_found') {
      // The comparison answers whatever is asked for, with nothing in it if need be. A 404
      // means that the API has no such route, which is a fault and not an empty answer.
      server.reportError(
        new Error('The API answered 404 for GET /compare'),
        'API request failed: GET /compare',
      );
      return { status: 'unavailable', reference: server.requestId };
    }
    sent.push(...answer.data.products);
  }
  return { status: 'ok', data: storyProductsIn(sent) };
}
