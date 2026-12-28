import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthGuard } from '../auth/guard/auth.guard';
import { MemberGuard } from '../auth/guard/member.guard';
import { Roles } from '../auth/roles/roles.decorator';
import { RolesGuard } from '../auth/roles/roles.guard';
import { ServerTokenGuard } from '../server-sessions/server-token.guard';
import { UserRole } from '../users/enums/user-role.enum';
import { UsersModule } from '../users/users.module';
import { Campaign, CampaignMedal, ServerStatus } from './campaign.entity';
import { CampaignDto, MedalsDto, ServerStatusDto } from './campaigns.dto';
import { CampaignsService } from './campaigns.service';

@Controller()
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @UseGuards(AuthGuard, MemberGuard)
  @Get('campaigns')
  overview() {
    return this.campaigns.overview();
  }

  @UseGuards(ServerTokenGuard)
  @HttpCode(200)
  @Post('server/status')
  report(@Body() dto: ServerStatusDto) {
    return this.campaigns.report(dto);
  }
}

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@Controller('campaigns')
export class CampaignsAdminController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Post()
  create(@Body() dto: CampaignDto) {
    return this.campaigns.save(dto);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: CampaignDto) {
    return this.campaigns.save(dto, id);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.campaigns.remove(id);
  }

  @Get(':id/attendees')
  attendees(@Param('id', ParseIntPipe) id: number) {
    return this.campaigns.attendees(id);
  }

  @HttpCode(200)
  @Post(':id/medals')
  medals(@Param('id', ParseIntPipe) id: number, @Body() dto: MedalsDto) {
    return this.campaigns.setMedals(id, dto.userIds);
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([Campaign, CampaignMedal, ServerStatus]),
    UsersModule,
  ],
  controllers: [CampaignsController, CampaignsAdminController],
  providers: [CampaignsService, ServerTokenGuard],
})
export class CampaignsModule {}
