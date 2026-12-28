import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../users/entities/user.entity';

export const NOTICE_KINDS = ['aviso', 'actividad', 'suspension'] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

/** Avisos a los integrantes. Los de actividad y suspensión cambian el calendario. */
@Entity()
export class Notice {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 12 })
  kind: NoticeKind;

  @Column({ type: 'varchar', length: 80 })
  title: string;

  @Column({ type: 'varchar', length: 600, nullable: true })
  body: string | null;

  /** El día de la actividad o de lo suspendido; en un aviso común, hasta cuándo se muestra. */
  @Column({ type: 'date', nullable: true })
  date: string | null;

  /** Hora de Argentina (HH:MM), solo en las actividades. */
  @Column({ type: 'varchar', length: 5, nullable: true })
  time: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'authorId' })
  author?: User | null;

  @Column({ type: 'int', nullable: true })
  authorId: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
