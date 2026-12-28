import { IsString, MaxLength, MinLength } from 'class-validator';

export class ClaimAccountDto {
  @IsString()
  @MinLength(12)
  @MaxLength(40)
  codigo: string;
}
