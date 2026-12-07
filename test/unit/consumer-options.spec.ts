import type { Channel, ConsumeMessage } from 'amqplib';
import { consumerQueueOptions } from '../../src/common/events/consumer-options';

function message(attempt?: number): ConsumeMessage {
  return {
    content: Buffer.from('{}'),
    fields: { routingKey: 'reservation.checked_out' },
    properties: { messageId: 'm1', headers: attempt === undefined ? {} : { 'x-attempt': attempt } },
  } as unknown as ConsumeMessage;
}

describe('consumerQueueOptions', () => {
  const opts = consumerQueueOptions('room-service');
  const channel = () =>
    ({ sendToQueue: jest.fn(), ack: jest.fn(), nack: jest.fn() }) as unknown as jest.Mocked<Channel>;

  it('declares the queue with the shared dead-letter arguments', () => {
    expect(opts.queueOptions).toEqual({
      durable: true,
      deadLetterExchange: 'hpms.events.dlx',
      deadLetterRoutingKey: 'room-service.dlq',
    });
  });

  it.each([undefined, 1, 2])('attempt after %p is retried on our own queue', (prev) => {
    const ch = channel();
    const msg = message(prev);
    opts.errorHandler(ch, msg, new Error('x'));
    expect(ch.sendToQueue).toHaveBeenCalledWith(
      'room-service.q',
      msg.content,
      expect.objectContaining({ headers: expect.objectContaining({ 'x-attempt': (prev ?? 0) + 1 }) }),
    );
    expect(ch.ack).toHaveBeenCalledWith(msg);
    expect(ch.nack).not.toHaveBeenCalled();
  });

  it('the 4th failure is dead-lettered', () => {
    const ch = channel();
    const msg = message(3);
    opts.errorHandler(ch, msg, new Error('x'));
    expect(ch.nack).toHaveBeenCalledWith(msg, false, false);
    expect(ch.sendToQueue).not.toHaveBeenCalled();
  });
});
