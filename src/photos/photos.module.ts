import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Request,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IsBase64, IsString, MaxLength } from 'class-validator';
import { AuthGuard } from '../auth/guard/auth.guard';
import { Roles } from '../auth/roles/roles.decorator';
import { RolesGuard } from '../auth/roles/roles.guard';
import type { AuthenticatedRequest } from '../auth/types/authenticated-request.type';
import { UserRole } from '../users/enums/user-role.enum';
import { PhotosService } from './photos.service';
import { ProfilePhoto } from './profile-photo.entity';

export class UploadPhotoDto {
  @IsString()
  @MaxLength(600_000)
  @IsBase64()
  image: string;
}

@UseGuards(AuthGuard)
@Controller('photos')
export class PhotosController {
  constructor(private readonly photos: PhotosService) {}

  @Get('mine')
  mine(@Request() req: AuthenticatedRequest) {
    return this.photos.statusOf(req.user.sub);
  }

  @Post('mine')
  upload(@Body() dto: UploadPhotoDto, @Request() req: AuthenticatedRequest) {
    return this.photos.upload(req.user.sub, req.user.role, dto.image);
  }

  @Delete('mine')
  removeMine(@Request() req: AuthenticatedRequest) {
    return this.photos.remove(req.user.sub);
  }
}

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@Controller('photos')
export class PhotosAdminController {
  constructor(private readonly photos: PhotosService) {}

  @Get('pending')
  pending() {
    return this.photos.listPending();
  }

  @HttpCode(200)
  @Post(':id/approve')
  approve(@Param('id', ParseUUIDPipe) id: string) {
    return this.photos.decide(id, true);
  }

  @HttpCode(200)
  @Post(':id/reject')
  reject(@Param('id', ParseUUIDPipe) id: string) {
    return this.photos.decide(id, false);
  }

  @Delete('user/:userId')
  remove(@Param('userId', ParseIntPipe) userId: number) {
    return this.photos.remove(userId);
  }
}

@Controller('public/photos')
export class PublicPhotosController {
  constructor(private readonly photos: PhotosService) {}

  @Get(':id')
  async read(@Param('id', ParseUUIDPipe) id: string) {
    const { mime, data } = await this.photos.readApproved(id);
    return new StreamableFile(data, { type: mime });
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([ProfilePhoto])],
  controllers: [
    PhotosController,
    PhotosAdminController,
    PublicPhotosController,
  ],
  providers: [PhotosService],
  exports: [PhotosService],
})
export class PhotosModule {}
