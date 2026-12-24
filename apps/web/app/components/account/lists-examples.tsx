import {
  CART_ADDITION_ADDED_TEXT,
  NOT_SPECIFIED_TEXT,
  PURCHASE_LIST_LINE_STATE_TEXT,
  type CartAdditions,
  type CompareRow,
  type ProductSummary,
  type PurchaseListLine,
} from '@app/contracts';
import type { ReactNode } from 'react';
import { CompareLink, CompareTable } from '~/components/catalogue/compare';
import { KeepForLater } from '~/components/catalogue/save-controls';
import { CartAdditionsAnswer, PurchaseListLineFacts } from './lists';

// Worked examples for /design-system. The products are sample products of the catalogue, so
// that every link leads somewhere; the specifications and the outcomes are made up.

function Example({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="font-sans text-sm font-semibold tracking-wide text-ink-muted uppercase">
        {title}
      </h3>
      <div className="mt-3">{children}</div>
    </div>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <p className="mt-3 max-w-prose text-sm text-ink-muted">{children}</p>
);

const cell = (value: string | undefined) =>
  value === undefined ? { values: [], text: NOT_SPECIFIED_TEXT } : { values: [value], text: value };

function exampleRows(count: number): CompareRow[] {
  return [
    { code: 'material', label: 'Material', unit: null, values: ['Steel', 'Brass'] },
    { code: 'length', label: 'Length', unit: 'mm', values: ['40', undefined] },
  ].map(({ values, ...row }) => ({
    ...row,
    cells: Array.from({ length: count }, (_, index) => cell(values[index])),
  }));
}

function exampleLine(product: ProductSummary, state: 'can_buy' | 'quote_only'): PurchaseListLine {
  return {
    id: `00000000-0000-7000-8000-00000000000${state === 'can_buy' ? '1' : '2'}`,
    sku: product.sku,
    quantity: 2,
    product: { slug: product.slug, title: product.title, demo: product.demo },
    size: {
      name: null,
      pack: product.pack,
      price: product.price,
      saleMode: state === 'can_buy' ? 'buy' : 'quote_only',
      minQuantity: 1,
      quantityStep: 1,
    },
    state,
    message: PURCHASE_LIST_LINE_STATE_TEXT[state],
  };
}

function exampleAdditions(product: ProductSummary): CartAdditions {
  return {
    lines: [
      {
        sku: product.sku,
        title: product.title,
        variantName: null,
        demo: product.demo,
        quantity: 2,
        added: true,
        reason: null,
        message: CART_ADDITION_ADDED_TEXT,
        cartQuantity: 2,
      },
      {
        sku: 'EXAMPLE-0001',
        title: null,
        variantName: null,
        demo: false,
        quantity: 1,
        added: false,
        reason: 'NO_LONGER_SOLD',
        message: PURCHASE_LIST_LINE_STATE_TEXT.no_longer_sold,
        cartQuantity: null,
      },
    ],
    added: 1,
    notAdded: 1,
    cartLines: 1,
  };
}

/** The parts of the comparison, the wish list, the purchase lists and "Order again". */
export function ExampleKeeping({ products }: { products: readonly ProductSummary[] }) {
  const compared = products.slice(0, 2);
  const [first] = compared;
  if (first === undefined) return <p>Shown when the catalogue can be loaded.</p>;
  return (
    <>
      <Example title="Products side by side">
        <CompareTable products={compared} rows={exampleRows(compared.length)} />
        <Note>
          The specifications here are made up. On a narrow screen the table scrolls inside its own
          frame and the names of the rows stay in sight.
        </Note>
        <CompareLink product={first} comparison={[]} />
      </Example>
      <Example title="Keeping a product for later, as a signed-out visitor sees it">
        <KeepForLater
          saves={{ state: 'signed_out', signInTo: '/login' }}
          variant={null}
          severalSizes={false}
          csrfToken={null}
          outcome={undefined}
        />
      </Example>
      <Example title="Lines of a purchase list">
        <div className="max-w-2xl space-y-6">
          <PurchaseListLineFacts line={exampleLine(first, 'can_buy')} />
          <PurchaseListLineFacts line={exampleLine(first, 'quote_only')} />
        </div>
        <Note>
          What the catalogue says about each line now. There is no total: the cart works prices out.
        </Note>
      </Example>
      <Example title="What happened to each line put into the cart">
        <div className="max-w-2xl">
          <CartAdditionsAnswer additions={exampleAdditions(first)} />
        </div>
        <Note>These lines were not put into any cart. They are made up.</Note>
      </Example>
    </>
  );
}
