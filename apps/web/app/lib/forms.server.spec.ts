// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { testServer } from '~/test/server-context';
import type { ApiSendResult } from './api-result';
import {
  addressFormSchema,
  profileFormSchema,
  reviewFormSchema,
  rolesListSchema,
} from './form-schemas';
import { acceptedFor, failureFor, fieldErrorsOf, successFor } from './form-state';
import { checkForm, failure, readForm, refused, success } from './forms.server';

function post(fields: [string, string][]): Request {
  return new Request('http://127.0.0.1:5173/form', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });
}

type Refusal = Exclude<ApiSendResult<unknown>, { status: 'ok' }>;

function refusal(code: string, status: number, extra: object = {}): Refusal {
  return {
    status: 'refused',
    problem: { type: 'about:blank', title: 'Refused', status, code, requestId: 'api-1', ...extra },
  };
}

/** What `refused` did: the answer it returned, or the redirect it threw. */
async function outcomeOf(result: Refusal, options?: Parameters<typeof refused>[3]) {
  const form = await readForm(
    post([
      ['_csrf', 'token-1'],
      ['_intent', 'save'],
      ['email', 'a@shop.example'],
      ['password', 'hunter2 hunter2'],
    ]),
  );
  try {
    const answer = refused(testServer().server, form, result, options);
    return { status: answer.init?.status, failure: answer.data, location: null };
  } catch (thrown) {
    if (!(thrown instanceof Response)) throw thrown;
    return { status: thrown.status, failure: undefined, location: thrown.headers.get('Location') };
  }
}

describe('readForm', () => {
  it('separates the form token and the form name from the fields', async () => {
    const form = await readForm(
      post([
        ['_csrf', 'token-1'],
        ['_intent', 'details'],
        ['fullName', 'Asha Buyer'],
      ]),
    );

    expect(form.csrfToken).toBe('token-1');
    expect(form.intent).toBe('details');
    expect(form.fields).toEqual({ fullName: 'Asha Buyer' });
  });

  it('reports a missing token as missing, never as an empty one', async () => {
    const form = await readForm(post([['_csrf', '']]));
    expect(form.csrfToken).toBeUndefined();
    expect(form.intent).toBeUndefined();
  });

  it('gives every value of a field that is sent more than once', async () => {
    const form = await readForm(
      post([
        ['roles', 'staff_sales'],
        ['roles', 'staff_orders'],
      ]),
    );

    expect(form.all('roles')).toEqual(['staff_sales', 'staff_orders']);
    expect(form.fields.roles).toBe('staff_sales');
    expect(form.all('nothing')).toEqual([]);
  });
});

describe('checkForm', () => {
  const schema = z.object({
    city: z.string().min(2, 'Enter the city'),
    pin: z.string().regex(/^\d{6}$/, 'Six digits'),
  });

  it('returns what the schema made of the form', async () => {
    const form = await readForm(
      post([
        ['city', 'Pune'],
        ['pin', '411001'],
      ]),
    );
    expect(checkForm(schema, form)).toEqual({ ok: true, data: { city: 'Pune', pin: '411001' } });
  });

  it('returns the messages by field, with what was typed', async () => {
    const form = await readForm(
      post([
        ['_intent', 'save'],
        ['city', 'P'],
        ['pin', '4110'],
      ]),
    );
    const checked = checkForm(schema, form);

    expect(checked).toEqual({
      ok: false,
      failure: {
        ok: false,
        intent: 'save',
        message: undefined,
        fields: { city: 'Enter the city', pin: 'Six digits' },
        values: { city: 'P', pin: '4110' },
      },
    });
  });
});

describe('failure', () => {
  it('never sends a password, a code or a token back to the page', async () => {
    const form = await readForm(
      post([
        ['email', 'a@shop.example'],
        ['password', 'hunter2 hunter2'],
        ['currentPassword', 'old'],
        ['newPassword', 'new'],
        ['code', '123456'],
        ['token', 'abcdefghijklmnopqrstuvwxyz'],
      ]),
    );

    expect(failure(form, { message: 'No' }).values).toEqual({ email: 'a@shop.example' });
  });

  it('does send back a PIN code, which is part of an address and no secret', async () => {
    const form = await readForm(
      post([
        ['city', 'Pune'],
        ['pinCode', '4110'],
      ]),
    );

    expect(failure(form, { message: 'No' }).values).toEqual({ city: 'Pune', pinCode: '4110' });
  });

  it('turns a complaint about the form as a whole into the form message', async () => {
    const form = await readForm(post([]));
    const failed = failure(form, { fields: { '': 'Give at least one', city: 'Enter the city' } });

    expect(failed.message).toBe('Give at least one');
    expect(failed.fields).toEqual({ city: 'Enter the city' });
  });
});

describe('refused', () => {
  it("puts the API's messages beside the fields it names", async () => {
    const outcome = await outcomeOf(
      refusal('VALIDATION_FAILED', 422, {
        detail: 'One or more fields are invalid.',
        errors: [
          { path: 'email', code: 'TAKEN', message: 'Already used' },
          { path: 'email', code: 'OTHER', message: 'A second complaint' },
        ],
      }),
    );

    expect(outcome.status).toBe(422);
    expect(outcome.failure?.fields).toEqual({ email: 'Already used' });
    // The general "one or more fields are invalid" would only repeat what the fields say.
    expect(outcome.failure?.message).toBeUndefined();
    expect(outcome.failure?.intent).toBe('save');
    expect(outcome.failure?.values).toEqual({ email: 'a@shop.example' });
  });

  it('renames a field that the form calls something else', async () => {
    const outcome = await outcomeOf(
      refusal('VALIDATION_FAILED', 422, {
        errors: [{ path: 'currentPassword', code: 'INCORRECT', message: 'Not your password' }],
      }),
      { rename: { currentPassword: 'password' } },
    );

    expect(outcome.failure?.fields).toEqual({ password: 'Not your password' });
  });

  it("shows the API's explanation when no field is named", async () => {
    const outcome = await outcomeOf(
      refusal('CONFLICT', 409, { detail: 'Your account already belongs to a business.' }),
    );

    expect(outcome.status).toBe(409);
    expect(outcome.failure?.message).toBe('Your account already belongs to a business.');
    expect(outcome.failure?.code).toBe('CONFLICT');
  });

  it('shows "not permitted" with its reason in the form, not as a page of its own', async () => {
    const outcome = await outcomeOf(
      refusal('FORBIDDEN', 403, { detail: 'Nobody can change their own roles.' }),
    );

    expect(outcome.status).toBe(403);
    expect(outcome.failure?.message).toBe('Nobody can change their own roles.');
  });

  it('answers a wrong password with 400, so that no browser asks for HTTP sign-in', async () => {
    const outcome = await outcomeOf(
      refusal('INVALID_CREDENTIALS', 401, {
        detail: 'The email address or password is not right.',
      }),
    );

    expect(outcome.status).toBe(400);
    expect(outcome.failure?.message).toBe('The email address or password is not right.');
  });

  it('explains an out-of-date form in its own words and says that nothing was changed', async () => {
    const outcome = await outcomeOf(
      refusal('CSRF_FAILED', 403, { detail: 'This form is out of date.' }),
    );

    expect(outcome.status).toBe(403);
    expect(outcome.failure?.message).toMatch(/Nothing was changed/);
  });

  it("uses the page's own wording for a code when the page gives one", async () => {
    const outcome = await outcomeOf(refusal('CONFLICT', 409, { detail: 'From the API' }), {
      messages: { CONFLICT: 'From the page' },
    });

    expect(outcome.failure?.message).toBe('From the page');
  });

  it.each(['UNAUTHENTICATED', 'SESSION_EXPIRED'])(
    'sends the visitor to sign in again when the session has ended (%s)',
    async (code) => {
      const outcome = await outcomeOf(refusal(code, 401));
      expect(outcome).toMatchObject({ status: 302, location: '/login?notice=session-ended' });
    },
  );

  it('sends staff who must switch on two-step sign-in to their profile', async () => {
    const outcome = await outcomeOf(refusal('MFA_ENROLMENT_REQUIRED', 403));
    expect(outcome.location).toBe('/account/profile#two-step');
  });

  it('answers 503 with the request reference when the API could not be reached', async () => {
    const outcome = await outcomeOf({ status: 'unavailable', reference: 'req-123' });

    expect(outcome.status).toBe(503);
    expect(outcome.failure?.reference).toBe('req-123');
    expect(outcome.failure?.message).toMatch(/check whether it was saved/);
  });
});

describe('what an action tells its page', () => {
  it('is found by the name of the form it is about', async () => {
    const form = await readForm(post([['_intent', 'password']]));
    const failed = failure(form, { message: 'No' });
    const done = success(form, 'Saved');

    expect(failureFor(failed, 'password')).toBe(failed);
    expect(failureFor(failed, 'details')).toBeUndefined();
    expect(failureFor(done, 'password')).toBeUndefined();
    expect(successFor(done, 'password')).toBe('Saved');
    expect(successFor(done, 'details')).toBeUndefined();
    expect(acceptedFor(failed, 'password')).toBeUndefined();
    expect(failureFor(undefined)).toBeUndefined();
  });

  it('keeps the first complaint about each field', () => {
    const parsed = z
      .object({
        name: z
          .string()
          .min(2, 'Too short')
          .regex(/^[a-z]+$/, 'Letters only'),
      })
      .safeParse({ name: '1' });

    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(fieldErrorsOf(parsed.error)).toEqual({ name: 'Too short' });
  });
});

describe('form schemas', () => {
  const address = {
    fullName: 'Asha Buyer',
    phone: '98765 43210',
    line1: '12 Demo Street',
    city: 'Pune',
    state: 'MH',
    pinCode: '411001',
  };

  it('say what a phone number looks like when the one given is not one', () => {
    const refused = profileFormSchema.safeParse({ fullName: 'Asha Buyer', phone: '12345' });

    expect(refused.success).toBe(false);
    expect(refused.error?.issues.map((issue) => issue.message)).toEqual([
      'Enter a 10-digit Indian mobile number',
    ]);
    expect(profileFormSchema.parse({ fullName: 'Asha Buyer', phone: '  ' }).phone).toBeNull();
    expect(profileFormSchema.parse({ fullName: 'Asha Buyer', phone: '98765 43210' }).phone).toBe(
      '+919876543210',
    );
  });

  it('read a tick box that was not ticked, which a posted form does not send at all', () => {
    const parsed = addressFormSchema.parse({ ...address, label: '', line2: '', landmark: '' });

    expect(parsed.isDefaultShipping).toBe(false);
    expect(parsed.isDefaultBilling).toBe(false);
    expect(parsed.label).toBeNull();
    expect(parsed.phone).toBe('+919876543210');
  });

  it.each([
    ['on', true],
    [true, true],
    [false, false],
    ['', false],
  ])('read a tick box sent as %j', (value, expected) => {
    expect(
      addressFormSchema.parse({ ...address, isDefaultShipping: value }).isDefaultShipping,
    ).toBe(expected);
  });

  it('refuse a tick box with any other value', () => {
    expect(addressFormSchema.safeParse({ ...address, isDefaultShipping: 'yes' }).success).toBe(
      false,
    );
  });

  it('turn an empty phone box into "remove the number"', () => {
    expect(profileFormSchema.parse({ fullName: 'Asha Buyer', phone: '' }).phone).toBeNull();
    expect(profileFormSchema.parse({ fullName: 'Asha Buyer', phone: '09876543210' }).phone).toBe(
      '+919876543210',
    );
    expect(profileFormSchema.safeParse({ fullName: 'Asha Buyer', phone: '12345' }).success).toBe(
      false,
    );
  });

  it('accept only the decisions and the roles that exist', () => {
    expect(
      reviewFormSchema.safeParse({ decision: 'delete', note: 'A long enough note' }).success,
    ).toBe(false);
    expect(reviewFormSchema.safeParse({ decision: 'approve', note: 'ok' }).success).toBe(false);
    expect(rolesListSchema.safeParse(['staff_sales', 'seller']).success).toBe(false);
    expect(rolesListSchema.safeParse([]).success).toBe(true);
  });
});
