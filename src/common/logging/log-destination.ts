import { multistream, type DestinationStream } from 'pino';
import { pinoLoki } from 'pino-loki';

/**
 * Where log lines go: always stdout. On Render there is no Alloy collecting container logs,
 * so when LOKI_URL is set the service also pushes its logs to (Grafana Cloud) Loki itself,
 * with the same labels Alloy sets under Docker Compose: service and level.
 */
export function logDestination(service: string): DestinationStream | undefined {
  const host = process.env.LOKI_URL;
  if (!host) return undefined;
  const loki = pinoLoki({
    host,
    basicAuth: { username: process.env.LOKI_USER ?? '', password: process.env.LOKI_TOKEN ?? '' },
    labels: { service },
    propsToLabels: ['level'],
    batching: { interval: 2, maxBufferSize: 10_000 },
  });
  return multistream([
    { level: 'trace', stream: process.stdout },
    { level: 'trace', stream: loki },
  ]);
}
