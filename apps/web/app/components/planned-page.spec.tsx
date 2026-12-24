import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { PLANNED_ROUTES, type PlannedRoute } from '~/site/route-table';
import { PlannedPage } from './planned-page';

// Entries of this file's own, one for each area, so that these checks do not depend on which
// pages happen to be planned still.
const EXAMPLES: readonly PlannedRoute[] = [
  {
    id: 'example-store',
    path: 'example',
    title: 'Example page',
    phase: 12,
    area: 'store',
    requirement: 'FR-99',
    summary: 'A page of the public store that is not built.',
    points: ['Do one thing there.', 'Do another.'],
  },
  {
    id: 'example-account',
    path: 'account/example',
    title: 'Example account page',
    phase: 12,
    area: 'account',
    summary: 'A page of the account that is not built.',
    points: ['Do one thing there.'],
  },
  {
    id: 'example-admin',
    path: 'admin/example',
    title: 'Example staff page',
    phase: 12,
    area: 'admin',
    roles: 'Sales staff, administrators',
    summary: 'A page of the back office that is not built.',
    points: ['Do one thing there.'],
  },
];

function entry(id: string): PlannedRoute {
  const found = [...PLANNED_ROUTES, ...EXAMPLES].find((route) => route.id === id);
  if (found === undefined) throw new Error(`No planned route "${id}"`);
  return found;
}

function renderPage(id: string) {
  const route = entry(id);
  render(
    <MemoryRouter>
      <PlannedPage entry={route} />
    </MemoryRouter>,
  );
  return route;
}

describe('PlannedPage', () => {
  it('says plainly that the page is planned, and for which phase', () => {
    const route = renderPage('example-store');

    expect(screen.getByRole('heading', { level: 1, name: route.title })).toBeInTheDocument();
    expect(screen.getByText('Planned')).toBeInTheDocument();
    expect(screen.getAllByText(`Phase ${route.phase}`).length).toBeGreaterThan(0);
    expect(screen.getByText('This page is not built yet')).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(`planned for Phase ${route.phase} of the build`)),
    ).toBeInTheDocument();
  });

  it('says what the page will do', () => {
    const route = renderPage('example-store');

    expect(screen.getByText(route.summary)).toBeInTheDocument();
    const list = screen.getByRole('heading', { name: 'What you will be able to do here' })
      .nextElementSibling as HTMLElement;
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([...route.points]);
  });

  it('has nothing to fill in or press: it does not pretend to work', () => {
    renderPage('example-store');

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(document.querySelector('form')).toBeNull();
  });

  it('offers a store page a way back into the store', () => {
    renderPage('example-store');
    expect(screen.getByRole('link', { name: 'Browse the categories' })).toHaveAttribute(
      'href',
      '/categories',
    );
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
  });

  it('names the requirement the page serves', () => {
    const route = renderPage('example-store');
    expect(route.requirement).toBeDefined();
    expect(screen.getByText(route.requirement ?? '')).toBeInTheDocument();
  });

  describe('breadcrumb', () => {
    const crumbs = () =>
      within(screen.getByRole('navigation', { name: 'Breadcrumb' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent);

    it('puts a store page under the home page', () => {
      const route = renderPage('example-store');
      expect(crumbs()).toEqual(['Home', route.title]);
    });

    it('puts an account page under the account', () => {
      const route = renderPage('example-account');
      expect(crumbs()).toEqual(['Home', 'Your account', route.title]);
      expect(screen.getByRole('link', { name: 'Your account' })).toHaveAttribute(
        'href',
        '/account',
      );
    });

    it('starts a staff page at the back office, not at the store', () => {
      const route = renderPage('example-admin');
      expect(crumbs()).toEqual(['Back office', route.title]);
      expect(screen.getByRole('link', { name: 'Back office' })).toHaveAttribute('href', '/admin');
    });
  });

  it('says who will be allowed into a staff page', () => {
    const route = renderPage('example-admin');
    expect(screen.getByText('Who will have access')).toBeInTheDocument();
    expect(screen.getByText(route.roles ?? '')).toBeInTheDocument();
  });

  it.each(PLANNED_ROUTES.map((route) => [route.id] as const))(
    'renders "%s" with one top-level heading and the "Planned" label',
    (id) => {
      const route = renderPage(id);
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(route.title);
      expect(screen.getByText('Planned')).toBeInTheDocument();
    },
  );
});
