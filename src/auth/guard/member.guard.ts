import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource, IsNull, Not } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { UserRole } from '../../users/enums/user-role.enum';
import type { AuthenticatedRequest } from '../types/authenticated-request.type';

/** Va después de AuthGuard. Integrante es quien tiene rango; el administrador entra siempre. */
@Injectable()
export class MemberGuard implements CanActivate {
  constructor(private readonly dataSource: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (user.role === UserRole.SUPER_ADMIN) return true;
    const member = await this.dataSource
      .getRepository(User)
      .existsBy({ id: user.sub, rankId: Not(IsNull()) });
    if (!member) throw new ForbiddenException('Solo para integrantes');
    return true;
  }
}
