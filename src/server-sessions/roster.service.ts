import { BadRequestException, Injectable } from '@nestjs/common';
import * as bcryptjs from 'bcryptjs';
import { randomBytes } from 'crypto';
import { DataSource } from 'typeorm';
import { Course } from '../users/entities/course.entity';
import { RankCourseUnlock } from '../users/entities/rank-course-unlock.entity';
import { Rank } from '../users/entities/rank.entity';
import { UserApprovedCourse } from '../users/entities/user-approved-course.entity';
import { User } from '../users/entities/user.entity';
import { hashClaimCode, newClaimCode } from '../users/claim-code';
import { RosterDto } from './roster.dto';

export const plain = (value: string | null | undefined) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const rankKey = (name: string, division: string) =>
  `${plain(name)}|${division}`;

// La planilla de la Compañía manda: rango, cursos, asistencias y progreso se
// pisan en cada envío. Nunca toca el rol, la foto ni los datos de contacto.
@Injectable()
export class RosterService {
  constructor(private readonly dataSource: DataSource) {}

  async sync(dto: RosterDto) {
    const keys = dto.integrantes.map((m) => plain(m.nombre));
    if (keys.some((k) => !k) || new Set(keys).size !== keys.length) {
      throw new BadRequestException('Hay nombres vacíos o repetidos');
    }

    return this.dataSource.transaction(async (tx) => {
      await tx.query(`SELECT pg_advisory_xact_lock(748201)`);

      const ranks = new Map(
        (await tx.find(Rank)).map((r) => [rankKey(r.name, r.division), r]),
      );
      for (const r of dto.rangos) {
        const key = rankKey(r.nombre, r.division);
        const row = ranks.get(key) ?? tx.create(Rank, { name: r.nombre });
        row.division = r.division;
        row.sortOrder = r.orden;
        ranks.set(key, await tx.save(Rank, row));
      }

      const courses = new Map(
        (await tx.find(Course)).map((c) => [plain(c.code), c]),
      );
      for (const c of dto.cursos) {
        const key = plain(c.codigo);
        const row = courses.get(key) ?? tx.create(Course, { code: c.codigo });
        row.name = c.nombre;
        row.type = c.tipo ?? row.type ?? null;
        courses.set(key, await tx.save(Course, row));
      }

      // Un curso queda disponible desde su rango mínimo para arriba.
      const unlocks: Array<{ rank: { id: number }; course: { id: number } }> =
        [];
      for (const c of dto.cursos) {
        const course = courses.get(plain(c.codigo));
        const min = dto.rangos.find(
          (r) => plain(r.nombre) === plain(c.rangoMinimo),
        );
        if (!course || !min) continue;
        for (const r of dto.rangos.filter((x) => x.orden >= min.orden)) {
          const rank = ranks.get(rankKey(r.nombre, r.division));
          if (rank) {
            unlocks.push({ rank: { id: rank.id }, course: { id: course.id } });
          }
        }
      }
      if (unlocks.length) {
        await tx
          .createQueryBuilder()
          .insert()
          .into(RankCourseUnlock)
          .values(unlocks)
          .orIgnore()
          .execute();
      }

      const users = await tx.find(User, { withDeleted: true });
      const codes: Array<{ nombre: string; codigo: string }> = [];
      const unknownRanks: string[] = [];
      const unknownCourses = new Set<string>();
      let created = 0;

      for (const [i, m] of dto.integrantes.entries()) {
        const key = keys[i];
        const email = m.correo?.trim().toLowerCase() || null;
        const owner = email ? users.find((u) => u.email === email) : undefined;
        let user = users.find((u) => u.rosterKey === key);

        if (!user && owner && !owner.rosterKey && owner.isEmailVerified) {
          user = owner; // ya había entrado con ese correo
          user.rosterKey = key;
          user.linkedAt = new Date();
        }
        if (!user) {
          user = tx.create(User, {
            rosterKey: key,
            email: `${key.replace(/ /g, '-')}@sin-correo.invalid`,
            password: await bcryptjs.hash(
              randomBytes(48).toString('base64url'),
              10,
            ),
            isEmailVerified: false,
          });
          users.push(user);
          created++;
        }
        if (user.deletedAt) continue; // la borró un administrador

        if (!user.linkedAt) {
          if (email && (!owner || owner === user)) user.email = email;
          if (!user.id || m.nuevoCodigo) {
            const code = newClaimCode();
            user.claimCodeHash = hashClaimCode(code);
            codes.push({ nombre: m.nombre, codigo: code });
          }
        }

        const rank = m.rango ? ranks.get(rankKey(m.rango, m.division)) : null;
        if (m.rango && !rank) unknownRanks.push(`${m.nombre}: ${m.rango}`);
        user.name = m.nombre;
        user.division = m.division;
        if (m.categoria) user.category = m.categoria;
        if (rank) user.rankId = rank.id;
        if (m.misiones != null) user.missionAttendanceCount = m.misiones;
        if (m.entrenamientos != null) {
          user.trainingAttendanceCount = m.entrenamientos;
        }
        user.progress = { ...m.progreso };
        await tx.save(User, user);

        const wanted = new Map<number, string | null>();
        for (const c of m.cursos) {
          const course = courses.get(plain(c.codigo));
          if (course) wanted.set(course.id, c.fecha ?? null);
          else unknownCourses.add(c.codigo);
        }
        const current = await tx.find(UserApprovedCourse, {
          where: { user: { id: user.id } },
          relations: { course: true },
        });
        const extra = current.filter((a) => !wanted.has(a.course.id));
        if (extra.length) await tx.remove(extra);
        for (const [courseId, date] of wanted) {
          if (current.some((a) => a.course.id === courseId)) continue;
          await tx.insert(UserApprovedCourse, {
            user: { id: user.id },
            course: { id: courseId },
            ...(date ? { approvedAt: new Date(`${date}T12:00:00Z`) } : {}),
          });
        }
      }

      return {
        integrantes: dto.integrantes.length,
        creados: created,
        vinculados: users.filter((u) => u.rosterKey && u.linkedAt).length,
        codigos: codes,
        fueraDeLaPlanilla: users
          .filter((u) => u.rosterKey && !keys.includes(u.rosterKey))
          .map((u) => u.name),
        rangosDesconocidos: unknownRanks,
        cursosDesconocidos: [...unknownCourses],
      };
    });
  }
}
