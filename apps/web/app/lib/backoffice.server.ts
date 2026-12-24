// Server only: the dashboard, customers and support notes, as the staff pages ask the API
// for them. Who may read what is `STAFF_ROUTE_ROLES` of `@app/contracts`.
import {
  adminCustomerPageSchema,
  adminCustomerSchema,
  dashboardSchema,
  idParamSchema,
  supportNotePageSchema,
  supportNoteSchema,
  type AdminCustomer,
  type AdminCustomerPage,
  type Dashboard,
  type SupportNotePage,
} from '@app/contracts';
import type { ServerContext } from '~/server-context';
import type { ApiResult } from './api-result';
import { apiGet, apiSend } from './api.server';
import { supportNoteFormSchema } from './backoffice-forms';
import { customerListApiQuery, NOTES_PAGE_SIZE, type CustomerListState } from './customer-lists';
import { checkForm, refused, rejected, success, type SubmittedForm } from './forms.server';

/** What waits for staff: the figures the caller's roles may see, and no others. */
export function getDashboard(server: ServerContext): Promise<ApiResult<Dashboard>> {
  return apiGet(server, '/admin/dashboard', dashboardSchema);
}

/** A page of the accounts that fit what was asked for, the newest first. */
export function getCustomers(
  server: ServerContext,
  state: CustomerListState,
): Promise<ApiResult<AdminCustomerPage>> {
  return apiGet(server, `/admin/customers?${customerListApiQuery(state)}`, adminCustomerPageSchema);
}

/** One account as staff see it. Text that is not an id is "not found" without asking. */
export function getCustomer(
  server: ServerContext,
  id: string | undefined,
): Promise<ApiResult<AdminCustomer>> {
  const parsed = idParamSchema.safeParse(id);
  if (!parsed.success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/admin/customers/${parsed.data}`, adminCustomerSchema);
}

/** What a support note can be about: the part of the address its records are under. */
export type NoteSubject = 'customers' | 'orders';

/** A page of the notes about one customer or one order, the newest first. */
export function getSupportNotes(
  server: ServerContext,
  subject: NoteSubject,
  id: string | undefined,
  page: number,
): Promise<ApiResult<SupportNotePage>> {
  const parsed = idParamSchema.safeParse(id);
  if (!parsed.success) return Promise.resolve({ status: 'not_found' });
  return apiGet(
    server,
    `/admin/${subject}/${parsed.data}/notes?page=${page}&pageSize=${NOTES_PAGE_SIZE}`,
    supportNotePageSchema,
  );
}

/**
 * Handles the "Add a note" form of `SupportNotes`. The page's action has already checked
 * who is asking and that `id` is one.
 */
export async function addSupportNote(
  server: ServerContext,
  form: SubmittedForm,
  subject: NoteSubject,
  id: string,
) {
  const checked = checkForm(supportNoteFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'POST',
    path: `/admin/${subject}/${id}/notes`,
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: supportNoteSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return success(form, 'The note has been added.');
}
