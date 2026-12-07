import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, RoomStatus } from '@prisma/client';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { isPrismaError, UNIQUE_VIOLATION } from '../common/prisma/prisma-errors';
import { PrismaService } from '../common/prisma/prisma.service';
import { toRoomTypeResponse } from '../room-types/room-type.mapper';
import {
  CreateRoomDto,
  ListRoomsQuery,
  RoomHistoryEntry,
  RoomResponse,
  UpdateRoomStatusDto,
} from './dto/room.dto';
import { canTransition } from './room-state';

const FOREIGN_KEY_VIOLATION = 'P2003';

export type TransitionOutcome = 'applied' | 'duplicate' | 'stale' | 'rejected';

export interface TransitionSource {
  by: string; // 'reservation-service' | 'cleaning-service' | 'manual'
  reason: string;
  eventId?: string;
  occurredAt?: Date;
}

export interface TransitionResult {
  outcome: TransitionOutcome;
  to: RoomStatus;
  from?: RoomStatus;
  roomNumber?: string;
}

type RoomWithType = Prisma.RoomGetPayload<{ include: { roomType: true } }>;

function toRoomResponse(room: RoomWithType): RoomResponse {
  return {
    id: room.id,
    roomNumber: room.roomNumber,
    floor: room.floor,
    roomTypeId: room.roomTypeId,
    status: room.status,
    roomType: toRoomTypeResponse(room.roomType),
    lastEventAt: room.lastEventAt,
    updatedAt: room.updatedAt,
  };
}

@Injectable()
export class RoomsService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(RoomsService.name) private readonly logger: PinoLogger,
  ) {}

  async create(dto: CreateRoomDto): Promise<RoomResponse> {
    const typeExists = await this.prisma.roomType.count({ where: { id: dto.roomTypeId } });
    if (!typeExists) throw new UnprocessableEntityException(`Room type ${dto.roomTypeId} does not exist`);
    try {
      const room = await this.prisma.room.create({
        data: { roomNumber: dto.roomNumber, floor: dto.floor, roomTypeId: dto.roomTypeId },
        include: { roomType: true },
      });
      this.logger.info({ roomId: room.id, roomNumber: room.roomNumber }, 'Room created');
      return toRoomResponse(room);
    } catch (err) {
      if (isPrismaError(err, UNIQUE_VIOLATION)) {
        throw new ConflictException(`Room ${dto.roomNumber} already exists`);
      }
      if (isPrismaError(err, FOREIGN_KEY_VIOLATION)) {
        throw new UnprocessableEntityException(`Room type ${dto.roomTypeId} does not exist`);
      }
      throw err;
    }
  }

  async list(query: ListRoomsQuery): Promise<RoomResponse[]> {
    const rooms = await this.prisma.room.findMany({
      where: { status: query.status, roomTypeId: query.roomTypeId, floor: query.floor },
      include: { roomType: true },
      orderBy: [{ floor: 'asc' }, { roomNumber: 'asc' }],
    });
    return rooms.map(toRoomResponse);
  }

  async findOne(id: string): Promise<RoomResponse> {
    const room = await this.prisma.room.findUnique({ where: { id }, include: { roomType: true } });
    if (!room) throw new NotFoundException(`Room ${id} not found`);
    return toRoomResponse(room);
  }

  async history(id: string, limit: number): Promise<RoomHistoryEntry[]> {
    const exists = await this.prisma.room.count({ where: { id } });
    if (!exists) throw new NotFoundException(`Room ${id} not found`);
    return this.prisma.roomStatusHistory.findMany({
      where: { roomId: id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: {
        id: true,
        previousStatus: true,
        newStatus: true,
        changedByService: true,
        reason: true,
        eventId: true,
        createdAt: true,
      },
    });
  }

  /** PATCH /rooms/:id/status: a manual change through the same state machine. */
  async changeStatus(id: string, dto: UpdateRoomStatusDto): Promise<RoomResponse> {
    const result = await this.applyTransition(id, dto.status, { by: 'manual', reason: dto.reason });
    if (result.outcome === 'rejected') {
      throw new ConflictException(
        `Cannot move room ${result.roomNumber} from ${result.from} to ${result.to}`,
      );
    }
    return this.findOne(id);
  }

  /**
   * The single way a room's status changes (guide §5.2). In one transaction it:
   * dedupes on eventId, locks the room row, drops events older than the last one
   * applied, enforces the state machine, and writes history.
   */
  async applyTransition(roomId: string, to: RoomStatus, src: TransitionSource): Promise<TransitionResult> {
    try {
      return await this.prisma.$transaction(async (tx): Promise<TransitionResult> => {
        if (src.eventId) {
          // Duplicate delivery -> P2002, caught below. Concurrent duplicates wait on the PK.
          await tx.processedEvent.create({ data: { eventId: src.eventId } });
        }
        // Row lock: two events for the same room apply one after the other, never interleaved.
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "Room" WHERE id = ${roomId}::uuid FOR UPDATE`;
        if (locked.length === 0) throw new NotFoundException(`Room ${roomId} not found`);

        const room = await tx.room.findUniqueOrThrow({ where: { id: roomId } });
        const base = { to, from: room.status, roomNumber: room.roomNumber };

        if (src.occurredAt && room.lastEventAt && src.occurredAt <= room.lastEventAt) {
          return { outcome: 'stale', ...base };
        }
        if (!canTransition(room.status, to)) return { outcome: 'rejected', ...base };

        await tx.room.update({
          where: { id: roomId },
          data: { status: to, ...(src.occurredAt && { lastEventAt: src.occurredAt }) },
        });
        await tx.roomStatusHistory.create({
          data: {
            roomId,
            previousStatus: room.status,
            newStatus: to,
            changedByService: src.by,
            reason: src.reason,
            eventId: src.eventId,
          },
        });
        this.logger.info(
          { roomId, roomNumber: room.roomNumber, from: room.status, to, by: src.by, eventId: src.eventId },
          'Room status changed',
        );
        return { outcome: 'applied', ...base };
      });
    } catch (err) {
      if (src.eventId && isPrismaError(err, UNIQUE_VIOLATION)) return { outcome: 'duplicate', to };
      throw err;
    }
  }
}
