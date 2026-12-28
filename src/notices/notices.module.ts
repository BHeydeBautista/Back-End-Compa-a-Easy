import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { DataSource } from 'typeorm';
import { AuthGuard } from '../auth/guard/auth.guard';
import { MemberGuard } from '../auth/guard/member.guard';
import { Roles } from '../auth/roles/roles.decorator';
import { RolesGuard } from '../auth/roles/roles.guard';
import type { AuthenticatedRequest } from '../auth/types/authenticated-request.type';
import { UserRole } from '../users/enums/user-role.enum';
import { Notice, NOTICE_KINDS, type NoticeKind } from './notice.entity';

export class NoticeDto {
  @IsIn(NOTICE_KINDS)
  kind: NoticeKind;

  @IsString()
  @IsNotEmpty({ message: 'Escribí el título' })
  @MaxLength(80)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  body?: string | null;

  @IsOptional()
  @IsISO8601({ strict: true })
  @MaxLength(10)
  date?: string | null;

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'La hora no es válida' })
  time?: string | null;
}

@Injectable()
export class NoticesService {
  constructor(private readonly dataSource: DataSource) {}

  private get repo() {
    return this.dataSource.getRepository(Notice);
  }

  async list() {
    const rows = await this.repo.find({
      relations: { author: true },
      order: { id: 'DESC' },
      take: 200,
    });
    return rows.map(({ id, kind, title, body, date, time, ...n }) => ({
      id,
      kind,
      title,
      body,
      date,
      time,
      author: n.author ? (n.author.publicName ?? n.author.name) : null,
      createdAt: n.createdAt,
    }));
  }

  async save(authorId: number, dto: NoticeDto, id?: number) {
    const title = dto.title.trim();
    if (!title) throw new BadRequestException('Escribí el título');
    if (dto.kind !== 'aviso' && !dto.date) {
      throw new BadRequestException('Elegí el día');
    }
    if (dto.kind === 'actividad' && !dto.time) {
      throw new BadRequestException('Elegí la hora');
    }
    const fields = {
      kind: dto.kind,
      title,
      body: dto.body?.trim() || null,
      date: dto.date || null,
      time: dto.kind === 'actividad' ? dto.time! : null,
    };
    if (id === undefined) await this.repo.insert({ ...fields, authorId });
    else if (!(await this.repo.update({ id }, fields)).affected) {
      throw new NotFoundException('Ese aviso ya no existe');
    }
    return this.list();
  }

  async remove(id: number) {
    await this.repo.delete({ id });
    return this.list();
  }
}

@Controller('notices')
export class NoticesController {
  constructor(private readonly notices: NoticesService) {}

  @UseGuards(AuthGuard, MemberGuard)
  @Get()
  list() {
    return this.notices.list();
  }
}

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.FORMACION)
@Controller('notices')
export class NoticesStaffController {
  constructor(private readonly notices: NoticesService) {}

  @Post()
  create(@Body() dto: NoticeDto, @Request() req: AuthenticatedRequest) {
    return this.notices.save(req.user.sub, dto);
  }

  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: NoticeDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.notices.save(req.user.sub, dto, id);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.notices.remove(id);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Notice])],
  controllers: [NoticesController, NoticesStaffController],
  providers: [NoticesService],
})
export class NoticesModule {}
