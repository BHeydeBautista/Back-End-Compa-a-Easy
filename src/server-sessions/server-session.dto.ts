import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class ServerSessionPlayerDto {
  @IsString()
  @MaxLength(80)
  nombre: string;

  @IsInt()
  @Min(0)
  @Max(1440)
  minutos: number;

  @IsOptional()
  @IsInt()
  bajas?: number | null;

  @IsOptional()
  @IsInt()
  muertes?: number | null;

  @IsOptional()
  @IsNumber()
  fps?: number | null;
}

export class ServerSessionDto {
  @Matches(/^[\w-]{5,80}$/)
  clave: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha: string;

  @IsIn(['Mision', 'Entrenamiento', 'Fuera de dia'])
  tipo: string;

  @IsString()
  @MaxLength(80)
  mision: string;

  @IsString()
  @MaxLength(60)
  mapa: string;

  @Matches(/^\d{2}:\d{2}$/)
  inicio: string;

  @IsInt()
  @Min(0)
  @Max(1440)
  minutos: number;

  @IsArray()
  @ArrayMaxSize(120)
  @ValidateNested({ each: true })
  @Type(() => ServerSessionPlayerDto)
  jugadores: ServerSessionPlayerDto[];
}
