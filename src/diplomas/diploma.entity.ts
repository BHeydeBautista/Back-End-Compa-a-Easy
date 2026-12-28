import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Course } from '../users/entities/course.entity';
import { User } from '../users/entities/user.entity';

// El diploma de un curso aprobado. Va aparte de la aprobación porque la
// planilla la borra y la vuelve a crear.
@Entity()
@Unique(['userId', 'courseId'])
export class Diploma {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user?: User;

  @Column({ type: 'int' })
  userId: number;

  @ManyToOne(() => Course, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'courseId' })
  course?: Course;

  @Column({ type: 'int' })
  courseId: number;

  @Column({ type: 'varchar', length: 20 })
  mime: string;

  @Column({ type: 'bytea', select: false })
  data: Buffer;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
