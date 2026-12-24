import { MAX_LINE_QUANTITY, purchaseListSchema, removedSchema } from '@app/contracts';
import { data } from 'react-router';
import {
  CartAdditionsAnswer,
  PurchaseListLineCard,
  RefusedAlert,
} from '~/components/account/lists';
import { ButtonLink } from '~/components/ui/button';
import { Alert, EmptyState, ErrorState } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import {
  ActionButton,
  FormActions,
  SubmitButton,
  useFormKit,
  ValidatedForm,
} from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { cartLineFormSchema, cartLineRefFormSchema } from '~/lib/form-schemas';
import { failureFor, type FormFailure } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected } from '~/lib/forms.server';
import { notFound } from '~/lib/not-found';
import { additionsOf, listLineAddFormSchema, listNameFormSchema } from '~/lib/saved-forms';
import { getPurchaseList, putLinesInCart } from '~/lib/saved.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/account-purchase-list';

const TITLE = 'Purchase list';
const PATH = '/account/purchase-lists';
const LISTS = { label: 'Purchase lists', to: PATH };

const NOTICES: Record<string, string> = {
  created: 'The list has been made. Add the first size to it below.',
  renamed: 'The list has a new name.',
  added: 'Added to the list.',
  updated: 'The quantity has been changed.',
  removed: 'The line has been removed.',
};

/** A line the store refuses to change may have been taken off sale: the list is read again. */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/** Somebody else's list is "not found", exactly like one that does not exist. */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireUser(server, request);
  const list = await getPurchaseList(server, params.id);
  if (list.status === 'not_found') notFound();
  const query = new URL(request.url).searchParams;
  return data(
    {
      csrfToken,
      list,
      notice: NOTICES[query.get('notice') ?? ''] ?? null,
      // Asking first is a state of the page, so it works without scripts.
      confirmDelete: query.get('confirm') === 'delete',
    },
    { status: list.status === 'ok' ? 200 : 503 },
  );
}

/**
 * The changes to one list: its name, its lines, putting it into the cart, and deleting it.
 * The API finds the list and the line only among the caller's own. No form sends a price.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const form = await readForm(request);
  const known = cartLineRefFormSchema.safeParse({ id: params.id });
  if (!known.success) notFound();
  const { id } = known.data;
  const path = `/me/purchase-lists/${id}`;
  const back = (notice: string): never => goTo(`${PATH}/${id}?notice=${notice}`);

  switch (form.intent) {
    case 'rename': {
      const checked = checkForm(listNameFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'PATCH',
        path,
        body: checked.data,
        csrfToken: form.csrfToken,
        schema: purchaseListSchema,
      });
      return result.status === 'ok' ? back('renamed') : refused(server, form, result);
    }
    case 'delete': {
      const result = await apiSend(server, {
        method: 'DELETE',
        path,
        csrfToken: form.csrfToken,
        schema: removedSchema,
      });
      // A list that is already gone was deleted: sending the form twice is not an error.
      const gone = result.status === 'refused' && result.problem.code === 'NOT_FOUND';
      if (result.status !== 'ok' && !gone) return refused(server, form, result);
      return goTo(`${PATH}?notice=deleted`);
    }
    case 'line-add': {
      const checked = checkForm(listLineAddFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${path}/items`,
        body: checked.data,
        csrfToken: form.csrfToken,
        schema: purchaseListSchema,
      });
      return result.status === 'ok' ? back('added') : refused(server, form, result);
    }
    case 'line-update': {
      const checked = checkForm(cartLineFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'PATCH',
        path: `${path}/items/${checked.data.id}`,
        body: { quantity: checked.data.quantity },
        csrfToken: form.csrfToken,
        schema: purchaseListSchema,
      });
      return result.status === 'ok' ? back('updated') : refused(server, form, result);
    }
    case 'line-remove': {
      const checked = checkForm(cartLineRefFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'DELETE',
        path: `${path}/items/${checked.data.id}`,
        csrfToken: form.csrfToken,
        schema: purchaseListSchema,
      });
      const gone = result.status === 'refused' && result.problem.code === 'NOT_FOUND';
      if (result.status !== 'ok' && !gone) return refused(server, form, result);
      return back('removed');
    }
    case 'to-cart':
      return putLinesInCart(server, form, `${path}/add-to-cart`);
    default:
      return rejected(
        failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
      );
  }
}

interface ListFormProps {
  csrfToken: string;
  failed: FormFailure | undefined;
}

function AddLineForm({ csrfToken, failed }: ListFormProps) {
  const kit = useFormKit(listLineAddFormSchema, { failure: failed });
  return (
    <ValidatedForm
      kit={kit}
      csrfToken={csrfToken}
      intent="line-add"
      labels={{ sku: 'Product code', quantity: 'Quantity' }}
    >
      <div className="grid max-w-xl gap-4 sm:grid-cols-2">
        <TextInput
          label="Product code"
          hint="As the product’s page shows it for the size you want."
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={40}
          {...kit.field('sku')}
        />
        <TextInput
          label="Quantity"
          hint="In packs. A code that is on the list already has them added to its line."
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_LINE_QUANTITY}
          {...kit.field('quantity')}
        />
      </div>
      <FormActions>
        <SubmitButton variant="secondary">Add to the list</SubmitButton>
      </FormActions>
    </ValidatedForm>
  );
}

function RenameForm({ name, csrfToken, failed }: ListFormProps & { name: string }) {
  const kit = useFormKit(listNameFormSchema, { failure: failed, values: { name } });
  return (
    <ValidatedForm
      kit={kit}
      csrfToken={csrfToken}
      intent="rename"
      labels={{ name: 'Name of the list' }}
    >
      <div className="max-w-md">
        <TextInput
          label="Name of the list"
          maxLength={80}
          autoComplete="off"
          {...kit.field('name')}
        />
      </div>
      <FormActions>
        <SubmitButton variant="secondary">Save the name</SubmitButton>
      </FormActions>
    </ValidatedForm>
  );
}

/** Refusals of these forms are shown inside them; those of the buttons are at the top. */
const FIELD_FORMS: readonly (string | undefined)[] = ['rename', 'line-add'];

/**
 * One purchase list: its lines with what the catalogue says about each now. The page works
 * out no total, because the price of a quantity is the cart's to say. Putting the list into
 * the cart orders nothing; what happened to each line is then said line by line.
 */
export default function AccountPurchaseList({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, list, notice, confirmDelete } = loaderData;

  if (list.status !== 'ok') {
    return (
      <>
        <PageHeader variant="plain" trail={[ACCOUNT_ROOT, LISTS, { label: TITLE }]} title={TITLE} />
        <div className="mt-6">
          <ErrorState
            title="This list could not be loaded"
            reference={list.status === 'unavailable' ? list.reference : undefined}
            actions={
              <ButtonLink to={PATH} variant="secondary">
                Back to your lists
              </ButtonLink>
            }
          >
            <p>Nothing on it has been lost. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const { id, name, lines, businessName, canAddToCart, maxLines } = list.data;
  const failed = actionData?.ok === false ? actionData : undefined;
  const additions = additionsOf(actionData);
  const failedLine =
    failed?.intent === 'line-update'
      ? lines.find((line) => line.id === failed.values.id && line.size !== null)
      : undefined;
  const topFailure =
    failed !== undefined && failedLine === undefined && !FIELD_FORMS.includes(failed.intent)
      ? failed
      : undefined;
  const full = lines.length >= maxLines;

  return (
    <>
      <PageHeader variant="plain" trail={[ACCOUNT_ROOT, LISTS, { label: name }]} title={name}>
        <p>
          Each line as the store sells it now. Prices are worked out in your cart, for the quantity
          you buy.
          {businessName !== null ? ` Made for ${businessName}; only you can see it.` : ''}
        </p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {topFailure !== undefined ? (
          <RefusedAlert failed={topFailure} />
        ) : notice !== null && actionData === undefined ? (
          <Alert tone="success" role="status" title={notice} />
        ) : null}

        {additions !== undefined ? <CartAdditionsAnswer additions={additions} /> : null}

        {lines.length === 0 ? (
          <EmptyState title="Nothing on this list yet" icon="document">
            <p>Add a size by its code below, or from its product page.</p>
          </EmptyState>
        ) : (
          <>
            <Section title="Buy the whole list">
              {canAddToCart ? (
                <>
                  <p className="mb-4 max-w-prose">
                    Puts every line that can be bought into your cart, on top of what it holds
                    already. Nothing is ordered or charged until you go through the checkout.
                  </p>
                  <ActionButton csrfToken={csrfToken} intent="to-cart" variant="primary">
                    Add the whole list to the cart
                  </ActionButton>
                </>
              ) : (
                <p>No line of this list can be bought as it stands. Each one says why below.</p>
              )}
            </Section>
            <section aria-labelledby="list-lines">
              <h2 id="list-lines" className="text-xl">
                {lines.length} {lines.length === 1 ? 'line' : 'lines'}
              </h2>
              <ul className="mt-3 space-y-4">
                {lines.map((line) => (
                  <PurchaseListLineCard
                    // What is stored decides the fields: after a change the box shows it.
                    key={`${line.id}:${line.quantity}`}
                    line={line}
                    csrfToken={csrfToken}
                    failed={failedLine?.id === line.id ? failed : undefined}
                  />
                ))}
              </ul>
            </section>
          </>
        )}

        <Section title="Add a line">
          {full && failureFor(actionData, 'line-add') === undefined ? (
            <p>
              A purchase list holds at most {maxLines} different sizes. Remove one to add another.
            </p>
          ) : (
            <AddLineForm
              // After a line is added, the boxes are empty for the next one.
              key={lines.map((line) => `${line.id}:${line.quantity}`).join()}
              csrfToken={csrfToken}
              failed={failureFor(actionData, 'line-add')}
            />
          )}
        </Section>

        <Section title="Rename">
          <RenameForm
            key={name}
            name={name}
            csrfToken={csrfToken}
            failed={failureFor(actionData, 'rename')}
          />
        </Section>

        <Section title="Delete this list" id="delete">
          {confirmDelete ? (
            <>
              <p className="max-w-prose font-semibold">
                Delete this list and everything on it? It cannot be brought back. Your orders and
                your cart are not touched.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <ActionButton csrfToken={csrfToken} intent="delete" variant="primary">
                  Yes, delete the list
                </ActionButton>
                <ButtonLink to={`${PATH}/${id}`} variant="secondary">
                  Keep the list
                </ButtonLink>
              </div>
            </>
          ) : (
            <ButtonLink to={`${PATH}/${id}?confirm=delete#delete`} variant="secondary">
              Delete the list
            </ButtonLink>
          )}
        </Section>
      </div>
    </>
  );
}
