import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthGuard } from '../auth/guard/auth.guard';
import type { AuthenticatedRequest } from '../auth/types/authenticated-request.type';
import { UsersModule } from '../users/users.module';
import { CompanyInfo } from './company-info.entity';
import { RosterDto } from './roster.dto';
import { RosterService } from './roster.service';
import { ServerSessionDto } from './server-session.dto';
import { ServerSession } from './server-session.entity';
import { ServerSessionsService } from './server-sessions.service';
import { ServerTokenGuard } from './server-token.guard';

@Controller()
export class ServerSessionsController {
  constructor(
    private readonly sessions: ServerSessionsService,
    private readonly roster: RosterService,
  ) {}

  @UseGuards(ServerTokenGuard)
  @HttpCode(200)
  @Post('server/sessions')
  ingest(@Body() dto: ServerSessionDto) {
    return this.sessions.ingest(dto);
  }

  @UseGuards(ServerTokenGuard)
  @HttpCode(200)
  @Post('server/roster')
  syncRoster(@Body() dto: RosterDto) {
    return this.roster.sync(dto);
  }

  @UseGuards(ServerTokenGuard)
  @Get('server/roster')
  readRoster() {
    return this.roster.read();
  }

  @Get('public/company')
  company() {
    return this.roster.company();
  }

  // Solo integrantes: dice qué días se juega y quiénes estuvieron.
  @UseGuards(AuthGuard)
  @Get('sessions')
  list(@Req() req: AuthenticatedRequest) {
    return this.sessions.listForMember(req.user);
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([ServerSession, CompanyInfo]),
    UsersModule,
  ],
  controllers: [ServerSessionsController],
  providers: [ServerSessionsService, RosterService, ServerTokenGuard],
})
export class ServerSessionsModule {}
