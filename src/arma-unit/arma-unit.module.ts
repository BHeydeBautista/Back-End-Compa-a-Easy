import {
  Body,
  Controller,
  Get,
  Module,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { IsString, MaxLength, ValidateIf } from 'class-validator';
import { AuthGuard } from '../auth/guard/auth.guard';
import { MemberGuard } from '../auth/guard/member.guard';
import { Roles } from '../auth/roles/roles.decorator';
import { RolesGuard } from '../auth/roles/roles.guard';
import type { AuthenticatedRequest } from '../auth/types/authenticated-request.type';
import { UserRole } from '../users/enums/user-role.enum';
import { UsersModule } from '../users/users.module';
import { ArmaUnitService } from './arma-unit.service';

class ClaimUnitDto {
  @ValidateIf((o: ClaimUnitDto) => o.id !== null)
  @IsString()
  @MaxLength(64)
  id: string | null;
}

@Controller('arma-unit')
export class ArmaUnitController {
  constructor(private readonly unit: ArmaUnitService) {}

  @UseGuards(AuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Get()
  everyone() {
    return this.unit.everyone();
  }

  @UseGuards(AuthGuard, MemberGuard)
  @Get('me')
  mine(@Request() req: AuthenticatedRequest, @Query('refresh') again?: string) {
    return this.unit.mine(req.user.sub, again === '1');
  }

  @UseGuards(AuthGuard, MemberGuard)
  @Put('me')
  claim(@Request() req: AuthenticatedRequest, @Body() dto: ClaimUnitDto) {
    return this.unit.claim(req.user.sub, dto.id);
  }
}

@Module({
  imports: [UsersModule],
  controllers: [ArmaUnitController],
  providers: [ArmaUnitService],
})
export class ArmaUnitModule {}
