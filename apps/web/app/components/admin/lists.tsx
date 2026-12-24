import type { ReactNode } from 'react';
import { Form, Link } from 'react-router';
import { Button, TEXT_LINK } from '~/components/ui/button';
import { Alert } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';

// What the staff lists share around their tables: the search form, and the line that says a
// list is narrowed to one record.

interface ListSearchProps {
  /** Says what the box looks in: "Find by name". */
  label: string;
  hint?: string;
  /** What is searched for now. */
  q: string;
  /** The longest text the list's schema accepts. */
  maxLength: number;
  /** The address of the list as it is shown. The boxes start afresh whenever it changes. */
  current: string;
  /** Choices made outside the form that a search keeps, by their names in the address. */
  keep?: Readonly<Record<string, string | null>>;
  /** Further choices: a `Select`, a `Checkbox`. */
  children?: ReactNode;
}

/**
 * The search form of a staff list. A plain GET form: what is chosen is part of the address
 * and works without scripts. It names no page, so a new search starts at the first.
 */
export function ListSearch({
  label,
  hint,
  q,
  maxLength,
  current,
  keep = {},
  children,
}: ListSearchProps) {
  return (
    <Form
      key={current}
      method="get"
      role="search"
      className="mt-6 flex max-w-4xl flex-wrap items-end gap-3"
    >
      {Object.entries(keep).map(([name, value]) =>
        value === null || value === '' ? null : (
          <input key={name} type="hidden" name={name} value={value} readOnly />
        ),
      )}
      <div className="min-w-0 flex-1 basis-56">
        <TextInput
          label={label}
          {...(hint !== undefined ? { hint } : {})}
          name="q"
          type="search"
          defaultValue={q}
          maxLength={maxLength}
          optional
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      {children}
      <Button type="submit" variant="secondary">
        Find
      </Button>
    </Form>
  );
}

/** Whose records a list is narrowed to. The name is `null` when it could not be read. */
export interface ListBuyer {
  id: string;
  fullName: string | null;
}

interface OneBuyerProps {
  buyer: ListBuyer;
  /** What is listed: "orders". */
  what: string;
  /** The list of everybody's. */
  everything: string;
}

/** Says that a list holds the records of one customer, with the way back to them and out of it. */
export function OneBuyer({ buyer, what, everything }: OneBuyerProps) {
  const link = `${TEXT_LINK} inline-flex min-h-11 items-center`;
  return (
    <Alert tone="info" title={`Only the ${what} of ${buyer.fullName ?? 'one customer'} are listed`}>
      <p className="flex flex-wrap gap-x-6">
        <Link to={`/admin/customers/${buyer.id}`} className={link}>
          Open the customer
        </Link>
        <Link to={everything} className={link}>
          Show the {what} of everybody
        </Link>
      </p>
    </Alert>
  );
}
