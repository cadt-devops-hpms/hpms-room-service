import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RoomStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import { RoomTypeResponse } from '../../room-types/dto/room-type.dto';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateRoomDto {
  @ApiProperty({ example: '101' })
  @Transform(trim)
  @IsString()
  @Matches(/^[A-Za-z0-9-]{1,10}$/, { message: 'roomNumber must be 1-10 letters, digits or -' })
  roomNumber!: string;

  @ApiProperty({ example: 1, minimum: -5, maximum: 200 })
  @IsInt()
  @Min(-5)
  @Max(200)
  floor!: number;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roomTypeId!: string;
}

export class ListRoomsQuery {
  @ApiPropertyOptional({ enum: RoomStatus, enumName: 'RoomStatus' })
  @IsOptional()
  @IsEnum(RoomStatus)
  status?: RoomStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roomTypeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  floor?: number;
}

export class UpdateRoomStatusDto {
  @ApiProperty({ enum: RoomStatus, enumName: 'RoomStatus' })
  @IsEnum(RoomStatus)
  status!: RoomStatus;

  @ApiProperty({ example: 'Broken air conditioner', minLength: 3, maxLength: 200 })
  @Transform(trim)
  @IsString()
  @Length(3, 200)
  reason!: string;
}

export class HistoryQuery {
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit: number = 50;
}

export class RoomResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: '101' }) roomNumber!: string;
  @ApiProperty() floor!: number;
  @ApiProperty({ format: 'uuid' }) roomTypeId!: string;
  @ApiProperty({ enum: RoomStatus, enumName: 'RoomStatus' }) status!: RoomStatus;
  @ApiProperty({ type: RoomTypeResponse }) roomType!: RoomTypeResponse;
  @ApiProperty({ type: Date, nullable: true }) lastEventAt!: Date | null;
  @ApiProperty() updatedAt!: Date;
}

export class RoomHistoryEntry {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: RoomStatus, enumName: 'RoomStatus' }) previousStatus!: RoomStatus;
  @ApiProperty({ enum: RoomStatus, enumName: 'RoomStatus' }) newStatus!: RoomStatus;
  @ApiProperty({ example: 'reservation-service' }) changedByService!: string;
  @ApiProperty({ example: 'reservation.checked_out' }) reason!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) eventId!: string | null;
  @ApiProperty() createdAt!: Date;
}
