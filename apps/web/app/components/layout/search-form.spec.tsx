import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRoutesStub, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUGGEST_DELAY_MS } from '~/lib/suggestions';
import { SearchForm } from './search-form';

// The suggestion list of the search box, with the request to the API stubbed.

const HINGES = {
  query: 'hin',
  categories: [{ slug: 'door-window-fittings', name: 'Door and window fittings' }],
  products: [
    { slug: 'butt-hinge', title: 'Butt hinge', sku: 'DEMO-DW-1001', demo: true },
    { slug: 'real-hinge', title: 'Real hinge', sku: 'RH-1', demo: false },
  ],
};
const BOLTS = {
  query: 'bolt',
  categories: [],
  products: [{ slug: 'hex-bolt', title: 'Hex bolt', sku: 'DEMO-FF-5001', demo: true }],
};

const answer = (body: unknown, ok = true): Response =>
  ({ ok, json: () => Promise.resolve(body) }) as Response;

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderForm() {
  const Stub = createRoutesStub([
    {
      path: '*',
      Component: () => (
        <>
          <SearchForm />
          <Where />
        </>
      ),
    },
  ]);
  render(<Stub initialEntries={['/']} />);
  return screen.getByRole<HTMLInputElement>('combobox');
}

function type(box: HTMLInputElement, text: string): void {
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: text } });
}

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(answer(HINGES));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('SearchForm suggestions', () => {
  it('says it has a list, closed, before anything is typed', () => {
    const box = renderForm();
    expect(box).toHaveAttribute('aria-autocomplete', 'list');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lists categories and products from the catalogue, with code and Demo label', async () => {
    const box = renderForm();
    type(box, 'hin');

    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'Door and window fittingsCategory',
      'Butt hingeCode DEMO-DW-1001Demo',
      'Real hingeCode RH-1',
    ]);
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(box).toHaveAttribute('aria-controls', screen.getByRole('listbox').id);
    expect(screen.getByTestId('suggestions-status')).toHaveTextContent(
      '3 suggestions. Use the arrow keys to choose one, or press Enter to search.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/search/suggest?q=hin');
  });

  it('waits for the typing to stop, and asks once', () => {
    vi.useFakeTimers();
    const box = renderForm();
    type(box, 'hi');
    act(() => void vi.advanceTimersByTime(SUGGEST_DELAY_MS - 50));
    type(box, 'hin');
    act(() => void vi.advanceTimersByTime(SUGGEST_DELAY_MS - 50));
    expect(fetchMock).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(60));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/search/suggest?q=hin');
  });

  it('does not ask for a single character', () => {
    vi.useFakeTimers();
    const box = renderForm();
    type(box, 'h');
    type(box, ' h ');
    act(() => void vi.advanceTimersByTime(SUGGEST_DELAY_MS * 4));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('goes through the list with the arrow keys, round and round', async () => {
    const box = renderForm();
    type(box, 'hin');
    const options = await screen.findAllByRole('option');
    expect(box).not.toHaveAttribute('aria-activedescendant');

    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(box).toHaveAttribute('aria-activedescendant', options[0]?.id);
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(options[1]).toHaveAttribute('aria-selected', 'false');

    fireEvent.keyDown(box, { key: 'ArrowUp' });
    expect(box).toHaveAttribute('aria-activedescendant', options[2]?.id);
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(box).toHaveAttribute('aria-activedescendant', options[0]?.id);
  });

  it('starts from the last suggestion when the first key is the up arrow', async () => {
    const box = renderForm();
    type(box, 'hin');
    const options = await screen.findAllByRole('option');
    fireEvent.keyDown(box, { key: 'ArrowUp' });
    expect(box).toHaveAttribute('aria-activedescendant', options[2]?.id);
  });

  it('opens the marked suggestion on Enter', async () => {
    const box = renderForm();
    type(box, 'hin');
    await screen.findAllByRole('option');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByTestId('where')).toHaveTextContent('/p/butt-hinge');
    });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });

  it('leaves Enter to the form when no suggestion is marked', async () => {
    const box = renderForm();
    type(box, 'hin');
    await screen.findAllByRole('option');
    // Not prevented: the browser submits the form, which searches for the text.
    expect(fireEvent.keyDown(box, { key: 'Enter' })).toBe(true);
    expect(screen.getByTestId('where')).toHaveTextContent('/');
  });

  it('opens a suggestion that is clicked', async () => {
    const box = renderForm();
    type(box, 'hin');
    const [category] = await screen.findAllByRole('option');
    if (category === undefined) throw new Error('no suggestion');
    // The box keeps the focus while the mouse goes down, or the list would close first.
    expect(fireEvent.mouseDown(category)).toBe(false);
    fireEvent.click(category);
    await waitFor(() => {
      expect(screen.getByTestId('where')).toHaveTextContent('/c/door-window-fittings');
    });
  });

  it('closes on Escape and keeps what was typed, and opens again on an arrow key', async () => {
    const box = renderForm();
    type(box, 'hin');
    await screen.findAllByRole('option');

    expect(fireEvent.keyDown(box, { key: 'Escape' })).toBe(false);
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(box).toHaveValue('hin');
    expect(screen.getByTestId('suggestions-status')).toBeEmptyDOMElement();

    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('closes when the box loses the focus', async () => {
    const box = renderForm();
    type(box, 'hin');
    await screen.findAllByRole('option');
    fireEvent.blur(box);
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });

  it('drops an answer that later typing has overtaken', async () => {
    let finishFirst: (response: Response) => void = () => {};
    fetchMock.mockReset();
    fetchMock
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finishFirst = resolve;
          }),
      )
      .mockResolvedValueOnce(answer(BOLTS));

    const box = renderForm();
    type(box, 'hin');
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);

    type(box, 'bolt');
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Hex boltCode DEMO-FF-5001Demo']);

    // The stub ignores the abort and answers anyway, as a slow network could.
    await act(async () => {
      finishFirst(answer(HINGES));
      await Promise.resolve();
    });
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Hex boltCode DEMO-FF-5001Demo',
    ]);
  });

  it('shows nothing left over from the text before', async () => {
    const box = renderForm();
    type(box, 'hin');
    await screen.findAllByRole('option');
    type(box, 'h');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(box).toHaveAttribute('aria-expanded', 'false');
  });

  it.each([
    ['the request fails', () => Promise.reject(new Error('offline'))],
    ['the API refuses', () => Promise.resolve(answer({ code: 'RATE_LIMITED' }, false))],
    ['the answer is not what was expected', () => Promise.resolve(answer('<html>'))],
    ['nothing matches', () => Promise.resolve(answer({ categories: [], products: [] }))],
  ])('stays an ordinary search box when %s', async (_name, respond) => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(respond);
    const box = renderForm();
    type(box, 'hin');
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('search')).getByRole('button', { name: 'Search' }),
    ).toBeEnabled();
  });
});
