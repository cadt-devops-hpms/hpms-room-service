import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateRoomTypeDto {
  @ApiProperty({ example: 'STD', description: 'Short unique code, stored upper-case' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(/^[A-Z0-9_]{2,20}$/, { message: 'code must be 2-20 characters A-Z, 0-9 or _' })
  code!: string;

  @ApiProperty({ example: 'Standard', minLength: 2, maxLength: 60 })
  @Transform(trim)
  @IsString()
  @Length(2, 60)
  name!: string;

  @ApiProperty({ example: 45, minimum: 0, description: 'USD per night, at most 2 decimals' })
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(99_999_999.99)
  baseRatePerNight!: number;

  @ApiProperty({ example: 2, minimum: 1, maximum: 20 })
  @IsInt()
  @Min(1)
  @Max(20)
  maxOccupancy!: number;

  @ApiProperty({ type: [String], required: false, example: ['wifi', 'ac'], default: [] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  amenities?: string[];
}

export class RoomTypeResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'STD' }) code!: string;
  @ApiProperty({ example: 'Standard' }) name!: string;
  @ApiProperty({ example: '45.00', description: 'Decimal as a string, 2 places' })
  baseRatePerNight!: string;
  @ApiProperty() maxOccupancy!: number;
  @ApiProperty({ type: [String] }) amenities!: string[];
}
