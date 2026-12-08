import { BadRequestException } from '@nestjs/common';
import type { DomainEvent } from './contracts';

/** Handlers check the payload themselves: it comes from another service. */
export type EventHandler = (evt: DomainEvent<unknown>) => Promise<void>;

export interface ReceiveResult {
  eventId?: string;
  eventType: string;
  handled: boolean;
}

/**
 * Body of POST /events: hands a domain event from another service to this service's handler.
 * A handler that throws makes the endpoint answer 500, so the sender retries; handlers log
 * and return for anything a retry can't fix (malformed payload, duplicate, unknown room).
 */
export async function receiveEvent(
  body: unknown,
  handlers: Readonly<Record<string, EventHandler>>,
): Promise<ReceiveResult> {
  const evt = body as Partial<DomainEvent<unknown>> | null;
  if (!evt || typeof evt !== 'object' || typeof evt.eventType !== 'string' || typeof evt.eventId !== 'string') {
    throw new BadRequestException('Expected a domain event: { eventId, eventType, payload, ... }');
  }
  const handler = Object.prototype.hasOwnProperty.call(handlers, evt.eventType) ? handlers[evt.eventType] : undefined;
  if (!handler) return { eventId: evt.eventId, eventType: evt.eventType, handled: false };
  await handler(evt as DomainEvent<unknown>);
  return { eventId: evt.eventId, eventType: evt.eventType, handled: true };
}
