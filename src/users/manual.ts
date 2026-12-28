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
};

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
): UserManual | null {
  // Sin planilla no hay nada que pueda pisar el dato.
  if (!user.rosterKey) return user.manual ?? null;
  return compactManual({
    fields: [...new Set([...(user.manual?.fields ?? []), ...fields])],
    courses: { ...(user.manual?.courses ?? {}), ...courses },
  });
}

export function compactManual(manual: UserManual): UserManual | null {
  const fields = manual.fields ?? [];
  const courses = manual.courses ?? {};
  if (!fields.length && !Object.keys(courses).length) return null;
  return { fields, courses };
}
