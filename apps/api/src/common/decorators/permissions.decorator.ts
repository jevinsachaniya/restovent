import { SetMetadata } from '@nestjs/common';
import { PermissionCodeType } from '../../modules/rbac/rbac.constants.js';

export const PERMISSIONS_KEY = 'permissions';
export const Permissions = (...permissions: PermissionCodeType[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
