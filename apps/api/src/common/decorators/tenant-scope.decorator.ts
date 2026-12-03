import { SetMetadata } from '@nestjs/common';

export const TENANT_SCOPE_KEY = 'tenantScope';

export interface TenantScopeOptions {
  requireBranch?: boolean;
}

export const RequireTenantScope = (options: TenantScopeOptions = {}) =>
  SetMetadata(TENANT_SCOPE_KEY, options);
