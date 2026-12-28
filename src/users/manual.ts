import { User } from './entities/user.entity';

// Lo que un administrador fijó a mano en el panel. La planilla no lo pisa.
export type ManualField =
  | 'name'
  | 'rankId'
  | 'division'
  | 'category'
  | 'team'
  | 'teamRole'
  | 'missionAttendanceCount'
  | 'trainingAttendanceCount';

export type UserManual = {
  fields?: ManualField[];
  // id de curso -> aprobado (true) o no (false)
  courses?: Record<string, boolean>;
  // Activo, reserva... (vive en progress.situacion, no en una columna)
  situacion?: string;
};

export const SITUATIONS = [
  'Activo',
  'Inactivo',
  'Auxiliar (Reserva)',
  'Licencia',
];

export const MANUAL_FIELDS: ManualField[] = [
  'name',
  'rankId',
  'division',
  'category',
  'team',
  'teamRole',
  'missionAttendanceCount',
  'trainingAttendanceCount',
];

/** Suma cambios a mano. Devuelve null si no queda nada fijado. */
export function withManual(
  user: Pick<User, 'rosterKey' | 'manual'>,
  fields: ManualField[],
  courses: Record<string, boolean> = {},
  situacion?: string,
): UserManual | null {
  // Sin planilla no hay nada que pueda pisar el dato.
  if (!user.rosterKey) return user.manual ?? null;
  return compactManual({
    fields: [...new Set([...(user.manual?.fields ?? []), ...fields])],
    courses: { ...(user.manual?.courses ?? {}), ...courses },
    situacion: situacion ?? user.manual?.situacion,
  });
}

export function compactManual(manual: UserManual): UserManual | null {
  const fields = manual.fields ?? [];
  const courses = manual.courses ?? {};
  const { situacion } = manual;
  if (!fields.length && !Object.keys(courses).length && !situacion) return null;
  return { fields, courses, ...(situacion ? { situacion } : {}) };
}
