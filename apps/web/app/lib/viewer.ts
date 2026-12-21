/** What the frame around every page shows about the signed-in person. */
export interface Viewer {
  name: string;
  isStaff: boolean;
  /** For the "Sign out" button, which is a form like any other. */
  csrfToken: string;
}
