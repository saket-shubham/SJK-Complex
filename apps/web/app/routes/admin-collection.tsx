import {
  adminCollectionDetailSchema,
  COLLECTION_STATUS_LABELS,
  type AdminCollectionDetail,
  type AdminCollectionProduct,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { OnOffPill, Outcome } from '~/components/admin/catalogue';
import { COLLECTION_LABELS, CollectionWordingFields } from '~/components/admin/collection-fields';
import { Sku } from '~/components/admin/stock';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { Textarea, TextInput } from '~/components/ui/field';
import {
  ActionButton,
  FormActions,
  SubmitButton,
  useFormKit,
  ValidatedForm,
} from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { apiSend } from '~/lib/api.server';
import { idOf } from '~/lib/catalogue-admin.server';
import {
  collectionAddFormSchema,
  collectionFormSchema,
  collectionMoveFormSchema,
  collectionRemoveFormSchema,
  collectionVisibilityFormSchema,
  moved,
} from '~/lib/collection-forms';
import { getAdminCollection } from '~/lib/collections.server';
import { reasonFormSchema } from '~/lib/form-schemas';
import { acceptedFor, failureFor, successFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/admin-collection';

const LIST = { label: 'Collections', to: '/admin/collections' };

/** A change is refused when somebody else changed the collection first: it is read again. */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Collection | Back office', indexable: false });
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { user, csrfToken } = await requireStaff(server, request, 'staff_catalogue');
  const collection = await getAdminCollection(server, idOf(params.id));
  if (collection.status === 'not_found') notFound();
  return data(
    {
      csrfToken,
      collection,
      isAdmin: user.roles.includes('admin'),
      created: new URL(request.url).searchParams.get('notice') === 'created',
    },
    { status: collection.status === 'ok' ? 200 : 503 },
  );
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');
  const base = `/admin/collections/${idOf(params.id)}`;
  const form = await readForm(request);
  const { csrfToken } = form;
  const schema = adminCollectionDetailSchema;
  const unrecognised = () =>
    rejected(failure(form, { message: 'This form was not recognised. Nothing was changed.' }));

  switch (form.intent) {
    case 'wording': {
      const checked = checkForm(collectionFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'PATCH',
        path: base,
        body: checked.data,
        csrfToken,
        schema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The collection has been saved.');
    }
    case 'visibility': {
      // What the store puts in front of the public is an administrator's decision. The API
      // checks as well.
      await requireStaff(server, request, 'admin');
      const checked = checkForm(collectionVisibilityFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/visibility`,
        body: checked.data,
        csrfToken,
        schema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(
        form,
        result.data.status === 'shown'
          ? 'The collection is now shown. The change is in the audit log.'
          : 'The collection is now hidden. The change is in the audit log.',
      );
    }
    case 'add-product': {
      const checked = checkForm(collectionAddFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/products`,
        body: checked.data,
        csrfToken,
        schema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The product has been added at the end.');
    }
    case 'remove-product': {
      const checked = checkForm(collectionRemoveFormSchema, form);
      if (!checked.ok) return unrecognised();
      const result = await apiSend(server, {
        method: 'DELETE',
        path: `${base}/products/${checked.data.productId}`,
        csrfToken,
        schema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The product has been taken out of the collection.');
    }
    case 'move-up':
    case 'move-down': {
      const checked = checkForm(collectionMoveFormSchema, form);
      if (!checked.ok) return unrecognised();
      const direction = form.intent === 'move-up' ? 'up' : 'down';
      const productIds = moved(checked.data.order, checked.data.productId, direction);
      if (productIds === null) return unrecognised();
      const result = await apiSend(server, {
        method: 'PUT',
        path: `${base}/order`,
        body: { productIds },
        csrfToken,
        schema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      const place = productIds.indexOf(checked.data.productId);
      const title = result.data.products[place]?.title ?? 'The product';
      return success(form, `${title} is now number ${String(place + 1)}.`);
    }
    default:
      return unrecognised();
  }
}

interface PartProps {
  collection: AdminCollectionDetail;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

function Wording({ collection, csrfToken, outcome }: PartProps) {
  const kit = useFormKit(collectionFormSchema, {
    failure: failureFor(outcome, 'wording'),
    values: {
      title: collection.title,
      summary: collection.summary,
      sortOrder: String(collection.sortOrder),
    },
  });

  return (
    <Section title="Wording and place">
      <Outcome saved={successFor(outcome, 'wording')} />
      <div className="mb-5">
        <DetailList
          items={[
            [
              'Address in the store',
              <span key="address" className="font-mono font-normal">
                /collections/{collection.slug}
              </span>,
            ],
          ]}
        />
      </div>
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="wording" labels={COLLECTION_LABELS}>
        <CollectionWordingFields kit={kit} />
        <FormActions>
          <SubmitButton>Save collection</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

/** Whether the public can see the collection now, and why not when it cannot. */
function visibilityText({ status, publicCount }: AdminCollectionDetail): string {
  if (status === 'hidden') return 'The public cannot see this collection.';
  if (publicCount === 0) {
    return 'This collection is shown, but it is not listed in the store: the public can see none of its products.';
  }
  return `This collection is in the store, with ${String(publicCount)} ${
    publicCount === 1 ? 'product' : 'products'
  } that the public can see.`;
}

function Visibility({ collection, csrfToken, outcome, isAdmin }: PartProps & { isAdmin: boolean }) {
  const shown = collection.status === 'shown';
  // What the browser checks is the reason. The action checks what the button asks for too.
  const kit = useFormKit(reasonFormSchema, {
    failure: failureFor(outcome, 'visibility'),
  });

  return (
    <Section
      title="In the store"
      aside={<OnOffPill on={shown}>{COLLECTION_STATUS_LABELS[collection.status]}</OnOffPill>}
      description={visibilityText(collection)}
    >
      <Outcome saved={successFor(outcome, 'visibility')} />
      {isAdmin ? (
        <ValidatedForm
          kit={kit}
          csrfToken={csrfToken}
          intent="visibility"
          labels={{ status: 'Show or hide', reason: 'Reason' }}
        >
          <input type="hidden" name="status" value={shown ? 'hidden' : 'shown'} readOnly />
          <Textarea
            label="Reason"
            hint="Why, and who decided. Kept in the audit log. At least 5 characters."
            rows={3}
            maxLength={500}
            {...kit.field('reason')}
          />
          <FormActions>
            <SubmitButton variant="secondary">
              {shown ? 'Hide this collection' : 'Show this collection'}
            </SubmitButton>
          </FormActions>
        </ValidatedForm>
      ) : (
        <p className="max-w-prose">Only an administrator can show or hide a collection.</p>
      )}
    </Section>
  );
}

function productColumns(
  products: readonly AdminCollectionProduct[],
  csrfToken: string,
): readonly Column<AdminCollectionProduct>[] {
  // Every "Move" button sends the order the page shows, so that a list somebody else changed
  // in the meantime is refused and not overwritten.
  const order = products.map(({ productId }) => productId).join(',');
  const placeOf = (product: AdminCollectionProduct) => products.indexOf(product);

  return [
    {
      key: 'place',
      header: 'Place',
      align: 'right',
      cell: (product) => placeOf(product) + 1,
    },
    {
      key: 'product',
      header: 'Product',
      rowHeader: true,
      cell: (product) => (
        <>
          <Link to={`/admin/catalogue/${product.productId}`} className={TEXT_LINK}>
            {product.title}
          </Link>
          {product.demo ? (
            <span className="ml-2">
              <Badge tone="demo">Demo product</Badge>
            </span>
          ) : null}
        </>
      ),
    },
    {
      key: 'sku',
      header: 'Product code',
      cell: (product) =>
        product.sku === null ? (
          <span className="text-ink-muted">No size yet</span>
        ) : (
          <Sku>{product.sku}</Sku>
        ),
    },
    {
      key: 'public',
      header: 'In the store',
      nowrap: true,
      cell: (product) => (
        <OnOffPill on={product.isPublic}>{product.isPublic ? 'Yes' : 'Not shown'}</OnOffPill>
      ),
    },
    {
      key: 'change',
      header: 'Change',
      cell: (product) => {
        const { productId, title } = product;
        const place = placeOf(product);
        return (
          <div className="flex flex-wrap items-center gap-2">
            {place > 0 ? (
              <ActionButton csrfToken={csrfToken} intent="move-up" fields={{ productId, order }}>
                Move up<span className="sr-only">: {title}</span>
              </ActionButton>
            ) : null}
            {place < products.length - 1 ? (
              <ActionButton csrfToken={csrfToken} intent="move-down" fields={{ productId, order }}>
                Move down<span className="sr-only">: {title}</span>
              </ActionButton>
            ) : null}
            <ActionButton csrfToken={csrfToken} intent="remove-product" fields={{ productId }}>
              Remove<span className="sr-only">: {title}</span>
            </ActionButton>
          </div>
        );
      },
    },
  ];
}

const BUTTON_INTENTS = ['remove-product', 'move-up', 'move-down'] as const;

/** The first answer among those of the section's lone buttons. */
function ofButtons<T>(read: (intent: string) => T | undefined): T | undefined {
  for (const intent of BUTTON_INTENTS) {
    const answer = read(intent);
    if (answer !== undefined) return answer;
  }
  return undefined;
}

function Products({ collection, csrfToken, outcome }: PartProps) {
  const { products, maxProducts } = collection;
  const kit = useFormKit(collectionAddFormSchema, {
    failure: failureFor(outcome, 'add-product'),
    accepted: acceptedFor(outcome, 'add-product'),
  });

  return (
    <Section
      title="Products"
      description="In the order the public sees them. A product that is not in the store stays here and is not shown to the public."
    >
      <Outcome
        saved={
          successFor(outcome, 'add-product') ?? ofButtons((intent) => successFor(outcome, intent))
        }
        failed={ofButtons((intent) => failureFor(outcome, intent))}
        fallback="The products could not be changed"
      />
      <div className="space-y-6">
        <DataTable
          caption={`${String(products.length)} of at most ${String(maxProducts)} products`}
          columns={productColumns(products, csrfToken)}
          rows={products}
          rowKey={(product) => product.productId}
          empty="This collection has no products yet."
        />
        <ValidatedForm
          kit={kit}
          csrfToken={csrfToken}
          intent="add-product"
          labels={{ sku: 'Product code' }}
        >
          <div className="max-w-sm">
            <TextInput
              label="Product code"
              hint="The code of any size of the product to add. It goes to the end of the list."
              maxLength={40}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              {...kit.field('sku')}
            />
          </div>
          <FormActions>
            <SubmitButton variant="secondary">Add product</SubmitButton>
          </FormActions>
        </ValidatedForm>
      </div>
    </Section>
  );
}

export default function AdminCollectionPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, collection, isAdmin, created } = loaderData;

  if (collection.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[LIST, { label: 'Collection' }]}
          title="Collection"
        />
        <div className="mt-6">
          <ErrorState
            title="This collection could not be loaded"
            reference={collection.status === 'unavailable' ? collection.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const record = collection.data;
  const part = { collection: record, csrfToken, outcome: actionData };
  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[LIST, { label: record.title }]}
        title={record.title}
        labels={record.demo ? <Badge tone="demo">Demo</Badge> : undefined}
      />

      <div className="mt-6 space-y-6">
        {created && actionData === undefined ? (
          <Alert tone="success" role="status" title="The collection has been added">
            <p>
              It is hidden. Add its products below; an administrator can then show it in the store.
            </p>
          </Alert>
        ) : null}
        <Products {...part} />
        <Wording key={JSON.stringify([record.title, record.summary, record.sortOrder])} {...part} />
        <Visibility key={record.status} {...part} isAdmin={isAdmin} />
      </div>
    </>
  );
}
