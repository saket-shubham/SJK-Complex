import {
  adminCategorySchema,
  ATTRIBUTE_DATA_TYPE_LABELS,
  ATTRIBUTE_DATA_TYPES,
  CATEGORY_STATUS_LABELS,
  CATEGORY_STATUSES,
  idParamSchema,
  type AdminCategory,
  type CategoryAttribute,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { CATEGORY_LABELS, CategoryWordingFields } from '~/components/admin/category-fields';
import { OnOffPill, Outcome } from '~/components/admin/catalogue';
import { StatusPill } from '~/components/status-pill';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, ErrorState } from '~/components/ui/feedback';
import { Checkbox, Select, Textarea, TextInput } from '~/components/ui/field';
import {
  ActionButton,
  FormActions,
  SubmitButton,
  useFormKit,
  ValidatedForm,
  type FormKit,
} from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet, apiSend } from '~/lib/api.server';
import { idOf } from '~/lib/catalogue-admin.server';
import {
  attributeFormSchema,
  attributeNewFormSchema,
  availabilityFormSchema,
  categoryFormSchema,
  segmentsListSchema,
} from '~/lib/form-schemas';
import { acceptedFor, failureFor, successFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-category';

const LIST = { label: 'Categories', to: '/admin/categories' };

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Category | Back office', indexable: false });
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { user, csrfToken } = await requireStaff(server, request, 'staff_catalogue');
  const category = await apiGet(
    server,
    `/admin/categories/${idOf(params.id)}`,
    adminCategorySchema,
  );
  if (category.status === 'not_found') notFound();

  const asked = new URL(request.url).searchParams;
  const editing = idParamSchema.safeParse(asked.get('edit'));
  return data(
    {
      csrfToken,
      category,
      isAdmin: user.roles.includes('admin'),
      editingId: editing.success ? editing.data : null,
      created: asked.get('notice') === 'created',
    },
    { status: category.status === 'ok' ? 200 : 503 },
  );
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');
  const base = `/admin/categories/${idOf(params.id)}`;
  const form = await readForm(request);
  const { csrfToken } = form;
  const unrecognised = () =>
    rejected(failure(form, { message: 'This form was not recognised. Nothing was changed.' }));

  switch (form.intent) {
    case 'wording': {
      const checked = checkForm(categoryFormSchema, form);
      const segments = segmentsListSchema.safeParse(form.all('segments'));
      if (!checked.ok) return rejected(checked.failure);
      if (!segments.success) return unrecognised();
      const result = await apiSend(server, {
        method: 'PATCH',
        path: base,
        body: { ...checked.data, segments: segments.data },
        csrfToken,
        schema: adminCategorySchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The category has been saved.');
    }
    case 'availability': {
      // Which goods the store sells is an administrator's decision. The API checks as well.
      await requireStaff(server, request, 'admin');
      const checked = checkForm(availabilityFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/availability`,
        body: checked.data,
        csrfToken,
        schema: adminCategorySchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The change has been made and is in the audit log.');
    }
    case 'add-attribute': {
      const checked = checkForm(attributeNewFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: `${base}/attributes`,
        body: checked.data,
        csrfToken,
        schema: adminCategorySchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The specification has been added.');
    }
    case 'edit-attribute':
    case 'remove-attribute': {
      const attributeId = idParamSchema.safeParse(form.fields.attributeId);
      if (!attributeId.success) return unrecognised();
      const path = `/admin/category-attributes/${attributeId.data}`;

      if (form.intent === 'remove-attribute') {
        const result = await apiSend(server, {
          method: 'DELETE',
          path,
          csrfToken,
          schema: adminCategorySchema,
        });
        if (result.status !== 'ok') return refused(server, form, result);
        return success(form, 'The specification has been removed.');
      }
      const checked = checkForm(attributeFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'PATCH',
        path,
        body: checked.data,
        csrfToken,
        schema: adminCategorySchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'The specification has been saved.');
    }
    default:
      return unrecognised();
  }
}

interface PartProps {
  category: AdminCategory;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

function Wording({ category, csrfToken, outcome }: PartProps) {
  const kit = useFormKit(categoryFormSchema, {
    failure: failureFor(outcome, 'wording'),
    values: {
      name: category.name,
      navLabel: category.navLabel,
      description: category.description,
      includes: category.includes.join('\n'),
      sortOrder: String(category.sortOrder),
    },
  });

  return (
    <Section title="Wording and place">
      <Outcome saved={successFor(outcome, 'wording')} />
      <div className="mb-5">
        <DetailList
          items={[
            [
              'Address in the store',
              <span key="address" className="font-mono font-normal">
                /c/{category.slug}
              </span>,
            ],
            [
              'Part of',
              category.parent === null ? (
                <span key="parent" className="font-normal">
                  Nothing: a category of the top level
                </span>
              ) : (
                <Link
                  key="parent"
                  to={`/admin/categories/${category.parent.id}`}
                  className={TEXT_LINK}
                >
                  {category.parent.name}
                </Link>
              ),
            ],
            ['Products filed under it', category.productCount],
          ]}
        />
      </div>
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="wording" labels={CATEGORY_LABELS}>
        <CategoryWordingFields kit={kit} segments={category.segments} />
        <FormActions>
          <SubmitButton>Save category</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

function Availability({ category, csrfToken, outcome, isAdmin }: PartProps & { isAdmin: boolean }) {
  const kit = useFormKit(availabilityFormSchema, {
    failure: failureFor(outcome, 'availability'),
    accepted: acceptedFor(outcome, 'availability'),
    values: { status: category.status, restricted: category.restricted },
  });
  const pills = (
    <span className="flex flex-wrap gap-1.5">
      <OnOffPill on={category.status === 'active'}>
        {CATEGORY_STATUS_LABELS[category.status]}
      </OnOffPill>
      {category.restricted ? <StatusPill tone="danger">Restricted</StatusPill> : null}
    </span>
  );

  return (
    <Section
      title="In the store"
      aside={pills}
      description="A hidden or restricted category is not in the store, and neither is anything filed under it or under its subcategories."
    >
      <Outcome saved={successFor(outcome, 'availability')} />
      {isAdmin ? (
        <ValidatedForm
          kit={kit}
          csrfToken={csrfToken}
          intent="availability"
          labels={{ status: 'Show or hide', restricted: 'Restricted goods', reason: 'Reason' }}
        >
          <Select label="Show or hide" {...kit.field('status')}>
            {CATEGORY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {CATEGORY_STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
          <Checkbox
            label="These are restricted goods"
            hint="Goods the store may not sell. Nothing under a restricted category can be published."
            {...kit.check('restricted')}
          />
          <Textarea
            label="Reason"
            hint="Why, and who decided. Kept in the audit log. At least 5 characters."
            rows={3}
            maxLength={500}
            {...kit.field('reason')}
          />
          <FormActions>
            <SubmitButton variant="secondary">Save</SubmitButton>
          </FormActions>
        </ValidatedForm>
      ) : (
        <p className="max-w-prose">
          Only an administrator can show or hide a category or mark it as restricted.
        </p>
      )}
    </Section>
  );
}

const ATTRIBUTE_LABELS = {
  code: 'Code',
  label: 'Name',
  dataType: 'Kind of value',
  unit: 'Unit',
  allowedValues: 'Values to choose from',
  required: 'Required',
  filterable: 'Offered as a filter',
  sortOrder: 'Position in the list',
};

/** The fields a specification keeps for good and those it can change, in one place. */
function AttributeEditFields({ kit, option }: { kit: FormKit; option: boolean | 'unknown' }) {
  return (
    <>
      <TextInput
        label={ATTRIBUTE_LABELS.label}
        hint="As buyers read it: Material, Length."
        maxLength={60}
        autoComplete="off"
        {...kit.field('label')}
      />
      {option !== true ? (
        <TextInput
          label={ATTRIBUTE_LABELS.unit}
          hint="For a number only: mm, kg."
          maxLength={12}
          optional
          autoComplete="off"
          {...kit.field('unit')}
        />
      ) : null}
      {option !== false ? (
        <Textarea
          label={ATTRIBUTE_LABELS.allowedValues}
          hint='For "one of a list" only: one value to a line, at most 40.'
          rows={5}
          optional={option === 'unknown'}
          {...kit.field('allowedValues')}
        />
      ) : null}
      <Checkbox label="A product needs it before it can be published" {...kit.check('required')} />
      <Checkbox
        label="Offer it as a filter in the store"
        hint="Used once filters are built, in a later phase."
        {...kit.check('filterable')}
      />
      <TextInput
        label={ATTRIBUTE_LABELS.sortOrder}
        hint="Lower numbers come first."
        inputMode="numeric"
        autoComplete="off"
        {...kit.field('sortOrder')}
      />
    </>
  );
}

function attributeColumns(
  category: AdminCategory,
  csrfToken: string,
): readonly Column<CategoryAttribute>[] {
  return [
    { key: 'label', header: 'Specification', rowHeader: true, cell: (item) => item.label },
    {
      key: 'code',
      header: 'Code',
      nowrap: true,
      cell: (item) => <span className="font-mono">{item.code}</span>,
    },
    {
      key: 'kind',
      header: 'Kind of value',
      cell: (item) =>
        item.dataType === 'option'
          ? `One of: ${item.allowedValues.join(', ')}`
          : item.unit === null
            ? ATTRIBUTE_DATA_TYPE_LABELS[item.dataType]
            : `${ATTRIBUTE_DATA_TYPE_LABELS[item.dataType]}, in ${item.unit}`,
    },
    {
      key: 'required',
      header: 'Required',
      nowrap: true,
      cell: (item) => (item.required ? 'Yes' : 'No'),
    },
    {
      key: 'change',
      header: 'Change',
      cell: (item) => (
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to={`/admin/categories/${category.id}?edit=${item.id}#edit`}
            className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
          >
            Change<span className="sr-only"> {item.label}</span>
          </Link>
          <ActionButton
            csrfToken={csrfToken}
            intent="remove-attribute"
            fields={{ attributeId: item.id }}
          >
            Remove<span className="sr-only"> {item.label}</span>
          </ActionButton>
        </div>
      ),
    },
  ];
}

const INHERITED_COLUMNS: readonly Column<CategoryAttribute>[] = [
  { key: 'label', header: 'Specification', rowHeader: true, cell: (item) => item.label },
  {
    key: 'code',
    header: 'Code',
    nowrap: true,
    cell: (item) => <span className="font-mono">{item.code}</span>,
  },
  {
    key: 'kind',
    header: 'Kind of value',
    cell: (item) =>
      item.dataType === 'option'
        ? `One of: ${item.allowedValues.join(', ')}`
        : ATTRIBUTE_DATA_TYPE_LABELS[item.dataType],
  },
  {
    key: 'required',
    header: 'Required',
    nowrap: true,
    cell: (item) => (item.required ? 'Yes' : 'No'),
  },
];

function EditAttribute({
  category,
  attribute,
  csrfToken,
  outcome,
}: PartProps & { attribute: CategoryAttribute }) {
  const kit = useFormKit(attributeFormSchema, {
    failure: failureFor(outcome, 'edit-attribute'),
    values: {
      label: attribute.label,
      unit: attribute.unit ?? '',
      allowedValues: attribute.allowedValues.join('\n'),
      required: attribute.required,
      filterable: attribute.filterable,
      sortOrder: String(attribute.sortOrder),
    },
  });

  return (
    <Section
      id="edit"
      heading="h3"
      title={`Change "${attribute.label}"`}
      description={`Its code (${attribute.code}) and its kind of value (${ATTRIBUTE_DATA_TYPE_LABELS[attribute.dataType]}) stay as they are: products already hold values under them.`}
    >
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent="edit-attribute"
        labels={ATTRIBUTE_LABELS}
      >
        <input type="hidden" name="attributeId" value={attribute.id} readOnly />
        <AttributeEditFields kit={kit} option={attribute.dataType === 'option'} />
        <FormActions>
          <SubmitButton>Save specification</SubmitButton>
          <ButtonLink to={`/admin/categories/${category.id}`} variant="secondary">
            Cancel
          </ButtonLink>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

function AddAttribute({ csrfToken, outcome }: Omit<PartProps, 'category'>) {
  const kit = useFormKit(attributeNewFormSchema, {
    failure: failureFor(outcome, 'add-attribute'),
    accepted: acceptedFor(outcome, 'add-attribute'),
    values: { dataType: 'text', sortOrder: '100' },
  });

  return (
    <Section heading="h3" title="Add a specification">
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent="add-attribute"
        labels={ATTRIBUTE_LABELS}
      >
        <TextInput
          label={ATTRIBUTE_LABELS.code}
          hint="Lower-case letters, digits and underscores, starting with a letter: thread_size. Import files name it, and it cannot be changed later."
          maxLength={40}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          {...kit.field('code')}
        />
        <Select
          label={ATTRIBUTE_LABELS.dataType}
          hint="Cannot be changed later."
          {...kit.field('dataType')}
        >
          {ATTRIBUTE_DATA_TYPES.map((dataType) => (
            <option key={dataType} value={dataType}>
              {ATTRIBUTE_DATA_TYPE_LABELS[dataType]}
            </option>
          ))}
        </Select>
        <AttributeEditFields kit={kit} option="unknown" />
        <FormActions>
          <SubmitButton variant="secondary">Add specification</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

function Specifications({
  category,
  csrfToken,
  outcome,
  editingId,
}: PartProps & { editingId: string | null }) {
  const editing = category.attributes.find(({ id }) => id === editingId);
  const saved =
    successFor(outcome, 'add-attribute') ??
    successFor(outcome, 'edit-attribute') ??
    successFor(outcome, 'remove-attribute');

  return (
    <Section
      title="Specifications"
      description="What a product of this category can state about itself. A product's form offers exactly these, and an import file names them by code."
    >
      <Outcome
        saved={saved}
        failed={failureFor(outcome, 'remove-attribute')}
        fallback="The specification could not be removed"
      />
      <div className="space-y-6">
        <DataTable
          caption={`${category.attributes.length} of its own`}
          columns={attributeColumns(category, csrfToken)}
          rows={category.attributes}
          rowKey={(item) => item.id}
          empty="This category asks for no specifications of its own."
        />
        {category.inheritedAttributes.length > 0 && category.parent !== null ? (
          <DataTable
            caption={`${category.inheritedAttributes.length} taken over from ${category.parent.name}`}
            columns={INHERITED_COLUMNS}
            rows={category.inheritedAttributes}
            rowKey={(item) => item.id}
          />
        ) : null}

        {/* Keyed, so that choosing another specification fills the form afresh. */}
        {editing !== undefined && successFor(outcome, 'edit-attribute') === undefined ? (
          <EditAttribute
            key={editing.id}
            category={category}
            attribute={editing}
            csrfToken={csrfToken}
            outcome={outcome}
          />
        ) : null}
        <AddAttribute csrfToken={csrfToken} outcome={outcome} />
      </div>
    </Section>
  );
}

export default function AdminCategoryPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, category, isAdmin, editingId, created } = loaderData;

  if (category.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[LIST, { label: 'Category' }]}
          title="Category"
        />
        <div className="mt-6">
          <ErrorState
            title="This category could not be loaded"
            reference={category.status === 'unavailable' ? category.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const record = category.data;
  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[
          LIST,
          ...(record.parent === null
            ? []
            : [{ label: record.parent.name, to: `/admin/categories/${record.parent.id}` }]),
          { label: record.name },
        ]}
        title={record.name}
      />

      <div className="mt-6 space-y-6">
        {created && actionData === undefined ? (
          <Alert tone="success" role="status" title="The category has been added">
            <p>
              It is hidden. Give it its specifications, then show it in the store under "In the
              store" below.
            </p>
          </Alert>
        ) : null}
        <Wording
          key={JSON.stringify([
            record.name,
            record.navLabel,
            record.description,
            record.includes,
            record.segments,
            record.sortOrder,
          ])}
          category={record}
          csrfToken={csrfToken}
          outcome={actionData}
        />
        <Availability
          key={`${record.status} ${record.restricted}`}
          category={record}
          csrfToken={csrfToken}
          outcome={actionData}
          isAdmin={isAdmin}
        />
        <Specifications
          category={record}
          csrfToken={csrfToken}
          outcome={actionData}
          editingId={editingId}
        />
      </div>
    </>
  );
}
