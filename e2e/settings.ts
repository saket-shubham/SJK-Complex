// Values shared by playwright.config.ts (which starts the servers) and the browser tests.
// Nothing here is a secret: these exist only in the test database on the machine that runs
// the tests.

/** Password of the demo accounts, as the browser tests' API seeds them. */
export const DEMO_PASSWORD = 'browser-test-demo-password';

/** The key the browser tests' API derives its own keys from. */
export const TEST_APP_SECRET = 'browser-test-only-secret-0123456789-abcdefghijkl';

/** The demo accounts the seeder creates (apps/api/src/modules/identity/demo-users.seeder.ts). */
export const DEMO = {
  customer: { email: 'demo.customer@shop.example', name: 'Demo Customer' },
  businessOwner: { email: 'demo.business@shop.example', name: 'Demo Business Buyer' },
  applicant: { email: 'demo.applicant@shop.example', name: 'Demo Applicant' },
  sales: { email: 'demo.sales@shop.example', name: 'Demo Sales Staff' },
  catalogue: { email: 'demo.catalogue@shop.example', name: 'Demo Catalogue Staff' },
  inventory: { email: 'demo.inventory@shop.example', name: 'Demo Inventory Staff' },
  orders: { email: 'demo.orders@shop.example', name: 'Demo Order Staff' },
  support: { email: 'demo.support@shop.example', name: 'Demo Support Staff' },
  admin: { email: 'demo.admin@shop.example', name: 'Demo Administrator' },
} as const;

/** Where the mail catcher of docker-compose.yml takes mail, and where it can be read. */
export function mailSettings(env: NodeJS.ProcessEnv = process.env): {
  smtpPort: string;
  readOrigin: string;
} {
  return {
    smtpPort: env.SMTP_PORT ?? '1025',
    readOrigin: `http://127.0.0.1:${env.MAIL_UI_PORT ?? '8025'}`,
  };
}
