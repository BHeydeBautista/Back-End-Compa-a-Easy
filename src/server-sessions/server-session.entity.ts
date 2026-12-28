import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type ServerSessionPlayer = {
  nombre: string;
  minutos: number;
  bajas: number | null;
  muertes: number | null;
  fps: number | null;
};

// Una sesión del servidor de Arma, tal como la registró la notebook.
@Entity()
export class ServerSession {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 80 })
  clave: string;

  @Column({ type: 'date' })
  fecha: string;

  @Column({ type: 'varchar', length: 20 })
  tipo: string;

  @Column({ type: 'varchar', length: 80 })
  mision: string;

  @Column({ type: 'varchar', length: 60 })
  mapa: string;

  @Column({ type: 'varchar', length: 5 })
  inicio: string;

  @Column({ type: 'int' })
  minutos: number;

  @Column({ type: 'jsonb' })
  jugadores: ServerSessionPlayer[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
