import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DataSource, IsNull, Not } from 'typeorm';
import { User } from '../users/entities/user.entity';

// La lista pública que muestra https://units.arma3.com/unit/compeasy. El client_id
// es el de esa misma página (no es una clave). Se consulta cada media hora como mucho.
const UNIT_API =
  process.env.ARMA_UNIT_API ??
  'https://account.bistudio.com/api/v1.0/group/219163/user?client_id=$8cfae60b698d47fd3bfee14ee041e39&order=rank';
const PAGE = 20;
const FRESH_MS = 30 * 60_000;
const RETRY_MS = 30_000;

type UnitMember = { id: string; username: string };

const plain = (value?: string | null) =>
  (value ?? '')
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

@Injectable()
export class ArmaUnitService {
  private readonly logger = new Logger(ArmaUnitService.name);
  private known: { at: number; members: UnitMember[] } | null = null;
  private asking: Promise<void> | null = null;
  private triedAt = 0;

  constructor(private readonly dataSource: DataSource) {}

  /** Si la persona ya está en la unidad, y si no, qué usuarios quedan sin dueño. */
  async mine(userId: number, refresh = false) {
    const members = await this.members(refresh);
    if (!members) return { estado: 'sin-datos' as const };
    const matches = await this.match(members);
    const found = matches.get(userId);
    if (found) {
      // Si lo eligió la persona, puede corregirlo.
      const elegido = await this.dataSource
        .getRepository(User)
        .existsBy({ id: userId, armaUnitId: found.id });
      return { estado: 'dentro' as const, usuario: found.username, elegido };
    }
    const taken = new Set([...matches.values()].map((m) => m.id));
    return {
      estado: 'falta' as const,
      libres: members
        .filter((m) => !taken.has(m.id))
        .sort((a, b) => a.username.localeCompare(b.username, 'es')),
    };
  }

  /** Quién está y quién falta (para el panel). Null si Arma Units no contestó. */
  async everyone() {
    const members = await this.members();
    if (!members) return { dentro: null };
    return {
      dentro: Object.fromEntries(
        [...(await this.match(members))].map(([id, m]) => [id, m.username]),
      ),
    };
  }

  /** La persona dice cuál es su usuario; con null se desmarca. */
  async claim(userId: number, unitId: string | null) {
    if (unitId) {
      const members = await this.members();
      if (!members?.some((m) => m.id === unitId)) {
        throw new BadRequestException('Ese usuario ya no está en la unidad');
      }
      for (const [owner, m] of await this.match(members)) {
        if (m.id === unitId && owner !== userId) {
          throw new BadRequestException('Ese usuario ya es de otro integrante');
        }
      }
    }
    await this.dataSource
      .getRepository(User)
      .update({ id: userId }, { armaUnitId: unitId });
    return this.mine(userId);
  }

  /** Primero lo que cada uno eligió; después, por el nombre ("CrixoB02" es Crixo). */
  private async match(members: UnitMember[]) {
    const users = await this.dataSource.getRepository(User).find({
      select: {
        id: true,
        name: true,
        publicName: true,
        steamName: true,
        armaUnitId: true,
      },
      where: { rankId: Not(IsNull()) },
      order: { id: 'ASC' },
    });
    const result = new Map<number, UnitMember>();
    const free = new Map(members.map((m) => [m.id, m]));
    for (const u of users) {
      const own = u.armaUnitId ? free.get(u.armaUnitId) : undefined;
      if (!own) continue;
      result.set(u.id, own);
      free.delete(own.id);
    }
    for (const u of users) {
      if (result.has(u.id)) continue;
      const names = [u.steamName, u.publicName, u.name]
        .map(plain)
        .filter((n) => n.length >= 4);
      const own = [...free.values()].filter((m) =>
        names.some((n) => plain(m.username).includes(n)),
      );
      if (own.length !== 1) continue; // en la duda, que lo elija la persona
      result.set(u.id, own[0]);
      free.delete(own[0].id);
    }
    return result;
  }

  private async members(refresh = false): Promise<UnitMember[] | null> {
    const age = Date.now() - (this.known?.at ?? 0);
    const mayAsk = Date.now() - this.triedAt > RETRY_MS;
    if ((refresh || age > FRESH_MS) && mayAsk && !this.asking) {
      this.triedAt = Date.now();
      this.asking = this.load()
        .catch((e: Error) =>
          this.logger.warn(`Arma Units no contestó: ${e.message}`),
        )
        .finally(() => (this.asking = null));
    }
    // Con una lista anterior no se hace esperar a nadie.
    if (this.asking && (refresh || !this.known)) await this.asking;
    return this.known?.members ?? null;
  }

  private async load() {
    const signal = AbortSignal.timeout(8_000);
    const members: UnitMember[] = [];
    for (let page = 1; page <= 10; page++) {
      const res = await fetch(`${UNIT_API}&limit=${PAGE}&page=${page}`, {
        signal,
      });
      if (!res.ok) throw new Error(String(res.status));
      const rows = Object.values((await res.json()) as object) as UnitMember[];
      for (const { id, username } of rows) {
        if (typeof id === 'string' && typeof username === 'string') {
          members.push({ id, username: username.trim().replace(/\s+/g, ' ') });
        }
      }
      if (rows.length < PAGE) break;
    }
    if (!members.length) throw new Error('lista vacía');
    this.known = { at: Date.now(), members };
  }
}
