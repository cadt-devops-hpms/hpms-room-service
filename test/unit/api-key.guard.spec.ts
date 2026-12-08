import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { ApiKeyGuard, metricsAllowed, sameSecret } from '../../src/common/api-key.guard';

const KEY = '0123456789abcdef0123456789abcdef';

function ctx(method: string, headers: Record<string, string | string[]> = {}, type = 'http'): ExecutionContext {
  return {
    getType: () => type,
    switchToHttp: () => ({ getRequest: () => ({ method, headers }) }),
  } as unknown as ExecutionContext;
}

describe('ApiKeyGuard', () => {
  const guard = new ApiKeyGuard();
  const saved = { API_KEY: process.env.API_KEY, METRICS_TOKEN: process.env.METRICS_TOKEN };
  afterEach(() => {
    process.env.API_KEY = saved.API_KEY;
    process.env.METRICS_TOKEN = saved.METRICS_TOKEN;
    if (saved.API_KEY === undefined) delete process.env.API_KEY;
    if (saved.METRICS_TOKEN === undefined) delete process.env.METRICS_TOKEN;
  });

  it('lets everything through when API_KEY is not set (Docker Compose: Caddy checks the key)', () => {
    delete process.env.API_KEY;
    expect(guard.canActivate(ctx('POST'))).toBe(true);
  });

  it('lets reads through without a key', () => {
    process.env.API_KEY = KEY;
    expect(guard.canActivate(ctx('GET'))).toBe(true);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('rejects %s without a key', (method) => {
    process.env.API_KEY = KEY;
    expect(() => guard.canActivate(ctx(method))).toThrow(UnauthorizedException);
  });

  it('rejects a wrong key, including one that differs only in length', () => {
    process.env.API_KEY = KEY;
    expect(() => guard.canActivate(ctx('POST', { 'x-api-key': 'wrong' }))).toThrow('Missing or invalid X-Api-Key');
    expect(() => guard.canActivate(ctx('POST', { 'x-api-key': KEY + 'x' }))).toThrow(UnauthorizedException);
  });

  it('accepts the right key', () => {
    process.env.API_KEY = KEY;
    expect(guard.canActivate(ctx('PATCH', { 'x-api-key': KEY }))).toBe(true);
  });

  it('ignores non-HTTP contexts such as RabbitMQ handlers', () => {
    process.env.API_KEY = KEY;
    expect(guard.canActivate(ctx('POST', {}, 'rmq'))).toBe(true);
  });

  it('protects /metrics only when METRICS_TOKEN is set', () => {
    delete process.env.METRICS_TOKEN;
    expect(metricsAllowed(undefined)).toBe(true);
    process.env.METRICS_TOKEN = 'scrape-token';
    expect(metricsAllowed(undefined)).toBe(false);
    expect(metricsAllowed('Bearer nope')).toBe(false);
    expect(metricsAllowed('Bearer scrape-token')).toBe(true);
  });

  it('compares secrets exactly', () => {
    expect(sameSecret('a', 'a')).toBe(true);
    expect(sameSecret('a', 'b')).toBe(false);
    expect(sameSecret('', 'a')).toBe(false);
  });
});
