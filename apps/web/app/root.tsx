import archivo from '@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2?url';
import barlowSemibold from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-600-normal.woff2?url';
import interRegular from '@fontsource/inter/files/inter-latin-400-normal.woff2?url';
import interSemibold from '@fontsource/inter/files/inter-latin-600-normal.woff2?url';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useMatches,
  useRouteLoaderData,
} from 'react-router';
import type { Route } from './+types/root';
import { AdminChrome } from './components/layout/admin-chrome';
import {
  NavigationProgress,
  useFocusMainOnNavigation,
} from './components/layout/navigation-progress';
import { StoreFooter } from './components/layout/store-footer';
import { StoreHeader } from './components/layout/store-header';
import { ButtonLink } from './components/ui/button';
import { ToastProvider } from './components/ui/toast';
import { dataOr } from './lib/api-result';
import { getCartCount } from './lib/cart.server';
import { getCategories } from './lib/catalogue.server';
import { pageMeta } from './lib/seo';
import { getViewer } from './lib/session.server';
import { serverContext } from './server-context';
import { BAND_COLOUR, paletteOf, type Palette } from './site/palette';
import './styles/fonts.css';
import './app.css';

// The font files a page needs straight away, by the palette it is drawn in: the three that
// nearly every page uses, or the one file of the home page's typeface. Asking for them early
// lets text appear in its final shape; the other files are fetched only by pages that use
// them. The document's head asks (see Layout), because a `links` export cannot tell which
// page is being shown.
const PRELOADED_FONTS: Readonly<Record<Palette, readonly string[]>> = {
  default: [interRegular, interSemibold, barlowSemibold],
  peacock: [archivo],
};

export const links: Route.LinksFunction = () => [
  { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
];

/**
 * What every page needs: the site settings for links and search engines, the categories for
 * the header and footer, who is signed in and how many lines their cart has. It never fails:
 * without the API the site still has its frame.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const [categories, viewer, cartLines] = await Promise.all([
    getCategories(server),
    getViewer(server),
    getCartCount(server),
  ]);
  return { site: server.site, categories, viewer, cartLines };
}

/**
 * Tags for the pages this file renders itself ("not found", "something went wrong") and for
 * any route that has none of its own. None of those is something to show a search engine.
 */
export function meta({ error }: Route.MetaArgs): Route.MetaDescriptors {
  if (error === undefined) return pageMeta(undefined, { indexable: false });
  return pageMeta(undefined, { title: describeError(error).title, indexable: false });
}

interface ErrorText {
  /** The small line above the heading. */
  label: string;
  title: string;
  explanation: string;
  /** The request reference to quote, when the failure was on our side. */
  reference?: string;
}

/** The words of the error page, by what went wrong. */
function describeError(error: unknown): ErrorText {
  const status = isRouteErrorResponse(error) ? error.status : undefined;
  if (status === 404) {
    return {
      label: 'Error 404',
      title: 'Page not found',
      explanation:
        'There is no page at this address. It may have moved, or the address may be mistyped.',
    };
  }
  if (status === 403) {
    return {
      label: 'Error 403',
      title: 'This page is not available to your account',
      explanation:
        'You are signed in, but your account does not have access to this page. If you think it should, ask an administrator.',
    };
  }
  if (status === 503 && isRouteErrorResponse(error)) {
    const reference = (error.data as { reference?: unknown } | null)?.reference;
    return {
      label: 'Error 503',
      title: 'This page is unavailable right now',
      explanation:
        'We could not check who is signed in, so this page cannot be shown. Nothing has been lost. Try loading it again in a moment.',
      ...(typeof reference === 'string' ? { reference } : {}),
    };
  }
  return {
    label: 'Error',
    title: 'Something went wrong',
    explanation: 'This page could not be shown. Try loading it again in a moment.',
  };
}

/**
 * Which frame the current page sits in. Staff pages say so with `handle.chrome` on their
 * layout route (routes/admin-layout.tsx); everything else is the store.
 *
 * The back-office frame is for staff only. Anyone else who asks for a staff address is
 * refused inside the store's frame, and so never sees the back-office menu.
 */
function useChrome(): 'store' | 'admin' {
  const matches = useMatches();
  const data = useRouteLoaderData<typeof loader>('root');
  const admin = matches.some(
    (match) => (match.handle as { chrome?: unknown } | undefined)?.chrome === 'admin',
  );
  return admin && data?.viewer?.isStaff === true ? 'admin' : 'store';
}

/**
 * Which colours and typeface the current page is drawn in. A page says so with
 * `handle.palette` on its route (routes/home.tsx); every other page has the store's own.
 */
function usePalette(): Palette {
  return paletteOf(useMatches());
}

/** The document around every page, including the error pages below. */
export function Layout({ children }: { children: ReactNode }) {
  const data = useRouteLoaderData<typeof loader>('root');
  const chrome = useChrome();
  const palette = usePalette();
  const categories = dataOr(data?.categories, []);
  const viewer = data?.viewer ?? null;

  useFocusMainOnNavigation();

  // Marks the moment the page becomes interactive. Until then it is plain HTML that still
  // works: links navigate and forms submit. Browser tests wait for this mark before clicking.
  useEffect(() => {
    document.documentElement.dataset.hydrated = 'true';
  }, []);

  return (
    <html lang="en-IN">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content={BAND_COLOUR[palette]} />
        <Meta />
        {PRELOADED_FONTS[palette].map((href) => (
          <link
            key={href}
            rel="preload"
            href={href}
            as="font"
            type="font/woff2"
            // Browsers fetch fonts without credentials; the preload must be made the same way
            // or the file is downloaded twice.
            crossOrigin="anonymous"
          />
        ))}
        <Links />
        {/* Shows what scripts would otherwise reveal, such as every panel of a set of tabs. */}
        <noscript>
          <link rel="stylesheet" href="/no-script.css" />
        </noscript>
      </head>
      <body
        className={
          palette === 'peacock'
            ? 'flex min-h-screen flex-col palette-peacock'
            : 'flex min-h-screen flex-col'
        }
      >
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:text-ink"
        >
          Skip to main content
        </a>
        <NavigationProgress />

        {chrome === 'admin' ? (
          <AdminChrome viewer={viewer}>{children}</AdminChrome>
        ) : (
          <>
            <StoreHeader
              categories={categories}
              signedIn={viewer !== null}
              cartLines={data?.cartLines ?? null}
            />
            <main id="main" tabIndex={-1} className="flex-1">
              {children}
            </main>
            <StoreFooter categories={categories} />
          </>
        )}

        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  // One client per rendered application: on the server that is one per request, so nothing
  // fetched for one visitor can be served to another.
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <Outlet />
      </ToastProvider>
    </QueryClientProvider>
  );
}

/** Shown when no route matches the address, or when a page fails to load or render. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const text = describeError(error);
  const expected = isRouteErrorResponse(error) && [403, 404, 503].includes(error.status);
  const chrome = useChrome();

  return (
    <div className={chrome === 'admin' ? '' : 'page-width py-10 md:py-14'}>
      <div className="max-w-2xl">
        <p className="font-mono text-sm text-ink-muted">{text.label}</p>
        <h1 className="mt-2 text-3xl md:text-4xl">{text.title}</h1>
        <p className="mt-3 text-lg text-ink-muted">{text.explanation}</p>
        {text.reference !== undefined ? (
          <p className="mt-3 text-sm text-ink-muted">
            Reference: <span className="font-mono wrap-anywhere">{text.reference}</span>
          </p>
        ) : null}
        <p className="mt-6 flex flex-wrap gap-3">
          <ButtonLink to="/">Go to the home page</ButtonLink>
          <ButtonLink to="/categories" variant="secondary">
            Browse categories
          </ButtonLink>
        </p>

        {/* The technical detail is for the developer's own machine and is never built into the
            production bundle. */}
        {import.meta.env.DEV && !expected && error instanceof Error ? (
          <pre className="mt-6 overflow-x-auto rounded-lg bg-sunken p-4 font-mono text-sm">
            {error.stack ?? error.message}
          </pre>
        ) : null}
      </div>
    </div>
  );
}
