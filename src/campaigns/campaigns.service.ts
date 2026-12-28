import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { ServerSession } from '../server-sessions/server-session.entity';
import { User } from '../users/entities/user.entity';
import { Campaign, CampaignMedal, ServerStatus } from './campaign.entity';
import type { CampaignDto, ServerStatusDto } from './campaigns.dto';

/** La notebook avisa cada 10 minutos como mucho: más viejo que esto, no hay señal. */
const FRESH_MS = 15 * 60_000;

const clean = (value?: string | null) => value?.trim() || null;
const order = (c: Pick<Campaign, 'endsOn' | 'suspended'>) =>
  c.endsOn ? 2 : c.suspended ? 1 : 0;
const same = (a: string | null, b: string | null) =>
  a !== null && b !== null && a.toLowerCase() === b.toLowerCase();

@Injectable()
export class CampaignsService {
  constructor(private readonly dataSource: DataSource) {}

  async overview() {
    const { manager } = this.dataSource;
    const [campaigns, medals, status, sessions] = await Promise.all([
      manager.find(Campaign),
      manager.find(CampaignMedal, {
        select: { campaignId: true, userId: true },
      }),
      manager.find(ServerStatus, { where: { id: 1 } }),
      manager.find(ServerSession, {
        select: { fecha: true, mision: true, minutos: true },
        where: { tipo: 'Mision' },
      }),
    ]);
    const fresh =
      status.find((s) => Date.now() - s.at.getTime() < FRESH_MS) ?? null;

    return {
      servidor: fresh && {
        online: fresh.online,
        mission: fresh.mission,
        map: fresh.map,
        players: fresh.players,
        slots: fresh.slots,
        teamspeak: fresh.teamspeak,
        talking: fresh.talking,
        at: fresh.at,
      },
      ultimaSenal: status[0]?.at ?? null,
      campanas: campaigns
        .map((c) => {
          const played = sessions.filter(
            (s) =>
              same(s.mision, c.mission) &&
              (!c.startsOn || s.fecha >= c.startsOn) &&
              (!c.endsOn || s.fecha <= c.endsOn),
          );
          return {
            id: c.id,
            name: c.name,
            map: c.map,
            description: c.description,
            mission: c.mission,
            emblem: c.emblem,
            startsOn: c.startsOn,
            endsOn: c.endsOn,
            suspended: c.suspended,
            misiones: new Set(played.map((s) => s.fecha)).size,
            minutos: played.reduce((sum, s) => sum + s.minutos, 0),
            medallas: medals
              .filter((m) => m.campaignId === c.id)
              .map((m) => m.userId),
          };
        })
        // Las que se juegan, las suspendidas y las terminadas; de la más nueva a la más vieja.
        .sort(
          (a, b) =>
            order(a) - order(b) ||
            (b.startsOn ?? '9').localeCompare(a.startsOn ?? '9') ||
            b.id - a.id,
        ),
    };
  }

  async save(dto: CampaignDto, id?: number) {
    const repo = this.dataSource.getRepository(Campaign);
    const startsOn = clean(dto.startsOn);
    const endsOn = clean(dto.endsOn);
    if (startsOn && endsOn && endsOn < startsOn) {
      throw new BadRequestException('El cierre es anterior al inicio');
    }
    const suspended = dto.suspended ?? false;
    if (suspended && endsOn) {
      throw new BadRequestException(
        'Una campaña suspendida no lleva fecha de cierre',
      );
    }
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('Escribí el nombre de la campaña');
    if (id !== undefined) {
      await this.getOrThrow(id);
      const given = await this.dataSource
        .getRepository(CampaignMedal)
        .countBy({ campaignId: id });
      if (given && !endsOn) {
        throw new BadRequestException(
          'Ya tiene medallas dadas: sacalas antes de reabrirla o suspenderla',
        );
      }
    }

    const taken = (await repo.find({ select: { id: true, name: true } })).some(
      (c) => c.id !== id && same(c.name, name),
    );
    if (taken) throw new ConflictException('Ya hay una campaña con ese nombre');

    return repo.save({
      id,
      name,
      map: clean(dto.map),
      description: clean(dto.description),
      mission: clean(dto.mission),
      emblem: dto.emblem,
      startsOn,
      endsOn,
      suspended,
    });
  }

  async remove(id: number) {
    await this.getOrThrow(id);
    await this.dataSource.getRepository(Campaign).delete({ id });
    return { ok: true };
  }

  /** Deja la medalla exactamente en estas personas. */
  async setMedals(id: number, userIds: number[]) {
    const campaign = await this.getOrThrow(id);
    if (!campaign.endsOn && userIds.length) {
      throw new BadRequestException(
        'La medalla se da al terminar: poné primero la fecha de cierre',
      );
    }
    return this.dataSource.transaction(async (tx) => {
      const [users, current] = await Promise.all([
        tx.countBy(User, { id: In(userIds) }),
        tx.findBy(CampaignMedal, { campaignId: id }),
      ]);
      if (users !== userIds.length) {
        throw new BadRequestException('Hay cuentas que ya no existen');
      }
      const out = current.filter((m) => !userIds.includes(m.userId));
      const has = new Set(current.map((m) => m.userId));
      const added = userIds.filter((u) => !has.has(u));
      if (out.length)
        await tx.delete(
          CampaignMedal,
          out.map((m) => m.id),
        );
      if (added.length) {
        await tx.insert(
          CampaignMedal,
          added.map((userId) => ({ campaignId: id, userId })),
        );
      }
      return { medallas: userIds };
    });
  }

  /** Quiénes jugaron misiones entre el inicio y el cierre, según la asistencia. */
  async attendees(id: number) {
    const c = await this.getOrThrow(id);
    if (!c.startsOn) return [];
    return this.dataSource.query<Array<{ userId: number; misiones: number }>>(
      `SELECT e."userId", COUNT(*)::int AS misiones
         FROM attendance_entry e
         JOIN attendance_session s ON s.id = e."sessionId"
        WHERE s.type = 'mission' AND s.date >= $1 AND s.date <= $2
        GROUP BY e."userId"`,
      [c.startsOn, c.endsOn ?? '9999-12-31'],
    );
  }

  async report(dto: ServerStatusDto) {
    await this.dataSource.getRepository(ServerStatus).save({
      id: 1,
      online: dto.online,
      mission: clean(dto.mission),
      map: clean(dto.map),
      players: dto.players,
      slots: dto.slots,
      teamspeak: dto.teamspeak ?? null,
      talking: dto.talking ?? null,
      at: new Date(),
    });
    return { ok: true };
  }

  private async getOrThrow(id: number) {
    const campaign = await this.dataSource
      .getRepository(Campaign)
      .findOneBy({ id });
    if (!campaign) throw new NotFoundException('Esa campaña ya no existe');
    return campaign;
  }
}
