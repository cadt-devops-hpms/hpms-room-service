import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { consumerQueueOptions, EVENTS_EXCHANGE } from '../common/events/consumer-options';
import type { DomainEvent } from '../common/events/contracts';
import { ROOM_EVENT_KEYS, targetStatusFor } from './room-state';
import { RoomsService } from './rooms.service';

export const SERVICE = 'room-service';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RoomEventPayload = { roomId?: unknown; blocksOccupancy?: unknown };

/**
 * One queue, one handler (guide §5.4): two @RabbitSubscribe handlers on the same queue
 * would compete for messages. Dispatches on eventType.
 */
@Injectable()
export class RoomEventsConsumer {
  constructor(
    private readonly rooms: RoomsService,
    @InjectPinoLogger(RoomEventsConsumer.name) private readonly logger: PinoLogger,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: ROOM_EVENT_KEYS,
    queue: `${SERVICE}.q`,
    ...consumerQueueOptions(SERVICE),
  })
  async onEvent(evt: DomainEvent<RoomEventPayload>): Promise<void> {
    const ctx = { correlationId: evt?.correlationId, eventId: evt?.eventId, eventType: evt?.eventType };

    const to = targetStatusFor(evt);
    if (!to) {
      this.logger.info(ctx, 'Room event needs no status change');
      return;
    }
    const roomId = evt.payload?.roomId;
    if (typeof evt.eventId !== 'string' || !UUID.test(evt.eventId) || typeof roomId !== 'string' || !UUID.test(roomId)) {
      // A retry can't fix a malformed message: ack it and leave a trace.
      this.logger.warn(ctx, 'Malformed room event ignored');
      return;
    }
    const occurredAt = evt.occurredAt ? new Date(evt.occurredAt) : undefined;

    try {
      const result = await this.rooms.applyTransition(roomId, to, {
        by: evt.producer ?? 'unknown',
        reason: evt.eventType,
        eventId: evt.eventId,
        occurredAt: occurredAt && !Number.isNaN(occurredAt.getTime()) ? occurredAt : undefined,
      });
      const log = { ...ctx, roomId, to, result: result.outcome, from: result.from };
      if (result.outcome === 'rejected') this.logger.warn(log, 'Transition rejected');
      else this.logger.info(log, 'Room event handled');
    } catch (err) {
      if (err instanceof NotFoundException) {
        this.logger.warn({ ...ctx, roomId }, 'Room event for unknown room ignored');
        return;
      }
      throw err; // DB trouble: retry, then DLQ (consumerQueueOptions)
    }
  }
}
