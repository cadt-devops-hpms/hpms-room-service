import { BadRequestException } from '@nestjs/common';
import { receiveEvent } from '../../src/common/events/event-receiver';

const evt = { eventId: '0b6f1c2e-1111-4a5b-9c3d-000000000001', eventType: 'x.happened', payload: {} };

describe('receiveEvent', () => {
  it('hands the event to the handler for its type', async () => {
    const handler = jest.fn().mockResolvedValue(undefined);
    await expect(receiveEvent(evt, { 'x.happened': handler })).resolves.toEqual({
      eventId: evt.eventId,
      eventType: 'x.happened',
      handled: true,
    });
    expect(handler).toHaveBeenCalledWith(evt);
  });

  it('answers handled: false for event types this service does not use', async () => {
    const handler = jest.fn();
    await expect(receiveEvent({ ...evt, eventType: 'y.happened' }, { 'x.happened': handler })).resolves.toMatchObject({
      handled: false,
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('does not treat object built-ins as handlers', async () => {
    await expect(receiveEvent({ ...evt, eventType: 'toString' }, {})).resolves.toMatchObject({ handled: false });
  });

  it.each([null, 'text', {}, { eventType: 'x.happened' }, { eventId: 'e' }])('rejects %p with 400', async (body) => {
    await expect(receiveEvent(body, {})).rejects.toBeInstanceOf(BadRequestException);
  });

  it('lets handler errors through, so POST /events answers 500 and the sender retries', async () => {
    await expect(receiveEvent(evt, { 'x.happened': () => Promise.reject(new Error('db down')) })).rejects.toThrow('db down');
  });
});
