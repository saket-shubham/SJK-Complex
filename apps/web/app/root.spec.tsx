import { render, screen } from '@testing-library/react';
import { createRoutesStub, data } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './root';

// The page shown when an address has no page, or when a page fails while it loads or renders.
// In the built site it stands inside the header and footer; here it is rendered on its own.

/** Renders the boundary the way the router does when a page's loader fails with `failure`. */
function renderFailure(failure: () => never) {
  const Stub = createRoutesStub([
    { path: '/', Component: () => <p>The page</p>, loader: failure, ErrorBoundary },
  ]);
  return render(<Stub />);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('error page', () => {
  it('says "Page not found" for an address that has no page, and offers two ways on', async () => {
    renderFailure(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- how a route answers 404
      throw data(null, { status: 404 });
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    expect(screen.getByText('Error 404')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Browse categories' })).toHaveAttribute(
      'href',
      '/categories',
    );
    expect(screen.queryByText('The page')).toBeNull();
  });

  it('says that something went wrong when a page fails, without calling it "not found"', async () => {
    vi.stubEnv('DEV', false);
    renderFailure(() => {
      throw new Error('connection string postgresql://app:secret@db/internal refused');
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeVisible();
    expect(
      screen.getByText('This page could not be shown. Try loading it again in a moment.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Error 404')).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toBeInTheDocument();
  });

  it('shows nothing of the failure itself to a visitor', async () => {
    vi.stubEnv('DEV', false);
    const { container } = renderFailure(() => {
      throw new Error('connection string postgresql://app:secret@db/internal refused');
    });
    await screen.findByRole('heading', { name: 'Something went wrong' });

    expect(container.textContent).not.toMatch(/postgresql|secret|refused|Error:|\bat\b .*\.tsx?/);
    expect(container.querySelector('pre')).toBeNull();
  });

  it('shows the failure to a developer running the site on their own machine', async () => {
    vi.stubEnv('DEV', true);
    const { container } = renderFailure(() => {
      throw new Error('the loader broke');
    });
    await screen.findByRole('heading', { name: 'Something went wrong' });

    expect(container.querySelector('pre')?.textContent).toContain('the loader broke');
  });

  it('treats a failed answer other than 404 as a failure, not as a missing page', async () => {
    vi.stubEnv('DEV', false);
    renderFailure(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- how a route answers 500
      throw data(null, { status: 500 });
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeVisible();
  });

  it('tells a signed-in visitor that a page is not for their account (403)', async () => {
    renderFailure(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- how a route answers 403
      throw data(null, { status: 403 });
    });

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'This page is not available to your account',
      }),
    ).toBeVisible();
    expect(screen.getByText('Error 403')).toBeVisible();
  });

  it('says that a page is unavailable, with the reference to quote (503)', async () => {
    renderFailure(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- how a route answers 503
      throw data({ reference: 'req-abc-123' }, { status: 503 });
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This page is unavailable right now' }),
    ).toBeVisible();
    expect(screen.getByText('req-abc-123')).toBeVisible();
  });
});
