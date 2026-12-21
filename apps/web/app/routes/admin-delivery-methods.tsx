import {
  adminDeliveryMethodDetailSchema,
  adminDeliveryMethodListSchema,
  DELIVERY_METHOD_STATUS_LABELS,
  type AdminDeliveryMethod,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { OnOffPill } from '~/components/admin/catalogue';
import { limitsText, METHOD_LABELS, MethodFields } from '~/components/admin/delivery';
import { deliveryPages, FilterLinks } from '~/components/admin/stock';
import { TEXT_LINK } from '~/components/ui/button';
import { Badge, ErrorState } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { goTo } from '~/lib/answers';
import { apiGet, apiSend } from '~/lib/api.server';
import { deliveryMethodNewFormSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-delivery-methods';

const TITLE = 'Delivery methods and charges';
const LIST = { label: 'Delivery areas', to: '/admin/delivery' };

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_inventory');
  const methods = await apiGet(server, '/admin/delivery/methods', adminDeliveryMethodListSchema);
  return data({ csrfToken, methods }, { status: methods.status === 'ok' ? 200 : 503 });
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_inventory');
  const form = await readForm(request);

  const checked = checkForm(deliveryMethodNewFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'POST',
    path: '/admin/delivery/methods',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: adminDeliveryMethodDetailSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo(`/admin/delivery/methods/${result.data.id}?notice=created`);
}

const COLUMNS: readonly Column<AdminDeliveryMethod>[] = [
  {
    key: 'name',
    header: 'Method',
    rowHeader: true,
    cell: (method) => (
      <>
        <Link to={`/admin/delivery/methods/${method.id}`} className={TEXT_LINK}>
          {method.name}
        </Link>
        {method.demo ? (
          <span className="ml-2">
            <Badge tone="demo">Demo</Badge>
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: 'code',
    header: 'Code',
    nowrap: true,
    cell: (method) => <span className="font-mono">{method.code}</span>,
  },
  { key: 'limits', header: 'Parcel limits', cell: (method) => limitsText(method) },
  {
    key: 'status',
    header: 'Status',
    nowrap: true,
    cell: (method) => (
      <OnOffPill on={method.status === 'active'}>
        {DELIVERY_METHOD_STATUS_LABELS[method.status]}
      </OnOffPill>
    ),
  },
  {
    key: 'rates',
    header: 'Charges set',
    align: 'right',
    cell: (method) => method.rates,
  },
];

export default function AdminDeliveryMethods({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, methods } = loaderData;
  const kit = useFormKit(deliveryMethodNewFormSchema, {
    failure: failureFor(actionData),
    values: { code: '', name: '', maxWeightG: '', maxLengthMm: '', sortOrder: '0' },
  });

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[LIST, { label: TITLE }]} title={TITLE}>
        <p>
          The ways the store sends an order, and what each costs in each area. A method is offered
          to a PIN code only when a charge is set for that PIN code's area.
        </p>
      </PageHeader>

      <div className="mt-6">
        <FilterLinks label="Pages of delivery" items={deliveryPages('methods')} />
      </div>

      <div className="mt-6 space-y-6">
        {methods.status !== 'ok' ? (
          <ErrorState
            title="The delivery methods could not be loaded"
            reference={methods.status === 'unavailable' ? methods.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <DataTable
            caption={`${methods.data.items.length} ${methods.data.items.length === 1 ? 'delivery method' : 'delivery methods'}`}
            columns={COLUMNS}
            rows={methods.data.items}
            rowKey={(method) => method.id}
            empty="There are no delivery methods yet. Until there is one with a charge, the store tells nobody what delivery costs."
          />
        )}

        <Section
          id="add"
          title="Add a delivery method"
          description="A new method is offered at once, but reaches nobody until a charge is set for an area."
        >
          <ValidatedForm kit={kit} csrfToken={csrfToken} labels={METHOD_LABELS}>
            <TextInput
              label={METHOD_LABELS.code}
              hint="2 to 30 capitals and digits, joined by single hyphens: PARCEL, GOODS-2. It cannot be changed later."
              maxLength={30}
              autoCapitalize="characters"
              spellCheck={false}
              autoComplete="off"
              {...kit.field('code')}
            />
            <MethodFields kit={kit} />
            <FormActions>
              <SubmitButton variant="secondary">Add method</SubmitButton>
            </FormActions>
          </ValidatedForm>
        </Section>
      </div>
    </>
  );
}
