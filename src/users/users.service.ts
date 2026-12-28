import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcryptjs from 'bcryptjs';
import { In, IsNull, Not, Repository } from 'typeorm';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserCategory } from './enums/user-category.enum';
import { UserDivision } from './enums/user-division.enum';
import { UserRole } from './enums/user-role.enum';
import { User } from './entities/user.entity';
import { UpdateProfileDto } from '../auth/dto/update-profile.dto';
import { SaveTeamsDto } from './dto/save-teams.dto';
import { UpdateFichaDto } from './dto/update-ficha.dto';
import { Course } from './entities/course.entity';
import { Rank } from './entities/rank.entity';
import { UserApprovedCourse } from './entities/user-approved-course.entity';
import { hashClaimCode } from './claim-code';
import { ProfilePhoto } from '../photos/profile-photo.entity';
import { MANUAL_FIELDS, withManual } from './manual';
import { lockRoster } from './roster-lock';

type InternalCreateUserPatch = {
  isEmailVerified?: boolean;
  emailVerifiedAt?: Date | null;
  emailVerificationTokenHash?: string | null;
  emailVerificationTokenExpiresAt?: Date | null;
};

const normalizeAscii = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const inferCategoryFromRankName = (
  rankName: string | null | undefined,
): UserCategory => {
  const normalized = normalizeAscii(String(rankName ?? '').trim());
  if (!normalized) return UserCategory.ENLISTADO;
  if (/sargento|cabo/.test(normalized)) return UserCategory.SUBOFICIAL;
  if (/coronel|mayor|capitan|teniente|oficial|comandante/.test(normalized)) {
    return UserCategory.OFICIAL;
  }
  return UserCategory.ENLISTADO;
};

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async create(createUserDto: CreateUserDto & InternalCreateUserPatch) {
    const email = createUserDto.email?.trim().toLowerCase();
    const existing = await this.userRepository.findOne({ where: { email } });
    if (existing) {
      throw new BadRequestException('User already exists');
    }

    let password = createUserDto.password;
    if (password && !password.startsWith('$2')) {
      password = await bcryptjs.hash(password, 10);
    }

    const user = await this.userRepository.save({
      ...(createUserDto as any),
      email,
      password,
      role: createUserDto.role ?? UserRole.USER,
      division: (createUserDto.division ?? UserDivision.FENIX) as any,
    });

    delete (user as any).password;
    return user;
  }

  async findAuthUserById(id: number) {
    if (!id || !Number.isFinite(id) || id <= 0) return null;
    return this.userRepository.findOne({
      where: { id },
      withDeleted: true,
    });
  }

  findOneByEmail(email: string, opts?: { withPassword?: boolean }) {
    const normalizedEmail = email?.trim().toLowerCase();

    if (opts?.withPassword) {
      return this.userRepository
        .createQueryBuilder('user')
        .addSelect('user.password')
        .where('user.email = :email', { email: normalizedEmail })
        .getOne();
    }

    return this.userRepository.findOne({ where: { email: normalizedEmail } });
  }

  async findOneByEmailVerificationTokenHash(tokenHash: string) {
    if (!tokenHash) return null;
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.emailVerificationTokenHash')
      .addSelect('user.emailVerificationTokenExpiresAt')
      .where('user.emailVerificationTokenHash = :tokenHash', { tokenHash })
      .getOne();
  }

  async setEmailVerificationToken(
    userId: number,
    patch: { tokenHash: string; expiresAt: Date },
  ) {
    await this.userRepository.update(
      { id: userId },
      {
        emailVerificationTokenHash: patch.tokenHash,
        emailVerificationTokenExpiresAt: patch.expiresAt,
      },
    );
  }

  async markEmailVerified(userId: number) {
    await this.userRepository.update(
      { id: userId },
      {
        isEmailVerified: true,
        emailVerifiedAt: new Date(),
        emailVerificationTokenHash: null,
        emailVerificationTokenExpiresAt: null,
      },
    );
  }

  // Primer ingreso de un integrante con el correo de la planilla: el código
  // que tenía deja de servir.
  async markLinked(userId: number) {
    await this.userRepository
      .createQueryBuilder()
      .update(User)
      .set({ linkedAt: new Date(), claimCodeHash: null })
      .where('id = :userId AND "rosterKey" IS NOT NULL', { userId })
      .andWhere('"linkedAt" IS NULL')
      .execute();
  }

  // Une la cuenta con la que alguien entró (Google) a la que la planilla ya le
  // había creado. Queda la de la planilla, con el correo y el rol de la otra.
  async claimRosterAccount(userId: number, code: string) {
    return this.userRepository.manager.transaction(async (tx) => {
      const own = await tx
        .createQueryBuilder(User, 'user')
        .addSelect('user.password')
        .where('user.id = :userId', { userId })
        .setLock('pessimistic_write')
        .getOne();
      const target = await tx
        .createQueryBuilder(User, 'user')
        .where('user.claimCodeHash = :hash', { hash: hashClaimCode(code) })
        .andWhere('user.linkedAt IS NULL')
        .setLock('pessimistic_write')
        .getOne();
      if (!own || !target) {
        throw new BadRequestException('El código no es válido o ya se usó');
      }
      if (own.rosterKey) {
        throw new BadRequestException(
          'Tu cuenta ya está vinculada a un integrante',
        );
      }

      // Se borra la cuenta propia: antes pasan al integrante sus asistencias y
      // sus cargos de instructor, salvo los que ya tenga.
      await tx.query(
        `UPDATE attendance_entry a SET "userId" = $1 WHERE a."userId" = $2 AND NOT EXISTS
          (SELECT 1 FROM attendance_entry b WHERE b."userId" = $1 AND b."sessionId" = a."sessionId")`,
        [target.id, own.id],
      );
      await tx.query(
        `UPDATE course_instructor a SET "userId" = $1 WHERE a."userId" = $2 AND NOT EXISTS
          (SELECT 1 FROM course_instructor b WHERE b."userId" = $1 AND b."courseId" = a."courseId")`,
        [target.id, own.id],
      );
      await tx.delete(User, { id: own.id });
      await tx.update(
        User,
        { id: target.id },
        {
          email: own.email,
          password: own.password,
          isEmailVerified: own.isEmailVerified,
          emailVerifiedAt: own.emailVerifiedAt,
          role: own.role,
          publicName: own.publicName,
          steamName: own.steamName,
          whatsappName: own.whatsappName,
          phoneNumber: own.phoneNumber,
          discord: own.discord,
          avatarPublicId: own.avatarPublicId,
          backgroundPublicId: own.backgroundPublicId,
          linkedAt: new Date(),
          claimCodeHash: null,
        },
      );
      return { ok: true };
    });
  }

  async hardDeleteById(userId: number) {
    if (!userId || !Number.isFinite(userId) || userId <= 0) return;
    await this.userRepository.delete({ id: userId });
  }

  async findAll() {
    return this.findAllWithOptions();
  }

  async findAllWithOptions(opts?: { includeDeleted?: boolean }) {
    return this.userRepository.find({
      withDeleted: Boolean(opts?.includeDeleted),
      relations: {
        rank: true,
        approvedCourses: { course: true },
      },
      order: {
        id: 'ASC',
      },
    });
  }

  async findOne(id: number, opts?: { includeDeleted?: boolean }) {
    const user = await this.userRepository.findOne({
      where: { id },
      withDeleted: Boolean(opts?.includeDeleted),
      relations: {
        rank: true,
      },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async update(id: number, updateUserDto: UpdateUserDto) {
    const user = await this.userRepository.findOne({
      where: { id },
      withDeleted: true,
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const patch: Partial<User> = { ...updateUserDto } as any;

    if (Object.keys(patch).length === 0) {
      return this.findOne(id);
    }

    if (patch.email) {
      patch.email = patch.email.trim().toLowerCase();
    }

    if (patch.password && !patch.password.startsWith('$2')) {
      patch.password = await bcryptjs.hash(patch.password, 10);
    }

    const fixed = MANUAL_FIELDS.filter((f) => f in patch);
    if (fixed.length) patch.manual = withManual(user, fixed);

    await this.userRepository.update({ id }, patch as any);
    return this.findOne(id, { includeDeleted: true });
  }

  // Guarda de una vez todo lo que se cambió en la ficha de un integrante.
  async updateFicha(id: number, dto: UpdateFichaDto, requesterId: number) {
    await this.userRepository.manager.transaction(async (tx) => {
      await lockRoster(tx);
      const user = await tx.findOne(User, { where: { id }, withDeleted: true });
      if (!user) throw new NotFoundException('No existe ese integrante');

      if (dto.role && dto.role !== user.role && id === requesterId) {
        throw new BadRequestException('No podés cambiar tu propio permiso');
      }
      if (dto.rankId) {
        const rank = await tx.findOne(Rank, { where: { id: dto.rankId } });
        if (!rank) throw new BadRequestException('Ese rango ya no existe');
      }

      const patch: Partial<User> = {};
      const fixed = MANUAL_FIELDS.filter(
        (f) => dto[f] !== undefined && dto[f] !== (user[f] ?? null),
      );
      for (const f of fixed) (patch as any)[f] = dto[f];
      if (dto.role) patch.role = dto.role;
      if (dto.situacion) {
        patch.progress = { ...user.progress, situacion: dto.situacion };
      }

      const approve = [...new Set(dto.approve ?? [])];
      const unapprove = [...new Set(dto.unapprove ?? [])];
      if (approve.some((c) => unapprove.includes(c))) {
        throw new BadRequestException('Hay cursos marcados dos veces');
      }
      const found = approve.length
        ? await tx.count(Course, { where: { id: In(approve) } })
        : 0;
      if (found !== approve.length) {
        throw new BadRequestException('Uno de los cursos ya no existe');
      }
      if (approve.length) {
        await tx
          .createQueryBuilder()
          .insert()
          .into(UserApprovedCourse)
          .values(approve.map((c) => ({ user: { id }, course: { id: c } })))
          .orIgnore()
          .execute();
      }
      if (unapprove.length) {
        await tx.delete(UserApprovedCourse, {
          user: { id },
          course: { id: In(unapprove) },
        });
      }

      patch.manual = withManual(
        user,
        fixed,
        {
          ...Object.fromEntries(approve.map((c) => [c, true])),
          ...Object.fromEntries(unapprove.map((c) => [c, false])),
        },
        dto.situacion,
      );
      await tx.update(User, { id }, patch as any);
    });
    return this.findWithCourses(id);
  }

  /** Acomoda varios equipos de una vez: o se guardan todos los cambios o ninguno. */
  async saveTeams({ members }: SaveTeamsDto) {
    const ids = members.map((m) => m.userId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Hay alguien en dos lugares a la vez');
    }
    await this.userRepository.manager.transaction(async (tx) => {
      await lockRoster(tx);
      const users = await tx.findBy(User, { id: In(ids) });
      if (users.length !== ids.length) {
        throw new BadRequestException('Uno de los integrantes ya no existe');
      }
      for (const user of users) {
        const to = members.find((m) => m.userId === user.id)!;
        const team = to.team?.trim() || null;
        await tx.update(
          User,
          { id: user.id },
          {
            team,
            teamRole: team ? to.teamRole?.trim() || 'Integrante' : null,
            manual: withManual(user, ['team', 'teamRole']) as any,
          },
        );
      }
    });
    return { ok: true };
  }

  async clearManual(id: number) {
    await this.findOne(id, { includeDeleted: true });
    await this.userRepository.update({ id }, { manual: null });
    return this.findWithCourses(id);
  }

  private findWithCourses(id: number) {
    return this.userRepository.findOne({
      where: { id },
      withDeleted: true,
      relations: { rank: true, approvedCourses: { course: true } },
    });
  }

  async remove(id: number) {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    await this.userRepository.softDelete({ id });
    return { ok: true };
  }

  async restore(id: number) {
    const user = await this.userRepository.findOne({
      where: { id },
      withDeleted: true,
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    await this.userRepository.restore({ id });
    return this.findOne(id);
  }

  async updateSelfProfile(id: number, dto: UpdateProfileDto) {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const patch: Partial<User> = {};

    if (dto.name !== undefined) {
      const name = String(dto.name ?? '').trim();
      if (!name) {
        throw new BadRequestException('Name is required');
      }
      patch.name = name;
    }

    const normalizeOptional = (value: unknown) => {
      if (value === undefined) return undefined;
      const trimmed = String(value ?? '').trim();
      return trimmed.length ? trimmed : null;
    };

    if (dto.steamName !== undefined)
      patch.steamName = normalizeOptional(dto.steamName) as any;
    if (dto.whatsappName !== undefined)
      patch.whatsappName = normalizeOptional(dto.whatsappName) as any;
    if (dto.phoneNumber !== undefined)
      patch.phoneNumber = normalizeOptional(dto.phoneNumber) as any;
    if (dto.discord !== undefined)
      patch.discord = normalizeOptional(dto.discord) as any;

    if (dto.publicName !== undefined)
      patch.publicName = normalizeOptional(dto.publicName) as any;

    if (Object.keys(patch).length === 0) {
      return this.findOne(id);
    }

    await this.userRepository.update({ id }, patch);
    return this.findOne(id);
  }

  async getPublicProfile(id: number) {
    const [[user], photos] = await Promise.all([
      this.userRepository.find({
        where: { id },
        relations: { rank: true, approvedCourses: { course: true } },
      }),
      this.approvedPhotos([id]),
    ]);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const approvedCourses = (user.approvedCourses ?? [])
      .map((a) => a?.course)
      .filter((c): c is any => Boolean(c))
      .map((c) => ({ code: c.code, name: c.name }));

    return {
      id: user.id,
      name: user.publicName ?? user.name,
      category: user.category ?? null,
      division: user.division ?? null,
      rank: user.rank ? { id: user.rank.id, name: user.rank.name } : null,
      avatarPublicId: user.avatarPublicId ?? null,
      backgroundPublicId: user.backgroundPublicId ?? null,
      team: user.team ?? null,
      teamRole: user.teamRole ?? null,
      photoId: photos.get(user.id) ?? null,
      courses: {
        approved: approvedCourses,
      },
    };
  }

  /** Foto aprobada de cada uno (id de usuario -> id de foto). */
  private async approvedPhotos(userIds: number[]) {
    const rows = await this.userRepository.manager.find(ProfilePhoto, {
      where: { userId: In(userIds), status: 'approved' },
    });
    return new Map(rows.map((p) => [p.userId, p.id]));
  }

  async publicStats() {
    const { manager } = this.userRepository;
    const [integrantes, cursos, misiones] = await Promise.all([
      this.userRepository.count({ where: { rankId: Not(IsNull()) } }),
      manager.count(Course),
      // Quien más fue marca cuántas hubo, como mínimo.
      this.userRepository.maximum('missionAttendanceCount'),
    ]);
    return { integrantes, cursos, misiones: misiones ?? 0 };
  }

  async listPublicMembers() {
    const users = await this.userRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.rank', 'rank')
      .select([
        'user.id',
        'user.name',
        'user.publicName',
        'user.category',
        'user.division',
        'user.avatarPublicId',
        'user.progress',
        'rank.id',
        'rank.name',
      ])
      .where('rank.id IS NOT NULL')
      .orderBy('user.id', 'ASC')
      .getMany();

    const photos = await this.approvedPhotos(users.map((u) => u.id));
    return (users ?? []).map((u) => ({
      id: u.id,
      name: u.publicName ?? u.name,
      category: u.category ?? inferCategoryFromRankName(u.rank?.name),
      reserve: /reserva/i.test(u.progress?.situacion ?? ''),
      division: u.division ?? UserDivision.FENIX,
      rank: u.rank ? { id: u.rank.id, name: u.rank.name } : null,
      avatarPublicId: u.avatarPublicId ?? null,
      photoId: photos.get(u.id) ?? null,
    }));
  }
}
