import { Controller, Get } from '@nestjs/common';
import { UsersService } from './users.service';

@Controller('public')
export class PublicMembersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('members')
  list() {
    return this.usersService.listPublicMembers();
  }

  @Get('stats')
  stats() {
    return this.usersService.publicStats();
  }
}
