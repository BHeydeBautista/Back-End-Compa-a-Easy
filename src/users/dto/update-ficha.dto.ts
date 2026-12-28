import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { UserCategory } from '../enums/user-category.enum';
import { UserDivision } from '../enums/user-division.enum';
import { UserRole } from '../enums/user-role.enum';
import { SITUATIONS } from '../manual';

const trimOrNull = (value: unknown) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') || null : value;

// Solo se manda lo que cambió.
export class UpdateFichaDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((o: UpdateFichaDto) => o.name !== undefined)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ValidateIf((o: UpdateFichaDto) => o.role !== undefined)
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsInt()
  rankId?: number | null;

  @ValidateIf((o: UpdateFichaDto) => o.division !== undefined)
  @IsEnum(UserDivision)
  division?: UserDivision;

  @IsOptional()
  @IsEnum(UserCategory)
  category?: UserCategory | null;

  @ValidateIf((o: UpdateFichaDto) => o.situacion !== undefined)
  @IsIn(SITUATIONS)
  situacion?: string;

  // Vacío = sin equipo.
  @Transform(({ value }) => trimOrNull(value))
  @IsOptional()
  @IsString()
  @MaxLength(60)
  team?: string | null;

  @Transform(({ value }) => trimOrNull(value))
  @IsOptional()
  @IsString()
  @MaxLength(60)
  teamRole?: string | null;

  @ValidateIf((o: UpdateFichaDto) => o.missionAttendanceCount !== undefined)
  @IsInt()
  @Min(0)
  @Max(100000)
  missionAttendanceCount?: number;

  @ValidateIf((o: UpdateFichaDto) => o.trainingAttendanceCount !== undefined)
  @IsInt()
  @Min(0)
  @Max(100000)
  trainingAttendanceCount?: number;

  @ValidateIf((o: UpdateFichaDto) => o.approve !== undefined)
  @IsArray()
  @ArrayMaxSize(300)
  @IsInt({ each: true })
  approve?: number[];

  @ValidateIf((o: UpdateFichaDto) => o.unapprove !== undefined)
  @IsArray()
  @ArrayMaxSize(300)
  @IsInt({ each: true })
  unapprove?: number[];
}
