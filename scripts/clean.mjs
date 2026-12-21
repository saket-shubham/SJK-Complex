// Removes build output directories. Usage: node scripts/clean.mjs <dir> [<dir> ...]
// Paths are resolved against the current working directory and must stay inside it.
import { rmSync } from 'node:fs';
import { relative, resolve } from 'node:path';

for (const target of process.argv.slice(2)) {
  const absolute = resolve(process.cwd(), target);
  const fromCwd = relative(process.cwd(), absolute);
  if (fromCwd === '' || fromCwd.startsWith('..')) {
    console.error(`Refusing to remove "${target}": it is not inside ${process.cwd()}`);
    process.exit(1);
  }
  rmSync(absolute, { recursive: true, force: true });
}
