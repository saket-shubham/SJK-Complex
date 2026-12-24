import {
  CART_ADDITIONS_NOTE,
  PURCHASE_LIST_LINE_STATE_TEXT,
  type CartAdditions,
  type PurchaseListLine,
} from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';
import { readableText } from '~/test/readable-text';
import { CartAdditionsAnswer, OrderAgain, PurchaseListLineCard } from './lists';

const inRouter = (element: ReactNode) => {
  const Stub = createRoutesStub([{ path: '/', Component: () => element }]);
  return render(<Stub />);
};

const LINE: PurchaseListLine = {
  id: '0193e7a0-0000-7000-8000-0000000000aa',
  sku: 'DEMO-1',
  quantity: 10,
  product: { slug: 'bolt', title: 'Hex bolt', demo: true },
  size: {
    name: 'M8',
    pack: { quantity: 10, unit: 'piece' },
    price: { amountMinor: 18_000, currency: 'INR' },
    saleMode: 'buy',
    minQuantity: 5,
    quantityStep: 5,
  },
  state: 'can_buy',
  message: PURCHASE_LIST_LINE_STATE_TEXT.can_buy,
};

const card = (line: PurchaseListLine) =>
  inRouter(
    <ul>
      <PurchaseListLineCard line={line} csrfToken="token" failed={undefined} />
    </ul>,
  );

describe('a line of a purchase list', () => {
  it('shows the size, the price of one pack and that it can be ordered, and no total', () => {
    card(LINE);
    const line = screen.getByTestId('list-line');
    expect(screen.getByRole('link', { name: 'Hex bolt' })).toHaveAttribute(
      'href',
      '/p/bolt?variant=DEMO-1',
    );
    expect(within(line).getByText('Demo product')).toBeInTheDocument();
    expect(screen.getByTestId('line-price')).toHaveTextContent('₹180 per pack of 10, demo price');
    expect(screen.getByLabelText('Packs')).toHaveValue(10);
    // 10 packs at ₹180: the page does not work that out, and says nothing about stock.
    expect(readableText(line)).not.toMatch(/1,800|in stock/);
  });

  it('says why a line cannot go into the cart', () => {
    card({
      ...LINE,
      state: 'not_enough_stock',
      message: PURCHASE_LIST_LINE_STATE_TEXT.not_enough_stock,
    });
    expect(screen.getByTestId('line-state')).toHaveTextContent(
      'The store does not have this many packs at present.',
    );
  });

  it('shows only the code of a size that is no longer sold, with a way to remove it', () => {
    card({
      ...LINE,
      product: null,
      size: null,
      state: 'no_longer_sold',
      message: PURCHASE_LIST_LINE_STATE_TEXT.no_longer_sold,
    });
    expect(screen.getByText('This size is no longer sold in the store.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByLabelText('Packs')).toBeNull();
    expect(
      screen.getByRole('button', { name: /^Remove.*DEMO-1 from the list$/ }),
    ).toBeInTheDocument();
  });

  it('shows no amount for a size sold on quotation', () => {
    card({
      ...LINE,
      size: LINE.size && {
        ...LINE.size,
        saleMode: 'quote_only',
        price: { amountMinor: 0, currency: 'INR' },
      },
      state: 'quote_only',
      message: PURCHASE_LIST_LINE_STATE_TEXT.quote_only,
    });
    expect(screen.getByTestId('line-price')).toHaveTextContent(/^Price on quotation$/);
  });
});

describe('CartAdditionsAnswer', () => {
  const additions: CartAdditions = {
    lines: [
      {
        sku: 'DEMO-1',
        title: 'Hex bolt',
        variantName: 'M8',
        demo: true,
        quantity: 2,
        added: true,
        reason: null,
        message: 'Added to your cart.',
        cartQuantity: 5,
      },
      {
        sku: 'OLD-1',
        title: null,
        variantName: null,
        demo: false,
        quantity: 1,
        added: false,
        reason: 'NO_LONGER_SOLD',
        message: 'This size is no longer sold in the store.',
        cartQuantity: null,
      },
    ],
    added: 1,
    notAdded: 1,
    cartLines: 1,
  };

  it('says line by line what was added and why not, that nothing was ordered, and leads on', () => {
    inRouter(<CartAdditionsAnswer additions={additions} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('1 line was added to your cart and 1 line was not');
    expect(status).toHaveTextContent(CART_ADDITIONS_NOTE);

    const [added, refused] = within(screen.getByTestId('cart-additions')).getAllByRole('listitem');
    expect(added).toHaveTextContent('Demo product');
    expect(added).toHaveTextContent('Your cart holds 5 packs of it now.');
    expect(refused).toHaveTextContent('OLD-1');
    expect(refused).toHaveTextContent('Not added');
    expect(refused).toHaveTextContent('This size is no longer sold in the store.');
    expect(screen.getByRole('link', { name: 'Go to your cart' })).toHaveAttribute('href', '/cart');
  });
});

describe('OrderAgain', () => {
  it('says before anything is pressed that nothing is ordered or charged', () => {
    inRouter(<OrderAgain csrfToken="token" />);
    expect(screen.getByText(/Nothing is ordered or charged until/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Put these in my cart' })).toBeInTheDocument();
  });
});
