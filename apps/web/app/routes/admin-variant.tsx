import {
  adminProductSchema,
  idParamSchema,
  PRICE_AUDIENCE_LABELS,
  PRICE_AUDIENCES,
  rupeesText,
  type AdminPriceTier,
  type AdminProduct,
  type AdminVariant,
} from '@app/contracts';
import { data } from 'react-router';
import { Outcome } from '~/components/admin/catalogue';
import { VariantFields, variantLabels } from '~/components/admin/variant-fields';
import { ButtonLink } from '~/components/ui/button';
import { Badge, ErrorState } from '~/components/ui/feedback';
import { Select, TextInput } from '~/components/ui/field';
import {
  ActionButton,
  FormActions,
  SubmitButton,
  useFormKit,
  ValidatedForm,
} from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { apiSend } from '~/lib/api.server';
import { attributeFormValues } from '~/lib/attribute-fields';
import { getAdminProduct, idOf, variantBodyOf, variantRenames } from '~/lib/catalogue-admin.server';
import { priceTierFormSchema, variantFormSchema } from '~/lib/form-schemas';
import { acceptedFor, failureFor, successFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { formatMoney, formatPack, keepUnitsTogether } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-variant';

const LIST = { label: 'Products', to: '/admin/catalogue' };

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Size or pack | Back office', indexable: false });
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_catalogue');
  const variantId = idOf(params.variantId);
  const product = await getAdminProduct(server, idOf(params.id));
  if (product.status === 'not_found') notFound();
  // A size is reached through its product: one that belongs to another product is not here.
  if (product.status === 'ok' && !product.data.variants.some(({ id }) => id === variantId)) {
    notFound();
  }
  return data({ csrfToken, product, variantId }, { status: product.status === 'ok' ? 200 : 503 });
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');
  idOf(params.id);
  const variantId = idOf(params.variantId);
  const form = await readForm(request);
  const { csrfToken } = form;

  switch (form.intent) {
    case 'variant': {
      const checked = checkForm(variantFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'PATCH',
        path: `/admin/catalogue/variants/${variantId}`,
        body: variantBodyOf(checked.data, form.fields),
        csrfToken,
        schema: adminProductSchema,
      });
      if (result.status !== 'ok') {
        return refused(server, form, result, { rename: variantRenames(form.fields) });
      }
      return success(form, 'The size has been saved.');
    }
    case 'add-tier': {
      const checked = checkForm(priceTierFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const { price, ...tier } = checked.data;
      const result = await apiSend(server, {
        method: 'POST',
        path: `/admin/catalogue/variants/${variantId}/price-tiers`,
        body: { ...tier, priceMinor: price },
        csrfToken,
        schema: adminProductSchema,
      });
      if (result.status !== 'ok') {
        return refused(server, form, result, { rename: { priceMinor: 'price' } });
      }
      return success(form, 'The quantity price has been added.');
    }
    case 'remove-tier': {
      const tierId = idParamSchema.safeParse(form.fields.tierId);
      if (!tierId.success) {
        return rejected(failure(form, { message: 'This form was not recognised.' }));
      }
      const result = await apiSend(server, {
        method: 'DELETE',
        path: `/admin/catalogue/price-tiers/${tierId.data}`,
        csrfToken,
        schema: adminProductSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The quantity price has been removed.');
    }
    default:
      return rejected(
        failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
      );
  }
}

interface PartProps {
  product: AdminProduct;
  variant: AdminVariant;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

function VariantForm({ product, variant, csrfToken, outcome }: PartProps) {
  const kit = useFormKit(variantFormSchema, {
    failure: failureFor(outcome, 'variant'),
    values: {
      sku: variant.sku,
      name: variant.name ?? '',
      packQuantity: String(variant.pack.quantity),
      packUnit: variant.pack.unit,
      saleMode: variant.saleMode,
      price: rupeesText(variant.priceMinor),
      minQuantity: String(variant.minQuantity),
      quantityStep: String(variant.quantityStep),
      sortOrder: String(variant.sortOrder),
      status: variant.status,
      shippingWeightG: variant.shippingWeightG === null ? '' : String(variant.shippingWeightG),
      shippingLengthMm: variant.shippingLengthMm === null ? '' : String(variant.shippingLengthMm),
      ...attributeFormValues(variant.attributes),
    },
  });

  return (
    <Section title="This size or pack">
      <Outcome saved={successFor(outcome, 'variant')} />
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent="variant"
        labels={variantLabels(product)}
      >
        <VariantFields kit={kit} product={product} withStatus current={variant.attributes} />
        <FormActions>
          <SubmitButton>Save size</SubmitButton>
          <ButtonLink to={`/admin/catalogue/${product.id}`} variant="secondary">
            Back to the product
          </ButtonLink>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

function tierColumns(csrfToken: string): readonly Column<AdminPriceTier>[] {
  return [
    {
      key: 'quantity',
      header: 'Packs in one order',
      rowHeader: true,
      nowrap: true,
      cell: (tier) =>
        tier.maxQuantity === null
          ? `${tier.minQuantity} or more`
          : `${tier.minQuantity} to ${tier.maxQuantity}`,
    },
    { key: 'audience', header: 'For', cell: (tier) => PRICE_AUDIENCE_LABELS[tier.audience] },
    {
      key: 'price',
      header: 'Price of one pack',
      align: 'right',
      nowrap: true,
      cell: (tier) => formatMoney({ amountMinor: tier.priceMinor, currency: 'INR' }),
    },
    {
      key: 'remove',
      header: 'Remove',
      cell: (tier) => (
        <ActionButton csrfToken={csrfToken} intent="remove-tier" fields={{ tierId: tier.id }}>
          Remove
          <span className="sr-only">
            {' '}
            the price from {tier.minQuantity} packs for {PRICE_AUDIENCE_LABELS[tier.audience]}
          </span>
        </ActionButton>
      ),
    },
  ];
}

const TIER_LABELS = {
  audience: 'For',
  minQuantity: 'From this many packs',
  maxQuantity: 'Up to this many packs',
  price: 'Price of one pack, in rupees',
};

function Tiers({ variant, csrfToken, outcome }: Omit<PartProps, 'product'>) {
  const kit = useFormKit(priceTierFormSchema, {
    failure: failureFor(outcome, 'add-tier'),
    accepted: acceptedFor(outcome, 'add-tier'),
  });

  return (
    <Section
      title="Prices for larger quantities"
      description={`A lower price of one pack when an order reaches a number of packs. The price of one pack is ${
        variant.saleMode === 'quote_only'
          ? 'given by quotation'
          : formatMoney({ amountMinor: variant.priceMinor, currency: 'INR' })
      }; a quantity price must be lower.`}
    >
      <Outcome
        saved={successFor(outcome, 'add-tier') ?? successFor(outcome, 'remove-tier')}
        failed={failureFor(outcome, 'remove-tier')}
        fallback="The quantity price could not be removed"
      />
      <DataTable
        caption={`${variant.priceTiers.length} ${variant.priceTiers.length === 1 ? 'quantity price' : 'quantity prices'}`}
        columns={tierColumns(csrfToken)}
        rows={variant.priceTiers}
        rowKey={(tier) => tier.id}
        empty="This size has no quantity prices: every order pays the price of one pack."
      />

      <h3 className="mt-6 text-lg">Add a quantity price</h3>
      <p className="mt-1 mb-4 max-w-prose text-ink-muted">
        The store shows the prices for everyone. A price for verified businesses is kept here but
        shown nowhere yet: business prices are built in a later phase.
      </p>
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="add-tier" labels={TIER_LABELS}>
        <Select label={TIER_LABELS.audience} {...kit.field('audience')}>
          {PRICE_AUDIENCES.map((audience) => (
            <option key={audience} value={audience}>
              {PRICE_AUDIENCE_LABELS[audience]}
            </option>
          ))}
        </Select>
        <div className="grid gap-5 sm:grid-cols-3">
          <TextInput
            label={TIER_LABELS.minQuantity}
            hint="2 or more."
            inputMode="numeric"
            autoComplete="off"
            {...kit.field('minQuantity')}
          />
          <TextInput
            label={TIER_LABELS.maxQuantity}
            hint="Leave empty for no upper limit."
            inputMode="numeric"
            optional
            autoComplete="off"
            {...kit.field('maxQuantity')}
          />
          <TextInput
            label={TIER_LABELS.price}
            hint="Such as 220 or 220.50."
            inputMode="decimal"
            autoComplete="off"
            {...kit.field('price')}
          />
        </div>
        <FormActions>
          <SubmitButton variant="secondary">Add quantity price</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

export default function AdminVariantPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, product, variantId } = loaderData;
  const record = product.status === 'ok' ? product.data : undefined;
  const variant = record?.variants.find(({ id }) => id === variantId);

  if (record === undefined || variant === undefined) {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[LIST, { label: 'Size or pack' }]}
          title="Size or pack"
        />
        <div className="mt-6">
          <ErrorState
            title="This size could not be loaded"
            reference={product.status === 'unavailable' ? product.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[
          LIST,
          { label: record.title, to: `/admin/catalogue/${record.id}` },
          { label: variant.sku },
        ]}
        title={variant.sku}
        labels={record.demo ? <Badge tone="demo">Demo product</Badge> : undefined}
      >
        <p>
          {keepUnitsTogether(record.title)}
          {variant.name === null ? '' : `, ${keepUnitsTogether(variant.name)}`}:{' '}
          {formatPack(variant.pack).toLowerCase()}.
        </p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {/* Keyed by what is stored, so the fields show it after every save. */}
        <VariantForm
          key={JSON.stringify(variant)}
          product={record}
          variant={variant}
          csrfToken={csrfToken}
          outcome={actionData}
        />
        <Tiers variant={variant} csrfToken={csrfToken} outcome={actionData} />
      </div>
    </>
  );
}
