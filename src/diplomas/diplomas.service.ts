import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { imageType } from '../photos/photos.service';
import { CourseInstructor } from '../users/entities/course-instructor.entity';
import { UserApprovedCourse } from '../users/entities/user-approved-course.entity';
import { UserRole } from '../users/enums/user-role.enum';
import { Diploma } from './diploma.entity';

const MAX_BYTES = 500_000;

export type Requester = { sub: number; role?: UserRole };

@Injectable()
export class DiplomasService {
  constructor(private readonly dataSource: DataSource) {}

  /** Lo maneja el instructor de ese curso o un administrador. */
  private async teaches({ sub, role }: Requester, courseId: number) {
    if (role === UserRole.SUPER_ADMIN) return true;
    if (role !== UserRole.FORMACION) return false;
    return this.dataSource.manager.existsBy(CourseInstructor, {
      courseId,
      userId: sub,
    });
  }

  private async assertTeaches(requester: Requester, courseId: number) {
    if (!(await this.teaches(requester, courseId))) {
      throw new ForbiddenException('No sos instructor de este curso');
    }
  }

  /** Además del instructor, cada uno puede cargar los suyos. */
  private async assertCanEdit(
    requester: Requester,
    courseId: number,
    userId: number,
  ) {
    if (requester.sub !== userId) await this.assertTeaches(requester, courseId);
  }

  /** Quiénes aprobaron el curso y qué diploma tiene cada uno. */
  async listForCourse(requester: Requester, courseId: number) {
    await this.assertTeaches(requester, courseId);
    const [approved, diplomas] = await Promise.all([
      this.dataSource.manager.find(UserApprovedCourse, {
        where: { course: { id: courseId } },
        relations: { user: true },
      }),
      this.dataSource.manager.find(Diploma, { where: { courseId } }),
    ]);
    const byUser = new Map(diplomas.map((d) => [d.userId, d.id]));
    return approved
      .filter((a) => a.user && !a.user.deletedAt)
      .map(({ user }) => ({
        userId: user.id,
        name: user.publicName ?? user.name,
        diploma: byUser.get(user.id) ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  async save(
    requester: Requester,
    courseId: number,
    userId: number,
    base64: string,
  ) {
    await this.assertCanEdit(requester, courseId, userId);
    const data = Buffer.from(base64, 'base64');
    const mime = imageType(data);
    if (!mime) throw new BadRequestException('Esa imagen no se puede usar');
    if (data.length > MAX_BYTES) {
      throw new BadRequestException('La imagen pesa demasiado');
    }
    const approved = await this.dataSource.manager.existsBy(
      UserApprovedCourse,
      { user: { id: userId }, course: { id: courseId } },
    );
    if (!approved) {
      throw new BadRequestException('Todavía no aprobó este curso');
    }
    // Uno nuevo cada vez: el id cambia y nadie sigue viendo el anterior.
    return this.dataSource.transaction(async (tx) => {
      await tx.delete(Diploma, { userId, courseId });
      const { id } = await tx.save(Diploma, { userId, courseId, mime, data });
      return { diploma: id };
    });
  }

  async remove(requester: Requester, courseId: number, userId: number) {
    await this.assertCanEdit(requester, courseId, userId);
    await this.dataSource.manager.delete(Diploma, { userId, courseId });
    return { diploma: null };
  }

  ofUser(userId: number) {
    return this.dataSource.manager.find(Diploma, {
      where: { userId },
      select: { id: true, courseId: true },
    });
  }

  /** Lo ven su dueño, los instructores del curso y los administradores. */
  async read(requester: Requester, id: string) {
    const row = await this.dataSource.manager.findOne(Diploma, {
      where: { id },
      select: {
        id: true,
        userId: true,
        courseId: true,
        mime: true,
        data: true,
      },
    });
    if (
      !row ||
      (row.userId !== requester.sub &&
        !(await this.teaches(requester, row.courseId)))
    ) {
      throw new NotFoundException('No existe ese diploma');
    }
    return { mime: row.mime, data: row.data };
  }
}
