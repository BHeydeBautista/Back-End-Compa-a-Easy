import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../users/entities/user.entity';

export const EMBLEMS = ['spartan', 'kraken', 'estrella'] as const;
export type Emblem = (typeof EMBLEMS)[number];

@Entity()
export class Campaign {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 60 })
  name: string;

  @Column({ type: 'varchar', length: 60, nullable: true })
  map: string | null;

  @Column({ type: 'varchar', length: 400, nullable: true })
  description: string | null;

  /** Nombre del .pbo sin el mapa ("Kraken"): así se le suman las sesiones jugadas. */
  @Column({ type: 'varchar', length: 80, nullable: true })
  mission: string | null;

  @Column({ type: 'varchar', length: 20, default: 'estrella' })
  emblem: Emblem;

  @Column({ type: 'date', nullable: true })
  startsOn: string | null;

  /** Con fecha de cierre la campaña está terminada y se pueden dar medallas. */
  @Column({ type: 'date', nullable: true })
  endsOn: string | null;

  /** En pausa: ni se juega ni está terminada, así que no da medallas. */
  @Column({ type: 'boolean', default: false })
  suspended: boolean;

  @CreateDateColumn()
  createdAt: Date;
}

@Entity()
@Index(['campaignId', 'userId'], { unique: true })
export class CampaignMedal {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  campaignId: number;

  @ManyToOne(() => Campaign, { onDelete: 'CASCADE' })
  campaign: Campaign;

  @Index()
  @Column({ type: 'int' })
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  user: User;

  @CreateDateColumn()
  createdAt: Date;
}

/** Lo que está corriendo en el servidor de Arma. Una sola fila; la notebook la pisa. */
@Entity()
export class ServerStatus {
  @PrimaryColumn({ type: 'int' })
  id: number;

  @Column({ type: 'boolean' })
  online: boolean;

  @Column({ type: 'varchar', length: 80, nullable: true })
  mission: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  map: string | null;

  @Column({ type: 'int', default: 0 })
  players: number;

  @Column({ type: 'int', default: 0 })
  slots: number;

  /** Vacío mientras la notebook no lo informe. */
  @Column({ type: 'boolean', nullable: true })
  teamspeak: boolean | null;

  @Column({ type: 'int', nullable: true })
  talking: number | null;

  @Column({ type: 'timestamptz' })
  at: Date;
}
