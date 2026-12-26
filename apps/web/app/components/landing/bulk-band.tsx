import type { ProductSummary } from '@app/contracts';
import { Link } from 'react-router';
import { bulkExample } from '~/lib/landing';

/**
 * The way to a bulk quotation, with an example list of products that the page has read. The
 * card is left out when the store sent too few of them to make a list.
 */
export function BulkBand({ products }: { products: readonly ProductSummary[] | null }) {
  const example = bulkExample(products);
  return (
    <section
      id="bulk"
      aria-labelledby="bulk-title"
      className="on-inverse kps-pegboard kps-shop-bulk"
    >
      <div className="kps-shop-section kps-bulk">
        <div>
          <h2 id="bulk-title">Buying for a project? Send one list.</h2>
          <p className="kps-bulk-text">
            Send one list of what you need and get one quotation to review, instead of buying item
            by item. You sign in to send the list, and nothing is charged until you accept a
            quotation and pay for the order.
          </p>
          <Link to="/bulk-quote" className="kps-bulk-button">
            Request a bulk quote
          </Link>
        </div>
        {example !== null ? (
          <div className="kps-bulk-card">
            <h3>An example list</h3>
            <ul>
              {example.lines.map((line) => (
                <li key={line.slug}>
                  <span>
                    {line.label !== null ? `${line.label} ` : null}
                    {line.title}
                  </span>
                  <strong>{line.packs}</strong>
                </li>
              ))}
            </ul>
            <p>{example.note}</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
