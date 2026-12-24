import { useId, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { Badge } from '~/components/ui/feedback';
import { ActionButton } from '~/components/ui/form';
import { Icon } from '~/components/ui/icon';
import type { StaffRole } from '@app/contracts';
import type { Viewer } from '~/lib/viewer';
import { staffNavFor } from '~/site/navigation';
import { BrandLink } from './brand';

function AdminNav({ label, roles }: { label: string; roles: readonly StaffRole[] }) {
  const id = useId();
  return (
    <nav aria-label={label}>
      {staffNavFor(roles).map((group, index) => (
        <div key={group.title} className="py-2">
          <p
            id={`${id}-${index}`}
            className="px-3 py-1 text-xs font-semibold tracking-wide text-ink-muted uppercase"
          >
            {group.title}
          </p>
          <ul aria-labelledby={`${id}-${index}`}>
            {group.links.map((link) => (
              <li key={link.to}>
                <NavLink
                  to={link.to}
                  end={link.to === '/admin'}
                  className={({ isActive }) =>
                    `flex min-h-11 items-center rounded-sm border-l-4 px-3 font-semibold hover:bg-sunken lg:min-h-10 ${
                      isActive ? 'border-accent bg-sunken' : 'border-transparent'
                    }`
                  }
                >
                  {link.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/**
 * The frame of the staff back office: its own top bar and a side menu, with none of the
 * store's header or footer, so staff screens are never mistaken for the shop.
 *
 * Below 1024 px the menu is a closed "Back office menu" section above the page. It is a native
 * disclosure, so it opens without scripts.
 *
 * `viewer` is the signed-in member of staff. It is missing only on an error page shown
 * before anyone's identity was established, and then the bar has no "Sign out".
 */
export function AdminChrome({ children, viewer }: { children: ReactNode; viewer: Viewer | null }) {
  return (
    <>
      <header className="on-inverse bg-ink text-white">
        <div className="page-width flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
          <BrandLink suffix="back office" />
          <span className="rounded-full border border-white/60 px-2.5 py-0.5 text-sm font-semibold">
            Back office
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1">
            {viewer !== null ? (
              <Link
                to="/account"
                className="inline-flex min-h-11 items-center gap-2 font-semibold underline-offset-2 hover:underline"
              >
                <Icon name="user" className="size-5" />
                <span className="sr-only">Signed in as </span>
                {viewer.name}
              </Link>
            ) : null}
            <Link
              to="/"
              className="inline-flex min-h-11 items-center gap-2 font-semibold underline-offset-2 hover:underline"
            >
              View store
              <Icon name="arrow-right" className="size-4" />
            </Link>
            {viewer !== null ? (
              <ActionButton csrfToken={viewer.csrfToken} action="/logout" variant="inverse">
                Sign out
              </ActionButton>
            ) : null}
          </div>
        </div>
      </header>

      <div className="page-width flex-1 py-4 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8 lg:py-6">
        <div>
          <details className="mb-4 rounded-lg border border-border bg-surface lg:hidden">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 font-semibold">
              <Icon name="menu" className="size-5" />
              Back office menu
            </summary>
            <div className="border-t border-border px-1 pb-2">
              <AdminNav label="Back office menu" roles={viewer?.roles ?? []} />
            </div>
          </details>
          <div className="hidden rounded-lg border border-border bg-surface p-1 lg:block">
            <AdminNav label="Back office" roles={viewer?.roles ?? []} />
          </div>
        </div>

        <main id="main" tabIndex={-1} className="min-w-0">
          {children}
        </main>
      </div>

      <footer className="border-t border-border bg-sunken">
        <p className="page-width flex flex-wrap items-center gap-2 py-3 text-sm">
          <Badge tone="demo">Demo</Badge>
          Demonstration build. Sample records are marked "Demo"; payments are simulated.
        </p>
      </footer>
    </>
  );
}
