import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const CORRELATION_HEADER = 'x-request-id';

/** Reads x-request-id (or generates one) and echoes it on the request and response. */
export function correlationIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.headers[CORRELATION_HEADER];
  const raw = Array.isArray(incoming) ? incoming[0] : incoming;
  const id = raw && raw.trim().length > 0 ? raw.trim() : randomUUID();
  req.headers[CORRELATION_HEADER] = id;
  res.setHeader(CORRELATION_HEADER, id);
  next();
}

export function correlationIdOf(req: { headers: Record<string, unknown> }): string | undefined {
  const value = req.headers[CORRELATION_HEADER];
  return typeof value === 'string' ? value : undefined;
}
