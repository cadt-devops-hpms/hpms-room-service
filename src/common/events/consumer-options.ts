import { Logger } from '@nestjs/common';
import type { Channel, ConsumeMessage } from 'amqplib';

export const EVENTS_EXCHANGE = 'hpms.events';
export const DEAD_LETTER_EXCHANGE = 'hpms.events.dlx';
export const MAX_ATTEMPTS = 3;

const logger = new Logger('EventConsumer');

/**
 * Guide §8.4: retry a failed message 3 times on *our* queue, then dead-letter it to
 * <service>.dlq. Use this for every @RabbitSubscribe: queue arguments must match
 * everywhere or RabbitMQ answers PRECONDITION_FAILED.
 *
 * Only throw from a handler for errors a retry could fix (DB down, timeout).
 * Duplicates and invalid transitions are logged and acked.
 */
export const consumerQueueOptions = (service: string) => ({
  queueOptions: {
    durable: true,
    deadLetterExchange: DEAD_LETTER_EXCHANGE,
    deadLetterRoutingKey: `${service}.dlq`,
  },
  errorHandler: (channel: Channel, msg: ConsumeMessage, error: unknown) => {
    const headers = (msg.properties.headers ?? {}) as Record<string, unknown>;
    const attempt = Number(headers['x-attempt'] ?? 0) + 1;
    const fields = {
      messageId: msg.properties.messageId as unknown,
      routingKey: msg.fields.routingKey,
      attempt,
      err: error,
    };
    if (attempt <= MAX_ATTEMPTS) {
      logger.warn(fields, 'Event handler failed; retrying');
      // Back onto OUR queue only: republishing to the exchange would redeliver to every service.
      channel.sendToQueue(`${service}.q`, msg.content, {
        ...msg.properties,
        headers: { ...headers, 'x-attempt': attempt, 'x-original-routing-key': msg.fields.routingKey },
      });
      channel.ack(msg);
    } else {
      logger.error(fields, 'Event handler failed; dead-lettering');
      channel.nack(msg, false, false); // -> hpms.events.dlx -> <service>.dlq
    }
  },
});
