import {
  accountSchema,
  doneResponseSchema,
  mfaSetupResponseSchema,
  PASSWORD_MIN_LENGTH,
  type MfaSetupResponse,
} from '@app/contracts';
import { StatusPill } from '~/components/status-pill';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import {
  ActionButton,
  FormActions,
  SubmitButton,
  useFormKit,
  ValidatedForm,
} from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { apiSend } from '~/lib/api.server';
import {
  changePasswordFormSchema,
  codeFormSchema,
  passwordConfirmationFormSchema,
  profileFormSchema,
} from '~/lib/form-schemas';
import { acceptedFor, failureFor, successFor, type FormSuccess } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { formatPhone, phoneForInput } from '~/lib/format';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import type { Route } from './+types/account-profile';

const TITLE = 'Profile';
const TRAIL = [ACCOUNT_ROOT, { label: TITLE }];

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user, csrfToken } = await requireUser(context.get(serverContext), request);
  return {
    csrfToken,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    isStaff: user.isStaff,
    mfaEnabled: user.mfaEnabled,
    mfaEnrolmentRequired: user.mfaEnrolmentRequired,
  };
}

/** The answer to "start setting up": the key to put into the authenticator app, shown once. */
interface SetupStarted extends FormSuccess {
  setup: MfaSetupResponse;
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const form = await readForm(request);
  const { csrfToken } = form;

  switch (form.intent) {
    case 'details': {
      const checked = checkForm(profileFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'PATCH',
        path: '/me',
        body: checked.data,
        csrfToken,
        schema: accountSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'Your details have been saved.');
    }
    case 'password': {
      const checked = checkForm(changePasswordFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: '/me/password',
        body: checked.data,
        csrfToken,
        schema: doneResponseSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(
        form,
        'Your password has been changed. Every other device has been signed out; this one stays signed in.',
      );
    }
    case 'two-step-start': {
      const result = await apiSend(server, {
        method: 'POST',
        path: '/me/mfa/setup',
        csrfToken,
        schema: mfaSetupResponseSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      const started: SetupStarted = { ...success(form, ''), setup: result.data };
      return started;
    }
    case 'two-step-confirm': {
      const checked = checkForm(codeFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: '/me/mfa/confirm',
        body: checked.data,
        csrfToken,
        schema: doneResponseSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(
        form,
        'Two-step sign-in is on. From now on, signing in asks for a code from your authenticator app. Every other device has been signed out.',
      );
    }
    case 'two-step-off': {
      const checked = checkForm(passwordConfirmationFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      const result = await apiSend(server, {
        method: 'POST',
        path: '/me/mfa/disable',
        body: checked.data,
        csrfToken,
        schema: doneResponseSchema,
      });
      if (result.status !== 'ok') return refused(server, form, result);
      return success(form, 'Two-step sign-in is off. Signing in needs only your password.');
    }
    default:
      return rejected(
        failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
      );
  }
}

function Saved({ message }: { message: string | undefined }) {
  if (message === undefined) return null;
  return (
    <div className="mb-4">
      <Alert tone="success" role="status" title={message} />
    </div>
  );
}

/** The key in groups of four, which is how authenticator apps show it and how it is typed. */
function spaced(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(' ') ?? secret;
}

export default function AccountProfile({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, mfaEnabled } = loaderData;

  const details = useFormKit(profileFormSchema, {
    failure: failureFor(actionData, 'details'),
    values: { fullName: loaderData.fullName, phone: phoneForInput(loaderData.phone) },
  });
  const password = useFormKit(changePasswordFormSchema, {
    failure: failureFor(actionData, 'password'),
    accepted: acceptedFor(actionData, 'password'),
  });
  const confirmFailure = failureFor(actionData, 'two-step-confirm');
  const confirm = useFormKit(codeFormSchema, { failure: confirmFailure });
  const switchOff = useFormKit(passwordConfirmationFormSchema, {
    failure: failureFor(actionData, 'two-step-off'),
  });

  // Only "start setting up" answers with the key (see the action).
  const started = acceptedFor(actionData, 'two-step-start') as SetupStarted | undefined;
  const setup = started?.setup;
  const startFailure = failureFor(actionData, 'two-step-start');
  // The code is asked for straight after the key was shown, and again after a wrong code.
  const confirming = !mfaEnabled && (setup !== undefined || confirmFailure !== undefined);

  return (
    <>
      <PageHeader variant="plain" trail={TRAIL} title={TITLE}>
        <p>Your name, contact details, password and how you sign in.</p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {loaderData.mfaEnrolmentRequired ? (
          <Alert tone="warning" title="Switch on two-step sign-in to use the back office">
            <p>
              Staff accounts must use two-step sign-in.{' '}
              <a href="#two-step" className={TEXT_LINK}>
                Go to two-step sign-in
              </a>
            </p>
          </Alert>
        ) : null}

        <Section title="Your details">
          <Saved message={successFor(actionData, 'details')} />
          <div className="mb-5">
            <DetailList
              items={[
                ['Email address', loaderData.email],
                ['Mobile number', loaderData.phone === null ? null : formatPhone(loaderData.phone)],
              ]}
            />
            <p className="mt-2 text-sm text-ink-muted">
              You sign in with this address. It cannot be changed here yet.
            </p>
          </div>
          <ValidatedForm
            kit={details}
            csrfToken={csrfToken}
            intent="details"
            labels={{ fullName: 'Full name', phone: 'Mobile number' }}
          >
            <TextInput label="Full name" autoComplete="name" {...details.field('fullName')} />
            <TextInput
              label="Mobile number"
              hint="Ten digits, for questions about a delivery. Leave empty to remove it."
              optional
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              {...details.field('phone')}
            />
            <FormActions>
              <SubmitButton>Save details</SubmitButton>
            </FormActions>
          </ValidatedForm>
        </Section>

        <Section
          title="Password"
          description="Changing it signs out every other device that is signed in to your account."
        >
          <Saved message={successFor(actionData, 'password')} />
          <ValidatedForm
            kit={password}
            csrfToken={csrfToken}
            intent="password"
            labels={{ currentPassword: 'Current password', newPassword: 'New password' }}
          >
            <TextInput
              label="Current password"
              type="password"
              autoComplete="current-password"
              {...password.field('currentPassword')}
            />
            <TextInput
              label="New password"
              hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
              type="password"
              autoComplete="new-password"
              {...password.field('newPassword')}
            />
            <FormActions>
              <SubmitButton>Change password</SubmitButton>
            </FormActions>
          </ValidatedForm>
        </Section>

        <Section
          id="two-step"
          title="Two-step sign-in"
          aside={
            <StatusPill tone={mfaEnabled ? 'success' : 'neutral'}>
              {mfaEnabled ? 'On' : 'Off'}
            </StatusPill>
          }
          description="With it on, signing in needs your password and a 6-digit code from an authenticator app on your phone. A stolen password alone is then not enough."
        >
          <Saved message={successFor(actionData, 'two-step-confirm')} />
          <Saved message={successFor(actionData, 'two-step-off')} />

          {startFailure !== undefined ? (
            <div className="mb-4">
              <Alert
                tone="danger"
                role="alert"
                title={startFailure.message ?? 'Setting up could not be started'}
              />
            </div>
          ) : null}

          {!mfaEnabled && !confirming ? (
            <ActionButton csrfToken={csrfToken} intent="two-step-start" variant="primary">
              Set up two-step sign-in
            </ActionButton>
          ) : null}

          {confirming ? (
            <div className="space-y-5">
              {setup !== undefined ? (
                <ol className="list-decimal space-y-3 pl-5">
                  <li>Open an authenticator app on your phone and choose to add an account.</li>
                  <li>
                    Choose to enter a setup key, and type this key. It is shown only now.
                    <p className="mt-2 rounded-sm bg-sunken p-3 font-mono text-lg wrap-anywhere">
                      {spaced(setup.secret)}
                    </p>
                    <p className="mt-2 text-sm text-ink-muted">
                      Reading this on the phone that has the app?{' '}
                      <a href={setup.otpauthUri} className={TEXT_LINK}>
                        Open the key in the app
                      </a>
                    </p>
                  </li>
                  <li>Enter the 6-digit code the app now shows for this site.</li>
                </ol>
              ) : (
                <p>
                  Enter the code your authenticator app shows now. If you did not finish adding the
                  key to the app, start again to get a new key.
                </p>
              )}
              <ValidatedForm
                kit={confirm}
                csrfToken={csrfToken}
                intent="two-step-confirm"
                labels={{ code: 'Code from the app' }}
              >
                <TextInput
                  label="Code from the app"
                  hint="Six digits. A new one appears every 30 seconds."
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  {...confirm.field('code')}
                />
                <FormActions>
                  <SubmitButton>Switch on</SubmitButton>
                </FormActions>
              </ValidatedForm>
              <ActionButton csrfToken={csrfToken} intent="two-step-start">
                Start again with a new key
              </ActionButton>
            </div>
          ) : null}

          {mfaEnabled ? (
            <div className="space-y-4">
              <p className="max-w-prose text-ink-muted">
                {loaderData.isStaff
                  ? 'Staff accounts keep two-step sign-in on wherever the store requires it. If you have lost access to your app, an administrator can reset it for you.'
                  : 'To switch it off, confirm your password.'}
              </p>
              <ValidatedForm
                kit={switchOff}
                csrfToken={csrfToken}
                intent="two-step-off"
                labels={{ password: 'Your password' }}
              >
                <TextInput
                  label="Your password"
                  type="password"
                  autoComplete="current-password"
                  {...switchOff.field('password')}
                />
                <FormActions>
                  <SubmitButton variant="secondary">Switch off two-step sign-in</SubmitButton>
                </FormActions>
              </ValidatedForm>
            </div>
          ) : null}
        </Section>
      </div>
    </>
  );
}
