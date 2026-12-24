// Looks through what the web build sends to browsers (apps/web/build/client) for anything
// that belongs on the server only: the names of secret settings, the values those settings
// have in this checkout's .env, the browser tests' secret values, database addresses and
// `process.env`. It exits with 1 when it finds one.
//
//   node scripts/qa/bundle-scan.mjs [folder]      default: apps/web/build/client
//
// A value is never printed: a hit names the file and what kind of thing was found.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { DEMO_PASSWORD, TEST_APP_SECRET } from '../../e2e/settings.ts';

const REPO_ROOT = resolve(import.meta.dirname, '../..');
const folder = resolve(process.argv[2] ?? join(REPO_ROOT, 'apps/web/build/client'));
if (!existsSync(folder)) {
  console.error(`${folder} does not exist. Build first: npm run build`);
  process.exit(1);
}

/** Settings whose name alone has no business in a browser file. */
const SECRET_NAMES = [
  'APP_SECRET',
  'DATABASE_URL',
  'TEST_DATABASE_URL',
  'POSTGRES_PASSWORD',
  'DEMO_USER_PASSWORD',
  'SMTP_PASSWORD',
  'SMTP_USER',
  'PAYMENT_WEBHOOK_SECRET',
];
const needles = [
  ...SECRET_NAMES.map((name) => ({ text: name, what: `the setting name ${name}` })),
  { text: TEST_APP_SECRET, what: 'the browser tests’ application secret' },
  { text: DEMO_PASSWORD, what: 'the browser tests’ demo password' },
  { text: 'postgresql://', what: 'a database address' },
  { text: 'postgres://', what: 'a database address' },
  { text: 'process.env', what: 'a read of the server’s environment' },
  { text: 'BEGIN PRIVATE KEY', what: 'a private key' },
  { text: 'BEGIN RSA PRIVATE KEY', what: 'a private key' },
];
// Whatever this checkout's .env gives the secret settings, found by value.
const envFile = join(REPO_ROOT, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const at = line.indexOf('=');
    const name = line.slice(0, at).trim();
    const value = line.slice(at + 1).trim();
    if (at > 0 && value.length >= 8 && /SECRET|PASSWORD|DATABASE_URL|TOKEN|KEY/.test(name)) {
      needles.push({ text: value, what: `the value of ${name} in .env` });
    }
  }
}

const hits = [];
let files = 0;
let bytes = 0;
const walk = (directory) => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(js|mjs|css|html|json|map|svg|txt|webmanifest)$/.test(entry.name)) {
      files += 1;
      bytes += statSync(full).size;
      const text = readFileSync(full, 'utf8');
      for (const needle of needles) {
        if (text.includes(needle.text)) {
          hits.push(`${relative(folder, full).replaceAll('\\', '/')}: ${needle.what}`);
        }
      }
      if (entry.name.endsWith('.map')) hits.push(`${entry.name}: a source map is published`);
    }
  }
};
walk(folder);

console.log(
  `${files} text files (${Math.round(bytes / 1024)} kB) in ${folder}, searched for ${needles.length} names and values.`,
);
for (const hit of hits) console.log(`FOUND  ${hit}`);
if (hits.length === 0) console.log('Nothing that belongs on the server was found.');
process.exit(hits.length > 0 ? 1 : 0);
