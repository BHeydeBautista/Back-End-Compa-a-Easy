import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { UserRole } from '../users/enums/user-role.enum';
import { ProfilePhoto } from './profile-photo.entity';

const MAX_BYTES = 400_000;

/** El tipo se decide por el contenido, no por lo que diga quien la manda. */
export function imageType(data: Buffer): string | null {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return 'image/jpeg';
  }
  if (
    data.toString('latin1', 0, 4) === 'RIFF' &&
    data.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

@Injectable()
export class PhotosService {
  constructor(private readonly dataSource: DataSource) {}

  private get repo() {
    return this.dataSource.getRepository(ProfilePhoto);
  }

  /** Qué foto se ve y en qué quedó la última que mandó la persona. */
  async statusOf(userId: number) {
    const rows = await this.repo.find({ where: { userId } });
    const find = (s: string) => rows.find((r) => r.status === s)?.id ?? null;
    return {
      approved: find('approved'),
      pending: find('pending'),
      rejected: Boolean(find('rejected')),
    };
  }

  async upload(userId: number, role: UserRole | undefined, base64: string) {
    const data = Buffer.from(base64, 'base64');
    const mime = imageType(data);
    if (!mime) throw new BadRequestException('Esa imagen no se puede usar');
    if (data.length > MAX_BYTES) {
      throw new BadRequestException('La imagen pesa demasiado');
    }
    // Un administrador no se aprueba a sí mismo en dos pasos.
    const status = role === UserRole.SUPER_ADMIN ? 'approved' : 'pending';
    await this.dataSource.transaction(async (tx) => {
      await tx.delete(ProfilePhoto, {
        userId,
        status: In([status, 'pending', 'rejected']),
      });
      await tx.insert(ProfilePhoto, { userId, status, mime, data });
    });
    return this.statusOf(userId);
  }

  async remove(userId: number) {
    await this.repo.delete({ userId });
    return this.statusOf(userId);
  }

  async listPending() {
    const rows = await this.repo.find({
      where: { status: 'pending' },
      relations: { user: true },
      select: {
        id: true,
        userId: true,
        mime: true,
        data: true,
        createdAt: true,
        user: { id: true, name: true },
      },
      order: { createdAt: 'ASC' },
    });
    return rows
      .filter((r) => r.data && r.user)
      .map((r) => ({
        id: r.id,
        userId: r.userId,
        name: r.user!.name,
        createdAt: r.createdAt,
        image: `data:${r.mime};base64,${r.data!.toString('base64')}`,
      }));
  }

  async decide(id: string, approve: boolean) {
    await this.dataSource.transaction(async (tx) => {
      const photo = await tx.findOne(ProfilePhoto, {
        where: { id, status: 'pending' },
        lock: { mode: 'pessimistic_write' },
      });
      // La persona pudo haberla cambiado o retirado mientras tanto.
      if (!photo) throw new NotFoundException('Esa foto ya no está pendiente');
      const status = approve ? 'approved' : 'rejected';
      await tx.delete(ProfilePhoto, { userId: photo.userId, status });
      await tx.update(
        ProfilePhoto,
        { id },
        approve ? { status } : { status, data: null },
      );
    });
    return { ok: true };
  }

  /** Solo las aprobadas salen al público. */
  async readApproved(id: string) {
    const photo = await this.repo.findOne({
      where: { id, status: 'approved' },
      select: { id: true, mime: true, data: true },
    });
    if (!photo?.data) throw new NotFoundException('No existe esa foto');
    return { mime: photo.mime, data: photo.data };
  }
}
