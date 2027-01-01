import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { User } from '@fgos/contracts';
import type { FastifyRequest } from 'fastify';
import { AccessTokens } from './access-tokens.js';
import { SessionService } from './session.service.js';

export interface Identity {
  sessionId: string;
  user: User;
}

export type AuthenticatedRequest = FastifyRequest & { identity?: Identity };

const PUBLIC = Symbol('PUBLIC');

/** Every route needs a signed-in user unless it says otherwise. */
export const Public = () => SetMetadata(PUBLIC, true);

export const CurrentIdentity = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Identity => {
    const { identity } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!identity) throw new UnauthorizedException('Sign in first.');
    return identity;
  },
);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AccessTokens) private readonly accessTokens: AccessTokens,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    const sessionId =
      scheme?.toLowerCase() === 'bearer' && token
        ? await this.accessTokens.readSessionId(token)
        : undefined;
    const user = sessionId && (await this.sessions.findUser(sessionId));
    if (!sessionId || !user) throw new UnauthorizedException('Sign in first.');
    request.identity = { sessionId, user };
    return true;
  }
}
