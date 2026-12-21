import {
  adminSupplierDetailSchema,
  idParamSchema,
  rupeesText,
  SUPPLIER_DECISIONS,
  supplierStatusAfter,
  type AdminSupplierDetail,
  type SupplierDecision,
  type SupplierItem,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { Outcome } from '~/components/admin/catalogue';
import { Sku, StockItemName } from '~/components/admin/stock';
import { SupplierFields, SUPPLIER_LABELS, SupplierStatusPill } from '~/components/admin/supplier';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, ErrorState } from '~/components/ui/feedback';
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
import { apiGet, apiSend } from '~/lib/api.server';
import { idOf } from '~/lib/catalogue-admin.server';
import {
  reasonFormSchema,
  supplierDecisionFormSchema,
  supplierFormSchema,
  supplierItemFormSchema,
  supplierItemTermsFormSchema,
} from '~/lib/form-schemas';
import { acceptedFor, failureFor, successFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { formatDateTimeIST, formatMoney, phoneForInput } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-supplier';

const LIST = { label: 'Suppliers', to: '/admin/suppliers' };

const DECISION_BUTTONS: Record<SupplierDecision, string> = {
  approve: 'Approve',
  suspend: 'Suspend',
};

const DECIDED: Record<SupplierDecision, string> = {
  approve: 'The supplier has been approved. Sizes can now be put on its record.',
  suspend: 'The supplier has been suspended. No new size can be put on its record.',
};

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Supplier | Back office', indexable: false });
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken, user } = await requireStaff(server, request, 'staff_inventory');
  const supplier = await apiGet(
    server,
    `/admin/suppliers/${idOf(params.id)}`,
    adminSupplierDetailSchema,
  );
  if (supplier.status === 'not_found') notFound();

  const search = new URL(request.url).searchParams;
  const editing = idParamSchema.safeParse(search.get('edit'));
  return data(
    {
      csrfToken,
      supplier,
      // Whether to offer the decision at all. The API decides whether it is allowed.
      mayDecide: user.roles.includes('admin'),
      editingId: editing.success ? editing.data : null,
      created: search.get('notice') === 'created',
    },
    { status: supplier.status === 'ok' ? 200 : 503 },
  );
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_inventory');
  const base = `/admin/suppliers/${idOf(params.id)}`;
  const form = await readForm(request);
  const { csrfToken } = form;

  switch (form.intent) {
    case 'details': {
      const checked = checkForm(supplierFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'PATCH',
        path: base,
        body: checked.data,
        csrfToken,
        schema: adminSupplierDetailSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The supplier has been saved.');
    }
    case 'decide': {
      const checked = checkForm(supplierDecisionFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/decision`,
        body: checked.data,
        csrfToken,
        schema: adminSupplierDetailSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, DECIDED[checked.data.decision]);
    }
    case 'item': {
      const checked = checkForm(supplierItemFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const { cost, ...terms } = checked.data;
      const result = await apiSend(server, {
        method: 'PUT',
        path: `${base}/items`,
        body: { ...terms, costMinor: cost },
        csrfToken,
        schema: adminSupplierDetailSchema,
      });
      if (result.status !== 'ok') {
        return refused(server, form, result, { rename: { costMinor: 'cost' } });
      }
      return success(form, `${checked.data.sku} is on the supplier's record.`);
    }
    case 'remove-item': {
      const itemId = idParamSchema.safeParse(form.fields.itemId);
      if (!itemId.success) {
        return rejected(failure(form, { message: 'This form was not recognised.' }));
      }
      const result = await apiSend(server, {
        method: 'DELETE',
        path: `/admin/supplier-items/${itemId.data}`,
        csrfToken,
        schema: adminSupplierDetailSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, "The size has been taken off the supplier's record.");
    }
    default:
      return rejected(
        failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
      );
  }
}

interface PartProps {
  supplier: AdminSupplierDetail;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

function DetailsForm({ supplier, csrfToken, outcome }: PartProps) {
  const kit = useFormKit(supplierFormSchema, {
    failure: failureFor(outcome, 'details'),
    values: {
      name: supplier.name,
      contactName: supplier.contactName ?? '',
      contactEmail: supplier.contactEmail ?? '',
      contactPhone: supplier.contactPhone === null ? '' : phoneForInput(supplier.contactPhone),
      notes: supplier.notes ?? '',
    },
  });

  return (
    <Section
      title="Record"
      description="The contact's details are kept on this record only. They are not written to the audit log."
    >
      <Outcome saved={successFor(outcome, 'details')} />
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="details" labels={SUPPLIER_LABELS}>
        <SupplierFields kit={kit} />
        <FormActions>
          <SubmitButton>Save supplier</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

function Decision({ supplier, csrfToken, outcome, mayDecide }: PartProps & { mayDecide: boolean }) {
  const kit = useFormKit(reasonFormSchema, {
    failure: failureFor(outcome, 'decide'),
    accepted: acceptedFor(outcome, 'decide'),
  });
  const open = SUPPLIER_DECISIONS.filter(
    (decision) => supplierStatusAfter(supplier.status, decision) !== null,
  );

  return (
    <Section
      title="Approval"
      aside={<SupplierStatusPill status={supplier.status} />}
      description="Only an approved supplier can be put down as supplying a size. Approving a supplier makes it nothing more than that: it sells nothing in the store and gets no account."
    >
      <Outcome saved={successFor(outcome, 'decide')} />
      <DetailList
        items={[
          [
            'Last decision',
            supplier.decision === null ? null : formatDateTimeIST(supplier.decision.at),
          ],
          ['Decided by', supplier.decision?.by?.label ?? null],
        ]}
      />
      {!mayDecide ? (
        <p className="mt-4 max-w-prose">Only an administrator can approve or suspend a supplier.</p>
      ) : (
        <div className="mt-4">
          <ValidatedForm
            kit={kit}
            csrfToken={csrfToken}
            intent="decide"
            labels={{ reason: 'Reason' }}
          >
            <Textarea
              label="Reason"
              hint="What was checked, or why the store stops buying. Kept in the audit log. At least 5 characters."
              maxLength={500}
              {...kit.field('reason')}
            />
            <FormActions>
              {open.map((decision) => (
                <SubmitButton
                  key={decision}
                  name="decision"
                  value={decision}
                  variant={decision === 'approve' ? 'primary' : 'secondary'}
                >
                  {DECISION_BUTTONS[decision]}
                </SubmitButton>
              ))}
            </FormActions>
          </ValidatedForm>
        </div>
      )}
    </Section>
  );
}

function itemColumns(supplierId: string, csrfToken: string): readonly Column<SupplierItem>[] {
  return [
    {
      key: 'item',
      header: 'Size or pack',
      rowHeader: true,
      cell: (line) => <StockItemName item={line.item} />,
    },
    {
      key: 'sku',
      header: 'Product code',
      nowrap: true,
      cell: (line) => <Sku>{line.item.sku}</Sku>,
    },
    {
      key: 'supplierSku',
      header: "Supplier's code",
      cell: (line) =>
        line.supplierSku === null ? (
          <span className="text-ink-muted">Not given</span>
        ) : (
          <Sku>{line.supplierSku}</Sku>
        ),
    },
    {
      key: 'lead',
      header: 'Days they need',
      align: 'right',
      cell: (line) =>
        line.leadTimeDays === null ? (
          <span className="text-ink-muted">Not given</span>
        ) : (
          line.leadTimeDays
        ),
    },
    {
      key: 'cost',
      header: 'Cost of a pack',
      align: 'right',
      nowrap: true,
      cell: (line) =>
        line.costMinor === null ? (
          <span className="text-ink-muted">Not given</span>
        ) : (
          formatMoney({ amountMinor: line.costMinor, currency: 'INR' })
        ),
    },
    {
      key: 'change',
      header: 'Change',
      nowrap: true,
      cell: (line) => (
        <Link
          to={`/admin/suppliers/${supplierId}?edit=${line.id}#item`}
          className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
        >
          Change<span className="sr-only"> the terms of {line.item.sku}</span>
        </Link>
      ),
    },
    {
      key: 'remove',
      header: 'Remove',
      cell: (line) => (
        <ActionButton csrfToken={csrfToken} intent="remove-item" fields={{ itemId: line.id }}>
          Remove<span className="sr-only"> {line.item.sku}</span>
        </ActionButton>
      ),
    },
  ];
}

const ITEM_LABELS = {
  sku: 'Product code',
  supplierSku: "The supplier's own code for it",
  leadTimeDays: 'Days the supplier usually needs',
  cost: 'What the store pays for one pack, in rupees',
};

function ItemForm({
  supplier,
  csrfToken,
  outcome,
  editing,
}: PartProps & { editing: SupplierItem | undefined }) {
  // The browser checks the fields the form shows; the code of a size whose terms are being
  // changed is not one of them.
  const kit = useFormKit(
    editing === undefined ? supplierItemFormSchema : supplierItemTermsFormSchema,
    {
      failure: failureFor(outcome, 'item'),
      accepted: acceptedFor(outcome, 'item'),
      values:
        editing === undefined
          ? { sku: '', supplierSku: '', leadTimeDays: '', cost: '' }
          : {
              sku: editing.item.sku,
              supplierSku: editing.supplierSku ?? '',
              leadTimeDays: editing.leadTimeDays === null ? '' : String(editing.leadTimeDays),
              cost: editing.costMinor === null ? '' : rupeesText(editing.costMinor),
            },
    },
  );

  if (editing === undefined && supplier.status !== 'approved') {
    return (
      <p className="mt-6 max-w-prose">
        A size can be put on this record once an administrator has approved the supplier.
      </p>
    );
  }

  return (
    <div id="item" className="mt-6 scroll-mt-4">
      <h3 className="text-lg">
        {editing === undefined
          ? 'Put a size on the record'
          : `Change the terms of ${editing.item.sku}`}
      </h3>
      <p className="mt-1 mb-4 max-w-prose text-ink-muted">
        These are notes for buying. No customer sees them, and the days a supplier needs are never
        shown as a delivery time.
      </p>
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="item" labels={ITEM_LABELS}>
        {editing === undefined ? (
          <TextInput
            label={ITEM_LABELS.sku}
            hint="The code of the size or pack, as on its product page."
            maxLength={40}
            autoCapitalize="characters"
            spellCheck={false}
            autoComplete="off"
            {...kit.field('sku')}
          />
        ) : (
          <input type="hidden" name="sku" value={editing.item.sku} readOnly />
        )}
        <TextInput
          label={ITEM_LABELS.supplierSku}
          maxLength={60}
          optional
          spellCheck={false}
          autoComplete="off"
          {...kit.field('supplierSku')}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextInput
            label={ITEM_LABELS.leadTimeDays}
            hint="A whole number from 0 to 365."
            inputMode="numeric"
            optional
            autoComplete="off"
            {...kit.field('leadTimeDays')}
          />
          <TextInput
            label={ITEM_LABELS.cost}
            hint="Such as 180 or 180.50, with no symbol."
            inputMode="decimal"
            optional
            autoComplete="off"
            {...kit.field('cost')}
          />
        </div>
        <FormActions>
          <SubmitButton variant="secondary">
            {editing === undefined ? 'Put on the record' : 'Save the terms'}
          </SubmitButton>
          {editing !== undefined ? (
            <ButtonLink to={`/admin/suppliers/${supplier.id}`} variant="secondary">
              Cancel
            </ButtonLink>
          ) : null}
        </FormActions>
      </ValidatedForm>
    </div>
  );
}

export default function AdminSupplierPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, supplier, mayDecide, editingId, created } = loaderData;

  if (supplier.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[LIST, { label: 'Supplier' }]}
          title="Supplier"
        />
        <div className="mt-6">
          <ErrorState
            title="This supplier could not be loaded"
            reference={supplier.status === 'unavailable' ? supplier.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const record = supplier.data;
  // The form goes back to "put a size on the record" once the terms have been saved.
  const editing =
    successFor(actionData, 'item') === undefined
      ? record.supplies.find((line) => line.id === editingId)
      : undefined;
  const itemMessage = successFor(actionData, 'item') ?? successFor(actionData, 'remove-item');

  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[LIST, { label: record.name }]}
        title={record.name}
        labels={<SupplierStatusPill status={record.status} />}
      />

      <div className="mt-6 space-y-6">
        {created && actionData === undefined ? (
          <Alert
            tone="success"
            role="status"
            title="The supplier has been added. It waits for an administrator's approval."
          />
        ) : null}

        {/* Keyed by what is stored, so that the fields show the saved values after each save. */}
        <DetailsForm
          key={record.updatedAt}
          supplier={record}
          csrfToken={csrfToken}
          outcome={actionData}
        />

        <Decision
          key={record.status}
          supplier={record}
          csrfToken={csrfToken}
          outcome={actionData}
          mayDecide={mayDecide}
        />

        <Section
          title="What it supplies"
          description="The sizes the store buys from this supplier, and on what terms."
        >
          <Outcome saved={itemMessage} failed={failureFor(actionData, 'remove-item')} />
          <DataTable
            caption={`${record.supplies.length} ${record.supplies.length === 1 ? 'size' : 'sizes'} on record`}
            columns={itemColumns(record.id, csrfToken)}
            rows={record.supplies}
            rowKey={(line) => line.id}
            empty="Nothing is on this supplier's record yet."
          />
          <ItemForm
            key={editing?.id ?? 'new'}
            supplier={record}
            csrfToken={csrfToken}
            outcome={actionData}
            editing={editing}
          />
        </Section>
      </div>
    </>
  );
}
