import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { correlationIdOf } from '../correlation/correlation-id.middleware';
import { isPrismaError, RECORD_NOT_FOUND, UNIQUE_VIOLATION } from '../prisma/prisma-errors';

export interface ErrorBody {
  statusCode: number;
  message: string | string[];
  error?: string;
  correlationId?: string;
  path: string;
  timestamp: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();

    const { statusCode, message, error } = this.resolve(exception);
    const body: ErrorBody = {
      statusCode,
      message,
      ...(error ? { error } : {}),
      correlationId: correlationIdOf(req),
      path: req.originalUrl ?? req.url,
      timestamp: new Date().toISOString(),
    };

    const logFields = {
      correlationId: body.correlationId,
      statusCode,
      method: req.method,
      path: body.path,
    };
    if (statusCode >= 500) {
      const stack = exception instanceof Error ? exception.stack : String(exception);
      this.logger.error({ ...logFields, err: exception, stack }, 'Request failed');
    } else {
      this.logger.warn({ ...logFields, reason: message }, 'Request rejected');
    }

    res.status(statusCode).json(body);
  }

  private resolve(exception: unknown): Pick<ErrorBody, 'statusCode' | 'message' | 'error'> {
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const response = exception.getResponse();
      if (typeof response === 'string') {
        return { statusCode, message: response, error: exception.name };
      }
      const r = response as { message?: string | string[]; error?: string };
      return { statusCode, message: r.message ?? exception.message, error: r.error };
    }
    if (isPrismaError(exception, UNIQUE_VIOLATION)) {
      return { statusCode: HttpStatus.CONFLICT, message: 'Resource already exists', error: 'Conflict' };
    }
    if (isPrismaError(exception, RECORD_NOT_FOUND)) {
      return { statusCode: HttpStatus.NOT_FOUND, message: 'Resource not found', error: 'Not Found' };
    }
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      error: 'Internal Server Error',
    };
  }
}
