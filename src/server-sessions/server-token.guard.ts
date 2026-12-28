import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'crypto';
import type { Request } from 'express';

const sha = (value: string) => createHash('sha256').update(value).digest();

// La notebook se identifica con SERVER_TOKEN. Sin esa variable (32 caracteres
// o más) el endpoint queda cerrado.
@Injectable()
export class ServerTokenGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get<string>('SERVER_TOKEN') ?? '';
    const sent = context.switchToHttp().getRequest<Request>().headers[
      'x-server-token'
    ];
    if (
      expected.length < 32 ||
      typeof sent !== 'string' ||
      !timingSafeEqual(sha(sent), sha(expected))
    ) {
      throw new UnauthorizedException();
    }
    return true;
  }
}
