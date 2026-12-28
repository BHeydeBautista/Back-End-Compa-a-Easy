import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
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
