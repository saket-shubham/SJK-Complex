import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { problemDetailsSchema, readinessResponseSchema } from '@app/contracts';
import { createTestApp, type TestApp } from './setup/test-app.js';

interface OpenApiDocument {
  openapi: string;
  info: { title: string; version: string };
  paths: Record<
    string,
    Record<
      string,
      {
        tags?: string[];
        responses: Record<
          string,
          { content?: Record<string, { schema: Record<string, unknown> }> }
        >;
      }
    >
  >;
}

describe('API reference when enabled', () => {
  let testApp: TestApp;
  let document: OpenApiDocument;

  beforeAll(async () => {
    testApp = await createTestApp({ env: { OPENAPI_ENABLED: 'true', APP_VERSION: '1.2.3-test' } });
    const response = await fetch(`${testApp.url}/api/v1/docs-json`);
    expect(response.status).toBe(200);
    document = (await response.json()) as OpenApiDocument;
  });
  afterAll(async () => {
    await testApp.close();
  });

  it('describes the versioned routes and the build it was generated from', () => {
    expect(document.openapi).toMatch(/^3\./);
    expect(document.info.version).toBe('1.2.3-test');
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining(['/api/v1/health', '/api/v1/health/ready']),
    );
  });

  it('takes response shapes from the shared contract schemas', () => {
    const ready = document.paths['/api/v1/health/ready']?.get;
    const okSchema = ready?.responses['200']?.content?.['application/json']?.schema as {
      properties: {
        status: { enum: string[] };
        checks: { properties: Record<string, { enum: string[] }> };
      };
    };

    expect(okSchema.properties.status.enum).toEqual(readinessResponseSchema.shape.status.options);
    expect(okSchema.properties.checks.properties.migrations?.enum).toEqual(
      readinessResponseSchema.shape.checks.shape.migrations.options,
    );
    expect(ready?.responses['503']?.content?.['application/json']).toBeDefined();
  });

  it('documents the problem format as the error response of every route', () => {
    const requiredFields = Object.keys(problemDetailsSchema.shape).filter(
      (key) =>
        !problemDetailsSchema.shape[key as keyof typeof problemDetailsSchema.shape].safeParse(
          undefined,
        ).success,
    );

    for (const [path, operations] of Object.entries(document.paths)) {
      for (const [method, operation] of Object.entries(operations)) {
        const schema = operation.responses.default?.content?.['application/problem+json']
          ?.schema as { required?: string[] } | undefined;
        expect(schema, `${method} ${path}`).toBeDefined();
        expect(schema?.required, `${method} ${path}`).toEqual(
          expect.arrayContaining(requiredFields),
        );
      }
    }
  });

  it('serves the interactive reference with a policy that lets it run, and only there', async () => {
    const docs = await fetch(`${testApp.url}/api/v1/docs`);
    const api = await fetch(`${testApp.url}/api/v1/health`);

    expect(docs.status).toBe(200);
    expect(docs.headers.get('content-type')).toContain('text/html');
    expect(docs.headers.get('content-security-policy')).toContain("script-src 'self'");
    expect(api.headers.get('content-security-policy')).toContain("default-src 'none'");
  });
});

describe('API reference when disabled', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp({ env: { OPENAPI_ENABLED: 'false' } });
  });
  afterAll(async () => {
    await testApp.close();
  });

  it('is not served at all', async () => {
    for (const path of ['/api/v1/docs', '/api/v1/docs-json']) {
      const response = await fetch(`${testApp.url}${path}`);
      expect(response.status, path).toBe(404);
      expect(problemDetailsSchema.parse(await response.json()).code).toBe('NOT_FOUND');
    }
  });
});
