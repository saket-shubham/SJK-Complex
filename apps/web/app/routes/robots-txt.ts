import { robotsTxt } from '~/lib/crawlers';
import { serverContext } from '~/server-context';
import type { Route } from './+types/robots-txt';

/** /robots.txt. Written per request, because what it says depends on a setting. */
export function loader({ context }: Route.LoaderArgs) {
  const { site } = context.get(serverContext);
  return new Response(robotsTxt(site), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
