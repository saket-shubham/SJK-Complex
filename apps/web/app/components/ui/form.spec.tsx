import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, useActionData } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { CSRF_FIELD, INTENT_FIELD, type FormOutcome } from '~/lib/form-state';
import { Checkbox, Textarea, TextInput } from './field';
import { ActionButton, FormActions, SubmitButton, useFormKit, ValidatedForm } from './form';
import { DetailList, Section } from './section';

const schema = z.object({
  city: z.string().trim().min(2, 'Enter the city or town'),
  note: z.string().max(10, 'Use at most 10 characters'),
});

/** What the page's action received, as plain pairs. */
type Sent = [string, string][];

function ExamplePage() {
  // `null` is what the stand-in action answers when a test does not care about the answer.
  const outcome = useActionData<FormOutcome | null>() ?? undefined;
  const failure = outcome !== undefined && !outcome.ok ? outcome : undefined;
  const accepted = outcome?.ok === true ? outcome : undefined;
  const kit = useFormKit(schema, { failure, accepted, values: { city: 'Pune', sample: true } });

  return (
    <>
      {accepted !== undefined ? <p role="status">{accepted.message}</p> : null}
      <ValidatedForm
        kit={kit}
        csrfToken="token-1"
        intent="save"
        labels={{ city: 'City or town', note: 'Note' }}
      >
        <TextInput label="City or town" {...kit.field('city')} />
        <Textarea label="Note" optional {...kit.field('note')} />
        <Checkbox label="This is a sample" {...kit.check('sample')} />
        <FormActions>
          <SubmitButton name="decision" value="approve">
            Approve
          </SubmitButton>
          <SubmitButton name="decision" value="reject" variant="secondary">
            Reject
          </SubmitButton>
        </FormActions>
      </ValidatedForm>
      <ActionButton csrfToken="token-1" intent="remove" fields={{ id: 'record-7' }}>
        Remove
      </ActionButton>
    </>
  );
}

/** Renders the page in a router whose action answers with `answer` and records what it got. */
function renderPage(answer: (sent: Sent) => FormOutcome | null = () => null) {
  const received: Sent[] = [];
  const action = vi.fn(async ({ request }: { request: Request }) => {
    const sent = [...(await request.formData())].map(
      ([name, value]) => [name, typeof value === 'string' ? value : value.name] as [string, string],
    );
    received.push(sent);
    return answer(sent);
  });
  const Stub = createRoutesStub([{ path: '/', Component: ExamplePage, action }]);
  render(<Stub />);
  return { action, received, user: userEvent.setup() };
}

describe('a validated form', () => {
  it('starts with the values of the record it edits', () => {
    renderPage();

    expect(screen.getByLabelText('City or town')).toHaveValue('Pune');
    expect(screen.getByLabelText('This is a sample')).toBeChecked();
  });

  it('checks the fields in the browser and sends nothing while one is wrong', async () => {
    const { action, user } = renderPage();
    const city = screen.getByLabelText('City or town');

    await user.clear(city);
    await user.click(screen.getByRole('button', { name: 'Approve' }));

    expect(await screen.findByText('Enter the city or town')).toBeVisible();
    expect(city).toHaveAttribute('aria-invalid', 'true');
    expect(city).toHaveAccessibleDescription('Enter the city or town');
    // The first field that is wrong gets the focus.
    expect(city).toHaveFocus();
    expect(action).not.toHaveBeenCalled();
  });

  it('takes the message away once the field is put right', async () => {
    const { user } = renderPage();
    const city = screen.getByLabelText('City or town');

    await user.clear(city);
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await screen.findByText('Enter the city or town');
    await user.type(city, 'Nashik');

    await waitFor(() => expect(screen.queryByText('Enter the city or town')).toBeNull());
    expect(city).not.toHaveAttribute('aria-invalid');
  });

  it('sends the fields, the form token, the form name and the button that was pressed', async () => {
    const { received, user } = renderPage();

    await user.type(screen.getByLabelText(/^Note/), 'Urgent');
    await user.click(screen.getByRole('button', { name: 'Reject' }));

    await waitFor(() => expect(received).toHaveLength(1));
    expect(Object.fromEntries(received[0] ?? [])).toEqual({
      [CSRF_FIELD]: 'token-1',
      [INTENT_FIELD]: 'save',
      city: 'Pune',
      note: 'Urgent',
      sample: 'on',
      decision: 'reject',
    });
  });

  it('leaves out a tick box that is not ticked, as a browser does', async () => {
    const { received, user } = renderPage();

    await user.click(screen.getByLabelText('This is a sample'));
    await user.click(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(received).toHaveLength(1));
    expect(Object.fromEntries(received[0] ?? [])).not.toHaveProperty('sample');
  });

  it("shows the server's verdict: the message, each field with a link to it, and the reference", async () => {
    const { user } = renderPage(() => ({
      ok: false,
      intent: 'save',
      message: 'This business is already registered',
      fields: { city: 'We do not deliver there yet' },
      values: { city: 'Pune' },
      reference: 'req-abc-123',
    }));

    await user.click(screen.getByRole('button', { name: 'Approve' }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('This business is already registered')).toBeVisible();
    const link = within(alert).getByRole('link', { name: 'City or town' });
    const city = screen.getByLabelText('City or town');
    expect(link).toHaveAttribute('href', `#${city.id}`);
    expect(within(alert).getByText('req-abc-123')).toBeVisible();
    // Beside the field as well, and tied to it for screen readers.
    expect(city).toHaveAccessibleDescription('We do not deliver there yet');
    // The summary takes the focus, so it is read out and the next Tab enters the form.
    await waitFor(() => expect(alert.parentElement).toHaveFocus());
  });

  it('goes back to its starting values once it has been accepted', async () => {
    const { user } = renderPage(() => ({ ok: true, intent: 'save', message: 'Saved.' }));
    const note = screen.getByLabelText(/^Note/);

    await user.type(note, 'Urgent');
    await user.click(screen.getByRole('button', { name: 'Approve' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Saved.');
    await waitFor(() => expect(note).toHaveValue(''));
    expect(screen.getByLabelText('City or town')).toHaveValue('Pune');
  });
});

describe('ActionButton', () => {
  it('is a form of its own that posts the token, what to do and which record', async () => {
    const { received, user } = renderPage();

    await user.click(screen.getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(received).toHaveLength(1));
    expect(Object.fromEntries(received[0] ?? [])).toEqual({
      [CSRF_FIELD]: 'token-1',
      [INTENT_FIELD]: 'remove',
      id: 'record-7',
    });
    expect(screen.getByRole('button', { name: 'Remove' }).closest('form')).toHaveAttribute(
      'method',
      'post',
    );
  });
});

describe('Checkbox and Textarea', () => {
  it('tie the hint and the error message to the control', () => {
    render(
      <>
        <Checkbox
          label="Default for deliveries"
          hint="Offered first."
          error="Choose one"
          name="d"
        />
        <Textarea label="Reason" hint="Kept in the audit log." error="Give a reason" name="r" />
      </>,
    );

    const box = screen.getByRole('checkbox', { name: 'Default for deliveries' });
    expect(box).toHaveAccessibleDescription('Offered first. Choose one');
    expect(box).toHaveAttribute('aria-invalid', 'true');

    const reason = screen.getByRole('textbox', { name: 'Reason' });
    expect(reason).toHaveAccessibleDescription('Kept in the audit log. Give a reason');
    expect(reason).toBeRequired();
  });

  it('mark an optional text area as optional and do not require it', () => {
    render(<Textarea label="Note" optional name="note" />);

    expect(screen.getByRole('textbox', { name: 'Note (optional)' })).not.toBeRequired();
  });
});

describe('Section and DetailList', () => {
  it('make a landmark named by the heading, at the level the page needs', () => {
    render(
      <Section title="Two-step sign-in" heading="h3" description="A second step." aside="On">
        <p>Body</p>
      </Section>,
    );

    const section = screen.getByRole('region', { name: 'Two-step sign-in' });
    expect(within(section).getByRole('heading', { level: 3 })).toHaveTextContent(
      'Two-step sign-in',
    );
    expect(within(section).getByText('A second step.')).toBeVisible();
    expect(within(section).getByText('On')).toBeVisible();
  });

  it('show a dash for a missing value, never a blank', () => {
    render(
      <DetailList
        items={[
          ['Registered name', 'Demo Traders'],
          ['GSTIN', null],
        ]}
      />,
    );

    const terms = screen.getAllByRole('term').map((term) => term.textContent);
    const values = screen.getAllByRole('definition').map((value) => value.textContent);
    expect(terms).toEqual(['Registered name', 'GSTIN']);
    expect(values).toEqual(['Demo Traders', '—']);
  });
});
