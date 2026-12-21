import { NavLink, Outlet } from 'react-router';
import { ButtonLink } from '~/components/ui/button';
import { ActionButton } from '~/components/ui/form';
import { redirectUnlessSignedIn, requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_NAV } from '~/site/navigation';
import type { Route } from './+types/account-layout';

/**
 * Nobody reaches a page of the account area without being signed in: this runs before the
 * loader or action of every page inside, including the pages that are still placeholders
 * and have no loader of their own. A visitor who is not signed in is sent to sign in and
 * comes back to the page they asked for.
 */
export const middleware: Route.MiddlewareFunction[] = [
  async ({ request, context }) => {
    await redirectUnlessSignedIn(context.get(serverContext), request);
  },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user, csrfToken } = await requireUser(context.get(serverContext), request);
  return { name: user.fullName, email: user.email, isStaff: user.isStaff, csrfToken };
}

/**
 * The frame of a customer's own pages: the store's header and footer, with the account menu
 * beside the page (above it on a small screen).
 */
export default function AccountLayout({ loaderData }: Route.ComponentProps) {
  const { name, email, isStaff, csrfToken } = loaderData;

  return (
    <div className="page-width mt-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
      <div className="mb-6 lg:mb-0">
        <div className="mb-3 rounded-lg border border-border bg-surface p-3">
          <p className="text-sm text-ink-muted">Signed in as</p>
          <p className="font-semibold wrap-anywhere">{name}</p>
          <p className="text-sm wrap-anywhere text-ink-muted">{email}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <ActionButton csrfToken={csrfToken} action="/logout">
              Sign out
            </ActionButton>
            {isStaff ? (
              <ButtonLink to="/admin" variant="secondary">
                Back office
              </ButtonLink>
            ) : null}
          </div>
        </div>

        <nav aria-label="Account">
          <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-0 lg:rounded-lg lg:border lg:border-border lg:bg-surface lg:p-1">
            {ACCOUNT_NAV.map((link) => (
              <li key={link.to}>
                <NavLink
                  to={link.to}
                  end={link.to === '/account'}
                  className={({ isActive }) =>
                    `flex min-h-11 items-center rounded-sm border px-3 font-semibold hover:bg-sunken lg:min-h-10 lg:border-0 lg:border-l-4 ${
                      isActive
                        ? 'border-ink bg-sunken lg:border-accent'
                        : 'border-border-strong bg-surface lg:border-transparent'
                    }`
                  }
                >
                  {link.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="min-w-0">
        <Outlet />
      </div>
    </div>
  );
}
