import type { ReactNode } from 'react';
import { PageHeader, type Crumb } from '~/components/ui/page-header';

interface NarrowPageProps {
  title: string;
  /** A sentence or two under the title. */
  intro?: ReactNode;
  /** The breadcrumb after "Home". The page's own title when left out. */
  trail?: readonly Crumb[];
  children: ReactNode;
}

/**
 * A page of the store that holds one short form or one message: sign in, register, the pages
 * that emailed links open. The column is kept narrow so that a form's fields are not wider
 * than what goes into them.
 */
export function NarrowPage({ title, intro, trail, children }: NarrowPageProps) {
  return (
    <>
      <PageHeader trail={trail ?? [{ label: title }]} title={title}>
        {intro}
      </PageHeader>
      <div className="page-width mt-8">
        <div className="max-w-xl space-y-6">{children}</div>
      </div>
    </>
  );
}
