// Lists every route of the API from its controllers' source: who may call it, which limits
// and form-token rule apply, and whether every value it reads from the request goes through
// a schema. Nothing is run; the files are only parsed (with the TypeScript parser that the
// repository already has).
//
//   node scripts/qa/route-inventory.mjs               a table, in Markdown
//   node scripts/qa/route-inventory.mjs --json        the same as JSON
//   node scripts/qa/route-inventory.mjs --ids         only routes whose address holds a parameter
//   node scripts/qa/route-inventory.mjs --ref <rev>   the controllers as they were at a commit
//                                                     (read with `git show`), e.g. --ref HEAD
//
// It exits with 1 when a route
//   - declares no access rule (@Public, @RequireUser, @RequireStaff), on itself or its class, or
//   - reads a body, a query or a parameter without a schema.
// A route that reads a header or the whole request is listed under "reads raw": each of
// those is something a person has to look at (docs/qa/SECURITY_REVIEW.md does).
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import ts from 'typescript';

const REPO_ROOT = resolve(import.meta.dirname, '../..');
const MODULES = 'apps/api/src/modules';
const VERBS = new Map([
  ['Get', 'GET'],
  ['Post', 'POST'],
  ['Put', 'PUT'],
  ['Patch', 'PATCH'],
  ['Delete', 'DELETE'],
  ['Head', 'HEAD'],
  ['Options', 'OPTIONS'],
  ['All', 'ALL'],
]);
const ACCESS = new Set(['Public', 'RequireUser', 'RequireStaff']);
/** Parameter decorators that hand the handler something from the request. */
const VALIDATED = new Set(['Body', 'Query', 'Param']);
const RAW = new Set(['Req', 'Request', 'Headers', 'Ip', 'HostParam', 'Session', 'RawBody']);
const CALLER = new Set(['CurrentUser', 'OptionalUser']);

const { values: flags } = parseArgs({
  options: {
    json: { type: 'boolean', default: false },
    ids: { type: 'boolean', default: false },
    ref: { type: 'string' },
  },
});

/** Controller files, from the working tree or from a commit. */
function controllerFiles() {
  if (flags.ref !== undefined) {
    const listed = execFileSync('git', ['ls-tree', '-r', '--name-only', flags.ref, MODULES], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    return listed
      .split('\n')
      .filter((path) => path.endsWith('.controller.ts'))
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
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.controller.ts')) {
        found.push({
          path: relative(REPO_ROOT, full).replaceAll('\\', '/'),
          text: readFileSync(full, 'utf8'),
        });
      }
    }
  };
  walk(join(REPO_ROOT, MODULES));
  return found.sort((a, b) => a.path.localeCompare(b.path));
}

function decoratorsOf(node) {
  return (ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : []).map((decorator) => {
    const expression = decorator.expression;
    if (ts.isCallExpression(expression)) {
      return {
        name: expression.expression.getText(),
        args: expression.arguments.map((argument) => argument.getText()),
        nodes: [...expression.arguments],
      };
    }
    return { name: expression.getText(), args: [], nodes: [] };
  });
}

/** `'me/orders/:id'` from a string literal; anything else is kept as its source text. */
function literal(node, fallback = '') {
  if (node === undefined) return fallback;
  if (ts.isStringLiteralLike(node)) return node.text;
  return `<${node.getText()}>`;
}

function joinPath(...parts) {
  const joined = parts
    .flatMap((part) => part.split('/'))
    .filter((part) => part !== '')
    .join('/');
  return `/api/v1/${joined}`.replace(/\/$/, '');
}

function accessOf(decorators) {
  const rule = decorators.find((decorator) => ACCESS.has(decorator.name));
  if (rule === undefined) return undefined;
  if (rule.name === 'Public') return 'public';
  if (rule.name === 'RequireUser') {
    return rule.args.some((argument) => /allowMfaPending:\s*true/.test(argument))
      ? 'user (code may still be owed)'
      : 'user';
  }
  return rule.args.length === 0 ? 'staff: any role' : `staff: ${rule.args.join(', ')}`;
}

/** The name of the schema in `{ schema: x }`, wherever it stands in the decorator's arguments. */
function schemaOf(decorator) {
  for (const node of decorator.nodes) {
    if (!ts.isObjectLiteralExpression(node)) continue;
    for (const property of node.properties) {
      if (ts.isPropertyAssignment(property) && property.name.getText() === 'schema') {
        return property.initializer.getText();
      }
      if (ts.isShorthandPropertyAssignment(property) && property.name.getText() === 'schema') {
        return 'schema';
      }
    }
  }
  return undefined;
}

/**
 * How a handler uses a parameter that holds the whole request (or a header): the expression
 * around every mention of it, such as `requestIdOf(request)` or `request.headers.cookie`.
 */
function usesOf(method, name) {
  const uses = new Set();
  const visit = (node) => {
    if (ts.isIdentifier(node) && node.text === name && !ts.isParameter(node.parent)) {
      let around = node.parent;
      // `request.headers['x']` and `this.cart.read(request, …)` are more telling than `request`.
      while (
        ts.isPropertyAccessExpression(around.parent) ||
        ts.isElementAccessExpression(around.parent)
      ) {
        around = around.parent;
      }
      if (ts.isCallExpression(around)) uses.add(`${around.expression.getText()}(…${name}…)`);
      else uses.add(around.getText().replace(/\s+/g, ' '));
    }
    node.forEachChild(visit);
  };
  method.body?.forEachChild(visit);
  return [...uses].sort();
}

function inputsOf(method) {
  const validated = [];
  const unvalidated = [];
  const raw = [];
  let caller = 'none';
  for (const parameter of method.parameters) {
    for (const decorator of decoratorsOf(parameter)) {
      if (VALIDATED.has(decorator.name)) {
        const name = decorator.nodes[0] !== undefined && ts.isStringLiteralLike(decorator.nodes[0]);
        const label = `${decorator.name.toLowerCase()}${name ? `:${decorator.nodes[0].text}` : ''}`;
        const schema = schemaOf(decorator);
        if (schema === undefined) unvalidated.push(label);
        else validated.push(`${label}=${schema}`);
      } else if (RAW.has(decorator.name)) {
        const uses = usesOf(method, parameter.name.getText());
        raw.push(
          `@${decorator.name}(${decorator.args.join(', ')}) used as: ${uses.join('; ') || 'not used'}`,
        );
      } else if (CALLER.has(decorator.name)) {
        caller = decorator.name === 'CurrentUser' ? 'required' : 'optional';
      }
    }
  }
  return { validated, unvalidated, raw, caller };
}

function routesOf(file) {
  const source = ts.createSourceFile(file.path, file.text, ts.ScriptTarget.Latest, true);
  const routes = [];
  source.forEachChild((node) => {
    if (!ts.isClassDeclaration(node)) return;
    const classDecorators = decoratorsOf(node);
    const controller = classDecorators.find((decorator) => decorator.name === 'Controller');
    if (controller === undefined) return;
    const prefix = literal(controller.nodes[0]);
    const has = (list, name) => list.some((decorator) => decorator.name === name);

    for (const member of node.members) {
      if (!ts.isMethodDeclaration(member)) continue;
      const decorators = decoratorsOf(member);
      const verb = decorators.find((decorator) => VERBS.has(decorator.name));
      if (verb === undefined) continue;
      const path = joinPath(prefix, literal(verb.nodes[0]));
      const cache = decorators.find(
        (decorator) =>
          decorator.name === 'Header' && /cache-control/i.test(decorator.args[0] ?? ''),
      );
      const method = VERBS.get(verb.name);
      const changes = !['GET', 'HEAD', 'OPTIONS'].includes(method);
      routes.push({
        method,
        path,
        file: file.path,
        controller: node.name?.getText() ?? '',
        handler: member.name.getText(),
        access: accessOf(decorators) ?? accessOf(classDecorators) ?? null,
        authRateLimited: has(decorators, 'AuthRateLimited'),
        skipThrottle: has(decorators, 'SkipThrottle') || has(classDecorators, 'SkipThrottle'),
        formToken: !changes
          ? 'not needed (reads only)'
          : has(decorators, 'SkipCsrf') || has(classDecorators, 'SkipCsrf')
            ? 'SKIPPED'
            : 'required',
        cacheControl: cache === undefined ? null : literal(cache.nodes[1]),
        ...inputsOf(member),
      });
    }
  });
  return routes;
}

const all = controllerFiles().flatMap(routesOf);
const routes = flags.ids ? all.filter((route) => route.path.includes(':')) : all;

const noRule = all.filter((route) => route.access === null);
const unvalidated = all.filter((route) => route.unvalidated.length > 0);
const raw = all.filter((route) => route.raw.length > 0);
const skipped = all.filter((route) => route.formToken === 'SKIPPED');

if (flags.json) {
  console.log(JSON.stringify({ routes, noRule, unvalidated, raw, skipped }, null, 2));
} else {
  const cell = (text) => String(text).replaceAll('|', '\\|');
  console.log(
    '| Method | Address | Who may call | Limit | Form token | Checked by schema | Handler |',
  );
  console.log('| --- | --- | --- | --- | --- | --- | --- |');
  for (const route of routes) {
    const limit = route.skipThrottle ? 'none' : route.authRateLimited ? 'strict' : 'general';
    const checked = [
      ...route.validated,
      ...route.unvalidated.map((name) => `**${name}: NO SCHEMA**`),
    ];
    console.log(
      `| ${route.method} | \`${cell(route.path)}\` | ${cell(route.access ?? '**NO RULE**')} | ${limit} | ${
        route.formToken
      } | ${cell(checked.join(', ') || '-')} | ${cell(`${route.controller}.${route.handler}`)} |`,
    );
  }
  console.log('');
  console.log(
    `${all.length} routes in ${new Set(all.map((route) => route.file)).size} controller files.`,
  );
  console.log(`Routes with no access rule: ${noRule.length}`);
  console.log(`Routes reading a body, query or parameter without a schema: ${unvalidated.length}`);
  console.log(`Routes exempt from the form token: ${skipped.length}`);
  for (const route of skipped) console.log(`  ${route.method} ${route.path}`);
  console.log(`Routes reading a header or the whole request (reviewed by hand): ${raw.length}`);
  const byUse = new Map();
  for (const route of raw) {
    for (const use of route.raw) {
      byUse.set(use, [...(byUse.get(use) ?? []), `${route.method} ${route.path}`]);
    }
  }
  for (const [use, where] of byUse) {
    console.log(`  ${use}`);
    console.log(`    ${where.length} route(s): ${where.join(', ')}`);
  }
}

if (noRule.length > 0 || unvalidated.length > 0) {
  for (const route of noRule) console.error(`NO ACCESS RULE: ${route.method} ${route.path}`);
  for (const route of unvalidated) {
    console.error(`NO SCHEMA: ${route.method} ${route.path} (${route.unvalidated.join(', ')})`);
  }
  process.exit(1);
}
