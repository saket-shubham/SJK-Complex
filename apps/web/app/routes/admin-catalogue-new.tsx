import { adminProductSchema } from '@app/contracts';
import { data } from 'react-router';
import { ButtonLink } from '~/components/ui/button';
import { ErrorState } from '~/components/ui/feedback';
import { Checkbox, Select, TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { getProductChoices } from '~/lib/catalogue-admin.server';
import { productNewFormSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-catalogue-new';

const TITLE = 'New product';
const LIST = { label: 'Products', to: '/admin/catalogue' };

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_catalogue');
  const choices = await getProductChoices(server);
  return data({ csrfToken, choices }, { status: choices.status === 'ok' ? 200 : 503 });
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');
  const form = await readForm(request);

  const checked = checkForm(productNewFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'POST',
    path: '/admin/catalogue/products',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: adminProductSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result, { rename: { slug: 'title' } });
  return goTo(`/admin/catalogue/${result.data.id}?notice=created`);
}

const LABELS = {
  title: 'Title',
  categoryId: 'Category',
  brandId: 'Brand',
  demo: 'Sample data',
};

export default function AdminCatalogueNew({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, choices } = loaderData;
  const kit = useFormKit(productNewFormSchema, { failure: failureFor(actionData) });

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[LIST, { label: TITLE }]} title={TITLE}>
        <p>
          A new product starts as a draft that only staff can see. Its sizes, prices, description
          and pictures are added on the next page.
        </p>
      </PageHeader>

      <div className="mt-6">
        {choices.status !== 'ok' ? (
          <ErrorState
            title="The categories and brands could not be loaded"
            reference={choices.status === 'unavailable' ? choices.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <Section title="The product">
            <ValidatedForm kit={kit} csrfToken={csrfToken} labels={LABELS}>
              <TextInput
                label="Title"
                hint="As a buyer should read it, with the size where there is only one: Butt hinge 100 mm, stainless steel. The product's address is made from it and does not change afterwards."
                maxLength={160}
                autoComplete="off"
                {...kit.field('title')}
              />
              <Select
                label="Category"
                hint="The category decides which specifications the product has."
                {...kit.field('categoryId')}
              >
                <option value="">Choose a category</option>
                {choices.data.categories.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label}
                  </option>
                ))}
              </Select>
              <Select label="Brand" optional {...kit.field('brandId')}>
                <option value="">No brand</option>
                {choices.data.brands.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label}
                  </option>
                ))}
              </Select>
              <Checkbox
                label="This is sample data"
                hint='The product and its prices are shown with a "Demo" label wherever they appear.'
                {...kit.check('demo')}
              />
              <FormActions>
                <SubmitButton>Create draft</SubmitButton>
                <ButtonLink to="/admin/catalogue" variant="secondary">
                  Cancel
                </ButtonLink>
              </FormActions>
            </ValidatedForm>
          </Section>
        )}
      </div>
    </>
  );
}
