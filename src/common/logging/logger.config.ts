import type { IncomingMessage } from 'node:http';
import type { Params } from 'nestjs-pino';
import type { Options } from 'pino-http';
import { CORRELATION_HEADER } from '../correlation/correlation-id.middleware';
import { logDestination } from './log-destination';

export function loggerConfig(): Params {
  const service = process.env.SERVICE_NAME ?? 'room-service';
  const options: Options = {
    level: process.env.LOG_LEVEL ?? 'info',
    base: { service },
    formatters: { level: (label: string) => ({ level: label }) },
    customAttributeKeys: { reqId: 'correlationId', responseTime: 'durationMs' },
    // Bind correlationId at the top level of every log line in the request, not just req.id.
    customProps: (req: IncomingMessage) => ({
      correlationId: (req as IncomingMessage & { id?: unknown }).id,
    }),
    genReqId: (req: IncomingMessage) => {
      const value = req.headers[CORRELATION_HEADER];
      return (Array.isArray(value) ? value[0] : value) ?? '';
    },
    redact: [
      'req.headers.authorization',
      'req.headers["x-api-key"]',
    ],
    autoLogging: {
      ignore: (req: IncomingMessage) => /^\/(health|metrics)(\/|\?|$)/.test(req.url ?? ''),
    },
  };
  const destination = logDestination(service);
  return { pinoHttp: destination ? [options, destination] : options };
}
