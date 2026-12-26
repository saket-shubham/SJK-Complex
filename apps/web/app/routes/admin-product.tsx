import {
  adminProductSchema,
  idParamSchema,
  MEDIA_LICENCE_LABELS,
  MEDIA_LICENCES,
  MEDIA_MAX_BYTES,
  MEDIA_MAX_PER_PRODUCT,
  removedSchema,
  SALE_MODE_LABELS,
  VARIANT_STATUS_LABELS,
  type AdminMedia,
  type AdminProduct,
  type AdminVariant,
  type ProductTransition,
  type PublicationState,
} from '@app/contracts';
import { data, Link } from 'react-router';
import {
  OnOffPill,
  Outcome,
  PublicationPill,
  SpecificationFields,
} from '~/components/admin/catalogue';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { Checkbox, FileInput, Select, Textarea, TextInput } from '~/components/ui/field';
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
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import {
  attributeFormValues,
  attributeLabels,
  attributeRenames,
  attributesFrom,
} from '~/lib/attribute-fields';
import {
  fileAsBase64,
  getAdminProduct,
  getProductChoices,
  idOf,
  type ProductChoices,
} from '~/lib/catalogue-admin.server';
import {
  confirmFormSchema,
  pictureFormSchema,
  productFormSchema,
  transitionNoteFormSchema,
} from '~/lib/form-schemas';
import { acceptedFor, failureFor, successFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import {
  formatDateIST,
  formatDateTimeIST,
  formatFileSize,
  formatMoney,
  formatPack,
  keepUnitsTogether,
} from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-product';

const LIST = { label: 'Products', to: '/admin/catalogue' };

/** A picture of 2 MB, the words about it and the form's own overhead. */
const FORM_MAX_BYTES = MEDIA_MAX_BYTES + 64 * 1024;

/** What the page says after another page sent the visitor here, by the word in the address. */
const NOTICES = {
  created: 'The draft has been created. Add its sizes, description and pictures below.',
  'size-added': 'The size has been added.',
} as const;
type Notice = keyof typeof NOTICES;

const DONE: Record<ProductTransition, string> = {
  submit: 'The product has been sent for review.',
  send_back: 'The product is a draft again. The note is kept in the audit log.',
  publish: 'The product is published and in the store.',
  unpublish: 'The product has been taken out of the store. The note is kept in the audit log.',
};

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Product | Back office', indexable: false });
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_catalogue');
  const [product, choices] = await Promise.all([
    getAdminProduct(server, idOf(params.id)),
    getProductChoices(server),
  ]);
  if (product.status === 'not_found') notFound();
  const asked = new URL(request.url).searchParams.get('notice');
  const notice: Notice | null = asked === 'created' || asked === 'size-added' ? asked : null;
  return data(
    { csrfToken, product, choices, notice },
    { status: product.status === 'ok' && choices.status === 'ok' ? 200 : 503 },
  );
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');
  const base = `/admin/catalogue/products/${idOf(params.id)}`;
  const form = await readForm(request, { maxBytes: FORM_MAX_BYTES });
  const { csrfToken } = form;

  const transition = async (step: ProductTransition, note?: string) => {
    const result = await apiSend(server, {
      method: 'POST',
      path: `${base}/transition`,
      body: { transition: step, ...(note === undefined ? {} : { note }) },
      csrfToken,
      schema: adminProductSchema,
    });
    if (result.status !== 'ok') return refused(server, form, result);
    return success(form, DONE[step]);
  };

  switch (form.intent) {
    case 'details': {
      const checked = checkForm(productFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      // Specifications belong to the category. When the category changes, the old ones are
      // not carried over: the new category's fields start empty.
      const sameCategory = checked.data.categoryId === form.fields.currentCategoryId;
      const result = await apiSend(server, {
        method: 'PATCH',
        path: base,
        body: { ...checked.data, attributes: sameCategory ? attributesFrom(form.fields) : {} },
        csrfToken,
        schema: adminProductSchema,
      });
      if (result.status !== 'ok') {
        return refused(server, form, result, { rename: attributeRenames(form.fields) });
      }
      return success(
        form,
        sameCategory
          ? 'The details have been saved.'
          : 'The details have been saved. The category changed, so its specifications start empty: fill them in below.',
      );
    }
    case 'submit':
    case 'publish':
      return transition(form.intent);
    case 'send_back':
    case 'unpublish': {
      const checked = checkForm(transitionNoteFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      return transition(form.intent, checked.data.note);
    }
    case 'add-picture': {
      const checked = checkForm(pictureFormSchema, form, {
        ...form.fields,
        file: form.file('file'),
      });
      if (!checked.ok) return rejected(checked.failure);
      const { file, ...words } = checked.data;
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/media`,
        body: { ...words, fileName: file.name, contentBase64: await fileAsBase64(file) },
        csrfToken,
        schema: adminProductSchema,
      });
      if (result.status !== 'ok') {
        return refused(server, form, result, {
          rename: { fileName: 'file', contentBase64: 'file' },
        });
      }
      return success(form, 'The picture has been added. It is shown in the store once approved.');
    }
    case 'approve-picture':
    case 'remove-picture': {
      const mediaId = idParamSchema.safeParse(form.fields.mediaId);
      if (!mediaId.success) {
        return rejected(failure(form, { message: 'This form was not recognised.' }));
      }
      const approve = form.intent === 'approve-picture';
      const result = await apiSend(server, {
        method: approve ? 'POST' : 'DELETE',
        path: `/admin/catalogue/media/${mediaId.data}${approve ? '/approve' : ''}`,
        csrfToken,
        schema: adminProductSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(
        form,
        approve ? 'The picture has been approved.' : 'The picture has been removed.',
      );
    }
    case 'delete': {
      const checked = checkForm(confirmFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'DELETE',
        path: base,
        csrfToken,
        schema: removedSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return goTo('/admin/catalogue?notice=deleted');
    }
    default:
      return rejected(
        failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
      );
  }
}

interface PartProps {
  product: AdminProduct;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

const STATE_MEANING: Record<PublicationState, string> = {
  draft: 'Only staff can see a draft. Send it for review when it is complete.',
  in_review:
    'Waiting to be checked. Publishing puts it in the store; sending it back makes it a draft again.',
  published:
    'In the store. A change that would leave it incomplete is refused: take it out of the store first.',
  unpublished: 'Taken out of the store. It can be published again as it stands.',
};

/** The step that needs a reason from each state, with the words on its button. */
const NOTE_STEPS: Partial<
  Record<PublicationState, { intent: ProductTransition; button: string; hint: string }>
> = {
  in_review: {
    intent: 'send_back',
    button: 'Send back to draft',
    hint: 'What needs to change before it can be published. At least 5 characters.',
  },
  published: {
    intent: 'unpublish',
    button: 'Take out of the store',
    hint: 'Why it is being taken out. At least 5 characters.',
  },
};

function Publication({ product, csrfToken, outcome }: PartProps) {
  const { state, blockers } = product;
  const step = NOTE_STEPS[state];
  const note = useFormKit(transitionNoteFormSchema, {
    failure: step === undefined ? undefined : failureFor(outcome, step.intent),
  });
  const saved =
    successFor(outcome, 'submit') ??
    successFor(outcome, 'publish') ??
    successFor(outcome, 'send_back') ??
    successFor(outcome, 'unpublish');
  const failed = failureFor(outcome, 'submit') ?? failureFor(outcome, 'publish');
  const inStore = state === 'published' && blockers.length === 0;

  return (
    <Section
      title="Publication"
      aside={<PublicationPill state={state} />}
      description={STATE_MEANING[state]}
    >
      <Outcome saved={saved} failed={failed} fallback="The state could not be changed" />

      {blockers.length > 0 ? (
        <div className="mb-4">
          <Alert
            tone="warning"
            title={
              state === 'published'
                ? 'It is published, but the store does not show it'
                : 'It cannot be published as it stands'
            }
          >
            <ul className="list-disc space-y-1 pl-5">
              {blockers.map((blocker) => (
                <li key={blocker.message}>{blocker.message}</li>
              ))}
            </ul>
          </Alert>
        </div>
      ) : null}

      {inStore ? (
        <p className="mb-4">
          <Link to={`/p/${product.slug}`} className={TEXT_LINK}>
            See it in the store
          </Link>
          {product.publishedAt !== null ? (
            <span className="text-ink-muted">, published {formatDateIST(product.publishedAt)}</span>
          ) : null}
        </p>
      ) : null}

      <div className="space-y-5">
        {state === 'draft' ? (
          <ActionButton csrfToken={csrfToken} intent="submit" variant="primary">
            Send for review
          </ActionButton>
        ) : null}
        {state === 'in_review' || state === 'unpublished' ? (
          <ActionButton csrfToken={csrfToken} intent="publish" variant="primary">
            {state === 'unpublished' ? 'Publish again' : 'Publish'}
          </ActionButton>
        ) : null}
        {step !== undefined ? (
          <ValidatedForm
            kit={note}
            csrfToken={csrfToken}
            intent={step.intent}
            labels={{ note: 'Reason' }}
          >
            <Textarea
              label="Reason"
              hint={step.hint}
              maxLength={500}
              rows={3}
              {...note.field('note')}
            />
            <FormActions>
              <SubmitButton variant="secondary">{step.button}</SubmitButton>
            </FormActions>
          </ValidatedForm>
        ) : null}
      </div>
    </Section>
  );
}

const DETAIL_LABELS = {
  title: 'Title',
  categoryId: 'Category',
  brandId: 'Brand',
  description: 'Description',
  featured: 'On the home page',
  demo: 'Sample data',
};

function Details({
  product,
  csrfToken,
  outcome,
  choices,
}: PartProps & { choices: ProductChoices }) {
  const kit = useFormKit(productFormSchema, {
    failure: failureFor(outcome, 'details'),
    values: {
      title: product.title,
      categoryId: product.category.id,
      brandId: product.brand?.id ?? '',
      description: product.description,
      featured: product.featured,
      demo: product.demo,
      ...attributeFormValues(product.attributes),
    },
  });

  return (
    <Section
      title="Details"
      description="What the store shows about the product as a whole. Sizes, packs and prices are below."
    >
      <Outcome saved={successFor(outcome, 'details')} />
      <div className="mb-5">
        <DetailList
          items={[
            [
              'Address in the store',
              <span key="address" className="font-mono font-normal">
                /p/{product.slug}
              </span>,
            ],
            ['Created', formatDateTimeIST(product.createdAt)],
            ['Last changed', formatDateTimeIST(product.updatedAt)],
          ]}
        />
      </div>

      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent="details"
        labels={{ ...DETAIL_LABELS, ...attributeLabels(product.attributeSchema) }}
      >
        <input type="hidden" name="currentCategoryId" value={product.category.id} readOnly />
        <TextInput
          label="Title"
          hint="The address in the store stays as it is when the title changes."
          maxLength={160}
          autoComplete="off"
          {...kit.field('title')}
        />
        <Select
          label="Category"
          hint="Changing the category empties the specifications: each category has its own."
          {...kit.field('categoryId')}
        >
          {choices.categories.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.label}
            </option>
          ))}
        </Select>
        <Select label="Brand" optional {...kit.field('brandId')}>
          <option value="">No brand</option>
          {choices.brands.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.label}
            </option>
          ))}
        </Select>
        <Textarea
          label="Description"
          hint="What it is and what it is for, in plain words. At least 20 characters before it can be published. No claims about delivery, ratings or certification."
          maxLength={2000}
          rows={5}
          optional
          {...kit.field('description')}
        />

        {product.attributeSchema.length > 0 ? (
          <fieldset className="space-y-5 rounded-lg border border-border p-4">
            <legend className="px-1 font-semibold">
              Specifications of {product.category.name}
            </legend>
            <p className="max-w-prose text-sm text-ink-muted">
              Give here what is the same for every size. What differs between sizes is given on each
              size instead.
            </p>
            <SpecificationFields kit={kit} definitions={product.attributeSchema} />
          </fieldset>
        ) : null}

        <Checkbox
          label="Show on the home page"
          hint="Among the featured products, once it is published."
          {...kit.check('featured')}
        />
        <Checkbox
          label="This is sample data"
          hint='The product and its prices carry a "Demo" label wherever they appear.'
          {...kit.check('demo')}
        />
        <FormActions>
          <SubmitButton>Save details</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

function variantColumns(productId: string): readonly Column<AdminVariant>[] {
  return [
    {
      key: 'sku',
      header: 'Product code',
      rowHeader: true,
      nowrap: true,
      cell: (variant) => (
        <Link
          to={`/admin/catalogue/${productId}/variants/${variant.id}`}
          className={`${TEXT_LINK} font-mono`}
        >
          {variant.sku}
        </Link>
      ),
    },
    {
      key: 'name',
      header: 'Name',
      cell: (variant) =>
        variant.name === null ? (
          <span className="text-ink-muted">None</span>
        ) : (
          keepUnitsTogether(variant.name)
        ),
    },
    { key: 'pack', header: 'Pack', nowrap: true, cell: (variant) => formatPack(variant.pack) },
    {
      key: 'price',
      header: 'Price of one pack',
      align: 'right',
      nowrap: true,
      cell: (variant) =>
        variant.saleMode === 'quote_only'
          ? SALE_MODE_LABELS.quote_only
          : formatMoney({ amountMinor: variant.priceMinor, currency: 'INR' }),
    },
    {
      key: 'tiers',
      header: 'Quantity prices',
      align: 'right',
      cell: (variant) => variant.priceTiers.length,
    },
    {
      key: 'status',
      header: 'Status',
      nowrap: true,
      cell: (variant) => (
        <OnOffPill on={variant.status === 'active'}>
          {VARIANT_STATUS_LABELS[variant.status]}
        </OnOffPill>
      ),
    },
  ];
}

function Variants({ product, saved }: { product: AdminProduct; saved: string | undefined }) {
  return (
    <Section
      title="Sizes and packs"
      description="Each size or pack has its own product code and price. Open one to change it or to give it prices for larger quantities."
    >
      <Outcome saved={saved} />
      <DataTable
        caption={`${product.variants.length} ${product.variants.length === 1 ? 'size or pack' : 'sizes or packs'}`}
        columns={variantColumns(product.id)}
        rows={product.variants}
        rowKey={(variant) => variant.id}
        empty="This product has no size or pack yet. It needs at least one before it can be published."
      />
      <div className="mt-4">
        <ButtonLink to={`/admin/catalogue/${product.id}/variants/new`} variant="secondary">
          Add a size or pack
        </ButtonLink>
      </div>
    </Section>
  );
}

function Picture({ media, csrfToken }: { media: AdminMedia; csrfToken: string }) {
  return (
    <li className="flex flex-col gap-4 rounded-lg border border-border p-4 sm:flex-row">
      <img
        src={media.url}
        alt={media.altText}
        width={media.width}
        height={media.height}
        loading="lazy"
        className="size-32 shrink-0 rounded-sm border border-border bg-sunken object-contain"
      />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold wrap-anywhere">{media.fileName}</span>
          <OnOffPill on={media.approved}>
            {media.approved ? 'Approved' : 'Waiting for approval'}
          </OnOffPill>
        </p>
        <p className="mt-1 text-sm text-ink-muted">
          {media.width} × {media.height} pixels, {formatFileSize(media.byteSize)}
        </p>
        <p className="mt-2 text-sm wrap-anywhere">
          <span className="text-ink-muted">Shows:</span> {media.altText}
        </p>
        <p className="text-sm wrap-anywhere">
          <span className="text-ink-muted">From:</span> {media.source} (
          {MEDIA_LICENCE_LABELS[media.licence]})
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          {media.approved ? null : (
            <ActionButton
              csrfToken={csrfToken}
              intent="approve-picture"
              fields={{ mediaId: media.id }}
            >
              Approve<span className="sr-only"> {media.fileName}</span>
            </ActionButton>
          )}
          <ActionButton
            csrfToken={csrfToken}
            intent="remove-picture"
            fields={{ mediaId: media.id }}
          >
            Remove<span className="sr-only"> {media.fileName}</span>
          </ActionButton>
        </div>
      </div>
    </li>
  );
}

const PICTURE_LABELS = {
  file: 'Picture file',
  altText: 'What the picture shows',
  source: 'Where the picture comes from',
  licence: 'Right to use it',
};

function Pictures({ product, csrfToken, outcome }: PartProps) {
  const kit = useFormKit(pictureFormSchema, {
    failure: failureFor(outcome, 'add-picture'),
    accepted: acceptedFor(outcome, 'add-picture'),
  });
  const saved =
    successFor(outcome, 'add-picture') ??
    successFor(outcome, 'approve-picture') ??
    successFor(outcome, 'remove-picture');
  const failed = failureFor(outcome, 'approve-picture') ?? failureFor(outcome, 'remove-picture');
  const full = product.media.length >= MEDIA_MAX_PER_PRODUCT;

  return (
    <Section
      title="Pictures"
      description="A picture is shown in the store only once it is approved and the product is published. Until a product has one, the store shows its category's drawing."
    >
      <Outcome saved={saved} failed={failed} fallback="The picture could not be changed" />
      {product.media.length === 0 ? (
        <p className="text-ink-muted">This product has no pictures.</p>
      ) : (
        <ul className="space-y-3">
          {product.media.map((media) => (
            <Picture key={media.id} media={media} csrfToken={csrfToken} />
          ))}
        </ul>
      )}

      <h3 className="mt-6 text-lg">Add a picture</h3>
      {full ? (
        <p className="mt-1 max-w-prose text-ink-muted">
          A product can have {MEDIA_MAX_PER_PRODUCT} pictures. Remove one to add another.
        </p>
      ) : (
        <>
          <p className="mt-1 mb-4 max-w-prose text-ink-muted">
            Use only pictures the store has the right to use, and say where each one comes from. A
            sample from another site is only for trying the store out on your own computer: it is
            marked “Sample picture”, a public site refuses it, and it disappears from the store once
            the product has a picture of your own.
          </p>
          <ValidatedForm
            kit={kit}
            csrfToken={csrfToken}
            intent="add-picture"
            labels={PICTURE_LABELS}
            upload
          >
            <FileInput
              label="Picture file"
              hint="PNG, JPEG or WebP. At most 2 MB, and 4000 pixels on its longer side."
              accept=".png,.jpg,.jpeg,.webp"
              {...kit.file('file')}
            />
            <TextInput
              label="What the picture shows"
              hint="Read out to people who cannot see the picture."
              maxLength={160}
              autoComplete="off"
              {...kit.field('altText')}
            />
            <TextInput
              label="Where the picture comes from"
              hint="Who took it, or who supplied it."
              maxLength={160}
              autoComplete="off"
              {...kit.field('source')}
            />
            <Select label="Right to use it" {...kit.field('licence')}>
              {MEDIA_LICENCES.map((licence) => (
                <option key={licence} value={licence}>
                  {MEDIA_LICENCE_LABELS[licence]}
                </option>
              ))}
            </Select>
            <FormActions>
              <SubmitButton variant="secondary">Add picture</SubmitButton>
            </FormActions>
          </ValidatedForm>
        </>
      )}
    </Section>
  );
}

function Removal({ csrfToken, outcome }: Omit<PartProps, 'product'>) {
  const kit = useFormKit(confirmFormSchema, { failure: failureFor(outcome, 'delete') });
  return (
    <Section
      title="Delete this product"
      description="A product that has never been in the store can be deleted, with its sizes and pictures. This cannot be undone."
    >
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent="delete"
        labels={{ confirm: 'Confirmation' }}
      >
        <Checkbox label="Yes, delete this product" {...kit.check('confirm')} />
        <FormActions>
          <SubmitButton variant="secondary">Delete product</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

export default function AdminProductPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, product, choices, notice } = loaderData;

  if (product.status !== 'ok' || choices.status !== 'ok') {
    const failed = product.status !== 'ok' ? product : choices;
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[LIST, { label: 'Product' }]}
          title="Product"
        />
        <div className="mt-6">
          <ErrorState
            title="This product could not be loaded"
            reference={failed.status === 'unavailable' ? failed.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const record = product.data;
  // A notice from the page before is dropped once something is sent from this one.
  const shown = actionData === undefined ? notice : null;
  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[LIST, { label: record.title }]}
        title={keepUnitsTogether(record.title)}
        labels={
          <>
            <PublicationPill state={record.state} />
            {record.demo ? <Badge tone="demo">Demo product</Badge> : null}
          </>
        }
      />

      <div className="mt-6 space-y-6">
        {shown === 'created' ? (
          <Alert tone="success" role="status" title={NOTICES.created} />
        ) : null}

        <Publication product={record} csrfToken={csrfToken} outcome={actionData} />
        {/* Keyed by the last change, so the fields show what is stored after every save. */}
        <Details
          key={`${record.updatedAt} ${record.category.id}`}
          product={record}
          csrfToken={csrfToken}
          outcome={actionData}
          choices={choices.data}
        />
        <Variants
          product={record}
          saved={shown === 'size-added' ? NOTICES['size-added'] : undefined}
        />
        <Pictures product={record} csrfToken={csrfToken} outcome={actionData} />
        {record.everPublished ? null : <Removal csrfToken={csrfToken} outcome={actionData} />}
      </div>
    </>
  );
}
