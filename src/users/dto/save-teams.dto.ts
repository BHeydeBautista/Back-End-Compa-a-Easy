import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class TeamPlaceDto {
  @IsInt()
  userId: number;

  // Vacío = sin equipo.
  @IsOptional()
  @IsString()
  @MaxLength(60)
  team?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  teamRole?: string | null;
}

export class SaveTeamsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => TeamPlaceDto)
  members: TeamPlaceDto[];
}
