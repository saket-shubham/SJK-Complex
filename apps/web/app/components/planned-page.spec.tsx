import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { PLANNED_ROUTES, type PlannedRoute } from '~/site/route-table';
import { PlannedPage } from './planned-page';

function entry(id: string): PlannedRoute {
  const found = PLANNED_ROUTES.find((route) => route.id === id);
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
    const route = renderPage('compare');

    expect(screen.getByRole('heading', { level: 1, name: route.title })).toBeInTheDocument();
    expect(screen.getByText('Planned')).toBeInTheDocument();
    expect(screen.getAllByText(`Phase ${route.phase}`).length).toBeGreaterThan(0);
    expect(screen.getByText('This page is not built yet')).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(`planned for Phase ${route.phase} of the build`)),
    ).toBeInTheDocument();
  });

  it('says what the page will do', () => {
    const route = renderPage('bulk-quote');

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
    renderPage('bulk-quote');

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(document.querySelector('form')).toBeNull();
  });

  it('offers a store page a way back into the store', () => {
    renderPage('compare');
    expect(screen.getByRole('link', { name: 'Browse the categories' })).toHaveAttribute(
      'href',
      '/categories',
    );
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
  });

  it('names the requirement the page serves', () => {
    const route = renderPage('bulk-quote');
    expect(route.requirement).toBeDefined();
    expect(screen.getByText(route.requirement ?? '')).toBeInTheDocument();
  });

  describe('breadcrumb', () => {
    const crumbs = () =>
      within(screen.getByRole('navigation', { name: 'Breadcrumb' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent);

    it('puts a store page under the home page', () => {
      const route = renderPage('compare');
      expect(crumbs()).toEqual(['Home', route.title]);
    });

    it('puts an account page under the account', () => {
      const route = renderPage('account-quotes');
      expect(crumbs()).toEqual(['Home', 'Your account', route.title]);
      expect(screen.getByRole('link', { name: 'Your account' })).toHaveAttribute(
        'href',
        '/account',
      );
    });

    it('starts a staff page at the back office, not at the store', () => {
      const route = renderPage('admin-quotes');
      expect(crumbs()).toEqual(['Back office', route.title]);
      expect(screen.getByRole('link', { name: 'Back office' })).toHaveAttribute('href', '/admin');
    });

    it('shows the back office start page as the only crumb', () => {
      renderPage('admin');
      expect(crumbs()).toEqual(['Back office']);
      expect(screen.queryByRole('link', { name: 'Back office' })).toBeNull();
    });
  });

  it('says who will be allowed into a staff page', () => {
    const route = renderPage('admin-quotes');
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
