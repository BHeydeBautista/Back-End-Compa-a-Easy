import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CourseType } from '../users/enums/course-type.enum';
import { UserCategory } from '../users/enums/user-category.enum';
import { UserDivision } from '../users/enums/user-division.enum';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class RosterRankDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  nombre: string;

  @IsEnum(UserDivision)
  division: UserDivision;

  @IsInt()
  orden: number;
}

export class RosterCourseDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  codigo: string;

  @IsString()
  @MaxLength(160)
  nombre: string;

  @IsOptional()
  @IsEnum(CourseType)
  tipo?: CourseType | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  rangoMinimo?: string | null;
}

export class RosterProgressDto {
  @IsOptional() @IsString() @MaxLength(60) situacion?: string | null;
  @IsOptional() @IsString() @MaxLength(60) escuadra?: string | null;
  @IsOptional() @Matches(DATE) ingreso?: string | null;
  @IsOptional() @Matches(DATE) ultimoAscenso?: string | null;
  @IsOptional() @Matches(DATE) ultimaAsistencia?: string | null;
  @IsOptional() @IsInt() asistenciasGrado?: number | null;
  @IsOptional() @IsInt() asistenciasNecesarias?: number | null;
  @IsOptional() @IsString() @MaxLength(60) cumpleTiempo?: string | null;
  @IsOptional() @IsString() @MaxLength(120) estadoAscenso?: string | null;
  @IsOptional() @IsString() @MaxLength(120) proximoGrado?: string | null;
  @IsOptional() @IsString() @MaxLength(400) requisito?: string | null;
}

export class RosterApprovedCourseDto {
  @IsString()
  @MaxLength(40)
  codigo: string;

  @IsOptional()
  @Matches(DATE)
  fecha?: string | null;
}

export class RosterMemberDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  nombre: string;

  @IsOptional()
  @IsEmail()
  correo?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  rango?: string | null;

  @IsEnum(UserDivision)
  division: UserDivision;

  @IsOptional()
  @IsEnum(UserCategory)
  categoria?: UserCategory | null;

  // Sin dato en la planilla: la página conserva lo que tenía.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  misiones?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  entrenamientos?: number | null;

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => RosterApprovedCourseDto)
  cursos: RosterApprovedCourseDto[];

  @ValidateNested()
  @Type(() => RosterProgressDto)
  progreso: RosterProgressDto;

  @IsOptional()
  @IsBoolean()
  nuevoCodigo?: boolean;

  // Equipo de fuego según el Organigrama; null = sin equipo.
  @IsOptional()
  @IsString()
  @MaxLength(60)
  equipo?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  puestoEquipo?: string | null;
}

export class RosterDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => RosterRankDto)
  rangos: RosterRankDto[];

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => RosterCourseDto)
  cursos: RosterCourseDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => RosterMemberDto)
  integrantes: RosterMemberDto[];

  // Las hojas de consulta, para mostrar en la página (ver CompanyInfo).
  @IsOptional()
  @IsObject()
  compania?: Record<string, unknown>;
}
