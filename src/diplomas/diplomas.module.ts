import {
  Body,
  Controller,
  Delete,
  Get,
  Module,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Put,
  Request,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IsBase64, IsString, MaxLength } from 'class-validator';
import { AuthGuard } from '../auth/guard/auth.guard';
import type { AuthenticatedRequest } from '../auth/types/authenticated-request.type';
import { Diploma } from './diploma.entity';
import { DiplomasService } from './diplomas.service';

export class UploadDiplomaDto {
  @IsString()
  @MaxLength(700_000)
  @IsBase64()
  image: string;
}

@UseGuards(AuthGuard)
@Controller()
export class DiplomasController {
  constructor(private readonly diplomas: DiplomasService) {}

  @Get('instructor/courses/:courseId/diplomas')
  list(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.diplomas.listForCourse(req.user, courseId);
  }

  @Put('instructor/courses/:courseId/diplomas/:userId')
  save(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: UploadDiplomaDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.diplomas.save(req.user, courseId, userId, dto.image);
  }

  @Delete('instructor/courses/:courseId/diplomas/:userId')
  remove(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.diplomas.remove(req.user, courseId, userId);
  }

  @Get('diplomas/:id')
  async read(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: AuthenticatedRequest,
  ) {
    const { mime, data } = await this.diplomas.read(req.user, id);
    return new StreamableFile(data, { type: mime });
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Diploma])],
  controllers: [DiplomasController],
  providers: [DiplomasService],
  exports: [DiplomasService],
})
export class DiplomasModule {}
