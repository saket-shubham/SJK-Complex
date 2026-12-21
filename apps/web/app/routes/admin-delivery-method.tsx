import {
  adminDeliveryMethodDetailSchema,
  DELIVERY_METHOD_STATUS_LABELS,
  DELIVERY_METHOD_STATUSES,
  idParamSchema,
  type AdminDeliveryMethodDetail,
  type AdminDeliveryRate,
} from '@app/contracts';
import { data } from 'react-router';
import { OnOffPill, Outcome } from '~/components/admin/catalogue';
import { limitsText, METHOD_LABELS, MethodFields } from '~/components/admin/delivery';
import { ButtonLink } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { Select, TextInput } from '~/components/ui/field';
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
import { apiGet, apiSend } from '~/lib/api.server';
import { idOf } from '~/lib/catalogue-admin.server';
import { deliveryMethodFormSchema, deliveryRateFormSchema } from '~/lib/form-schemas';
import { acceptedFor, failureFor, successFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { formatMoney, kilogramsText } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-delivery-method';

const AREAS = { label: 'Delivery areas', to: '/admin/delivery' };
const LIST = { label: 'Methods and charges', to: '/admin/delivery/methods' };

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Delivery method | Back office', indexable: false });
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_inventory');
  const method = await apiGet(
    server,
    `/admin/delivery/methods/${idOf(params.id)}`,
    adminDeliveryMethodDetailSchema,
  );
  if (method.status === 'not_found') notFound();
  return data(
    {
      csrfToken,
      method,
      created: new URL(request.url).searchParams.get('notice') === 'created',
    },
    { status: method.status === 'ok' ? 200 : 503 },
  );
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_inventory');
  const base = `/admin/delivery/methods/${idOf(params.id)}`;
  const form = await readForm(request);
  const { csrfToken } = form;

  switch (form.intent) {
    case 'details': {
      const checked = checkForm(deliveryMethodFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'PATCH',
        path: base,
        body: checked.data,
        csrfToken,
        schema: adminDeliveryMethodDetailSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The delivery method has been saved.');
    }
    case 'rate': {
      const checked = checkForm(deliveryRateFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'PUT',
        path: `${base}/rates`,
        body: {
          zone: checked.data.zone,
          minOrderMinor: checked.data.minOrder,
          chargeMinor: checked.data.charge,
        },
        csrfToken,
        schema: adminDeliveryMethodDetailSchema,
      });
      if (result.status !== 'ok') {
        return refused(server, form, result, {
          rename: { minOrderMinor: 'minOrder', chargeMinor: 'charge' },
        });
      }
      return success(form, `The charge for area ${checked.data.zone} has been set.`);
    }
    case 'remove-rate': {
      const rateId = idParamSchema.safeParse(form.fields.rateId);
      if (!rateId.success) {
        return rejected(failure(form, { message: 'This form was not recognised.' }));
      }
      const result = await apiSend(server, {
        method: 'DELETE',
        path: `/admin/delivery/rates/${rateId.data}`,
        csrfToken,
        schema: adminDeliveryMethodDetailSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The charge has been removed.');
    }
    default:
      return rejected(
        failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
      );
  }
}

const rupeesOf = (amountMinor: number) => formatMoney({ amountMinor, currency: 'INR' });

function rateColumns(csrfToken: string): readonly Column<AdminDeliveryRate>[] {
  return [
    {
      key: 'zone',
      header: 'Area',
      rowHeader: true,
      cell: (rate) => <span className="font-mono wrap-anywhere">{rate.zone}</span>,
    },
    {
      key: 'from',
      header: 'For orders worth',
      nowrap: true,
      cell: (rate) =>
        rate.minOrderMinor === 0 ? 'Any amount' : `${rupeesOf(rate.minOrderMinor)} or more`,
    },
    {
      key: 'charge',
      header: 'Delivery charge',
      align: 'right',
      nowrap: true,
      cell: (rate) => (rate.chargeMinor === 0 ? 'No charge' : rupeesOf(rate.chargeMinor)),
    },
    {
      key: 'remove',
      header: 'Remove',
      cell: (rate) => (
        <ActionButton csrfToken={csrfToken} intent="remove-rate" fields={{ rateId: rate.id }}>
          Remove
          <span className="sr-only">
            {' '}
            the charge for {rate.zone} from {rupeesOf(rate.minOrderMinor)}
          </span>
        </ActionButton>
      ),
    },
  ];
}

interface PartProps {
  method: AdminDeliveryMethodDetail;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

function DetailsForm({ method, csrfToken, outcome }: PartProps) {
  const kit = useFormKit(deliveryMethodFormSchema, {
    failure: failureFor(outcome, 'details'),
    values: {
      name: method.name,
      maxWeightG: method.maxWeightG === null ? '' : kilogramsText(method.maxWeightG),
      maxLengthMm: method.maxLengthMm === null ? '' : String(method.maxLengthMm),
      sortOrder: String(method.sortOrder),
      status: method.status,
    },
  });

  return (
    <Section
      title="Method"
      aside={
        <OnOffPill on={method.status === 'active'}>
          {DELIVERY_METHOD_STATUS_LABELS[method.status]}
        </OnOffPill>
      }
      description="A size is said to fit when its packed weight and its longest side are within the limits. Where the store has no weight or length for a size, it says that it does not know."
    >
      <Outcome saved={successFor(outcome, 'details')} />
      <DetailList
        items={[
          [
            'Code',
            <span key="code" className="font-mono">
              {method.code}
            </span>,
          ],
          ['Parcel limits', limitsText(method)],
        ]}
      />
      <div className="mt-4">
        <ValidatedForm kit={kit} csrfToken={csrfToken} intent="details" labels={METHOD_LABELS}>
          <MethodFields kit={kit} />
          <Select label={METHOD_LABELS.status} {...kit.field('status')}>
            {DELIVERY_METHOD_STATUSES.map((status) => (
              <option key={status} value={status}>
                {DELIVERY_METHOD_STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
          <FormActions>
            <SubmitButton>Save method</SubmitButton>
          </FormActions>
        </ValidatedForm>
      </div>
    </Section>
  );
}

const RATE_LABELS = {
  zone: 'Area',
  minOrder: 'For orders worth this much or more, in rupees',
  charge: 'Delivery charge, in rupees',
};

function RateForm({ method, csrfToken, outcome }: PartProps) {
  const kit = useFormKit(deliveryRateFormSchema, {
    failure: failureFor(outcome, 'rate'),
    accepted: acceptedFor(outcome, 'rate'),
    values: { zone: '', minOrder: '0', charge: '' },
  });

  if (method.zones.length === 0) {
    return (
      <>
        <p className="mt-6 max-w-prose">
          A charge is set for an area, and no PIN code has an area yet. Add PIN codes first.
        </p>
        <div className="mt-4">
          <ButtonLink to="/admin/delivery#add" variant="secondary">
            Add PIN codes
          </ButtonLink>
        </div>
      </>
    );
  }

  return (
    <div className="mt-6">
      <h3 className="text-lg">Set a charge</h3>
      <p className="mt-1 mb-4 max-w-prose text-ink-muted">
        One charge for an area from an order value. Setting the same area and order value again
        replaces the charge. A charge of 0 is a deliberate "no charge".
      </p>
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="rate" labels={RATE_LABELS}>
        <Select label={RATE_LABELS.zone} {...kit.field('zone')}>
          <option value="">Choose an area</option>
          {method.zones.map((zone) => (
            <option key={zone.zone} value={zone.zone}>
              {zone.zone} ({zone.pincodes} {zone.pincodes === 1 ? 'PIN code' : 'PIN codes'})
            </option>
          ))}
        </Select>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextInput
            label={RATE_LABELS.minOrder}
            hint="0 for every order. Such as 2000, with no symbol."
            inputMode="decimal"
            autoComplete="off"
            {...kit.field('minOrder')}
          />
          <TextInput
            label={RATE_LABELS.charge}
            hint="Such as 80 or 80.50, with no symbol."
            inputMode="decimal"
            autoComplete="off"
            {...kit.field('charge')}
          />
        </div>
        <FormActions>
          <SubmitButton variant="secondary">Set the charge</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </div>
  );
}

export default function AdminDeliveryMethodPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, method, created } = loaderData;

  if (method.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[AREAS, LIST, { label: 'Delivery method' }]}
          title="Delivery method"
        />
        <div className="mt-6">
          <ErrorState
            title="This delivery method could not be loaded"
            reference={method.status === 'unavailable' ? method.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const record = method.data;
  const rateMessage = successFor(actionData, 'rate') ?? successFor(actionData, 'remove-rate');

  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[AREAS, LIST, { label: record.name }]}
        title={record.name}
        labels={record.demo ? <Badge tone="demo">Demo</Badge> : undefined}
      >
        {record.demo ? (
          <p>A sample method with sample charges. They are not the store's real terms.</p>
        ) : null}
      </PageHeader>

      <div className="mt-6 space-y-6">
        {created && actionData === undefined ? (
          <Alert
            tone="success"
            role="status"
            title="The delivery method has been added. Set a charge for an area to offer it there."
          />
        ) : null}

        {/* Keyed by what is stored, so that the fields show the saved values after each save. */}
        <DetailsForm
          key={JSON.stringify([
            record.name,
            record.maxWeightG,
            record.maxLengthMm,
            record.sortOrder,
            record.status,
          ])}
          method={record}
          csrfToken={csrfToken}
          outcome={actionData}
        />

        <Section
          title="Charges"
          description="The method is offered to a PIN code only when its area has a charge here. The store shows these charges and never a delivery time."
        >
          <Outcome saved={rateMessage} failed={failureFor(actionData, 'remove-rate')} />
          <DataTable
            caption={`${record.rates.length} ${record.rates.length === 1 ? 'charge' : 'charges'}`}
            columns={rateColumns(csrfToken)}
            rows={record.rates}
            rowKey={(rate) => rate.id}
            empty="No charge is set: this method is offered nowhere."
            narrow
          />
          <RateForm method={record} csrfToken={csrfToken} outcome={actionData} />
        </Section>
      </div>
    </>
  );
}
