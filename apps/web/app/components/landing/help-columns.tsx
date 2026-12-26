import { Link } from 'react-router';
import { SectionHeading } from '~/components/ui/page-header';
import { POLICIES } from '~/site/policies';

/** What a buyer may want to read before ordering, in the order of the columns. */
const ENTRIES: readonly { to: string; title: string; text: string }[] = [
  ...['delivery', 'returns'].flatMap((slug) =>
    POLICIES.filter((policy) => policy.slug === slug).map((policy) => ({
      to: `/policy/${policy.slug}`,
      title: policy.title,
      text: policy.summary,
    })),
  ),
  {
    to: '/help',
    title: 'Help',
    text: 'How to find products, how prices are shown and what this demonstration can do.',
  },
  { to: '/contact', title: 'Contact', text: 'How to reach the store once it opens.' },
];

export function HelpColumns() {
  return (
    <section id="help" aria-labelledby="help-title" className="kps-shop-section">
      <SectionHeading id="help-title" title="Before you order" />
      <ul className="kps-columns">
        {ENTRIES.map((entry) => (
          <li key={entry.to}>
            <h3>
              <Link to={entry.to}>{entry.title}</Link>
            </h3>
            <p>{entry.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
