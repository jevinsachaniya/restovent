import { SetMetadata } from '@nestjs/common';
import { RoleNameType } from '../../modules/rbac/rbac.constants.js';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: RoleNameType[]) => SetMetadata(ROLES_KEY, roles);
