import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/guard/auth.guard';
import { Roles } from '../auth/roles/roles.decorator';
import { RolesGuard } from '../auth/roles/roles.guard';
import { CreateUserDto } from './dto/create-user.dto';
import type { AuthenticatedRequest } from '../auth/types/authenticated-request.type';
import { SaveTeamsDto } from './dto/save-teams.dto';
import { UpdateFichaDto } from './dto/update-ficha.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserRole } from './enums/user-role.enum';
import { UsersService } from './users.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  create(@Body() createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  @Get()
  findAll(@Query('includeDeleted') includeDeleted?: string) {
    return this.usersService.findAllWithOptions({
      includeDeleted: includeDeleted === '1' || includeDeleted === 'true',
    });
  }

  @Put('teams')
  saveTeams(@Body() dto: SaveTeamsDto) {
    return this.usersService.saveTeams(dto);
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @Query('includeDeleted') includeDeleted?: string,
  ) {
    return this.usersService.findOne(Number(id), {
      includeDeleted: includeDeleted === '1' || includeDeleted === 'true',
    });
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateUserDto: UpdateUserDto) {
    return this.usersService.update(Number(id), updateUserDto);
  }

  @Patch(':id/ficha')
  updateFicha(
    @Param('id') id: string,
    @Body() dto: UpdateFichaDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.usersService.updateFicha(Number(id), dto, req.user.sub);
  }

  // Suelta lo fijado a mano: la planilla vuelve a mandar en el próximo envío.
  @Delete(':id/manual')
  clearManual(@Param('id') id: string) {
    return this.usersService.clearManual(Number(id));
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.usersService.remove(Number(id));
  }

  @Post(':id/restore')
  restore(@Param('id') id: string) {
    return this.usersService.restore(Number(id));
  }
}
