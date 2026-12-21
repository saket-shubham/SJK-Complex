import {
  adminStockDetailSchema,
  adminStockRecordSchema,
  PUBLICATION_STATE_LABELS,
  STOCK_ADJUSTMENT_KIND_LABELS,
  STOCK_ADJUSTMENT_KINDS,
  STOCK_ADJUSTMENT_REASONS,
  STOCK_MOVEMENT_REASON_LABELS,
  stockDetailQuerySchema,
  type AdminStockDetail,
  type StockMovement,
  type StockReservation,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { Outcome } from '~/components/admin/catalogue';
import { itemTitle, Sku, StockStatePill } from '~/components/admin/stock';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { Select, Textarea, TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DetailList, Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet, apiSend } from '~/lib/api.server';
import { idOf } from '~/lib/catalogue-admin.server';
import { stockAdjustFormSchema, stockThresholdFormSchema } from '~/lib/form-schemas';
import { acceptedFor, failureFor, successFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { formatDateTimeIST } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-stock';

const LIST = { label: 'Inventory', to: '/admin/inventory' };
const PAGE_SIZE = 25;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Stock record | Back office', indexable: false });
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_inventory');
  const id = idOf(params.id);

  const search = new URL(request.url).searchParams;
  const asked = stockDetailQuerySchema.safeParse({ page: search.get('page') ?? undefined });
  const page = asked.success ? asked.data.page : 1;

  const record = await apiGet(
    server,
    `/admin/inventory/${id}?page=${page}&pageSize=${PAGE_SIZE}`,
    adminStockDetailSchema,
  );
  if (record.status === 'not_found') notFound();
  return data(
    { csrfToken, record, opened: search.get('notice') === 'tracked' },
    { status: record.status === 'ok' ? 200 : 503 },
  );
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_inventory');
  const base = `/admin/inventory/${idOf(params.id)}`;
  const form = await readForm(request);
  const { csrfToken } = form;

  switch (form.intent) {
    case 'adjust': {
      const checked = checkForm(stockAdjustFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/adjust`,
        body: checked.data,
        csrfToken,
        schema: adminStockRecordSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(
        form,
        `The record now holds ${result.data.onHand} ${result.data.onHand === 1 ? 'pack' : 'packs'}.`,
      );
    }
    case 'threshold': {
      const checked = checkForm(stockThresholdFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'PATCH',
        path: base,
        body: checked.data,
        csrfToken,
        schema: adminStockRecordSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The low-stock level has been saved.');
    }
    default:
      return rejected(
        failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
      );
  }
}

/** "+12" and "−3": a change with its sign, so that a column of them can be read down. */
function signed(change: number): string {
  if (change === 0) return '0';
  return change > 0 ? `+${change}` : `−${Math.abs(change)}`;
}

/** The label of a movement's reason. A reason this page does not know is shown as it is. */
function reasonLabel(reason: string): string {
  const labels: Record<string, string> = STOCK_MOVEMENT_REASON_LABELS;
  return labels[reason] ?? reason;
}

function Reference({ reference }: { reference: { type: string; id: string } }) {
  return (
    <span className="wrap-anywhere">
      {reference.type} <span className="font-mono">{reference.id}</span>
    </span>
  );
}

const MOVEMENT_COLUMNS: readonly Column<StockMovement>[] = [
  {
    key: 'at',
    header: 'When',
    rowHeader: true,
    nowrap: true,
    cell: (movement) => formatDateTimeIST(movement.at),
  },
  {
    key: 'onHand',
    header: 'In the warehouse',
    align: 'right',
    nowrap: true,
    cell: (movement) => signed(movement.deltaOnHand),
  },
  {
    key: 'reserved',
    header: 'Held back',
    align: 'right',
    nowrap: true,
    cell: (movement) => signed(movement.deltaReserved),
  },
  {
    key: 'reason',
    header: 'Reason',
    cell: (movement) => (
      <>
        {reasonLabel(movement.reason)}
        {movement.note !== null ? (
          <span className="block text-ink-muted wrap-anywhere">{movement.note}</span>
        ) : null}
        {movement.reference !== null ? (
          <span className="block text-ink-muted">
            For <Reference reference={movement.reference} />
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: 'actor',
    header: 'By',
    cell: (movement) =>
      movement.actor === null ? (
        <span className="text-ink-muted">The system</span>
      ) : (
        <span className="wrap-anywhere">{movement.actor.label}</span>
      ),
  },
];

const HOLD_COLUMNS: readonly Column<StockReservation>[] = [
  {
    key: 'reference',
    header: 'Held for',
    rowHeader: true,
    cell: (hold) => <Reference reference={hold.reference} />,
  },
  { key: 'quantity', header: 'Packs', align: 'right', cell: (hold) => hold.quantity },
  {
    key: 'created',
    header: 'Since',
    nowrap: true,
    cell: (hold) => formatDateTimeIST(hold.createdAt),
  },
  {
    key: 'expires',
    header: 'Runs out',
    nowrap: true,
    cell: (hold) =>
      hold.expiresAt === null ? 'Until the order is sent' : formatDateTimeIST(hold.expiresAt),
  },
];

interface PartProps {
  record: AdminStockDetail;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

const ADJUST_LABELS = {
  kind: 'What to do',
  quantity: 'Packs',
  reason: 'Reason',
  note: 'What happened',
};

function AdjustForm({ record, csrfToken, outcome }: PartProps) {
  const kit = useFormKit(stockAdjustFormSchema, {
    failure: failureFor(outcome, 'adjust'),
    accepted: acceptedFor(outcome, 'adjust'),
    values: { kind: 'add', quantity: '', reason: 'received', note: '' },
  });

  return (
    <Section
      id="adjust"
      title="Change the packs in the warehouse"
      description={`${record.reserved} ${record.reserved === 1 ? 'pack is' : 'packs are'} held back for orders. The record can never go below that, or below zero.`}
    >
      <Outcome saved={successFor(outcome, 'adjust')} />
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="adjust" labels={ADJUST_LABELS}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Select label={ADJUST_LABELS.kind} {...kit.field('kind')}>
            {STOCK_ADJUSTMENT_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {STOCK_ADJUSTMENT_KIND_LABELS[kind]}
              </option>
            ))}
          </Select>
          <TextInput
            label={ADJUST_LABELS.quantity}
            hint="How many to add or take off, or the number you counted."
            inputMode="numeric"
            autoComplete="off"
            {...kit.field('quantity')}
          />
        </div>
        <Select label={ADJUST_LABELS.reason} {...kit.field('reason')}>
          {STOCK_ADJUSTMENT_REASONS.map((reason) => (
            <option key={reason} value={reason}>
              {STOCK_MOVEMENT_REASON_LABELS[reason]}
            </option>
          ))}
        </Select>
        <Textarea
          label={ADJUST_LABELS.note}
          hint="Kept in the history and in the audit log: a delivery note number, who counted, what was damaged. 5 to 300 characters. No personal details."
          maxLength={300}
          {...kit.field('note')}
        />
        <FormActions>
          <SubmitButton>Change the stock</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

function ThresholdForm({ record, csrfToken, outcome }: PartProps) {
  const kit = useFormKit(stockThresholdFormSchema, {
    failure: failureFor(outcome, 'threshold'),
    values: { lowStockThreshold: String(record.lowStockThreshold) },
  });

  return (
    <Section
      title="Low-stock level"
      description="The record is marked low when this many packs or fewer can be sold. It changes nothing in the store."
    >
      <Outcome saved={successFor(outcome, 'threshold')} />
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent="threshold"
        labels={{ lowStockThreshold: 'Low-stock level' }}
      >
        <TextInput
          label="Low-stock level"
          hint="A whole number of packs. 0 for never."
          inputMode="numeric"
          autoComplete="off"
          {...kit.field('lowStockThreshold')}
        />
        <FormActions>
          <SubmitButton variant="secondary">Save the level</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

function Figures({ record }: { record: AdminStockDetail }) {
  return (
    <DetailList
      items={[
        ['Product code', <Sku key="sku">{record.item.sku}</Sku>],
        [
          'Product',
          <Link
            key="product"
            to={`/admin/catalogue/${record.item.productId}`}
            className={TEXT_LINK}
          >
            {record.item.productTitle}
          </Link>,
        ],
        ['In the store', PUBLICATION_STATE_LABELS[record.item.publicationState]],
        [
          'Warehouse',
          `${record.warehouse.code}: ${record.warehouse.name}${
            record.warehouse.status === 'inactive' ? ' (not in use)' : ''
          }`,
        ],
        ['In the warehouse', `${record.onHand}`],
        ['Held back for orders', `${record.reserved}`],
        ['Can be sold', `${record.available}`],
        [
          'Low-stock level',
          record.lowStockThreshold === 0 ? 'Never marked low' : `${record.lowStockThreshold}`,
        ],
        ['Last changed', formatDateTimeIST(record.updatedAt)],
      ]}
    />
  );
}

export default function AdminStock({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, record, opened } = loaderData;

  if (record.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[LIST, { label: 'Stock record' }]}
          title="Stock record"
        />
        <div className="mt-6">
          <ErrorState
            title="This stock record could not be loaded"
            reference={record.status === 'unavailable' ? record.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const stock = record.data;
  const title = itemTitle(stock.item);
  const pageCount = Math.max(1, Math.ceil(stock.movements.total / stock.movements.pageSize));

  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[LIST, { label: stock.item.sku }]}
        title={title}
        labels={
          <>
            <StockStatePill state={stock.state} />
            {stock.item.demo ? <Badge tone="demo">Demo product</Badge> : null}
          </>
        }
      >
        <p>
          The stock of this size in warehouse {stock.warehouse.code}, counted in packs.
          {stock.item.demo ? ' The figures of a demo product are sample figures.' : ''}
        </p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {opened && actionData === undefined ? (
          <Alert tone="success" role="status" title="Stock is now kept of this size." />
        ) : null}

        <Section title="Figures">
          <Figures record={stock} />
          {stock.reconciled ? (
            <p className="mt-3 max-w-prose text-sm text-ink-muted">
              The history below adds up to these figures.
            </p>
          ) : (
            <div className="mt-4">
              <Alert tone="danger" title="The history does not add up to these figures">
                <p>
                  The history gives {stock.historyTotals.onHand} in the warehouse and{' '}
                  {stock.historyTotals.reserved} held back. Tell an administrator before changing
                  this record.
                </p>
              </Alert>
            </div>
          )}
        </Section>

        <AdjustForm record={stock} csrfToken={csrfToken} outcome={actionData} />
        {/* Keyed by what is stored, so that the box shows the saved level after each save. */}
        <ThresholdForm
          key={stock.lowStockThreshold}
          record={stock}
          csrfToken={csrfToken}
          outcome={actionData}
        />

        <Section
          title="Held back for orders"
          description="Packs kept aside for something that is not yet paid for. A hold ends when the order is paid for or cancelled, or when its time runs out."
        >
          <DataTable
            caption={`${stock.reservations.length} ${stock.reservations.length === 1 ? 'hold' : 'holds'} in force`}
            columns={HOLD_COLUMNS}
            rows={stock.reservations}
            rowKey={(hold) => hold.id}
            empty="Nothing is held back."
            narrow
          />
        </Section>

        <Section
          id="history"
          title="History"
          description="Every change to this record, newest first. A line is never changed or removed."
        >
          <DataTable
            caption={`${stock.movements.total} ${stock.movements.total === 1 ? 'change' : 'changes'}`}
            columns={MOVEMENT_COLUMNS}
            rows={stock.movements.items}
            rowKey={(movement) => movement.id}
            empty="There is no history yet."
          />
          <div className="mt-4">
            <Pagination
              label="History"
              page={stock.movements.page}
              pageCount={pageCount}
              hrefFor={(page) =>
                page > 1
                  ? `/admin/inventory/${stock.id}?page=${page}#history`
                  : `/admin/inventory/${stock.id}#history`
              }
            />
          </div>
        </Section>
      </div>
    </>
  );
}
