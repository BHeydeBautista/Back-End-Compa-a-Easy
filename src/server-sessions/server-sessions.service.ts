import { ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource, IsNull, Not } from 'typeorm';
import { AttendanceEntry } from '../attendance/entities/attendance-entry.entity';
import {
  AttendanceSession,
  AttendanceType,
} from '../attendance/entities/attendance-session.entity';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums/user-role.enum';
import { ServerSessionDto } from './server-session.dto';
import { ServerSession } from './server-session.entity';

// Las mismas reglas que el Excel de la Compañía.
const MIN_MINUTES = 20;
const MIN_PLAYERS = 4;

const TYPES: Record<string, AttendanceType | undefined> = {
  Mision: AttendanceType.MISSION,
  Entrenamiento: AttendanceType.TRAINING,
};

const plain = (value: string | null | undefined) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

@Injectable()
export class ServerSessionsService {
  constructor(private readonly dataSource: DataSource) {}

  // Se puede mandar la misma sesión las veces que haga falta: no duplica.
  async ingest(dto: ServerSessionDto) {
    return this.dataSource.transaction(async (tx) => {
      await tx.upsert(ServerSession, dto as any, ['clave']);

      const type = TYPES[dto.tipo];
      const same = await tx.find(ServerSession, {
        where: { fecha: dto.fecha, tipo: dto.tipo },
      });
      const most = Math.max(0, ...same.map((s) => s.jugadores.length));
      if (!type || most < MIN_PLAYERS) {
        return { oficial: false, presentes: 0, nuevos: 0, sinUsuario: [] };
      }

      await tx.upsert(AttendanceSession, { date: dto.fecha, type }, [
        'date',
        'type',
      ]);
      const session = await tx.findOneByOrFail(AttendanceSession, {
        date: dto.fecha,
        type,
      });

      const users = await tx.find(User);
      const find = (nick: string) => {
        const n = plain(nick);
        const hits = users.filter((u) =>
          [u.steamName, u.publicName, u.name].some((v) => {
            const p = plain(v);
            return p !== '' && (n === p || n.endsWith(` ${p}`));
          }),
        );
        return hits.length === 1 ? hits[0] : null; // ante la duda, a mano
      };

      const minutes = new Map<number, number>();
      const unknown = new Set<string>();
      for (const s of same) {
        for (const p of s.jugadores) {
          const user = find(p.nombre);
          if (user) {
            minutes.set(user.id, (minutes.get(user.id) ?? 0) + p.minutos);
          } else unknown.add(p.nombre);
        }
      }

      let present = 0;
      let added = 0;
      for (const [userId, total] of minutes) {
        if (total < MIN_MINUTES) continue;
        present++;
        const inserted = await tx
          .createQueryBuilder()
          .insert()
          .into(AttendanceEntry)
          .values({ session: { id: session.id }, user: { id: userId } })
          .orIgnore()
          .returning('id')
          .execute();
        if (!(inserted.raw as unknown[]).length) continue;
        added++;
        await tx.increment(
          User,
          { id: userId },
          type === AttendanceType.MISSION
            ? 'missionAttendanceCount'
            : 'trainingAttendanceCount',
          1,
        );
      }
      return {
        oficial: true,
        presentes: present,
        nuevos: added,
        sinUsuario: [...unknown],
      };
    });
  }

  /** Integrante es quien tiene rango; el administrador entra siempre. */
  async listForMember(viewer: JwtPayload) {
    if (viewer.role !== UserRole.SUPER_ADMIN) {
      const member = await this.dataSource
        .getRepository(User)
        .existsBy({ id: viewer.sub, rankId: Not(IsNull()) });
      if (!member) throw new ForbiddenException('Solo para integrantes');
    }
    return this.dataSource.getRepository(ServerSession).find({
      select: {
        id: true,
        fecha: true,
        tipo: true,
        mision: true,
        mapa: true,
        inicio: true,
        minutos: true,
        jugadores: true,
      },
      order: { fecha: 'DESC', inicio: 'DESC' },
      take: 30,
    });
  }
}
