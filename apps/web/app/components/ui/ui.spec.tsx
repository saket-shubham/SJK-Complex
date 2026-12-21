import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Alert, Badge, EmptyState, ErrorState } from './feedback';
import { Select, TextInput } from './field';
import { ICON_NAMES, Icon } from './icon';
import { Breadcrumb, PageHeader } from './page-header';
import { Pagination, pageWindow } from './pagination';
import { DataTable, type Column } from './table';
import { Tabs } from './tabs';
import { ToastProvider, useToast } from './toast';

describe('Breadcrumb', () => {
  function renderTrail() {
    render(
      <MemoryRouter>
        <Breadcrumb
          trail={[
            { label: 'Categories', to: '/categories' },
            { label: 'Fasteners and fixings', to: '/c/fasteners-fixings' },
            { label: 'Hex bolt', to: '/p/hex-bolt' },
          ]}
        />
      </MemoryRouter>,
    );
    return screen.getByRole('navigation', { name: 'Breadcrumb' });
  }

  it('starts at the home page and links every step but the last', () => {
    const nav = renderTrail();
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Home', '/'],
      ['Categories', '/categories'],
      ['Fasteners and fixings', '/c/fasteners-fixings'],
    ]);
  });

  it('marks the last step as the current page and does not link it, even when given an address', () => {
    const nav = renderTrail();
    const current = within(nav).getByText('Hex bolt');
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current.closest('a')).toBeNull();
  });

  it('is an ordered list, so a screen reader announces the number of steps', () => {
    const nav = renderTrail();
    expect(within(nav).getByRole('list').tagName).toBe('OL');
    expect(within(nav).getAllByRole('listitem')).toHaveLength(4);
  });

  it('can start from an area of its own', () => {
    render(
      <MemoryRouter>
        <Breadcrumb root={{ label: 'Back office', to: '/admin' }} trail={[{ label: 'Orders' }]} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Back office' })).toHaveAttribute('href', '/admin');
    expect(screen.queryByRole('link', { name: 'Home' })).toBeNull();
  });
});

describe('PageHeader', () => {
  it('has the one top-level heading of the page', () => {
    render(
      <MemoryRouter>
        <PageHeader trail={[{ label: 'Help' }]} title="Help">
          <p>Answers about this site.</p>
        </PageHeader>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByText('Answers about this site.')).toBeInTheDocument();
  });
});

describe('pageWindow', () => {
  it.each([
    [1, 1, [1]],
    [1, 2, [1, 2]],
    [2, 3, [1, 2, 3]],
    [1, 5, [1, 2, 'gap', 5]],
    [3, 5, [1, 2, 3, 4, 5]],
    [5, 5, [1, 'gap', 4, 5]],
    [1, 12, [1, 2, 'gap', 12]],
    [3, 12, [1, 2, 3, 4, 'gap', 12]],
    [4, 12, [1, 2, 3, 4, 5, 'gap', 12]],
    [5, 20, [1, 'gap', 4, 5, 6, 'gap', 20]],
    [10, 12, [1, 'gap', 9, 10, 11, 12]],
    [12, 12, [1, 'gap', 11, 12]],
  ] as const)('page %i of %i offers %j', (page, pageCount, expected) => {
    expect(pageWindow(page, pageCount)).toEqual(expected);
  });

  it('always offers the first, the current and the last page, in order and once each', () => {
    for (let pageCount = 1; pageCount <= 30; pageCount += 1) {
      for (let page = 1; page <= pageCount; page += 1) {
        const numbers = pageWindow(page, pageCount).filter((entry) => entry !== 'gap');
        expect(numbers).toContain(1);
        expect(numbers).toContain(page);
        expect(numbers).toContain(pageCount);
        expect(numbers).toEqual([...new Set(numbers)].sort((a, b) => a - b));
      }
    }
  });
});

describe('Pagination', () => {
  function renderPages(page: number, pageCount: number) {
    render(
      <MemoryRouter>
        <Pagination
          page={page}
          pageCount={pageCount}
          hrefFor={(n) => `/search?q=bolt&page=${n}`}
          label="Search results"
        />
      </MemoryRouter>,
    );
  }

  it('renders nothing when there is only one page', () => {
    renderPages(1, 1);
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('links every other page and marks the current one', () => {
    renderPages(2, 12);
    const nav = screen.getByRole('navigation', { name: 'Search results: pages' });

    expect(within(nav).getByText('2').closest('[aria-current="page"]')).not.toBeNull();
    expect(within(nav).getByRole('link', { name: 'Page 1' })).toHaveAttribute(
      'href',
      '/search?q=bolt&page=1',
    );
    expect(within(nav).getByRole('link', { name: 'Page 12' })).toHaveAttribute(
      'href',
      '/search?q=bolt&page=12',
    );
    expect(within(nav).getByRole('link', { name: 'Previous' })).toHaveAttribute('rel', 'prev');
    expect(within(nav).getByRole('link', { name: 'Next' })).toHaveAttribute(
      'href',
      '/search?q=bolt&page=3',
    );
  });

  it('shows "Previous" and "Next" as plain text at the ends, not as dead links', () => {
    renderPages(1, 3);
    expect(screen.queryByRole('link', { name: 'Previous' })).toBeNull();
    expect(screen.getByText('Previous')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Next' })).toBeInTheDocument();
  });
});

describe('Tabs', () => {
  const ITEMS = [
    { id: 'description', label: 'Description', content: <p>About the item.</p> },
    { id: 'specifications', label: 'Specifications', content: <p>Sizes and finishes.</p> },
    { id: 'delivery', label: 'Delivery', content: <p>How it is sent.</p> },
  ];

  const selectedTab = () => screen.getByRole('tab', { selected: true });
  /** The panel whose class does not hide it. jsdom has no stylesheet, so the class is checked. */
  const openPanels = () =>
    screen
      .getAllByRole('tabpanel', { hidden: true })
      .filter((panel) => !panel.classList.contains('hidden'));

  it('opens the first panel and ties each tab to its panel', () => {
    render(<Tabs label="Product details" items={ITEMS} />);

    expect(screen.getByRole('tablist', { name: 'Product details' })).toBeInTheDocument();
    expect(selectedTab()).toHaveTextContent('Description');
    expect(openPanels()).toHaveLength(1);
    expect(openPanels()[0]).toHaveTextContent('About the item.');

    for (const tab of screen.getAllByRole('tab')) {
      const panel = document.getElementById(tab.getAttribute('aria-controls') ?? '');
      expect(panel).toHaveAttribute('role', 'tabpanel');
      expect(panel).toHaveAttribute('aria-labelledby', tab.id);
    }
  });

  it('keeps every panel in the page, so that all of it shows when scripts are off', () => {
    render(<Tabs label="Product details" items={ITEMS} />);
    expect(screen.getAllByRole('tabpanel', { hidden: true })).toHaveLength(3);
    expect(screen.getByText('How it is sent.')).toBeInTheDocument();
  });

  it('opens a tab when it is clicked', async () => {
    const user = userEvent.setup();
    render(<Tabs label="Product details" items={ITEMS} />);

    await user.click(screen.getByRole('tab', { name: 'Delivery' }));

    expect(selectedTab()).toHaveTextContent('Delivery');
    expect(openPanels()[0]).toHaveTextContent('How it is sent.');
  });

  it('moves between tabs with the arrow keys, Home and End, wrapping at the ends', async () => {
    const user = userEvent.setup();
    render(<Tabs label="Product details" items={ITEMS} />);

    await user.tab();
    expect(selectedTab()).toHaveFocus();

    await user.keyboard('{ArrowRight}');
    expect(selectedTab()).toHaveTextContent('Specifications');
    expect(selectedTab()).toHaveFocus();

    await user.keyboard('{End}');
    expect(selectedTab()).toHaveTextContent('Delivery');
    await user.keyboard('{ArrowRight}');
    expect(selectedTab()).toHaveTextContent('Description');
    await user.keyboard('{ArrowLeft}');
    expect(selectedTab()).toHaveTextContent('Delivery');
    await user.keyboard('{Home}');
    expect(selectedTab()).toHaveTextContent('Description');
    expect(openPanels()[0]).toHaveTextContent('About the item.');
  });

  it('has one stop in the tab order for the row of tabs, then the open panel', async () => {
    const user = userEvent.setup();
    render(<Tabs label="Product details" items={ITEMS} />);

    expect(screen.getAllByRole('tab').filter((tab) => tab.tabIndex === 0)).toHaveLength(1);
    await user.tab();
    await user.tab();
    expect(openPanels()[0]).toHaveFocus();
  });
});

describe('form fields', () => {
  it('ties the label, the hint and the error to the control', () => {
    render(
      <TextInput
        label="PIN code"
        hint="Six digits."
        error="Enter a six-digit PIN code."
        name="pin"
        defaultValue="12"
      />,
    );
    const input = screen.getByRole('textbox', { name: 'PIN code' });

    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription('Six digits. Enter a six-digit PIN code.');
    expect(input).toBeRequired();
  });

  it('is not marked invalid and has no error text when nothing is wrong', () => {
    render(<TextInput label="PIN code" hint="Six digits." name="pin" defaultValue="560001" />);
    const input = screen.getByRole('textbox', { name: 'PIN code' });

    expect(input).toBeValid();
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).toHaveAccessibleDescription('Six digits.');
  });

  it('says so in the label when a field is optional, and does not require it', () => {
    render(<TextInput label="Landmark" optional name="landmark" />);
    const input = screen.getByRole('textbox', { name: 'Landmark (optional)' });
    expect(input).not.toBeRequired();
    expect(input).not.toHaveAttribute('aria-describedby');
  });

  it('wires a select the same way', () => {
    render(
      <Select label="State" error="Choose a state." name="state" defaultValue="">
        <option value="">Choose</option>
        <option value="KA">Karnataka</option>
      </Select>,
    );
    const select = screen.getByRole('combobox', { name: 'State' });
    expect(select).toBeInvalid();
    expect(select).toHaveAccessibleDescription('Choose a state.');
  });
});

describe('DataTable', () => {
  interface Row {
    sku: string;
    title: string;
    price: string;
  }
  const COLUMNS: readonly Column<Row>[] = [
    { key: 'title', header: 'Product', cell: (row) => row.title, rowHeader: true },
    { key: 'sku', header: 'Code', cell: (row) => row.sku, nowrap: true },
    { key: 'price', header: 'Price', cell: (row) => row.price, align: 'right', nowrap: true },
  ];
  const ROWS: Row[] = [
    { sku: 'DEMO-1', title: 'Hinge', price: '₹180' },
    { sku: 'DEMO-2', title: 'Bolt', price: '₹240' },
  ];

  it('names the table, its columns and each row', () => {
    render(
      <DataTable caption="Demo products" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.sku} />,
    );

    expect(screen.getByRole('table', { name: 'Demo products' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Product',
      'Code',
      'Price',
    ]);
    expect(screen.getByRole('rowheader', { name: 'Hinge' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'Bolt DEMO-2 ₹240' })).toBeInTheDocument();
  });

  it('can be scrolled sideways from the keyboard', () => {
    render(
      <DataTable caption="Demo products" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.sku} />,
    );
    const frame = screen.getByRole('region', { name: 'Demo products' });
    expect(frame).toHaveAttribute('tabindex', '0');
  });

  it('has a minimum width to scroll within, unless it is a narrow table', () => {
    const { unmount } = render(
      <DataTable caption="Demo products" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.sku} />,
    );
    expect(screen.getByRole('table')).toHaveClass('min-w-[34rem]');
    unmount();

    render(
      <DataTable
        narrow
        caption="Demo products"
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(r) => r.sku}
      />,
    );
    expect(screen.getByRole('table')).not.toHaveClass('min-w-[34rem]');
    expect(screen.getByRole('region', { name: 'Demo products' })).toHaveAttribute('tabindex', '0');
  });

  it('keeps codes and money on one line', () => {
    render(
      <DataTable caption="Demo products" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.sku} />,
    );
    expect(screen.getByRole('cell', { name: 'DEMO-1' })).toHaveClass('whitespace-nowrap');
    expect(screen.getByRole('cell', { name: '₹180' })).toHaveClass('whitespace-nowrap');
    expect(screen.getByRole('rowheader', { name: 'Hinge' })).not.toHaveClass('whitespace-nowrap');
  });

  it('says so when there is nothing to list', () => {
    render(
      <DataTable
        caption="Demo products"
        columns={COLUMNS}
        rows={[]}
        rowKey={(r) => r.sku}
        empty="No products yet."
      />,
    );
    expect(screen.getByRole('cell', { name: 'No products yet.' })).toHaveAttribute('colspan', '3');
  });
});

describe('toasts', () => {
  function Trigger() {
    const toast = useToast();
    return (
      <>
        <button type="button" onClick={() => toast({ tone: 'success', message: 'Address saved' })}>
          Save
        </button>
        <button type="button" onClick={() => toast({ tone: 'danger', message: 'Could not save' })}>
          Fail
        </button>
      </>
    );
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('announces a message in a live region without moving focus', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    const log = screen.getByRole('log', { name: 'Notifications' });
    expect(log).toBeEmptyDOMElement();

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(within(log).getByText('Address saved')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
  });

  it('can be dismissed', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));

    expect(screen.queryByText('Address saved')).toBeNull();
  });

  it('removes a confirmation by itself, but leaves an error until it is dismissed', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );

    act(() => {
      screen.getByRole('button', { name: 'Save' }).click();
      screen.getByRole('button', { name: 'Fail' }).click();
    });
    expect(screen.getByText('Address saved')).toBeInTheDocument();
    expect(screen.getByText('Could not save')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(5_900);
    });
    expect(screen.getByText('Address saved')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.queryByText('Address saved')).toBeNull();
    expect(screen.getByText('Could not save')).toBeInTheDocument();
  });

  it('fails loudly when used outside its provider', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Trigger />)).toThrow('useToast needs a ToastProvider above it');
    quiet.mockRestore();
  });
});

describe('messages', () => {
  it('is read out when it is given a live role, and is otherwise simply part of the page', () => {
    render(
      <>
        <Alert tone="danger" title="This did not work" role="alert">
          <p>Try again.</p>
        </Alert>
        <Alert tone="info" title="A note">
          <p>Worth knowing.</p>
        </Alert>
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('This did not work');
    expect(screen.getByRole('alert')).toHaveTextContent('Try again.');
    expect(screen.getByText('A note').closest('[role]')).toBeNull();
  });

  it('says what is missing and offers a way on when there is nothing to show', () => {
    render(
      <EmptyState title="No results" actions={<a href="/categories">Browse categories</a>}>
        <p>Check the spelling.</p>
      </EmptyState>,
    );
    expect(screen.getByRole('heading', { name: 'No results' })).toBeInTheDocument();
    expect(screen.getByText('Check the spelling.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse categories' })).toBeInTheDocument();
  });

  it('gives a failure a reference the visitor can quote', () => {
    render(
      <ErrorState title="The catalogue could not be loaded" reference="req-123">
        <p>Try again in a moment.</p>
      </ErrorState>,
    );
    const alert = screen.getByRole('alert');
    expect(
      within(alert).getByRole('heading', { name: 'The catalogue could not be loaded' }),
    ).toBeInTheDocument();
    expect(within(alert).getByText('req-123')).toBeInTheDocument();
  });

  it('takes the heading level that fits where it stands', () => {
    render(
      <>
        <EmptyState title="Nothing on the page" />
        <ErrorState title="The page failed" />
        <EmptyState heading="h3" title="Nothing in the section" />
        <ErrorState heading="h3" title="The section failed" />
        <ErrorState heading="h4" title="The example failed" />
      </>,
    );
    const levels = (level: number) =>
      screen.getAllByRole('heading', { level }).map((heading) => heading.textContent);

    // On its own it stands in for the page's content, right under the page's heading.
    expect(levels(2)).toEqual(['Nothing on the page', 'The page failed']);
    expect(levels(3)).toEqual(['Nothing in the section', 'The section failed']);
    expect(levels(4)).toEqual(['The example failed']);
  });

  it('writes a label in words, never as colour alone', () => {
    render(<Badge tone="demo">Demo</Badge>);
    expect(screen.getByText('Demo')).toBeInTheDocument();
  });
});

describe('icons', () => {
  it.each(ICON_NAMES)('"%s" is drawn and hidden from screen readers', (name) => {
    const { container } = render(<Icon name={name} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg?.querySelector('path, circle, rect')).not.toBeNull();
  });
});
