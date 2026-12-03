import type { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

export type PortalType = 'manager' | 'kitchen' | 'super-admin';

export const PORTAL_COOKIES: Record<
  PortalType,
  { access: string; refresh: string }
> = {
  manager: {
    access: 'rv_manager_access',
    refresh: 'rv_manager_refresh',
  },
  kitchen: {
    access: 'rv_kitchen_access',
    refresh: 'rv_kitchen_refresh',
  },
  'super-admin': {
    access: 'rv_admin_access',
    refresh: 'rv_admin_refresh',
  },
};

export function resolvePortalFromRequest(req: Request): PortalType | null {
  const headerPortal = req.headers['x-portal-context'];
  if (
    headerPortal === 'manager' ||
    headerPortal === 'kitchen' ||
    headerPortal === 'super-admin'
  ) {
    return headerPortal;
  }

  const path = req.path || req.originalUrl || '';
  if (path.startsWith('/api/manager') || path.startsWith('/manager')) {
    return 'manager';
  }
  if (path.startsWith('/api/kitchen') || path.startsWith('/kitchen')) {
    return 'kitchen';
  }
  if (path.startsWith('/api/super-admin') || path.startsWith('/super-admin')) {
    return 'super-admin';
  }

  return null;
}

export function resolveCookieSecurity(configService: ConfigService): {
  secure: boolean;
  sameSite: 'lax' | 'strict' | 'none';
  domain: string | undefined;
} {
  const isProd = configService.get<string>('NODE_ENV') === 'production';
  const rawSameSite = (
    configService.get<string>('COOKIE_SAME_SITE') ?? 'lax'
  )
    .trim()
    .toLowerCase();
  const sameSite: 'lax' | 'strict' | 'none' =
    rawSameSite === 'none' || rawSameSite === 'strict' ? rawSameSite : 'lax';
  const secure = sameSite === 'none' ? true : isProd;
  const domain = configService.get<string>('COOKIE_DOMAIN') || undefined;

  return { secure, sameSite, domain };
}
