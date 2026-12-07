import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp, resetDb, type TestContext } from './app';

/** One field from each row of a JSON array response. */
const pluck = (body: unknown, key: string): unknown[] =>
  (body as Record<string, unknown>[]).map((row) => row[key]);

describe('Rooms API (integration)', () => {
  let ctx: TestContext;
  let http: App;

  beforeAll(async () => {
    ctx = await createTestApp();
    http = ctx.app.getHttpServer() as App;
  });
  beforeEach(() => resetDb(ctx.prisma));
  afterAll(() => ctx.app.close());

  async function roomType(code = 'STD', rate = 45): Promise<string> {
    const res = await request(http)
      .post('/room-types')
      .send({ code, name: 'Standard', baseRatePerNight: rate, maxOccupancy: 2, amenities: ['wifi', 'ac'] })
      .expect(201);
    return res.body.id as string;
  }

  async function room(roomNumber: string, roomTypeId: string, floor = 1): Promise<string> {
    const res = await request(http).post('/rooms').send({ roomNumber, floor, roomTypeId }).expect(201);
    return res.body.id as string;
  }

  const setStatus = (id: string, status: string, reason = 'manual test') =>
    request(http).patch(`/rooms/${id}/status`).send({ status, reason });

  it('room types: create, list, get, duplicate code, validation', async () => {
    const created = await request(http)
      .post('/room-types')
      .send({ code: ' dlx ', name: 'Deluxe', baseRatePerNight: 80.5, maxOccupancy: 3 })
      .expect(201);
    expect(created.body).toMatchObject({ code: 'DLX', baseRatePerNight: '80.50', amenities: [] });

    await roomType('STD');
    await request(http)
      .post('/room-types')
      .send({ code: 'std', name: 'Again', baseRatePerNight: 1, maxOccupancy: 1 })
      .expect(409);

    const list = await request(http).get('/room-types').expect(200);
    expect(pluck(list.body, 'code')).toEqual(['DLX', 'STD']);

    await request(http).get(`/room-types/${created.body.id}`).expect(200);
    await request(http).get(`/room-types/${randomUUID()}`).expect(404);

    await request(http)
      .post('/room-types')
      .send({ code: 'X', name: 'Bad', baseRatePerNight: 1.234, maxOccupancy: 0 })
      .expect(400);
  });

  it('rooms: create, get with type and rate, filters, 409 duplicate, 422 unknown type', async () => {
    const std = await roomType('STD', 45);
    const dlx = await roomType('DLX', 80);
    const r101 = await room('101', std, 1);
    await room('102', std, 1);
    await room('201', dlx, 2);

    const one = await request(http).get(`/rooms/${r101}`).expect(200);
    expect(one.body).toMatchObject({
      id: r101,
      roomNumber: '101',
      floor: 1,
      roomTypeId: std,
      status: 'AVAILABLE_CLEAN',
      roomType: { id: std, code: 'STD', baseRatePerNight: '45.00' },
    });

    await request(http).post('/rooms').send({ roomNumber: '101', floor: 1, roomTypeId: std }).expect(409);
    await request(http)
      .post('/rooms')
      .send({ roomNumber: '999', floor: 9, roomTypeId: randomUUID() })
      .expect(422);

    const all = await request(http).get('/rooms').expect(200);
    expect(Array.isArray(all.body)).toBe(true);
    expect(pluck(all.body, 'roomNumber')).toEqual(['101', '102', '201']);

    const byType = await request(http).get(`/rooms?roomTypeId=${dlx}`).expect(200);
    expect(pluck(byType.body, 'roomNumber')).toEqual(['201']);

    const byFloor = await request(http).get('/rooms?floor=1').expect(200);
    expect(byFloor.body).toHaveLength(2);

    await setStatus(r101, 'OCCUPIED').expect(200);
    const occupied = await request(http).get('/rooms?status=OCCUPIED').expect(200);
    expect(pluck(occupied.body, 'id')).toEqual([r101]);

    await request(http).get('/rooms?status=NOPE').expect(400);
    await request(http).get('/rooms/not-a-uuid').expect(400);
    await request(http).get(`/rooms/${randomUUID()}`).expect(404);
  });

  it('PATCH status follows the state machine; history is newest first', async () => {
    const id = await room('101', await roomType());

    await setStatus(id, 'OCCUPIED', 'Walk-in').expect(200);
    const rejected = await setStatus(id, 'AVAILABLE_CLEAN').expect(409);
    expect(rejected.body.message).toBe('Cannot move room 101 from OCCUPIED to AVAILABLE_CLEAN');
    await setStatus(id, 'OCCUPIED').expect(409); // no self-transition
    await setStatus(id, 'DIRTY', 'Guest left').expect(200);
    const res = await setStatus(id, 'OUT_OF_SERVICE', 'Broken AC').expect(200);
    expect(res.body.status).toBe('OUT_OF_SERVICE');

    await setStatus(id, 'DIRTY', '').expect(400); // reason required
    await setStatus(randomUUID(), 'DIRTY').expect(404);

    const history = await request(http).get(`/rooms/${id}/history`).expect(200);
    expect(pluck(history.body, 'newStatus')).toEqual([
      'OUT_OF_SERVICE',
      'DIRTY',
      'OCCUPIED',
    ]);
    expect(history.body[0]).toMatchObject({
      previousStatus: 'DIRTY',
      changedByService: 'manual',
      reason: 'Broken AC',
      eventId: null,
    });

    const limited = await request(http).get(`/rooms/${id}/history?limit=1`).expect(200);
    expect(limited.body).toHaveLength(1);
    await request(http).get(`/rooms/${randomUUID()}/history`).expect(404);
  });

  it('errors carry the correlation id; /health and /metrics answer', async () => {
    const res = await request(http).get(`/rooms/${randomUUID()}`).set('x-request-id', 'room-test-1').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, correlationId: 'room-test-1' });

    const health = await request(http).get('/health').expect(200);
    expect(health.body.info.database.status).toBe('up');

    const metrics = await request(http).get('/metrics').expect(200);
    // Route template, never the raw UUID.
    expect(metrics.text).toMatch(/http_requests_total\{method="GET",route="\/rooms\/:id",status_code="404"\}/);
    expect(metrics.text).not.toMatch(/route="\/rooms\/[0-9a-f]{8}-/);
    expect(metrics.text).toContain('process_cpu_seconds_total');
  });
});
