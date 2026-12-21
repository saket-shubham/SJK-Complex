import { Outlet } from 'react-router';
import { redirectUnlessSignedIn, requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/admin-layout';

/**
 * Marks every route inside it as a staff page. The document layout (root.tsx) reads this and
 * draws the back-office frame in place of the store's header and footer, including around an
 * error page for one of these routes.
 */
export const handle = { chrome: 'admin' } as const;

/**
 * Runs before the loader or action of every back-office page, including the pages that are
 * still placeholders: a visitor who is not signed in is sent to sign in.
 */
export const middleware: Route.MiddlewareFunction[] = [
  async ({ request, context }) => {
    await redirectUnlessSignedIn(context.get(serverContext), request);
  },
];

/**
 * The back office is for staff. A signed-in customer gets "not available to your account"
 * (403), and a member of staff who has yet to switch on two-step sign-in is sent to do so.
 * Each page then checks the role it needs, and the API checks again whenever it is asked:
 * hiding a menu is never the protection.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  await requireStaff(context.get(serverContext), request);
  return null;
}

export default function AdminLayout() {
  return <Outlet />;
}
