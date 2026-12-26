import { Link } from 'react-router';
import { DEMO_WORD, type StoryRow } from '~/lib/landing';

/** One product of a chapter: its name, what a pack holds and what the pack costs. */
export function ProductRow({ row }: { row: StoryRow }) {
  return (
    <li className="kps-row">
      <span className="kps-row-name">
        {row.demo ? <span className="kps-row-demo">{DEMO_WORD}</span> : null}
        <Link to={row.to} className="kps-link">
          {row.title}
        </Link>
      </span>
      <span className="kps-row-pack">
        {row.pack} ·{' '}
        {row.price !== null ? <strong className="kps-row-price">{row.price}</strong> : null}
        {row.price !== null && row.priceNote !== null ? ' ' : null}
        {row.priceNote}
      </span>
    </li>
  );
}
