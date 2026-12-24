// Lists every SQL statement the API writes by hand, with each value that goes into it, and
// refuses the forms that can carry text into a statement. Nothing is run: the source files
// are parsed with the TypeScript parser the repository already has.
//
//   node scripts/qa/raw-sql-inventory.mjs              a list, one statement per entry
//   node scripts/qa/raw-sql-inventory.mjs --json
//   node scripts/qa/raw-sql-inventory.mjs --ref HEAD   the files as they were at a commit
//
// How Prisma treats a statement:
//   prisma.$queryRaw`… ${value} …`   and   Prisma.sql`… ${value} …`
//       every ${value} is sent to PostgreSQL as a bound parameter, never as text of the
//       statement, unless the value is itself a piece made by Prisma.sql, Prisma.join or
//       Prisma.empty, which is joined in as a piece with its own bound parameters.
//   $queryRawUnsafe, $executeRawUnsafe and Prisma.raw
//       take a string as the statement itself. These are the only forms that can be injected
//       into, and this script exits with 1 when it finds one in the API's source.
//
// What is left for a person: a ${…} that names a variable holding a piece. The script prints
// where each such variable is assigned, so that the reader can see it is made by Prisma.sql.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import ts from 'typescript';

const REPO_ROOT = resolve(import.meta.dirname, '../..');
const SOURCE = 'apps/api/src';
const GENERATED = 'apps/api/src/generated/';

const { values: flags } = parseArgs({
  options: { json: { type: 'boolean', default: false }, ref: { type: 'string' } },
});

function sourceFiles() {
  const wanted = (path) =>
    path.endsWith('.ts') &&
    !path.startsWith(GENERATED) &&
    !path.endsWith('.spec.ts') &&
    !path.endsWith('.int-spec.ts');
  if (flags.ref !== undefined) {
    const listed = execFileSync('git', ['ls-tree', '-r', '--name-only', flags.ref, SOURCE], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    });
    return listed
      .split('\n')
      .filter(wanted)
      .map((path) => ({
        path,
        text: execFileSync('git', ['show', `${flags.ref}:${path}`], {
          cwd: REPO_ROOT,
          encoding: 'utf8',
          maxBuffer: 16 * 1024 * 1024,
        }),
      }));
  }
  const found = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = join(directory, entry.name);
      const path = relative(REPO_ROOT, full).replaceAll('\\', '/');
      if (entry.isDirectory()) {
        if (!`${path}/`.startsWith(GENERATED)) walk(full);
      } else if (wanted(path)) {
        found.push({ path, text: readFileSync(full, 'utf8') });
      }
    }
  };
  walk(join(REPO_ROOT, SOURCE));
  return found.sort((a, b) => a.path.localeCompare(b.path));
}

const RAW_TAG = /(\$queryRaw|\$executeRaw|Prisma\.sql|(^|\.)sql)$/;
const UNSAFE = /(\$queryRawUnsafe|\$executeRawUnsafe|Prisma\.raw)$/;
/** A ${…} that is written as a piece of a statement where it stands. */
const PIECE = /^Prisma\.(sql|join|empty)\b/;

function inspect(file) {
  const source = ts.createSourceFile(file.path, file.text, ts.ScriptTarget.Latest, true);
  const statements = [];
  const unsafe = [];
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart()).line + 1;

  /** Where a name used as a piece is given its value, in this file. */
  const assignments = new Map();
  const collect = (node) => {
    // A parameter declared as a piece (`filter: Prisma.Sql`): whoever calls the function made it.
    if (ts.isParameter(node) && node.type !== undefined && /\bSql\b/.test(node.type.getText())) {
      const name = node.name.getText();
      assignments.set(name, [
        ...(assignments.get(name) ?? []),
        `line ${lineOf(node)}: parameter of type ${node.type.getText()} (a piece made by Prisma.sql at each caller)`,
      ]);
    }
    if (ts.isVariableDeclaration(node) && node.initializer !== undefined) {
      const name = node.name.getText();
      const text = node.initializer.getText().replace(/\s+/g, ' ');
      assignments.set(name, [
        ...(assignments.get(name) ?? []),
        `line ${lineOf(node)}: ${text.length > 160 ? `${text.slice(0, 160)}…` : text}`,
      ]);
    }
    node.forEachChild(collect);
  };
  collect(source);

  const visit = (node) => {
    if (ts.isTaggedTemplateExpression(node)) {
      const tag = node.tag.getText().replace(/<[^]*>$/, '');
      if (RAW_TAG.test(tag)) {
        const spans = ts.isTemplateExpression(node.template) ? node.template.templateSpans : [];
        const values = spans.map((span) => span.expression.getText().replace(/\s+/g, ' '));
        const pieces = values.filter((value) => PIECE.test(value) || assignmentIsPiece(value));
        statements.push({
          file: file.path,
          line: lineOf(node),
          tag,
          sql: node.template.getText().replace(/\s+/g, ' ').slice(1, 141),
          values,
          pieces: pieces.map((piece) => ({ name: piece, assigned: assignments.get(piece) ?? [] })),
        });
      }
    }
    if (ts.isCallExpression(node) && UNSAFE.test(node.expression.getText())) {
      unsafe.push({ file: file.path, line: lineOf(node), call: node.getText().slice(0, 160) });
    }
    node.forEachChild(visit);
  };

  function assignmentIsPiece(value) {
    return (assignments.get(value) ?? []).some((text) =>
      /Prisma\.(sql|join|empty)|\bSql\b/.test(text),
    );
  }

  visit(source);
  return { statements, unsafe };
}

const results = sourceFiles().map(inspect);
const statements = results.flatMap((result) => result.statements);
const unsafe = results.flatMap((result) => result.unsafe);

if (flags.json) {
  console.log(JSON.stringify({ statements, unsafe }, null, 2));
} else {
  for (const statement of statements) {
    console.log(`${statement.file}:${statement.line}  ${statement.tag}`);
    console.log(`    ${statement.sql}${statement.sql.length >= 140 ? '…' : ''}`);
    const bound = statement.values.filter(
      (value) => !statement.pieces.some((piece) => piece.name === value),
    );
    console.log(`    bound values (${bound.length}): ${bound.join(' | ') || '-'}`);
    for (const piece of statement.pieces) {
      console.log(`    piece: ${piece.name}`);
      for (const assigned of piece.assigned) console.log(`        ${assigned}`);
    }
  }
  const files = new Set(statements.map((statement) => statement.file));
  console.log('');
  console.log(`${statements.length} hand-written statements in ${files.size} files.`);
  console.log(
    `Statements built from a string ($queryRawUnsafe, $executeRawUnsafe, Prisma.raw): ${unsafe.length}`,
  );
}

if (unsafe.length > 0) {
  for (const entry of unsafe) console.error(`UNSAFE: ${entry.file}:${entry.line}  ${entry.call}`);
  process.exit(1);
}
