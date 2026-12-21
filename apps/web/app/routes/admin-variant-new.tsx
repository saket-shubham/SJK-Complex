import { adminProductSchema } from '@app/contracts';
import { data } from 'react-router';
import { VariantFields, variantLabels } from '~/components/admin/variant-fields';
import { ButtonLink } from '~/components/ui/button';
import { ErrorState } from '~/components/ui/feedback';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { getAdminProduct, idOf, variantBodyOf, variantRenames } from '~/lib/catalogue-admin.server';
import { variantNewFormSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { keepUnitsTogether } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-variant-new';

const TITLE = 'Add a size or pack';
const LIST = { label: 'Products', to: '/admin/catalogue' };

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_catalogue');
  const product = await getAdminProduct(server, idOf(params.id));
  if (product.status === 'not_found') notFound();
  return data({ csrfToken, product }, { status: product.status === 'ok' ? 200 : 503 });
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');
  const productId = idOf(params.id);
  const form = await readForm(request);

  const checked = checkForm(variantNewFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'POST',
    path: `/admin/catalogue/products/${productId}/variants`,
    body: variantBodyOf(checked.data, form.fields),
    csrfToken: form.csrfToken,
    schema: adminProductSchema,
  });
  if (result.status !== 'ok') {
    return refused(server, form, result, { rename: variantRenames(form.fields) });
  }
  return goTo(`/admin/catalogue/${productId}?notice=size-added`);
}

export default function AdminVariantNew({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, product } = loaderData;
  const record = product.status === 'ok' ? product.data : undefined;
  // The next free place in the list, in steps of ten so that one can be put between two.
  const next = Math.min(
    999,
    Math.max(0, ...(record?.variants ?? []).map((variant) => variant.sortOrder)) + 10,
  );
  const kit = useFormKit(variantNewFormSchema, {
    failure: failureFor(actionData),
    values: {
      packQuantity: '1',
      packUnit: 'piece',
      saleMode: 'buy',
      minQuantity: '1',
      quantityStep: '1',
      sortOrder: String(next),
      shippingWeightG: '',
      shippingLengthMm: '',
    },
  });

  if (record === undefined) {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[LIST, { label: TITLE }]}
          title={TITLE}
        />
        <div className="mt-6">
          <ErrorState
            title="This product could not be loaded"
            reference={product.status === 'unavailable' ? product.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const back = `/admin/catalogue/${record.id}`;
  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[LIST, { label: record.title, to: back }, { label: TITLE }]}
        title={TITLE}
      >
        <p>For {keepUnitsTogether(record.title)}.</p>
      </PageHeader>

      <div className="mt-6">
        <Section title="The size or pack">
          <ValidatedForm kit={kit} csrfToken={csrfToken} labels={variantLabels(record)}>
            <VariantFields kit={kit} product={record} />
            <FormActions>
              <SubmitButton>Add size</SubmitButton>
              <ButtonLink to={back} variant="secondary">
                Cancel
              </ButtonLink>
            </FormActions>
          </ValidatedForm>
        </Section>
      </div>
    </>
  );
}
