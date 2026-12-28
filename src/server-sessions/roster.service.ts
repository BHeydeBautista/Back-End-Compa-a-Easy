import { BadRequestException, Injectable } from '@nestjs/common';
import * as bcryptjs from 'bcryptjs';
import { randomBytes } from 'crypto';
import { DataSource, IsNull, Not } from 'typeorm';
import { Course } from '../users/entities/course.entity';
import { RankCourseUnlock } from '../users/entities/rank-course-unlock.entity';
import { Rank } from '../users/entities/rank.entity';
import { UserApprovedCourse } from '../users/entities/user-approved-course.entity';
import { User } from '../users/entities/user.entity';
import { hashClaimCode, newClaimCode } from '../users/claim-code';
import {
  MANUAL_FIELDS,
  type ManualField,
  compactManual,
} from '../users/manual';
import { lockRoster } from '../users/roster-lock';
import { CompanyInfo } from './company-info.entity';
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

type SheetCourse = Record<string, unknown>;

const coursesOf = (data?: Record<string, unknown> | null) =>
  (Array.isArray(data?.cursos) ? data.cursos : []) as SheetCourse[];

/** Qué cursos tocan este mes no es público: se saca antes de responder. */
const withoutPlan = (data: Record<string, unknown>) =>
  Array.isArray(data.cursos)
    ? {
        ...data,
        cursos: coursesOf(data).map((c) => ({ ...c, esteMes: undefined })),
      }
    : data;

// La planilla de la Compañía manda: rango, cursos, asistencias y progreso se
// pisan en cada envío, salvo lo que un administrador fijó en el panel (ver
// users/manual.ts). Nunca toca el rol, la foto ni los datos de contacto.
@Injectable()
export class RosterService {
  constructor(private readonly dataSource: DataSource) {}

  /** Rango y cursos vigentes (planilla + cambios a mano), para el TeamSpeak. */
  async read() {
    const [ranks, users] = await Promise.all([
      this.dataSource.manager.find(Rank, { order: { sortOrder: 'ASC' } }),
      this.dataSource.manager.find(User, {
        where: { rosterKey: Not(IsNull()) },
        relations: { rank: true, approvedCourses: { course: true } },
        order: { name: 'ASC' },
      }),
    ]);
    return {
      rangos: ranks.map((r) => ({
        nombre: r.name,
        division: r.division,
        orden: r.sortOrder,
      })),
      integrantes: users.map((u) => ({
        clave: u.rosterKey,
        nombre: u.name,
        rango: u.rank?.name ?? null,
        division: u.rank?.division ?? null,
        cursos: (u.approvedCourses ?? [])
          .flatMap((a) => (a.course ? [a.course.code] : []))
          .sort(),
      })),
    };
  }

  /** Las hojas de consulta más quién es quién hoy, para la página. */
  async company() {
    const [info, users] = await Promise.all([
      this.dataSource.manager.findOne(CompanyInfo, { where: { id: 1 } }),
      this.dataSource.manager.find(User, {
        where: { rankId: Not(IsNull()) },
        relations: { rank: true, approvedCourses: { course: true } },
        order: { id: 'ASC' },
      }),
    ]);
    return {
      actualizado: info?.updatedAt ?? null,
      compania: info?.data ? withoutPlan(info.data) : null,
      // Solo lo que ya es público o hace falta para armar los equipos.
      integrantes: users
        .filter((u) => u.rosterKey || u.team)
        .map((u) => ({
          id: u.id,
          clave: u.rosterKey ?? null,
          nombre: u.publicName ?? u.name,
          rango: u.rank?.name ?? null,
          orden: u.rank?.sortOrder ?? 0,
          division: u.division ?? null,
          reserva: /reserva/i.test(u.progress?.situacion ?? ''),
          equipo: u.team ?? null,
          puesto: u.teamRole ?? null,
          cursos: (u.approvedCourses ?? []).flatMap((a) =>
            a.course ? [a.course.code] : [],
          ),
        })),
    };
  }

  /** Los cursos que la planilla marca para este mes. Es para los instructores. */
  async monthPlan() {
    const info = await this.dataSource.manager.findOne(CompanyInfo, {
      where: { id: 1 },
    });
    return coursesOf(info?.data)
      .filter((c) => c.esteMes === true)
      .map(({ codigo, nombre, instructor, frecuencia }) => ({
        codigo,
        nombre,
        instructor: instructor ?? null,
        frecuencia: frecuencia ?? null,
      }));
  }

  async sync(dto: RosterDto) {
    const keys = dto.integrantes.map((m) => plain(m.nombre));
    if (keys.some((k) => !k) || new Set(keys).size !== keys.length) {
      throw new BadRequestException('Hay nombres vacíos o repetidos');
    }

    return this.dataSource.transaction(async (tx) => {
      await lockRoster(tx);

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

      const courseIds = new Set([...courses.values()].map((c) => c.id));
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

        const fromSheet: Partial<Record<ManualField, string | number | null>> =
          {
            name: m.nombre,
            division: m.division,
            category: m.categoria ?? undefined,
            rankId: rank?.id,
            team: m.equipo,
            teamRole: m.puestoEquipo,
            missionAttendanceCount: m.misiones ?? undefined,
            trainingAttendanceCount: m.entrenamientos ?? undefined,
          };
        // Lo fijado a mano se respeta hasta que la planilla diga lo mismo.
        const fixed = (user.manual?.fields ?? []).filter(
          (f) => fromSheet[f] !== (user[f] ?? null),
        );
        for (const f of MANUAL_FIELDS) {
          if (fromSheet[f] === undefined || fixed.includes(f)) continue;
          Object.assign(user, { [f]: fromSheet[f] });
        }
        user.progress = { ...m.progreso };
        const situacion =
          user.manual?.situacion === (m.progreso?.situacion ?? null)
            ? undefined
            : user.manual?.situacion;
        if (situacion) user.progress.situacion = situacion;
        if (fixed.includes('rankId')) {
          // El avance de la planilla es el del rango anterior.
          Object.assign(user.progress, {
            asistenciasGrado: null,
            asistenciasNecesarias: null,
            cumpleTiempo: null,
            estadoAscenso: null,
            proximoGrado: null,
            requisito: null,
          });
        }

        const wanted = new Map<number, string | null>();
        for (const c of m.cursos) {
          const course = courses.get(plain(c.codigo));
          if (course) wanted.set(course.id, c.fecha ?? null);
          else unknownCourses.add(c.codigo);
        }
        const fixedCourses: Record<string, boolean> = {};
        for (const [id, approved] of Object.entries(
          user.manual?.courses ?? {},
        )) {
          if (!courseIds.has(Number(id))) continue; // el curso se borró
          if (wanted.has(Number(id)) === approved) continue;
          fixedCourses[id] = approved;
          if (approved) wanted.set(Number(id), null);
          else wanted.delete(Number(id));
        }
        user.manual = compactManual({
          fields: fixed,
          courses: fixedCourses,
          situacion,
        });
        await tx.save(User, user);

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

      if (dto.compania) {
        await tx.save(CompanyInfo, { id: 1, data: dto.compania });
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
