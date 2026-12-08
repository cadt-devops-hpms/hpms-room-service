import { Controller, Get, Module, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { Counter, Histogram, collectDefaultMetrics, register } from 'prom-client';
import { metricsAllowed } from '../api-key.guard';

// process_cpu_seconds_total, process_resident_memory_bytes, nodejs_heap_size_used_bytes, ...
collectDefaultMetrics();

// No `service` label here: Prometheus adds it per scrape target (guide §3.3 / §12.4).
const labelNames = ['method', 'route', 'status_code'] as const;

export const httpRequests = new Counter({
  name: 'http_requests_total',
  help: 'HTTP requests',
  labelNames,
});

export const httpDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP latency',
  labelNames,
  buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
});

const SKIP = /^\/(health|metrics)(\/|\?|$)/;

/**
 * Counts every request by route *template* ('/rooms/:id', never '/rooms/3f2a...'),
 * so one UUID doesn't become one Prometheus time series.
 */
export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (SKIP.test(req.originalUrl)) return next();
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    const route = (req.route as { path?: string } | undefined)?.path ?? 'unmatched';
    const labels = { method: req.method, route, status_code: String(res.statusCode) };
    httpRequests.inc(labels);
    end(labels);
  });
  next();
}

@ApiExcludeController()
@Controller('metrics')
export class MetricsController {
  @Get()
  async metrics(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!metricsAllowed(req.headers.authorization)) {
      res.status(401).json({ statusCode: 401, message: 'Missing or invalid metrics token' });
      return;
    }
    res.set('Content-Type', register.contentType);
    res.send(await register.metrics());
  }
}

@Module({ controllers: [MetricsController] })
export class MetricsModule {}
