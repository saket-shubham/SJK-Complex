import type { INestApplication } from '@nestjs/common';
import {
  ApiDefaultResponse,
  DocumentBuilder,
  SwaggerModule,
  type SchemaObject,
} from '@nestjs/swagger';
import { z } from 'zod';
import { PROBLEM_CONTENT_TYPE, problemDetailsSchema } from '@app/contracts';
import type { AppConfig } from '../config/app-config.js';
import { DOCS_PATH } from '../http/security-headers.js';

const problemSchema = z.toJSONSchema(problemDetailsSchema, {
  target: 'openapi-3.0',
}) as SchemaObject;

/** Documents the shared error body on a controller or on a single route. */
export function ApiProblemResponse(): MethodDecorator & ClassDecorator {
  return ApiDefaultResponse({
    description: 'Any error. The body is a problem document; clients switch on `code`.',
    content: { [PROBLEM_CONTENT_TYPE]: { schema: problemSchema } },
  });
}

/**
 * Publishes the API reference at `/api/v1/docs` and the OpenAPI document at
 * `/api/v1/docs-json`. Request and response shapes come from the Zod schemas in
 * `@app/contracts`, so the reference cannot drift from what the server validates.
 */
export function setupOpenApi(app: INestApplication, config: AppConfig): void {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Hardware Commerce API')
      .setDescription(
        [
          'Versioned REST API for the storefront, account, business and staff screens.',
          'Amounts are integer paise with a currency code. Times are ISO 8601 in UTC.',
          `Errors use ${PROBLEM_CONTENT_TYPE} with a stable \`code\` and a \`requestId\`.`,
        ].join(' '),
      )
      .setVersion(config.version)
      .build(),
  );

  const path = DOCS_PATH.slice(1);
  SwaggerModule.setup(path, app, document, {
    jsonDocumentUrl: `${path}-json`,
    raw: ['json'],
    customSiteTitle: 'API reference',
  });
}
