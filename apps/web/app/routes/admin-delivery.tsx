import {
  adminPincodeListQuerySchema,
  adminPincodePageSchema,
  adminPincodeSchema,
  MAX_PINCODES_PER_REQUEST,
  pincodesAddedSchema,
  pincodeSchema,
  type AdminPincode,
} from '@app/contracts';
import { data, Form, Link } from 'react-router';
import { OnOffPill, Outcome } from '~/components/admin/catalogue';
import { deliveryPages, FilterLinks } from '~/components/admin/stock';
import { Button, ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Badge, ErrorState } from '~/components/ui/feedback';
import { Checkbox, Textarea, TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet, apiSend } from '~/lib/api.server';
import { pincodeFormSchema, pincodesAddFormSchema } from '~/lib/form-schemas';
import { acceptedFor, failureFor, successFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-delivery';

const TITLE = 'Delivery areas';
const PAGE_SIZE = 25;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_inventory');

  const params = new URL(request.url).searchParams;
  const given = (name: string) => {
    const value = params.get(name);
    return value === null || value.trim() === '' ? undefined : value;
  };
  const asked = adminPincodeListQuerySchema.safeParse({
    q: given('q'),
    zone: given('zone'),
    page: given('page'),
  });
  const zone = asked.success ? asked.data.zone : undefined;
  const q = asked.success ? asked.data.q : undefined;
  const page = asked.success ? asked.data.page : 1;
  const editing = pincodeSchema.safeParse(params.get('edit'));

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (zone !== undefined) query.set('zone', zone);
  if (q !== undefined) query.set('q', q);
  // The PIN code being changed may be on another page of the list, so it is read by itself.
  const [pincodes, chosen] = await Promise.all([
    apiGet(server, `/admin/delivery/pincodes?${query}`, adminPincodePageSchema),
    editing.success
      ? apiGet(
          server,
          `/admin/delivery/pincodes?q=${editing.data}&pageSize=1`,
          adminPincodePageSchema,
        )
      : null,
  ]);
  const found = chosen?.status === 'ok' ? chosen.data.items[0] : undefined;
  return data(
    {
      csrfToken,
      pincodes,
      zone: zone ?? null,
      q: q ?? '',
      editing: editing.success && found?.pincode === editing.data ? found : null,
    },
    { status: pincodes.status === 'ok' ? 200 : 503 },
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_inventory');
  const form = await readForm(request);
  const { csrfToken } = form;

  if (form.intent === 'add') {
    const checked = checkForm(pincodesAddFormSchema, form);
    if (!checked.ok) return rejected(checked.failure);
    const result = await apiSend(server, {
      method: 'POST',
      path: '/admin/delivery/pincodes',
      body: checked.data,
      csrfToken,
      schema: pincodesAddedSchema,
    });
    if (result.status !== 'ok') return refused(server, form, result);
    const { added, alreadyListed } = result.data;
    const parts = [
      added.length === 0
        ? 'No PIN code was added.'
        : `${added.length} ${added.length === 1 ? 'PIN code has' : 'PIN codes have'} been added.`,
      ...(alreadyListed.length === 0
        ? []
        : [
            `${alreadyListed.length} ${
              alreadyListed.length === 1 ? 'was' : 'were'
            } on the list already and ${alreadyListed.length === 1 ? 'was' : 'were'} left as ${
              alreadyListed.length === 1 ? 'it is' : 'they are'
            }.`,
          ]),
    ];
    return success(form, parts.join(' '));
  }

  const pincode = pincodeSchema.safeParse(form.fields.pincode);
  if (form.intent !== 'edit' || !pincode.success) {
    return rejected(
      failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
    );
  }
  const checked = checkForm(pincodeFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'PATCH',
    path: `/admin/delivery/pincodes/${pincode.data}`,
    body: checked.data,
    csrfToken,
    schema: adminPincodeSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return success(form, `PIN code ${result.data.pincode} has been saved.`);
}

function hrefFor(zone: string | null, q: string, page: number): string {
  const query = new URLSearchParams();
  if (zone !== null) query.set('zone', zone);
  if (q !== '') query.set('q', q);
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return text === '' ? '/admin/delivery' : `/admin/delivery?${text}`;
}

const COLUMNS: readonly Column<AdminPincode>[] = [
  {
    key: 'pincode',
    header: 'PIN code',
    rowHeader: true,
    nowrap: true,
    cell: (entry) => (
      <>
        <span className="font-mono">{entry.pincode}</span>
        {entry.demo ? (
          <span className="ml-2">
            <Badge tone="demo">Demo</Badge>
          </span>
        ) : null}
      </>
    ),
  },
  { key: 'city', header: 'Place', cell: (entry) => `${entry.city}, ${entry.state}` },
  {
    key: 'zone',
    header: 'Area',
    cell: (entry) =>
      entry.zone === null ? (
        <span className="text-ink-muted">None: no charge applies</span>
      ) : (
        <span className="font-mono wrap-anywhere">{entry.zone}</span>
      ),
  },
  {
    key: 'active',
    header: 'Delivery',
    nowrap: true,
    cell: (entry) => (
      <OnOffPill on={entry.active}>{entry.active ? 'Delivered to' : 'Switched off'}</OnOffPill>
    ),
  },
  {
    key: 'change',
    header: 'Change',
    nowrap: true,
    cell: (entry) => (
      <Link
        to={`/admin/delivery?edit=${entry.pincode}#edit`}
        className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
      >
        Change<span className="sr-only"> {entry.pincode}</span>
      </Link>
    ),
  },
];

interface FormProps {
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

const LABELS = {
  pincodes: 'PIN codes',
  city: 'City or town',
  state: 'State',
  zone: 'Area',
  active: 'The store delivers to this PIN code',
};

const ZONE_HINT =
  'The name of the group of PIN codes that share delivery charges: small letters, digits and hyphens, such as bengaluru-city.';

function EditPincode({ entry, csrfToken, outcome }: FormProps & { entry: AdminPincode }) {
  const kit = useFormKit(pincodeFormSchema, {
    failure: failureFor(outcome, 'edit'),
    values: { city: entry.city, state: entry.state, zone: entry.zone ?? '', active: entry.active },
  });

  return (
    <Section
      id="edit"
      title={`Change PIN code ${entry.pincode}`}
      description="A PIN code that is switched off stays on the list, and the store answers that it does not deliver there."
    >
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="edit" labels={LABELS}>
        <input type="hidden" name="pincode" value={entry.pincode} readOnly />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextInput label={LABELS.city} maxLength={80} autoComplete="off" {...kit.field('city')} />
          <TextInput
            label={LABELS.state}
            maxLength={80}
            autoComplete="off"
            {...kit.field('state')}
          />
        </div>
        <TextInput
          label={LABELS.zone}
          hint={ZONE_HINT}
          maxLength={40}
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="off"
          {...kit.field('zone')}
        />
        <Checkbox label={LABELS.active} {...kit.check('active')} />
        <FormActions>
          <SubmitButton>Save PIN code</SubmitButton>
          <ButtonLink to="/admin/delivery" variant="secondary">
            Cancel
          </ButtonLink>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

function AddPincodes({ csrfToken, outcome }: FormProps) {
  const kit = useFormKit(pincodesAddFormSchema, {
    failure: failureFor(outcome, 'add'),
    accepted: acceptedFor(outcome, 'add'),
  });

  return (
    <Section
      id="add"
      title="Add PIN codes"
      description="PIN codes of one place, added together and switched on. A PIN code that is on the list already is left as it is."
    >
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="add" labels={LABELS}>
        <Textarea
          label={LABELS.pincodes}
          hint={`Six digits each, separated by spaces, commas or new lines. At most ${MAX_PINCODES_PER_REQUEST} at a time.`}
          rows={3}
          spellCheck={false}
          {...kit.field('pincodes')}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextInput label={LABELS.city} maxLength={80} autoComplete="off" {...kit.field('city')} />
          <TextInput
            label={LABELS.state}
            maxLength={80}
            autoComplete="off"
            {...kit.field('state')}
          />
        </div>
        <TextInput
          label={LABELS.zone}
          hint={ZONE_HINT}
          maxLength={40}
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="off"
          {...kit.field('zone')}
        />
        <FormActions>
          <SubmitButton variant="secondary">Add PIN codes</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

export default function AdminDelivery({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, pincodes, zone, q, editing } = loaderData;
  const saved = successFor(actionData, 'add') ?? successFor(actionData, 'edit');
  const zones = pincodes.status === 'ok' ? pincodes.data.zones : [];

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          The PIN codes the store delivers to. The store answers "we deliver there" only for a PIN
          code that is on this list and switched on, and never states a delivery time.
        </p>
      </PageHeader>

      <div className="mt-6">
        <FilterLinks label="Pages of delivery" items={deliveryPages('pincodes')} />
      </div>

      <Form method="get" role="search" className="mt-6 flex max-w-xl flex-wrap items-end gap-3">
        {zone !== null ? <input type="hidden" name="zone" value={zone} readOnly /> : null}
        <div className="min-w-0 flex-1">
          <TextInput
            label="Find by PIN code or place"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={80}
            optional
            autoComplete="off"
          />
        </div>
        <Button type="submit" variant="secondary">
          Find
        </Button>
      </Form>

      {zones.length > 0 ? (
        <div className="mt-6">
          <FilterLinks
            label="Filter by area"
            items={[
              { to: hrefFor(null, q, 1), label: 'All areas', current: zone === null },
              ...zones.map((entry) => ({
                to: hrefFor(entry.zone, q, 1),
                label: `${entry.zone} (${entry.pincodes})`,
                current: zone === entry.zone,
              })),
            ]}
          />
        </div>
      ) : null}

      <div className="mt-6 space-y-6">
        {pincodes.status !== 'ok' ? (
          <ErrorState
            title="The PIN codes could not be loaded"
            reference={pincodes.status === 'unavailable' ? pincodes.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            <Outcome saved={saved} />
            <DataTable
              caption={`${pincodes.data.total} ${pincodes.data.total === 1 ? 'PIN code' : 'PIN codes'}${
                zone === null ? '' : ` in area ${zone}`
              }${q === '' ? '' : `, matching "${q}"`}`}
              columns={COLUMNS}
              rows={pincodes.data.items}
              rowKey={(entry) => entry.pincode}
              empty={
                q === '' && zone === null
                  ? 'No PIN code is on the list: the store delivers nowhere yet.'
                  : 'No PIN code matches. Change the filter or what you searched for.'
              }
            />
            <Pagination
              label="PIN codes"
              page={pincodes.data.page}
              pageCount={Math.max(1, Math.ceil(pincodes.data.total / pincodes.data.pageSize))}
              hrefFor={(page) => hrefFor(zone, q, page)}
            />
            {editing !== null && successFor(actionData, 'edit') === undefined ? (
              // Keyed, so that choosing another PIN code fills the form afresh.
              <EditPincode
                key={editing.pincode}
                entry={editing}
                csrfToken={csrfToken}
                outcome={actionData}
              />
            ) : null}
            <AddPincodes csrfToken={csrfToken} outcome={actionData} />
          </>
        )}
      </div>
    </>
  );
}
