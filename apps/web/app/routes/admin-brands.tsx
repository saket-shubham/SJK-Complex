import {
  adminBrandListSchema,
  adminBrandSchema,
  BRAND_STATUS_LABELS,
  BRAND_STATUSES,
  idParamSchema,
  type AdminBrand,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { OnOffPill, Outcome } from '~/components/admin/catalogue';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { ErrorState } from '~/components/ui/feedback';
import { Select, TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet, apiSend } from '~/lib/api.server';
import { brandFormSchema, brandNewFormSchema } from '~/lib/form-schemas';
import { acceptedFor, failureFor, successFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-brands';

const TITLE = 'Brands';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_catalogue');
  const brands = await apiGet(server, '/admin/brands', adminBrandListSchema);
  const editing = idParamSchema.safeParse(new URL(request.url).searchParams.get('edit'));
  return data(
    { csrfToken, brands, editingId: editing.success ? editing.data : null },
    { status: brands.status === 'ok' ? 200 : 503 },
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');
  const form = await readForm(request);
  const { csrfToken } = form;

  if (form.intent === 'add') {
    const checked = checkForm(brandNewFormSchema, form);
    if (!checked.ok) return rejected(checked.failure);
    const result = await apiSend(server, {
      method: 'POST',
      path: '/admin/brands',
      body: checked.data,
      csrfToken,
      schema: adminBrandSchema,
    });
    if (result.status !== 'ok') return refused(server, form, result, { rename: { slug: 'name' } });
    return success(form, `${result.data.name} has been added.`);
  }

  const brandId = idParamSchema.safeParse(form.fields.brandId);
  if (form.intent !== 'edit' || !brandId.success) {
    return rejected(
      failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
    );
  }
  const checked = checkForm(brandFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'PATCH',
    path: `/admin/brands/${brandId.data}`,
    body: checked.data,
    csrfToken,
    schema: adminBrandSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return success(form, `${result.data.name} has been saved.`);
}

const COLUMNS: readonly Column<AdminBrand>[] = [
  { key: 'name', header: 'Brand', rowHeader: true, cell: (brand) => brand.name },
  {
    key: 'slug',
    header: 'Address',
    cell: (brand) => <span className="font-mono wrap-anywhere">{brand.slug}</span>,
  },
  {
    key: 'status',
    header: 'Status',
    nowrap: true,
    cell: (brand) => (
      <OnOffPill on={brand.status === 'active'}>{BRAND_STATUS_LABELS[brand.status]}</OnOffPill>
    ),
  },
  { key: 'products', header: 'Products', align: 'right', cell: (brand) => brand.productCount },
  {
    key: 'change',
    header: 'Change',
    nowrap: true,
    cell: (brand) => (
      <Link
        to={`/admin/brands?edit=${brand.id}#edit`}
        className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
      >
        Change<span className="sr-only"> {brand.name}</span>
      </Link>
    ),
  },
];

interface FormProps {
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

function EditBrand({ brand, csrfToken, outcome }: FormProps & { brand: AdminBrand }) {
  const kit = useFormKit(brandFormSchema, {
    failure: failureFor(outcome, 'edit'),
    values: { name: brand.name, status: brand.status },
  });

  return (
    <Section
      id="edit"
      title={`Change ${brand.name}`}
      description="A brand that is not in use stays on the products that have it, but a product with such a brand cannot be published."
    >
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent="edit"
        labels={{ name: 'Name', status: 'Status' }}
      >
        <input type="hidden" name="brandId" value={brand.id} readOnly />
        <TextInput
          label="Name"
          hint="Its address stays as it is when the name changes."
          maxLength={80}
          autoComplete="off"
          {...kit.field('name')}
        />
        <Select label="Status" {...kit.field('status')}>
          {BRAND_STATUSES.map((status) => (
            <option key={status} value={status}>
              {BRAND_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
        <FormActions>
          <SubmitButton>Save brand</SubmitButton>
          <ButtonLink to="/admin/brands" variant="secondary">
            Cancel
          </ButtonLink>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

function AddBrand({ csrfToken, outcome }: FormProps) {
  const kit = useFormKit(brandNewFormSchema, {
    failure: failureFor(outcome, 'add'),
    accepted: acceptedFor(outcome, 'add'),
  });

  return (
    <Section
      title="Add a brand"
      description="Only brands the store is allowed to sell under. A sample brand should say so in its name."
    >
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="add" labels={{ name: 'Name' }}>
        <TextInput
          label="Name"
          hint="2 to 80 characters. No other brand may have the same name."
          maxLength={80}
          autoComplete="off"
          {...kit.field('name')}
        />
        <FormActions>
          <SubmitButton variant="secondary">Add brand</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

export default function AdminBrands({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, brands, editingId } = loaderData;
  const saved = successFor(actionData, 'add') ?? successFor(actionData, 'edit');

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>The brands a product can be assigned to. A product does not need one.</p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {brands.status !== 'ok' ? (
          <ErrorState
            title="The brands could not be loaded"
            reference={brands.status === 'unavailable' ? brands.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            <Outcome saved={saved} />
            <DataTable
              caption={`${brands.data.items.length} ${brands.data.items.length === 1 ? 'brand' : 'brands'}`}
              columns={COLUMNS}
              rows={brands.data.items}
              rowKey={(brand) => brand.id}
              empty="There are no brands yet."
            />
            {brands.data.items
              .filter(
                (brand) => brand.id === editingId && successFor(actionData, 'edit') === undefined,
              )
              .map((brand) => (
                // Keyed, so that choosing another brand fills the form afresh.
                <EditBrand
                  key={brand.id}
                  brand={brand}
                  csrfToken={csrfToken}
                  outcome={actionData}
                />
              ))}
            <AddBrand csrfToken={csrfToken} outcome={actionData} />
          </>
        )}
      </div>
    </>
  );
}
