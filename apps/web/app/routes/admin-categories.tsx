import {
  adminCategoryListSchema,
  adminCategorySchema,
  CATEGORY_STATUS_LABELS,
  CATEGORY_STATUSES,
  type AdminCategory,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { CATEGORY_LABELS, CategoryWordingFields } from '~/components/admin/category-fields';
import { OnOffPill } from '~/components/admin/catalogue';
import { ListSearch } from '~/components/admin/lists';
import { EmptyList } from '~/components/admin/orders';
import { StatusPill } from '~/components/status-pill';
import { TEXT_LINK } from '~/components/ui/button';
import { ErrorState } from '~/components/ui/feedback';
import { Select, Textarea } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { goTo } from '~/lib/answers';
import { apiGet, apiSend } from '~/lib/api.server';
import { categoryNewFormSchema, segmentsListSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import {
  isNarrowed,
  listAddress,
  listCaption,
  matching,
  readCategoryListState,
  type CategoryListState,
} from '~/lib/staff-lists';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-categories';

const TITLE = 'Categories';

/** The address of the list with these choices. The list is a tree of a bounded size: no pages. */
function hrefFor(choices: Partial<CategoryListState> = {}): string {
  return listAddress('/admin/categories', choices);
}

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { user, csrfToken } = await requireStaff(server, request, 'staff_catalogue');
  // A status or a search that makes no sense is ignored, not an error.
  const chosen = readCategoryListState(new URL(request.url).searchParams);
  // The form that adds a category offers every top category as its parent, whatever the list
  // is narrowed to. Without a filter the two are one question, asked once.
  const [categories, all] = await Promise.all([
    apiGet(server, listAddress('/admin/categories', chosen), adminCategoryListSchema),
    apiGet(server, '/admin/categories', adminCategoryListSchema),
  ]);
  return data(
    {
      csrfToken,
      categories,
      parents:
        all.status === 'ok' ? all.data.items.filter((category) => category.parent === null) : null,
      chosen,
      isAdmin: user.roles.includes('admin'),
    },
    { status: categories.status === 'ok' && all.status === 'ok' ? 200 : 503 },
  );
}

/** Adding a category: administrators only, as the API also insists. */
export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'admin');
  const form = await readForm(request);

  const checked = checkForm(categoryNewFormSchema, form);
  const segments = segmentsListSchema.safeParse(form.all('segments'));
  if (!checked.ok) return rejected(checked.failure);
  if (!segments.success) {
    return rejected(failure(form, { message: 'One of the buyer groups was not recognised.' }));
  }
  const result = await apiSend(server, {
    method: 'POST',
    path: '/admin/categories',
    body: { ...checked.data, segments: segments.data },
    csrfToken: form.csrfToken,
    schema: adminCategorySchema,
  });
  if (result.status !== 'ok') return refused(server, form, result, { rename: { slug: 'name' } });
  return goTo(`/admin/categories/${result.data.id}?notice=created`);
}

const COLUMNS: readonly Column<AdminCategory>[] = [
  {
    key: 'name',
    header: 'Category',
    rowHeader: true,
    cell: (category) => (
      <>
        {category.parent !== null ? (
          <span className="font-normal text-ink-muted">{category.parent.name} › </span>
        ) : null}
        <Link to={`/admin/categories/${category.id}`} className={TEXT_LINK}>
          {category.name}
        </Link>
      </>
    ),
  },
  {
    key: 'slug',
    header: 'Address',
    cell: (category) => <span className="font-mono wrap-anywhere">{category.slug}</span>,
  },
  {
    key: 'status',
    header: 'In the store',
    nowrap: true,
    cell: (category) => (
      <span className="flex flex-wrap gap-1.5">
        <OnOffPill on={category.status === 'active'}>
          {CATEGORY_STATUS_LABELS[category.status]}
        </OnOffPill>
        {category.restricted ? <StatusPill tone="danger">Restricted</StatusPill> : null}
      </span>
    ),
  },
  {
    key: 'products',
    header: 'Products',
    align: 'right',
    cell: (category) => category.productCount,
  },
  {
    key: 'attributes',
    header: 'Specifications',
    align: 'right',
    cell: (category) => category.attributes.length + category.inheritedAttributes.length,
  },
  { key: 'order', header: 'Position', align: 'right', cell: (category) => category.sortOrder },
];

function AddCategory({
  csrfToken,
  parents,
  outcome,
}: {
  csrfToken: string;
  parents: readonly AdminCategory[];
  outcome: Route.ComponentProps['actionData'];
}) {
  const kit = useFormKit(categoryNewFormSchema, {
    failure: failureFor(outcome),
    values: { sortOrder: '100' },
  });

  return (
    <Section
      title="Add a category"
      description="A new category is hidden until it is shown in the store from its own page. Its address is made from its name and does not change afterwards."
    >
      <ValidatedForm kit={kit} csrfToken={csrfToken} labels={CATEGORY_LABELS}>
        <CategoryWordingFields kit={kit} />
        <Select
          label={CATEGORY_LABELS.parentId}
          hint="A category can have subcategories; a subcategory cannot."
          optional
          {...kit.field('parentId')}
        >
          <option value="">Nothing: a category of the top level</option>
          {parents.map((parent) => (
            <option key={parent.id} value={parent.id}>
              {parent.name}
            </option>
          ))}
        </Select>
        <Textarea
          label={CATEGORY_LABELS.reason}
          hint="Why the store starts selling these goods, and who approved it. Kept in the audit log."
          rows={3}
          maxLength={500}
          {...kit.field('reason')}
        />
        <FormActions>
          <SubmitButton>Add category</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

export default function AdminCategories({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, categories, parents, chosen, isAdmin } = loaderData;
  const { q, status } = chosen;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          The kinds of goods the store sells, and the specifications each kind asks for. Open a
          category to change its wording or its specifications.
        </p>
      </PageHeader>

      <ListSearch label="Find by name or address" q={q} maxLength={80} current={hrefFor(chosen)}>
        <div className="min-w-0 basis-56">
          <Select label="In the store" name="status" defaultValue={status ?? ''} optional>
            <option value="">All</option>
            {CATEGORY_STATUSES.map((value) => (
              <option key={value} value={value}>
                {CATEGORY_STATUS_LABELS[value]}
              </option>
            ))}
          </Select>
        </div>
      </ListSearch>

      <div className="mt-6 space-y-6">
        {categories.status !== 'ok' ? (
          <ErrorState
            title="The categories could not be loaded"
            reference={categories.status === 'unavailable' ? categories.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            {categories.data.items.length === 0 ? (
              <EmptyList
                total={0}
                filtered={isNarrowed(chosen)}
                firstPage={hrefFor(chosen)}
                everything={hrefFor()}
                noMatch="No category matches"
                showAll="Show every category"
                nothing="There are no categories yet"
              />
            ) : (
              <DataTable
                caption={listCaption(
                  categories.data.items.length,
                  ['category', 'categories'],
                  [status === null ? null : CATEGORY_STATUS_LABELS[status], matching(q)],
                )}
                columns={COLUMNS}
                rows={categories.data.items}
                rowKey={(category) => category.id}
              />
            )}
            {isAdmin ? (
              parents === null ? (
                <ErrorState title="The form to add a category could not be loaded">
                  <p>Try loading the page again in a moment.</p>
                </ErrorState>
              ) : (
                <AddCategory csrfToken={csrfToken} parents={parents} outcome={actionData} />
              )
            ) : (
              <Section title="Add a category">
                <p className="max-w-prose">
                  Only an administrator can add a category, hide one or mark one as restricted:
                  which goods the store sells is a business decision. You can change the wording and
                  the specifications of every category.
                </p>
              </Section>
            )}
          </>
        )}
      </div>
    </>
  );
}
