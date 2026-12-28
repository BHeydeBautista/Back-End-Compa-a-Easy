import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// Lo que la planilla dice de la Compañía (grados, organización, equipo, radio…).
// Una sola fila: cada envío la reemplaza. Se muestra al público tal cual, así
// que la notebook nunca manda acá datos personales.
@Entity()
export class CompanyInfo {
  @PrimaryColumn({ type: 'int' })
  id: number;

  @Column({ type: 'jsonb' })
  data: Record<string, unknown>;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
