import { purchaseListSchema, type PurchaseListSummary } from '@app/contracts';
import { data, Link } from 'react-router';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert, EmptyState, ErrorState } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { failureFor, type FormFailure } from '~/lib/form-state';
import { formatDateTimeIST } from '~/lib/format';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { listNameFormSchema } from '~/lib/saved-forms';
import { getPurchaseLists } from '~/lib/saved.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/account-purchase-lists';

const TITLE = 'Purchase lists';
const PATH = '/account/purchase-lists';

/** "At most 20 lists" may mean another tab made one: the lists are read again. */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireUser(server, request);
  const lists = await getPurchaseLists(server);
  const deleted = new URL(request.url).searchParams.get('notice') === 'deleted';
  return data({ csrfToken, lists, deleted }, { status: lists.status === 'ok' ? 200 : 503 });
}

/** The one change this page makes: a new list, which then opens. */
export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const form = await readForm(request);
  const checked = checkForm(listNameFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'POST',
    path: '/me/purchase-lists',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: purchaseListSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo(`${PATH}/${result.data.id}?notice=created`);
}

function NewListForm({
  csrfToken,
  failed,
}: {
  csrfToken: string;
  failed: FormFailure | undefined;
}) {
  const kit = useFormKit(listNameFormSchema, { failure: failed });
  return (
    <ValidatedForm kit={kit} csrfToken={csrfToken} labels={{ name: 'Name of the list' }}>
      <div className="max-w-md">
        <TextInput
          label="Name of the list"
          hint="For example the job or the site it is for."
          maxLength={80}
          autoComplete="off"
          {...kit.field('name')}
        />
      </div>
      <FormActions>
        <SubmitButton>Create the list</SubmitButton>
      </FormActions>
    </ValidatedForm>
  );
}

function ListRow({ list }: { list: PurchaseListSummary }) {
  return (
    <li
      className="rounded-lg border border-border bg-surface p-4 sm:p-5"
      data-testid="purchase-list"
    >
      <h2 className="font-sans text-lg font-semibold">
        <Link
          to={`${PATH}/${list.id}`}
          className={`${TEXT_LINK} inline-flex min-h-11 items-center wrap-anywhere`}
        >
          {list.name}
        </Link>
      </h2>
      <p>
        {list.lineCount === 0
          ? 'Nothing on it yet'
          : `${list.lineCount} ${list.lineCount === 1 ? 'line' : 'lines'}`}
      </p>
      <p className="mt-1 text-sm wrap-anywhere text-ink-muted">
        {list.businessName !== null ? `Made for ${list.businessName}. ` : ''}
        Last changed {formatDateTimeIST(list.updatedAt)}.
      </p>
    </li>
  );
}

/**
 * The buyer's purchase lists: named lists of sizes and quantities for buying again. A list is
 * its owner's alone and holds no price; what a line costs is worked out when it is in a cart.
 */
export default function AccountPurchaseLists({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, lists, deleted } = loaderData;

  return (
    <>
      <PageHeader variant="plain" trail={[ACCOUNT_ROOT, { label: TITLE }]} title={TITLE}>
        <p>
          Named lists of what you buy regularly. Put a whole list into your cart when you need it;
          nothing is ever ordered or charged by itself.
        </p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {deleted && actionData === undefined ? (
          <Alert tone="success" role="status" title="The list has been deleted." />
        ) : null}

        {lists.status !== 'ok' ? (
          <ErrorState
            title="Your purchase lists could not be loaded"
            reference={lists.status === 'unavailable' ? lists.reference : undefined}
          >
            <p>Nothing on them has been lost. Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            {lists.data.items.length === 0 ? (
              <EmptyState title="No purchase lists yet" icon="document">
                <p>Make one below, then add sizes to it from their product pages or by code.</p>
              </EmptyState>
            ) : (
              <ul className="space-y-4">
                {lists.data.items.map((list) => (
                  <ListRow key={list.id} list={list} />
                ))}
              </ul>
            )}
            <Section title="New list">
              {lists.data.items.length >= lists.data.maxLists && actionData === undefined ? (
                <p>
                  An account keeps at most {lists.data.maxLists} purchase lists. Delete one to make
                  another.
                </p>
              ) : (
                <NewListForm csrfToken={csrfToken} failed={failureFor(actionData)} />
              )}
            </Section>
          </>
        )}
      </div>
    </>
  );
}
