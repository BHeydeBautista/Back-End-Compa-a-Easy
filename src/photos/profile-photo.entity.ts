import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../users/entities/user.entity';

export type PhotoStatus = 'pending' | 'approved' | 'rejected';

// Foto de perfil. La que espera aprobación convive con la aprobada anterior,
// que se sigue viendo hasta que un administrador decida.
@Entity()
@Unique(['userId', 'status'])
export class ProfilePhoto {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user?: User;

  @Column({ type: 'int' })
  userId: number;

  @Column({ type: 'varchar', length: 10 })
  status: PhotoStatus;

  @Column({ type: 'varchar', length: 20 })
  mime: string;

  // Vacía cuando se rechaza: la imagen no se guarda.
  @Column({ type: 'bytea', nullable: true, select: false })
  data: Buffer | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
