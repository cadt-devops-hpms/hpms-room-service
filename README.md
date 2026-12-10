# hpms-room-service

Room types, rates and each room's current housekeeping state for HPMS (guide §5).
NestJS 11 · Prisma 6 · PostgreSQL 16. Port **3002**.

Swagger UI: `http://localhost:3002/rooms/docs` (OpenAPI JSON at `/rooms/docs-json`).
The `x-api-key` header is checked by Caddy under Docker Compose, and by the service itself when
`API_KEY` is set (Render).

## Live deployment

Deployed on [Render](https://render.com) (free plan, Singapore) with its own [Neon](https://neon.tech) PostgreSQL database.

| | URL |
|---|---|
| API | https://hpms-room-service.onrender.com/rooms (and /room-types) |
| Swagger UI (docs) | https://hpms-room-service.onrender.com/rooms/docs |
| OpenAPI JSON | https://hpms-room-service.onrender.com/rooms/docs-json |
| Health | https://hpms-room-service.onrender.com/health |

Free Render services sleep after 15 idle minutes, so the first request can take about a minute. Writes (`POST`, `PATCH`) need the `X-Api-Key` header.

## Endpoints

| Method | Path | Success | Errors |
|---|---|---|---|
| `POST` | `/room-types` `{ code, name, baseRatePerNight, maxOccupancy, amenities? }` | 201 `RoomType` | 400, 409 code exists |
| `GET` | `/room-types` | 200 `RoomType[]` ordered by code | — |
| `GET` | `/room-types/:id` | 200 `RoomType` | 400, 404 |
| `POST` | `/rooms` `{ roomNumber, floor, roomTypeId }` | 201 `Room` (starts `AVAILABLE_CLEAN`) | 400, 409 number exists, 422 unknown room type |
| `GET` | `/rooms?status=&roomTypeId=&floor=` | 200 `Room[]` (plain array) ordered by floor, number | 400 |
| `GET` | `/rooms/:id` | 200 `Room` incl. `status`, `roomNumber`, `roomType.baseRatePerNight` | 400, 404 |
| `PATCH` | `/rooms/:id/status` `{ status, reason }` | 200 `Room` | 400, 404, 409 `Cannot move room 101 from OCCUPIED to AVAILABLE_CLEAN` |
| `GET` | `/rooms/:id/history?limit=50` | 200 history, newest first | 400, 404 |
| `GET` | `/health`, `/metrics` | terminus / Prometheus text | 503 DB down |

`baseRatePerNight` is returned as a 2-decimal string (`"45.00"`), so money never goes
through a float. reservation-service reads `room.roomType.baseRatePerNight` and `room.roomTypeId`.

Errors have the same shape as in every HPMS service:
`{ statusCode, message, error?, correlationId, path, timestamp }`.

## State machine (guide §5.2)

| From | To | Trigger |
|---|---|---|
| `AVAILABLE_CLEAN` | `OCCUPIED` | `reservation.checked_in` |
| `OCCUPIED` | `DIRTY` | `reservation.checked_out` |
| `DIRTY` | `AVAILABLE_CLEAN` | `cleaning.task.completed` |
| `AVAILABLE_CLEAN`, `DIRTY` | `OUT_OF_SERVICE` | `maintenance.task.created` with `blocksOccupancy: true` |
| `OUT_OF_SERVICE` | `DIRTY` | `maintenance.task.resolved` |

Every change, whether from an event or `PATCH`, goes through `RoomsService.applyTransition`. It
runs in one transaction that:

1. records `eventId` in `ProcessedEvent`, so a duplicate delivery is a no-op (`duplicate`);
2. locks the room row (`SELECT ... FOR UPDATE`), so two events for one room never interleave;
3. ignores an event whose `occurredAt` is not newer than the last one applied (`stale`);
4. checks the table above (`rejected`: 409 over REST, a warning + ack from the consumer);
5. updates the room and writes `RoomStatusHistory`.

Maintenance on an `OCCUPIED` room is logged as a warning and changes nothing. `reservation.cancelled`
is not subscribed (the guest never checked in).

## Events

reservation-service and cleaning-service send the 5 event types above to `POST /events`
(`src/rooms/events.controller.ts`, hidden from Swagger). One handler dispatches on `eventType`
(`src/rooms/room-events.consumer.ts`); other types answer `200 {"handled": false}`.

- **Retries:** a handler error (e.g. the database is down) answers 500, and the sender retries:
  3 attempts in all, then it logs `Event delivery failed; giving up` as an error.
- **No retry needed:** malformed events and events for unknown rooms are logged and answer 200.
- **Duplicates:** a retried event is applied once (`ProcessedEvent`).
- **Access:** under Docker Compose, Caddy has no `/events` route, so only the other containers can
  call it. On Render it is public but, like every write, needs `X-Api-Key`.

## Environment

| Variable | Example | Purpose |
|---|---|---|
| `SERVICE_NAME` | `room-service` | `service` field on every log line |
| `PORT` | `3002` | HTTP port |
| `DOCS_PREFIX` | `rooms` | Swagger at `/${DOCS_PREFIX}/docs` |
| `DATABASE_URL` | `postgresql://room_user:…@localhost:5433/room_db` | Postgres |
| `TEST_DATABASE_URL` | `…/room_db_test` | Integration tests use it instead of `DATABASE_URL` |
| `POSTGRES_USER/PASSWORD/DB` | | Read by the local `docker-compose.yml` |
| `LOG_LEVEL` | `info` | pino level (tests default to `silent`) |

Copy `.env.example` to `.env` and replace `change-me` with a real password
(`openssl rand -hex 24`; hex only, because it is pasted into URLs). `.env` is gitignored.

## Running locally

```bash
docker compose up -d --wait                    # Postgres 16 on 127.0.0.1:5433 (room_db + room_db_test)
npm install
npx prisma migrate deploy
npm run start:dev                              # http://localhost:3002/rooms/docs
```

Port 5433 lets it run next to guest-service's Postgres on 5432.

## Tests

```bash
npm test                    # unit: state machine, applyTransition, consumer dispatch, POST /events
npm run test:integration    # real Postgres: CRUD, 409s, history, duplicate/stale/concurrent events, /metrics
npm run lint && npx tsc --noEmit
```

Before the first integration run, migrate the test DB:
`DATABASE_URL=$TEST_DATABASE_URL npx prisma migrate deploy`. The integration tests truncate every
table and refuse to run against any database other than `TEST_DATABASE_URL`.

## Docker

```bash
docker build -t hpms-room-service .
```

`docker-entrypoint.sh` runs `prisma migrate deploy` and then starts the app, so every deploy migrates
first (guide §3.6). The image runs as the non-root `node` user and has a `/health` HEALTHCHECK.
CI (`.github/workflows/ci.yml`, guide §10.2) runs lint, tsc, unit tests, migrations and integration
tests. On `main` it then pushes `<hub>/hpms-room-service:<sha>` and `:latest` and dispatches
`service-released` to `hpms-infra`.
