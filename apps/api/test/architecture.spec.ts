// Enforces the module boundaries from ADR 0001 on the source tree itself, so a boundary cannot
// be crossed by accident and found months later.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(import.meta.dirname, '../src');
const MODULES = join(SRC, 'modules');
const PLATFORM = join(SRC, 'platform');
const GENERATED = join(SRC, 'generated');

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (path === GENERATED) return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

const IMPORT_PATTERN =
  /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g;

/** Absolute paths of the files a source file imports through relative specifiers. */
function relativeImports(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(IMPORT_PATTERN)]
    .map((match) => match[1] ?? match[2] ?? match[3] ?? '')
    .filter((specifier) => specifier.startsWith('.'))
    .map((specifier) => resolve(dirname(file), specifier.replace(/\.js$/, '.ts')));
}

function isInside(path: string, directory: string): boolean {
  return path === directory || path.startsWith(directory + sep);
}

function moduleOf(path: string): string | undefined {
  if (!isInside(path, MODULES)) return undefined;
  return relative(MODULES, path).split(sep)[0];
}

const show = (path: string): string => relative(SRC, path).split(sep).join('/');
const files = sourceFiles(SRC);

describe('module boundaries', () => {
  it('finds source files to check', () => {
    expect(files.length).toBeGreaterThan(10);
    expect(existsSync(MODULES)).toBe(true);
  });

  it("a module reaches another module only through that module's index.ts", () => {
    const violations = files.flatMap((file) => {
      const from = moduleOf(file);
      if (from === undefined) return [];
      return relativeImports(file)
        .filter((target) => {
          const to = moduleOf(target);
          return to !== undefined && to !== from && target !== join(MODULES, to, 'index.ts');
        })
        .map((target) => `${show(file)} imports ${show(target)}`);
    });

    expect(violations).toEqual([]);
  });

  it('code outside modules also uses each module only through its index.ts', () => {
    const violations = files.flatMap((file) => {
      if (moduleOf(file) !== undefined) return [];
      return relativeImports(file)
        .filter((target) => {
          const to = moduleOf(target);
          return to !== undefined && target !== join(MODULES, to, 'index.ts');
        })
        .map((target) => `${show(file)} imports ${show(target)}`);
    });

    expect(violations).toEqual([]);
  });

  it('the platform layer never depends on a feature module', () => {
    const violations = files
      .filter((file) => isInside(file, PLATFORM))
      .flatMap((file) =>
        relativeImports(file)
          .filter((target) => isInside(target, MODULES))
          .map((target) => `${show(file)} imports ${show(target)}`),
      );

    expect(violations).toEqual([]);
  });

  it('feature modules use the database through platform/database, not the generated client', () => {
    const violations = files
      .filter((file) => moduleOf(file) !== undefined)
      .flatMap((file) =>
        relativeImports(file)
          .filter((target) => isInside(target, GENERATED))
          .map((target) => `${show(file)} imports ${show(target)}`),
      );

    expect(violations).toEqual([]);
  });

  it('every module has an index.ts', () => {
    const missing = readdirSync(MODULES)
      .filter((name) => statSync(join(MODULES, name)).isDirectory())
      .filter((name) => !existsSync(join(MODULES, name, 'index.ts')));

    expect(missing).toEqual([]);
  });
});

describe('configuration access', () => {
  it('only platform/config reads process.env', () => {
    const allowed = join(PLATFORM, 'config');
    const offenders = files
      .filter((file) => !isInside(file, allowed) && !file.endsWith('.spec.ts'))
      .filter((file) => /process\.env\b/.test(readFileSync(file, 'utf8')))
      .map(show);

    expect(offenders).toEqual([]);
  });
});
