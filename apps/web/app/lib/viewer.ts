import type { StaffRole } from '@app/contracts';

/** What the frame around every page shows about the signed-in person. */
export interface Viewer {
  name: string;
  isStaff: boolean;
  /** Decides which links the back-office menu offers. The pages and the API check again. */
  roles: readonly StaffRole[];
  /** For the "Sign out" button, which is a form like any other. */
  csrfToken: string;
}
