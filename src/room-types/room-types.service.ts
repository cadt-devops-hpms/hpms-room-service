import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { isPrismaError, UNIQUE_VIOLATION } from '../common/prisma/prisma-errors';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreateRoomTypeDto, RoomTypeResponse } from './dto/room-type.dto';
import { toRoomTypeResponse } from './room-type.mapper';

@Injectable()
export class RoomTypesService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(RoomTypesService.name) private readonly logger: PinoLogger,
  ) {}

  async create(dto: CreateRoomTypeDto): Promise<RoomTypeResponse> {
    try {
      const rt = await this.prisma.roomType.create({
        data: {
          code: dto.code,
          name: dto.name,
          baseRatePerNight: new Prisma.Decimal(dto.baseRatePerNight),
          maxOccupancy: dto.maxOccupancy,
          amenities: dto.amenities ?? [],
        },
      });
      this.logger.info({ roomTypeId: rt.id, code: rt.code }, 'Room type created');
      return toRoomTypeResponse(rt);
    } catch (err) {
      if (isPrismaError(err, UNIQUE_VIOLATION)) {
        throw new ConflictException(`Room type code ${dto.code} already exists`);
      }
      throw err;
    }
  }

  async list(): Promise<RoomTypeResponse[]> {
    const rows = await this.prisma.roomType.findMany({ orderBy: { code: 'asc' } });
    return rows.map(toRoomTypeResponse);
  }

  async findOne(id: string): Promise<RoomTypeResponse> {
    const rt = await this.prisma.roomType.findUnique({ where: { id } });
    if (!rt) throw new NotFoundException(`Room type ${id} not found`);
    return toRoomTypeResponse(rt);
  }
}
