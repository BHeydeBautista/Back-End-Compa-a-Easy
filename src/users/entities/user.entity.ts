import {
  Column,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { UserCategory } from '../enums/user-category.enum';
import { UserDivision } from '../enums/user-division.enum';
import { UserRole } from '../enums/user-role.enum';
import type { UserManual } from '../manual';
import { Rank } from './rank.entity';
import { UserApprovedCourse } from './user-approved-course.entity';

// Lo que la planilla dice de cada integrante (ver RosterProgressDto).
export type UserProgress = {
  situacion?: string | null;
  escuadra?: string | null;
  ingreso?: string | null;
  ultimoAscenso?: string | null;
  ultimaAsistencia?: string | null;
  asistenciasGrado?: number | null;
  asistenciasNecesarias?: number | null;
  cumpleTiempo?: string | null;
  estadoAscenso?: string | null;
  proximoGrado?: string | null;
  requisito?: string | null;
};

@Entity()
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  publicName?: string | null;

  @Index({ unique: true })
  @Column({ unique: true, nullable: false })
  email: string;

  @Column({ nullable: false, select: false })
  password: string;

  // Default true to avoid locking out existing users when this column is added.
  // New email/password registrations will explicitly set this to false until verified.
  @Column({ type: 'boolean', default: true })
  isEmailVerified: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  emailVerifiedAt?: Date | null;

  @Column({ type: 'varchar', length: 128, nullable: true, select: false })
  emailVerificationTokenHash?: string | null;

  @Column({ type: 'timestamptz', nullable: true, select: false })
  emailVerificationTokenExpiresAt?: Date | null;

  @Column({
    type: 'enum',
    enum: UserRole,
    default: UserRole.USER,
  })
  role: UserRole;

  @ManyToOne(() => Rank, (rank) => rank.users, { nullable: true })
  @JoinColumn({ name: 'rankId' })
  rank?: Rank | null;

  @Column({ type: 'int', nullable: true })
  rankId?: number | null;

  @Column({
    type: 'enum',
    enum: UserCategory,
    nullable: true,
  })
  category?: UserCategory | null;

  @Column({
    type: 'enum',
    enum: UserDivision,
    nullable: true,
  })
  division?: UserDivision | null;

  // Equipo de fuego ("Equipo Alfa") y qué hace ahí ("Líder de equipo").
  @Column({ type: 'varchar', length: 60, nullable: true })
  team?: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  teamRole?: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  steamName?: string | null;

  // Su usuario en la unidad de Arma, si no se reconoce solo por el nombre.
  @Column({ type: 'varchar', length: 64, nullable: true })
  armaUnitId?: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  whatsappName?: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  phoneNumber?: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  discord?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  avatarPublicId?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  backgroundPublicId?: string | null;

  @Column({ type: 'int', default: 0 })
  missionAttendanceCount: number;

  @Column({ type: 'int', default: 0 })
  trainingAttendanceCount: number;

  // Integrante de la planilla de la Compañía al que corresponde la cuenta.
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 80, nullable: true })
  rosterKey?: string | null;

  // Cuándo la persona entró por primera vez con su propia cuenta.
  @Column({ type: 'timestamptz', nullable: true })
  linkedAt?: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true, select: false })
  claimCodeHash?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  progress?: UserProgress | null;

  // Datos fijados desde el panel, que la planilla no pisa (ver manual.ts).
  @Column({ type: 'jsonb', nullable: true })
  manual?: UserManual | null;

  @OneToMany(() => UserApprovedCourse, (approved) => approved.user)
  approvedCourses: UserApprovedCourse[];

  @DeleteDateColumn()
  deletedAt: Date;
}
