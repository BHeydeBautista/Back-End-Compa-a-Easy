import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EMBLEMS, type Emblem } from './campaign.entity';

// Se manda la ficha completa al crear y al editar.
export class CampaignDto {
  @IsString()
  @IsNotEmpty({ message: 'Escribí el nombre de la campaña' })
  @MaxLength(60)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  map?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  mission?: string | null;

  @IsIn(EMBLEMS)
  emblem: Emblem;

  @IsOptional()
  @IsISO8601({ strict: true })
  @MaxLength(10)
  startsOn?: string | null;

  @IsOptional()
  @IsISO8601({ strict: true })
  @MaxLength(10)
  endsOn?: string | null;

  @IsOptional()
  @IsBoolean()
  suspended?: boolean | null;
}

export class MedalsDto {
  @IsArray()
  @ArrayMaxSize(300)
  @ArrayUnique()
  @IsInt({ each: true })
  userIds: number[];
}

export class ServerStatusDto {
  @IsBoolean()
  online: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  mission?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  map?: string | null;

  @IsInt()
  @Min(0)
  @Max(500)
  players: number;

  @IsInt()
  @Min(0)
  @Max(500)
  slots: number;

  @IsOptional()
  @IsBoolean()
  teamspeak?: boolean | null;

  /** Cuántos hay conectados al TeamSpeak. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  talking?: number | null;
}
