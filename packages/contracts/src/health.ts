import { z } from 'zod';

/** `GET /health`: the process is running. It says nothing about dependencies. */
export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  version: z.string().min(1),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.iso.datetime(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const databaseCheckSchema = z.enum(['up', 'down']);

/**
 * `applied`: every migration shipped with this build is applied.
 * `pending`: at least one is not applied yet. `failed`: one started and did not finish.
 * `unknown`: could not be checked because the database is down.
 */
export const migrationsCheckSchema = z.enum(['applied', 'pending', 'failed', 'unknown']);

/**
 * `GET /health/ready`: whether the API can serve requests that need the database.
 * Returned with status 200 when ready and 503 when not; the body has the same shape in both cases.
 */
export const readinessResponseSchema = z.object({
  status: z.enum(['ready', 'not_ready']),
  checks: z.object({
    database: databaseCheckSchema,
    migrations: migrationsCheckSchema,
  }),
  timestamp: z.iso.datetime(),
});

export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;
