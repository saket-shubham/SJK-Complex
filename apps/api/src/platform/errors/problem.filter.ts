import { Catch, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PROBLEM_CONTENT_TYPE } from '@app/contracts';
import { requestIdOf } from '../http/request-id.js';
import { toProblem, toProblemDetails } from './problem.js';

/**
 * Turns every error raised while handling a request into one response shape:
 * `application/problem+json` with a stable `code` and the request reference.
 */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const problem = toProblem(exception);
    const requestId = requestIdOf(request);

    if (problem.status >= 500) {
      // The full error, with its stack, goes to the log only.
      this.logger.error(
        { err: exception, requestId, code: problem.code },
        'Request failed with a server error',
      );
    }

    if (response.headersSent) {
      // Part of a response is already on the wire; closing the connection is all that is left.
      response.destroy();
      return;
    }

    for (const [name, value] of Object.entries(problem.headers ?? {})) {
      response.setHeader(name, value);
    }
    response
      .status(problem.status)
      .type(PROBLEM_CONTENT_TYPE)
      .send(JSON.stringify(toProblemDetails(problem, requestId)));
  }
}
