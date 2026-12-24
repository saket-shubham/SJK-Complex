import {
  adminCollectionDetailSchema,
  COLLECTION_STATUS_LABELS,
  type AdminCollection,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { OnOffPill } from '~/components/admin/catalogue';
import { COLLECTION_LABELS, CollectionWordingFields } from '~/components/admin/collection-fields';
import { TEXT_LINK } from '~/components/ui/button';
import { Badge, ErrorState } from '~/components/ui/feedback';
import { Checkbox } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { collectionNewFormSchema } from '~/lib/collection-forms';
import { getAdminCollections } from '~/lib/collections.server';
import { failureFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-collections';

const TITLE = 'Collections';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_catalogue');
  const collections = await getAdminCollections(server);
  return data({ csrfToken, collections }, { status: collections.status === 'ok' ? 200 : 503 });
}

/** Adding a collection. It starts hidden, whoever adds it. */
export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');
  const form = await readForm(request);
  const checked = checkForm(collectionNewFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'POST',
    path: '/admin/collections',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: adminCollectionDetailSchema,
  });
  // The address is made from the title, so a refused address is about the title.
  if (result.status !== 'ok') return refused(server, form, result, { rename: { slug: 'title' } });
  return goTo(`/admin/collections/${result.data.id}?notice=created`);
}

const COLUMNS: readonly Column<AdminCollection>[] = [
  {
    key: 'title',
    header: 'Collection',
    rowHeader: true,
    cell: (collection) => (
      <>
        <Link to={`/admin/collections/${collection.id}`} className={TEXT_LINK}>
          {collection.title}
        </Link>
        {collection.demo ? (
          <span className="ml-2">
            <Badge tone="demo">Demo</Badge>
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: 'slug',
    header: 'Address',
    cell: (collection) => <span className="font-mono wrap-anywhere">{collection.slug}</span>,
  },
  {
    key: 'status',
    header: 'State',
    cell: (collection) => (
      <>
        <OnOffPill on={collection.status === 'shown'}>
          {COLLECTION_STATUS_LABELS[collection.status]}
        </OnOffPill>
        {collection.status === 'shown' && collection.publicCount === 0 ? (
          <span className="mt-1 block text-ink-muted">
            Not listed: the public can see none of its products
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: 'products',
    header: 'Products',
    align: 'right',
    cell: (collection) => collection.productCount,
  },
  {
    key: 'public',
    header: 'Public sees',
    align: 'right',
    cell: (collection) => collection.publicCount,
  },
  {
    key: 'order',
    header: 'Position',
    align: 'right',
    cell: (collection) => collection.sortOrder,
  },
];

function AddCollection({
  csrfToken,
  outcome,
}: {
  csrfToken: string;
  outcome: Route.ComponentProps['actionData'];
}) {
  const kit = useFormKit(collectionNewFormSchema, {
    failure: failureFor(outcome),
    values: { sortOrder: '100' },
  });

  return (
    <Section
      title="Add a collection"
      description="A new collection is hidden. Add its products on its own page; an administrator then shows it in the store. Its address is made from its title and does not change afterwards."
    >
      <ValidatedForm kit={kit} csrfToken={csrfToken} labels={COLLECTION_LABELS}>
        <CollectionWordingFields kit={kit} />
        <Checkbox
          label="This is sample data"
          hint="The collection is then marked “Demo” in the store. It cannot be changed later."
          {...kit.check('demo')}
        />
        <FormActions>
          <SubmitButton>Add collection</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

export default function AdminCollections({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, collections } = loaderData;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          Products put together for a job, such as fitting a door. Open a collection to change its
          wording, its products and their order.
        </p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {collections.status !== 'ok' ? (
          <ErrorState
            title="The collections could not be loaded"
            reference={collections.status === 'unavailable' ? collections.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            <DataTable
              caption={`${collections.data.length} ${collections.data.length === 1 ? 'collection' : 'collections'}`}
              columns={COLUMNS}
              rows={collections.data}
              rowKey={(collection) => collection.id}
              empty="There are no collections yet."
            />
            <AddCollection csrfToken={csrfToken} outcome={actionData} />
          </>
        )}
      </div>
    </>
  );
}
