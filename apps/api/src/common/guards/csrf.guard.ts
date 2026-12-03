import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from './jwt-auth.guard.js';
import { PORTAL_COOKIES } from '../constants/portal-cookies.js';
import { TABLE_SESSION_COOKIE } from '../../modules/qr-sessions/qr-sessions.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method.toUpperCase())) {
      return true;
    }

    const hasPortalCookie = Object.values(PORTAL_COOKIES).some((pair) =>
      Boolean(request.cookies?.[pair.access] || request.cookies?.[pair.refresh]),
    );

    const hasAuthCookie = Boolean(
      hasPortalCookie ||
        request.cookies?.[ACCESS_TOKEN_COOKIE] ||
        request.cookies?.[REFRESH_TOKEN_COOKIE] ||
        request.cookies?.[TABLE_SESSION_COOKIE],
    );

    const allowedOrigins = (
      this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3000'
    )
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);

    const originHeader = request.headers.origin;
    const refererHeader = request.headers.referer;

    if (originHeader) {
      if (!allowedOrigins.includes(originHeader)) {
        throw new ForbiddenException('CSRF check failed: invalid Origin');
      }
    } else if (refererHeader) {
      try {
        const refererOrigin = new URL(refererHeader).origin;
        if (!allowedOrigins.includes(refererOrigin)) {
          throw new ForbiddenException('CSRF check failed: invalid Referer');
        }
      } catch {
        throw new ForbiddenException('CSRF check failed: malformed Referer');
      }
    }

    if (hasAuthCookie) {
      const csrfHeader = request.headers['x-csrf-protection'];
      if (csrfHeader !== '1' && !originHeader) {
        throw new ForbiddenException(
          'CSRF check failed: missing X-CSRF-Protection header',
        );
      }
    }

    return true;
  }
}
