import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Constant-time comparison for secrets of any length (both sides are hashed first). */
export function sameSecret(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Writes need a valid X-Api-Key when API_KEY is set.
 * On Render each service has its own public URL (no gateway in front), so the service checks
 * the key itself. Under Docker Compose API_KEY is not set on the services and Caddy checks it.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = process.env.API_KEY;
    if (!expected || context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<Request>();
    if (!WRITES.has(req.method)) return true;
    const header = req.headers['x-api-key'];
    const given = Array.isArray(header) ? header[0] : header;
    if (typeof given === 'string' && sameSecret(given, expected)) return true;
    throw new UnauthorizedException('Missing or invalid X-Api-Key');
  }
}

/**
 * /metrics is public on Render, so when METRICS_TOKEN is set the scraper (Grafana Cloud)
 * must send "Authorization: Bearer <token>". Unset (Docker Compose): Prometheus scrapes freely.
 */
export function metricsAllowed(authorization: string | undefined): boolean {
  const token = process.env.METRICS_TOKEN;
  if (!token) return true;
  return typeof authorization === 'string' && sameSecret(authorization, `Bearer ${token}`);
}
